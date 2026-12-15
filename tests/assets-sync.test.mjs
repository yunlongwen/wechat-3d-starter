import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import test from "node:test";

const assets = await import("../tools/assets-sync.mjs").catch(error => {
  if (error.code !== "ERR_MODULE_NOT_FOUND") throw error;
});

test("plan contains exactly two distinct hash-addressed PNGs under dev/probe", () => {
  assert.ok(assets, "asset planner should be available");
  const probes = assets.probes();
  assert.equal(new Set(probes.map(probe => probe.key)).size, 2);
  assert.equal(probes.length, 2);
  for (const { key, body } of probes) {
    const hash = createHash("sha256").update(body).digest("hex");
    assert.equal(key, `dev/probe/${hash}.png`);
    assert.equal(body.subarray(0, 8).toString("hex"), "89504e470d0a1a0a");
  }
});

test("sync verifies new objects and skips a second upload", async () => {
  assert.ok(assets, "asset sync should be available");
  const files = new Map();
  let writes = 0;
  const store = {
    read: async key => files.get(key),
    create: async (key, body) => { writes++; files.set(key, body); }
  };
  assert.equal(await assets.sync(assets.probes(), store), 2);
  assert.equal(await assets.sync(assets.probes(), store), 0);
  assert.equal(writes, 2);
});

test("sync refuses conflicting content without overwriting it", async () => {
  assert.ok(assets, "asset sync should be available");
  await assert.rejects(assets.sync(assets.probes(), {
    read: async () => Buffer.from("unexpected"),
    create: async () => assert.fail("must not overwrite")
  }), /SHA-256/);
});
