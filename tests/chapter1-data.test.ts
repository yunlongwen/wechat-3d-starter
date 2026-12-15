import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { CargoGrid } from "../client/src/core/CargoGrid.ts";
import { BalanceSolver } from "../client/src/core/BalanceSolver.ts";
import { CHAPTER1_DATA } from "../client/src/data/chapter1Data.ts";

const DATA_PATH = path.resolve("client/src/data/chapter1.json");

test("Slice 8: chapter1.json defines valid 8 Daqin cargo items, 5 progressive levels, and solvable 1-star targets", () => {
  assert.equal(fs.existsSync(DATA_PATH), true, "client/src/data/chapter1.json should exist");
  const cfg = JSON.parse(fs.readFileSync(DATA_PATH, "utf-8"));
  assert.deepEqual(CHAPTER1_DATA, cfg, "chapter1Data.ts must stay strictly in sync with chapter1.json");

  assert.equal(cfg.chapterId, "ch01_shangyang");
  assert.equal(cfg.era, "warring_states_qin");
  assert.equal(cfg.cargoCatalog.length, 8);
  assert.equal(cfg.levels.length, 5);

  const catalogById = new Map<string, any>();
  for (const item of cfg.cargoCatalog) {
    assert.ok(item.id && item.name && item.voxels.length > 0);
    catalogById.set(item.id, item);
  }

  for (const level of cfg.levels) {
    assert.ok(level.id && level.title && level.brief);
    const [s1, s2, s3] = level.starTargets;
    assert.ok(s1 > 0 && s1 < s2 && s2 < s3, `starTargets must strictly increase in ${level.id}`);

    // Verify all referenced cargo IDs exist and total queue baseScore can clear at least 2-star
    let queueScoreSum = 0;
    for (const cid of level.cargoQueue) {
      assert.ok(catalogById.has(cid), `Unknown cargoId ${cid} in ${level.id}`);
      queueScoreSum += catalogById.get(cid).baseScore;
    }
    assert.ok(queueScoreSum >= s2, `Level ${level.id} cargoQueue score ${queueScoreSum} should reach at least 2-star ${s2}`);

    // Smoke-test grid + balance solver with level's boat spec
    const grid = new CargoGrid(level.boat.dimensions);
    const solver = new BalanceSolver(level.boat.dimensions, level.boat.stability);
    const firstCargo = catalogById.get(level.cargoQueue[0]);
    const placed = grid.place(firstCargo, { x: 1, y: 0, z: 2 }, 0);
    assert.equal(placed.ok, true, `First cargo of ${level.id} should place near hull center`);
    assert.notEqual(solver.evaluate(grid.getPlaced()).status, "capsized");
  }
});
