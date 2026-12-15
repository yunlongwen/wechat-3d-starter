import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { CargoGrid } from "../client/src/core/CargoGrid.ts";
import { BalanceSolver } from "../client/src/core/BalanceSolver.ts";

const sessionModule = await import("../client/src/core/SessionManager.ts").catch(() => null);
const ch1 = JSON.parse(fs.readFileSync(path.resolve("client/src/data/chapter1.json"), "utf-8"));
const catalog = new Map(ch1.cargoCatalog.map((c: any) => [c.id, c]));

function createLevelSession(levelIndex: number, extraDockCapacity = 0) {
  assert.ok(sessionModule, "SessionManager module should exist");
  const level = ch1.levels[levelIndex];
  const grid = new CargoGrid(level.boat.dimensions);
  const solver = new BalanceSolver(level.boat.dimensions, level.boat.stability);
  const queue = level.cargoQueue.map((id: string) => catalog.get(id));
  return new sessionModule.SessionManager(grid, solver, {
    levelId: level.id,
    starTargets: level.starTargets,
    synergyRules: ch1.synergyRules,
    cargoQueue: queue,
    baseDockCapacity: 1 + extraDockCapacity,
  });
}

test("Day4 Slice 1: deals 3-card hand + 1 preview, supports dock stash/unloading, undo, and early departure on 1-star", () => {
  const session = createLevelSession(0); // ch01_lv01 starTargets=[400, 700, 950]
  assert.equal(session.getState().hand.length, 3);
  assert.ok(session.getState().nextPreview);
  assert.equal(session.canDepart(), false);

  // Stash hand[0] to dock (cap=1), then second stash must fail until extra_dock ad is used
  assert.equal(session.stashToDock(0), true);
  assert.equal(session.getState().dock.length, 1);
  assert.equal(session.stashToDock(0), false);

  // Place enough cargo symmetrically to reach >= 400
  assert.equal(session.placeFromDock(0, { x: 1, y: 0, z: 2 }, 0).ok, true); // grain 100
  assert.equal(session.placeFromHand(0, { x: 2, y: 0, z: 2 }, 0).ok, true); // grain 100
  assert.equal(session.placeFromHand(0, { x: 0, y: 0, z: 1 }, 0).ok, true); // wood 180 -> 380
  assert.equal(session.canDepart(), false);
  assert.equal(session.placeFromHand(0, { x: 1, y: 0, z: 3 }, 0).ok, true); // grain 100 -> 480
  assert.equal(session.canDepart(), true);

  // Undo last drops back below 400
  assert.equal(session.undoLast(), true);
  assert.equal(session.canDepart(), false);

  // Re-place and depart with double reward ad hook
  assert.equal(session.placeFromHand(0, { x: 1, y: 0, z: 3 }, 0).ok, true);
  const result = session.depart(true);
  assert.equal(result.outcome, "departed");
  assert.equal(result.stars, 1);
  assert.equal(result.earnedMerit, 960); // 480 * 2
  assert.equal(result.earnedCoins, 960);
});

test("Day4 Slice 2: supports 3 voluntary AdHooks (extra_dock, rescue reorganize on capsize) and soft-fail fallback", () => {
  const session = createLevelSession(1); // ch01_lv02 with heavy fangsheng (weight 5)
  // Trigger extra_dock ad hook -> dock capacity increases from 1 to 2
  assert.equal(session.useExtraDockAd(), true);
  assert.equal(session.useExtraDockAd(), false); // once per session
  assert.equal(session.stashToDock(0), true);
  assert.equal(session.stashToDock(0), true);
  assert.equal(session.getState().dock.length, 2);

  // Place heavy fangsheng twice on far right edge x=3 to trigger critical -> capsized
  // Hand/dock has shangyang_fangsheng; find them
  const s = createLevelSession(1);
  // queue: [grain, fangsheng, grain, fangsheng, ...]
  // hand = [grain, fangsheng, grain]
  assert.equal(s.placeFromHand(1, { x: 3, y: 0, z: 0 }, 0).ok, true); // fangsheng right-front (roll=+7.5, pitch=-10)
  // Now hand has [grain, grain, fangsheng]
  assert.equal(s.placeFromHand(2, { x: 3, y: 0, z: 1 }, 0).ok, true); // roll=+15 > 12 -> critical (1st overload)
  assert.equal(s.getState().balance.status, "critical");
  assert.equal(s.placeFromHand(0, { x: 3, y: 0, z: 2 }, 0).ok, true); // still overloaded -> capsized
  assert.equal(s.getState().balance.status, "capsized");

  // Rescue via reorganize ad removes last 2 placed items and restores safe/non-capsized state
  assert.equal(s.useRescueReorganizeAd(), true);
  assert.equal(s.getState().placedCount, 1);
  assert.notEqual(s.getState().balance.status, "capsized");

  // Soft-fail abandon still yields 30% fallback merit
  const fallback = s.abandonWithFallback();
  assert.equal(fallback.outcome, "abandoned");
  assert.equal(fallback.stars, 0);
  assert.equal(fallback.earnedMerit, Math.round(220 * 0.3));
});
