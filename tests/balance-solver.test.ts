import assert from "node:assert/strict";
import test from "node:test";
import type { GridDimensions, PlacedCargo } from "../client/src/core/types.ts";

const balanceModule = await import("../client/src/core/BalanceSolver.ts").catch(() => null);

const HULL: GridDimensions = { width: 4, height: 3, length: 5 };
// Hull center: cx = (4-1)/2 = 1.5, cz = (5-1)/2 = 2.0

function makePlaced(id: string, weight: number, cells: Array<{ x: number; y: number; z: number }>): PlacedCargo {
  return {
    instanceId: id,
    definition: {
      id,
      name: id,
      era: "qin_ch1",
      voxels: cells,
      weight,
      baseScore: 100,
      tags: [],
    },
    origin: cells[0],
    rotation: 0,
    occupiedCells: cells,
  };
}

test("Slice 6: computes exact roll/pitch moments with height amplification and returns zero when symmetric", () => {
  assert.ok(balanceModule, "BalanceSolver module should exist");
  const solver = new balanceModule.BalanceSolver(HULL, {
    rollThreshold: 12,
    pitchThreshold: 15,
  });

  // Symmetric pair on y=0: x=0 (-1.5) and x=3 (+1.5), z=2 (0)
  const symmetric = solver.evaluate([
    makePlaced("left", 4, [{ x: 0, y: 0, z: 2 }]),
    makePlaced("right", 4, [{ x: 3, y: 0, z: 2 }]),
  ]);
  assert.equal(symmetric.rollMoment, 0);
  assert.equal(symmetric.pitchMoment, 0);
  assert.equal(symmetric.status, "safe");

  // Single heavy block on y=2 (heightFactor = 1 + 0.25*2 = 1.5), x=3 (+1.5), z=4 (+2.0), weight=4
  // Expected: rollMoment = 4 * 1.5 * 1.5 = 9.0, pitchMoment = 4 * 2.0 * 1.5 = 12.0
  const elevated = solver.evaluate([
    makePlaced("high_starboard_stern", 4, [{ x: 3, y: 2, z: 4 }]),
  ]);
  assert.equal(elevated.rollMoment, 9);
  assert.equal(elevated.pitchMoment, 12);
  assert.equal(elevated.status, "warning"); // 12/15 = 0.8 >= 0.7
});

test("Slice 7: grants one recovery step on overload, recovers when counterbalanced, and capsizes if still overloaded", () => {
  assert.ok(balanceModule);
  const solver = new balanceModule.BalanceSolver(HULL, {
    rollThreshold: 6,
    pitchThreshold: 12,
  });

  // Step 1: overload roll (weight 5 at x=3 -> +7.5 > 6) -> enters critical with 1 recovery step
  const heavyRight = makePlaced("heavy_r", 5, [{ x: 3, y: 0, z: 2 }]);
  const s1 = solver.step([heavyRight]);
  assert.equal(s1.status, "critical");
  assert.equal(s1.recoveryStepsUsed, 1);

  // Step 2: counterbalance on left (weight 5 at x=0 -> net 0) -> recovers to safe
  const heavyLeft = makePlaced("heavy_l", 5, [{ x: 0, y: 0, z: 2 }]);
  const s2 = solver.step([heavyRight, heavyLeft]);
  assert.equal(s2.status, "safe");
  assert.equal(s2.recoveryStepsUsed, 0);

  // Overload again, then fail to counterbalance on the next step -> capsized
  const heavyRight2 = makePlaced("heavy_r2", 5, [{ x: 3, y: 0, z: 1 }]);
  const s3 = solver.step([heavyRight, heavyLeft, heavyRight2]);
  assert.equal(s3.status, "critical");

  const smallCenter = makePlaced("mid", 1, [{ x: 2, y: 0, z: 2 }]);
  const s4 = solver.step([heavyRight, heavyLeft, heavyRight2, smallCenter]);
  assert.equal(s4.status, "capsized");
});
