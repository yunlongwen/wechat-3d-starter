import assert from "node:assert/strict";
import test from "node:test";
import type { CargoDefinition } from "../client/src/core/types.ts";

const gridModule = await import("../client/src/core/CargoGrid.ts").catch(() => null);

const GRAIN_BAG: CargoDefinition = {
  id: "grain_bag",
  name: "粟米粮袋",
  era: "qin_ch1",
  voxels: [{ x: 0, y: 0, z: 0 }],
  weight: 2,
  baseScore: 100,
  tags: [],
  synergyGroup: "grain",
};

const WOOD_CRATE: CargoDefinition = {
  id: "wood_crate",
  name: "原木长箱",
  era: "qin_ch1",
  voxels: [
    { x: 0, y: 0, z: 0 },
    { x: 1, y: 0, z: 0 },
  ],
  weight: 3,
  baseScore: 150,
  tags: [],
};

const L_CHARIOT_FRAME: CargoDefinition = {
  id: "chariot_frame",
  name: "战车L型车架",
  era: "qin_ch1",
  voxels: [
    { x: 0, y: 0, z: 0 },
    { x: 1, y: 0, z: 0 },
    { x: 0, y: 0, z: 1 },
  ],
  weight: 4,
  baseScore: 260,
  tags: ["relic"],
};

test("Slice 1: places cargo within bounds and rejects out-of-bounds or overlapping placements", () => {
  assert.ok(gridModule, "CargoGrid module should exist");
  const grid = new gridModule.CargoGrid({ width: 4, height: 2, length: 5 });

  const first = grid.place(WOOD_CRATE, { x: 0, y: 0, z: 0 }, 0);
  assert.equal(first.ok, true);
  assert.equal(grid.getPlaced().length, 1);

  const overlap = grid.place(GRAIN_BAG, { x: 1, y: 0, z: 0 }, 0);
  assert.equal(overlap.ok, false);
  assert.equal(overlap.reason, "overlap");

  const oob = grid.place(WOOD_CRATE, { x: 3, y: 0, z: 0 }, 0);
  assert.equal(oob.ok, false);
  assert.equal(oob.reason, "out_of_bounds");
});

test("Slice 2: rotates asymmetric L-shaped cargo around Y-axis with normalized origin", () => {
  assert.ok(gridModule);
  const grid = new gridModule.CargoGrid({ width: 4, height: 2, length: 5 });

  const res = grid.place(L_CHARIOT_FRAME, { x: 1, y: 0, z: 1 }, 90);
  assert.equal(res.ok, true);
  assert.ok(res.placed);
  const sorted = res.placed.occupiedCells
    .map((c) => `${c.x},${c.y},${c.z}`)
    .sort();
  assert.deepEqual(sorted, ["1,0,1", "2,0,1", "2,0,2"]);
});

test("Slice 3: requires full bottom support for upper layers and frees cells on remove", () => {
  assert.ok(gridModule);
  const grid = new gridModule.CargoGrid({ width: 4, height: 2, length: 5 });

  // Floating on y=1 with nothing underneath must fail
  const floating = grid.place(WOOD_CRATE, { x: 0, y: 1, z: 0 }, 0);
  assert.equal(floating.ok, false);
  assert.equal(floating.reason, "unsupported");

  // Partially supported (only 1 of 2 bottom cells supported) must fail
  const base1 = grid.place(GRAIN_BAG, { x: 0, y: 0, z: 0 }, 0);
  assert.equal(base1.ok, true);
  const partial = grid.place(WOOD_CRATE, { x: 0, y: 1, z: 0 }, 0);
  assert.equal(partial.ok, false);
  assert.equal(partial.reason, "unsupported");

  // Fully supported on y=1 succeeds
  const base2 = grid.place(GRAIN_BAG, { x: 1, y: 0, z: 0 }, 0);
  assert.equal(base2.ok, true);
  const stacked = grid.place(WOOD_CRATE, { x: 0, y: 1, z: 0 }, 0);
  assert.equal(stacked.ok, true);
  assert.ok(stacked.placed);

  // Removing top cargo frees those cells
  assert.equal(grid.remove(stacked.placed.instanceId), true);
  assert.equal(grid.getPlaced().length, 2);
  const rePlaced = grid.place(GRAIN_BAG, { x: 0, y: 1, z: 0 }, 0);
  assert.equal(rePlaced.ok, true);
});

