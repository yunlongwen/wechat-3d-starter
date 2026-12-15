import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const scene = JSON.parse(await readFile(new URL("../client/assets/Scene.ls", import.meta.url), "utf8"));
const scriptMeta = JSON.parse(await readFile(new URL("../client/src/Main.ts.meta", import.meta.url), "utf8"));

test("startup scene registers the game entry script", () => {
  assert.ok(
    scene._$comp?.some((component) => component._$type === scriptMeta.uuid && component.scriptPath === "../src/Main.ts"),
    "the startup scene should link Main.ts by its registered UUID"
  );
});
