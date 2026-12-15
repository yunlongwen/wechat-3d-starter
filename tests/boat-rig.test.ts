import assert from "node:assert/strict";
import test from "node:test";
import type { BalanceState, GridDimensions } from "../client/src/core/types.ts";

const rigModule = await import("../client/src/scene/BoatRig.ts").catch(() => null);
const meshModule = await import("../client/src/scene/CargoMeshFactory.ts").catch(() => null);

const DIMS: GridDimensions = { width: 4, height: 2, length: 5 };

test("Day2 Slice 1: maps BalanceState ratios to clamped roll/pitch tilt angles and smooths toward target", () => {
  assert.ok(rigModule, "BoatRig module should exist");
  const rig = new rigModule.BoatRigMath(DIMS, 1.0);

  const balanced: BalanceState = {
    rollMoment: 0,
    pitchMoment: 0,
    rollRatio: 0,
    pitchRatio: 0,
    status: "safe",
    recoveryStepsUsed: 0,
  };
  assert.deepEqual(rig.computeTargetTilt(balanced), { rollDeg: 0, pitchDeg: 0 });

  // Positive rollMoment (right heavy) tilts starboard down (negative Z rotation in right-handed or signed rollDeg)
  const tilted: BalanceState = {
    rollMoment: 6,
    pitchMoment: -7.5,
    rollRatio: 0.5,
    pitchRatio: 0.5,
    status: "safe",
    recoveryStepsUsed: 0,
  };
  const target = rig.computeTargetTilt(tilted);
  assert.equal(target.rollDeg, 9);   // 0.5 * 18 deg
  assert.equal(target.pitchDeg, -6); // -0.5 * 12 deg

  // Capsized amplifies tilt dramatically
  const capsized: BalanceState = {
    rollMoment: 15,
    pitchMoment: 0,
    rollRatio: 1.25,
    pitchRatio: 0,
    status: "capsized",
    recoveryStepsUsed: 2,
  };
  assert.equal(rig.computeTargetTilt(capsized).rollDeg, 42);

  // Smooth interpolation step
  const next = rig.stepTilt({ rollDeg: 0, pitchDeg: 0 }, target, 0.5);
  assert.equal(next.rollDeg, 4.5);
  assert.equal(next.pitchDeg, -3);
});

test("Day2 Slice 2: converts discrete 3D grid cells to centered hull-local world coordinates", () => {
  assert.ok(rigModule);
  const rig = new rigModule.BoatRigMath(DIMS, 1.0, 0.5);

  // Center of 4x5 is (1.5, 2.0), so cell (0,0,0) -> x=-1.5, y=0.5+0.5=1.0, z=-2.0
  assert.deepEqual(rig.cellToLocalPos({ x: 0, y: 0, z: 0 }), { x: -1.5, y: 1.0, z: -2.0 });
  assert.deepEqual(rig.cellToLocalPos({ x: 3, y: 1, z: 4 }), { x: 1.5, y: 2.0, z: 2.0 });
});

test("Day2 Slice 3: resolves Daqin Low-Poly palette colors and tag accent for cargo definitions", () => {
  assert.ok(meshModule, "CargoMeshFactory module should exist");
  const specHeavy = meshModule.getCargoVisualSpec({
    id: "bronze_ding",
    name: "青铜小鼎",
    era: "warring_states_qin",
    voxels: [{ x: 0, y: 0, z: 0 }],
    weight: 7,
    baseScore: 360,
    tags: ["heavy", "relic"],
  });
  assert.ok(specHeavy.primaryHex.startsWith("#"));
  assert.equal(specHeavy.tagBadge, "重");

  const specMoisture = meshModule.getCargoVisualSpec({
    id: "bamboo_scrolls",
    name: "竹简法令",
    era: "warring_states_qin",
    voxels: [{ x: 0, y: 0, z: 0 }],
    weight: 1,
    baseScore: 140,
    tags: ["moisture_sensitive"],
  });
  assert.equal(specMoisture.tagBadge, "防潮");
});
