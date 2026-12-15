import json
from pathlib import Path
from tempfile import TemporaryDirectory
import unittest
from unittest.mock import Mock, patch

from tools.context_guard import check, connect_and_check, summarize


def message(number):
    return {"type": "event_msg", "payload": {"type": "item_completed", "turn_id": str(number), "item": {"type": "UserMessage"}}}


def events(count):
    return [message(number) for number in range(count)]


failure = {"type": "event_msg", "payload": {"type": "task_complete", "error": {"codex_error_info": "other"}}}
compact = {"type": "compacted", "payload": {}}


class ContextGuardTest(unittest.TestCase):
    def setUp(self):
        directory = TemporaryDirectory()
        self.addCleanup(directory.cleanup)
        self.log = Path(directory.name) / "thread.jsonl"
        self.marker = self.log.with_suffix(".sent")
        self.sent = []

    def run_check(self, records, status="idle", thread="target"):
        self.log.write_text("".join(json.dumps(record) + "\n" for record in records))

        def call(method, params):
            self.assertEqual(params["threadId"], "target")
            if method == "thread/read":
                return {"thread": {"id": thread, "status": {"type": status}, "path": str(self.log)}}
            self.assertEqual(method, "thread/compact/start")
            self.sent.append(params)
            return {}

        check(self.log, "target", self.marker, call)

    def test_waits_until_idle_and_requests_once_at_forty(self):
        self.run_check(events(39))
        self.run_check(events(40), "active")
        self.assertEqual(self.sent, [])
        self.run_check(events(40))
        self.run_check(events(40) + [failure])
        self.assertEqual(self.sent, [{"threadId": "target"}])

    def test_failed_model_turn_triggers_early_but_tool_errors_do_not(self):
        self.run_check([message(1), {"type": "response_item", "payload": {"type": "function_call_output", "error": True}}])
        self.assertEqual(self.sent, [])
        self.run_check([message(1), failure])
        self.assertEqual(len(self.sent), 1)

    def test_successful_compaction_resets_count_and_error(self):
        self.assertEqual(summarize(events(41) + [failure, compact, message(50)]), (1, False, "50"))
        self.run_check(events(40) + [compact, failure])
        self.assertEqual(self.sent, [])

    def test_wrong_thread_or_unloaded_thread_is_ignored(self):
        self.run_check(events(40), thread="another")
        self.run_check(events(40), status="notLoaded")
        self.assertEqual(self.sent, [])

    def test_transport_handles_notifications_and_rejected_requests(self):
        self.log.write_text("".join(json.dumps(record) + "\n" for record in events(40)))
        socket = Mock()
        replies = iter([None, {"result": {}}, {"result": {"thread": {"id": "target", "status": {"type": "idle"}, "path": str(self.log)}}}, {"error": {"code": -1}}])

        def receive(timeout):
            request = json.loads(socket.send.call_args.args[0])
            reply = next(replies)
            if reply is None:
                return json.dumps({"method": "server/notification"})
            return json.dumps({"id": request["id"], **reply})

        socket.recv.side_effect = receive
        with patch("tools.context_guard.unix_connect") as connect:
            connect.return_value.__enter__.return_value = socket
            with self.assertRaisesRegex(RuntimeError, "thread/compact/start"):
                connect_and_check(self.log, "target", self.marker)
        self.assertFalse(self.marker.exists())
        self.assertEqual([json.loads(sent.args[0])["method"] for sent in socket.send.call_args_list],
                         ["initialize", "initialized", "thread/read", "thread/compact/start"])
