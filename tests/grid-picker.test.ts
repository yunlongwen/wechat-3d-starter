import assert from "node:assert/strict";
import test from "node:test";
import { CargoGrid } from "../client/src/core/CargoGrid.ts";
import type { CargoDefinition } from "../client/src/core/types.ts";

const pickerModule = await import("../client/src/input/GridPicker.ts").catch(() => null);

const GRAIN: CargoDefinition = {
  id: "grain_bag",
  name: "粟米粮袋",
  era: "warring_states_qin",
  voxels: [{ x: 0, y: 0, z: 0 }],
  weight: 2,
  baseScore: 100,
  tags: [],
};

const SALT: CargoDefinition = {
  id: "salt_jar",
  name: "巴蜀盐罐",
  era: "warring_states_qin",
  voxels: [{ x: 0, y: 0, z: 0 }],
  weight: 1,
  baseScore: 130,
  tags: ["fragile"],
};

const FANGSHENG: CargoDefinition = {
  id: "shangyang_fangsheng",
  name: "商鞅方升箱",
  era: "warring_states_qin",
  voxels: [{ x: 0, y: 0, z: 0 }],
  weight: 5,
  baseScore: 220,
  tags: ["heavy"],
};

test("Day3 Slice 1: enumerates all valid placements respecting support and heavy-on-fragile rules", () => {
  assert.ok(pickerModule, "GridPicker module should exist");
  const grid = new CargoGrid({ width: 2, height: 2, length: 2 });
  // Fill (0,0,0) with grain and (1,0,0) with fragile salt
  assert.equal(grid.place(GRAIN, { x: 0, y: 0, z: 0 }, 0).ok, true);
  assert.equal(grid.place(SALT, { x: 1, y: 0, z: 0 }, 0).ok, true);

  // Heavy cargo can go to empty bottom cells (0,0,1),(1,0,1) and on top of grain (0,1,0),
  // but NOT on top of fragile salt (1,1,0) and NOT floating at (0,1,1),(1,1,1)
  const slots = pickerModule.findValidOrigins(grid, FANGSHENG, 0);
  const keys = slots.map((c: any) => `${c.x},${c.y},${c.z}`).sort();
  assert.deepEqual(keys, ["0,0,1", "0,1,0", "1,0,1"]);

  // Filtering to activeLayer = 0 returns only y=0 valid origins
  const layer0 = pickerModule.findValidOrigins(grid, FANGSHENG, 0, 0);
  assert.deepEqual(
    layer0.map((c: any) => `${c.x},${c.y},${c.z}`).sort(),
    ["0,0,1", "1,0,1"]
  );
});

test("Day3 Slice 2: clamps portrait camera yaw drag and cycles layer slice visibility", () => {
  assert.ok(pickerModule);
  const view = new pickerModule.ViewportController(3);
  assert.equal(view.yawDeg, 0);
  assert.equal(view.activeLayer, null);

  view.dragYaw(120);
  assert.equal(view.yawDeg, 35);
  view.dragYaw(-200);
  assert.equal(view.yawDeg, -35);

  assert.equal(view.cycleLayer(), 0);
  assert.equal(view.getLayerOpacity(0), 1);
  assert.equal(view.getLayerOpacity(1), 0.18);
  assert.equal(view.cycleLayer(), 1);
  assert.equal(view.cycleLayer(), 2);
  assert.equal(view.cycleLayer(), null);
  assert.equal(view.getLayerOpacity(2), 1);
});

test("Day7 P0 Slice: maps hull-local raycast XZ hit to lowest valid layer or returns exact reject reason", () => {
  assert.ok(pickerModule);
  const grid = new CargoGrid({ width: 4, height: 2, length: 5 });
  // Center is (1.5, 2.0) with cellSize = 1.0 -> cell (0,0,0) center is (-1.5, -2.0)
  assert.equal(grid.place(GRAIN, { x: 0, y: 0, z: 0 }, 0).ok, true);
  assert.equal(grid.place(SALT, { x: 1, y: 0, z: 0 }, 0).ok, true);

  // Clicking on (0, *, 0) where grain sits at y=0 auto-stacks heavy cargo to y=1
  const stacked = pickerModule.resolveGridHit(grid, FANGSHENG, 0, { x: -1.5, z: -2.0 }, 1.0, null);
  assert.ok(stacked);
  assert.deepEqual(stacked.origin, { x: 0, y: 1, z: 0 });
  assert.equal(stacked.check.ok, true);

  // Clicking on (1, *, 0) where fragile salt sits at y=0 returns crushes_fragile for red highlight
  const crushed = pickerModule.resolveGridHit(grid, FANGSHENG, 0, { x: -0.5, z: -2.0 }, 1.0, null);
  assert.ok(crushed);
  assert.equal(crushed.check.ok, false);
  assert.equal(crushed.check.reason, "crushes_fragile");

  // Clicking far outside hull returns null
  const miss = pickerModule.resolveGridHit(grid, FANGSHENG, 0, { x: 10, z: 10 }, 1.0, null);
  assert.equal(miss, null);
});

test("V4 Slice: supports pinch-to-zoom distance clamping and free 3D camera pitch/orbit", () => {
  assert.ok(pickerModule);
  const view = new pickerModule.ViewportController(3);
  const initialDist = view.distance;
  assert.ok(initialDist >= 6 && initialDist <= 15);

  // Pinch outward (ratio > 1) zooms in (reduces distance), clamped to minDistance
  view.zoomByFactor(3.0);
  assert.equal(view.distance, view.minDistance);

  // Pinch inward (ratio < 1) zooms out (increases distance), clamped to maxDistance
  view.zoomByFactor(0.1);
  assert.equal(view.distance, view.maxDistance);

  // Free orbit pitch is clamped between minPitchDeg and maxPitchDeg
  view.dragPitch(100);
  assert.equal(view.pitchDeg, view.maxPitchDeg);
  view.dragPitch(-200);
  assert.equal(view.pitchDeg, view.minPitchDeg);
});