const SALT_JAR: CargoDefinition = {
  id: "salt_jar",
  name: "巴蜀盐罐",
  era: "qin_ch1",
  voxels: [{ x: 0, y: 0, z: 0 }],
  weight: 1,
  baseScore: 120,
  tags: ["fragile"],
  synergyGroup: "salt",
};

const BRONZE_FANGSHENG: CargoDefinition = {
  id: "bronze_fangsheng",
  name: "商鞅方升箱",
  era: "qin_ch1",
  voxels: [{ x: 0, y: 0, z: 0 }],
  weight: 5,
  baseScore: 200,
  tags: ["heavy"],
  synergyGroup: "measure",
};

const BAMBOO_SCROLLS: CargoDefinition = {
  id: "bamboo_scrolls",
  name: "竹简法令",
  era: "qin_ch1",
  voxels: [{ x: 0, y: 0, z: 0 }],
  weight: 1,
  baseScore: 100,
  tags: ["moisture_sensitive"],
  synergyGroup: "law",
};

test("Slice 4: blocks heavy cargo on fragile cargo and penalizes moisture-sensitive cargo on bottom layer", () => {
  assert.ok(gridModule);
  const grid = new gridModule.CargoGrid({ width: 4, height: 2, length: 5 });

  assert.equal(grid.place(SALT_JAR, { x: 0, y: 0, z: 0 }, 0).ok, true);

  // Heavy cargo on top of fragile cargo must be rejected
  const crush = grid.place(BRONZE_FANGSHENG, { x: 0, y: 1, z: 0 }, 0);
  assert.equal(crush.ok, false);
  assert.equal(crush.reason, "crushes_fragile");

  // Non-heavy cargo on top of fragile is allowed
  const safeStack = grid.place(BAMBOO_SCROLLS, { x: 0, y: 1, z: 0 }, 0);
  assert.equal(safeStack.ok, true);

  // Moisture-sensitive cargo on y=0 incurs 30% penalty (30 pts on base 100); on y=1 incurs 0
  assert.equal(grid.place(BAMBOO_SCROLLS, { x: 2, y: 0, z: 0 }, 0).ok, true);
  const score = grid.evaluateScore([]);
  assert.equal(score.baseTotal, 320); // 120 + 100 + 100
  assert.equal(score.moisturePenalty, 30);
  assert.equal(score.finalScore, 290);
});

test("Slice 5: awards synergy bonus when matching cargo groups touch on a 3D face and ignores non-adjacent pairs", () => {
  assert.ok(gridModule);
  const grid = new gridModule.CargoGrid({ width: 4, height: 2, length: 5 });

  const rules = [
    { id: "march_supply", name: "行军补给", groups: ["grain", "salt"] as [string, string], bonusRate: 0.2 },
  ];

  // Adjacent on X-axis: grain (100) + salt (120) -> 20% of 220 = 44
  assert.equal(grid.place(GRAIN_BAG, { x: 0, y: 0, z: 0 }, 0).ok, true);
  assert.equal(grid.place(SALT_JAR, { x: 1, y: 0, z: 0 }, 0).ok, true);
  // Diagonal only (not face-adjacent): should NOT trigger another synergy
  assert.equal(grid.place(SALT_JAR, { x: 3, y: 0, z: 2 }, 0).ok, true);

  const score = grid.evaluateScore(rules);
  assert.equal(score.baseTotal, 340);
  assert.equal(score.synergyBonus, 44);
  assert.deepEqual(score.triggeredSynergies, ["行军补给"]);
  assert.equal(score.finalScore, 384);
});
