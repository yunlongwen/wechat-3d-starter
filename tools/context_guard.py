import argparse
import json
from pathlib import Path
import time
import uuid

from websockets.exceptions import WebSocketException
from websockets.sync.client import unix_connect


def summarize(records):
    count, failed, latest = 0, False, None
    for record in records:
        if record["type"] == "compacted":
            count, failed, latest = 0, False, None
        elif record["type"] == "event_msg":
            event = record["payload"]
            if event["type"] == "item_completed" and event["item"]["type"] == "UserMessage":
                count += 1
                latest = event["turn_id"]
            elif event["type"] == "task_complete" and event.get("error") and count:
                failed = True
    return count, failed, latest


def read_log(log):
    with log.open("rb") as stream:
        for line in stream:
            if line.endswith(b"\n") and (b'"event_msg"' in line[:100] or b'"compacted"' in line[:100]):
                yield json.loads(line)


def check(log, thread, marker, call, *, dry_run=False, snapshot=None):
    count, failed, latest = snapshot or summarize(read_log(log))
    due = failed or count >= 40
    sent = marker.exists() and marker.read_text() == latest
    if not dry_run and (not due or sent):
        return True
    info = call("thread/read", {"threadId": thread, "includeTurns": False})["thread"]
    if info["id"] != thread or info.get("path") != str(log):
        return True
    status = info["status"]["type"]
    if dry_run:
        print(f"messages={count} error={failed} status={status} pending={due and not sent} sent={sent}")
        return True
    if status != "idle":
        return False
    call("thread/compact/start", {"threadId": thread})
    marker.write_text(latest)
    print(f"Compaction requested at {count} messages, error={failed}", flush=True)
    return True


def connect_and_check(log, thread, marker, dry_run=False):
    snapshot = summarize(read_log(log))
    count, failed, latest = snapshot
    if not dry_run and not failed and count < 40:
        return True
    socket = Path.home() / ".codex/app-server-control/app-server-control.sock"
    with unix_connect(str(socket), open_timeout=5, close_timeout=2) as connection:
        def call(method, params):
            request_id = uuid.uuid4().hex
            connection.send(json.dumps({"method": method, "params": params, "id": request_id}))
            while True:
                reply = json.loads(connection.recv(timeout=10))
                if reply.get("id") == request_id:
                    if "error" in reply:
                        raise RuntimeError(method)
                    return reply["result"]

        call("initialize", {"clientInfo": {"name": "game_context_guard", "version": "1.0"}})
        connection.send(json.dumps({"method": "initialized"}))
        return check(log, thread, marker, call, dry_run=dry_run, snapshot=snapshot)


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("thread", type=uuid.UUID)
    parser.add_argument("--status", action="store_true")
    args = parser.parse_args()
    thread = str(args.thread)
    log, = (Path.home() / ".codex/sessions").glob(f"*/*/*/rollout-*-{thread}.jsonl")
    marker = Path.home() / ".local/state/game-context" / thread
    if args.status:
        connect_and_check(log, thread, marker, True)
        return
    marker.parent.mkdir(parents=True, exist_ok=True, mode=0o700)
    processed = None
    while log.exists():
        modified = log.stat().st_mtime_ns
        if modified != processed:
            try:
                if connect_and_check(log, thread, marker):
                    processed = modified
            except (OSError, RuntimeError, WebSocketException, ValueError, KeyError) as error:
                print(f"Guard unavailable: {type(error).__name__}", flush=True)
                time.sleep(25)
        time.sleep(5)


if __name__ == "__main__":
    main()
