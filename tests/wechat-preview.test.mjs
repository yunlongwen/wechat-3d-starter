import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { chmodSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import test from "node:test";

function rejectPreview(env, expected, args = []) {
  const script = path.resolve(import.meta.dirname, "../tools/wechat-preview.mjs");
  const result = spawnSync(process.execPath, [script, ...args], { env, encoding: "utf8", timeout: 5000 });
  assert.equal(result.status, 1);
  assert.match(result.stderr, expected);
  assert.equal(result.stdout, "");
}

test("preview rejects ambiguous builds before reading any settings", () => {
  rejectPreview({}, /预览版本/, ["--remote", "--crate"]);
  rejectPreview({}, /预览版本/, ["--crates"]);
});

test("preview reports all missing settings without loading CI", () => {
  rejectPreview({}, /WX_APPID.*WX_PRIVATE_KEY_PATH/);
  rejectPreview({}, /WX_APPID.*WX_PRIVATE_KEY_PATH/, ["--wood"]);
  rejectPreview({}, /WX_APPID.*WX_PRIVATE_KEY_PATH/, ["--daqin"]);
});

test("preview refuses an invalid AppID before accessing the key", () => {
  rejectPreview({ WX_APPID: "invalid", WX_PRIVATE_KEY_PATH: "/missing" }, /WX_APPID 格式/);
});

test("preview refuses keys readable by other users", (context) => {
  const directory = mkdtempSync(path.join(tmpdir(), "wechat-preview-"));
  context.after(() => rmSync(directory, { recursive: true, force: true }));
  const key = path.join(directory, "test.key");
  writeFileSync(key, "test");
  chmodSync(key, 0o644);
  rejectPreview({ WX_APPID: "wx0000000000000000", WX_PRIVATE_KEY_PATH: key }, /600/);
});
