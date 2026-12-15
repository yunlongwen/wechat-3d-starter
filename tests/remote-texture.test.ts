import assert from "node:assert/strict";
import test from "node:test";
import { probes } from "../tools/assets-sync.mjs";

const textureModule = await import("../client/src/RemoteTexture.ts").catch(error => {
  if (error.code !== "ERR_MODULE_NOT_FOUND") throw error;
});

test("remote choices use the public URLs of the exact uploaded versions", () => {
  assert.ok(textureModule);
  for (const { version, key } of probes()) {
    assert.equal(textureModule.urls[version], `https://wechat-game.s3.bitiful.net/${key}`);
  }
});

test("failed and missing downloads fall back and retry the latest real version", async () => {
  assert.ok(textureModule);
  const results = [];
  let offline = true;
  const remote = new textureModule.RemoteTexture(async url => {
    if (offline) throw new Error("offline");
    return url === textureModule.urls.B ? "blue" : null;
  }, (texture, status) => results.push([texture, status]));
  await remote.select("B");
  assert.deepEqual(results.at(-1), [null, "LOCAL"]);
  offline = false;
  await remote.retry();
  assert.deepEqual(results.at(-1), ["blue", "B"]);
  await remote.select("404");
  assert.deepEqual(results.at(-1), [null, "LOCAL"]);
  await remote.retry();
  assert.deepEqual(results.at(-1), ["blue", "B"]);
});

test("a late response cannot overwrite a newer selection", async () => {
  assert.ok(textureModule);
  const first = Promise.withResolvers();
  const results = [];
  const remote = new textureModule.RemoteTexture(url => url === textureModule.urls.A ? first.promise : Promise.resolve("blue"),
    (texture, status) => results.push([texture, status]));
  const loading = remote.select("A");
  await remote.select("B");
  first.resolve("orange");
  await loading;
  assert.deepEqual(results.at(-1), ["blue", "B"]);
});

test("the packaged wood texture wins over late downloads and can be retried", async () => {
  const first = Promise.withResolvers();
  const results = [];
  const remote = new textureModule.RemoteTexture(async url => {
    if (url === textureModule.urls.A) return first.promise;
    if (url === "resources/wood.jpg") return "wood";
    return null;
  }, (texture, status) => results.push([texture, status]));
  const loading = remote.select("A");
  await remote.select("Wood");
  first.resolve("orange");
  await loading;
  assert.deepEqual(results.at(-1), ["wood", "Wood"]);
  await remote.select("404");
  await remote.retry();
  assert.deepEqual(results.at(-1), ["wood", "Wood"]);
});
