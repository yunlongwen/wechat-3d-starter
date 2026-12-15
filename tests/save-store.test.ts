import assert from "node:assert/strict";
import test from "node:test";

const storeModule = await import("../client/src/core/SaveStore.ts").catch(() => null);

function createMemoryStorage() {
  const map = new Map<string, string>();
  return {
    getItem(k: string) { return map.get(k) ?? null; },
    setItem(k: string, v: string) { map.set(k, v); },
  };
}

test("Day6 Slice 1: persists merit, coins, best level stars, and unlocked Daqin relics across reloads", () => {
  assert.ok(storeModule, "SaveStore module should exist");
  const storage = createMemoryStorage();
  const store1 = new storeModule.SaveStore(storage);

  store1.recordResult(
    {
      levelId: "ch01_lv01",
      outcome: "departed",
      stars: 2,
      score: { baseTotal: 720, moisturePenalty: 0, synergyBonus: 0, triggeredSynergies: [], finalScore: 720 },
      earnedMerit: 720,
      earnedCoins: 720,
      doubledByAd: false,
    },
    ["bronze_ding"]
  );

  // Lower star replay must keep highest star count (2), but still adds merit/coins
  store1.recordResult(
    {
      levelId: "ch01_lv01",
      outcome: "departed",
      stars: 1,
      score: { baseTotal: 450, moisturePenalty: 0, synergyBonus: 0, triggeredSynergies: [], finalScore: 450 },
      earnedMerit: 450,
      earnedCoins: 450,
      doubledByAd: false,
    },
    ["bronze_ding", "chariot_frame_l"]
  );

  // Reload from same storage
  const store2 = new storeModule.SaveStore(storage);
  const data = store2.getData();
  assert.equal(data.merit, 1170);
  assert.equal(data.coins, 1170);
  assert.equal(data.levelStars["ch01_lv01"], 2);
  assert.deepEqual(data.unlockedRelics.sort(), ["bronze_ding", "chariot_frame_l"]);
});

test("Day6 Slice 2: upgrades deduct coins and immediately improve next-session stability, dock, and merit modifiers", () => {
  assert.ok(storeModule);
  const storage = createMemoryStorage();
  const store = new storeModule.SaveStore(storage);

  // Cannot buy without enough coins
  assert.equal(store.purchaseUpgrade("stability"), false);

  // Grant coins via session result
  store.recordResult({
    levelId: "ch01_lv01",
    outcome: "departed",
    stars: 3,
    score: { baseTotal: 1500, moisturePenalty: 0, synergyBonus: 0, triggeredSynergies: [], finalScore: 1500 },
    earnedMerit: 1500,
    earnedCoins: 1500,
    doubledByAd: false,
  });

  assert.equal(store.purchaseUpgrade("stability"), true);
  assert.equal(store.purchaseUpgrade("dock"), true);
  assert.equal(store.purchaseUpgrade("merit"), true);

  const mods = store.getEffectiveModifiers();
  assert.equal(mods.stabilityMultiplier, 1.15);
  assert.equal(mods.extraDockSlots, 1);
  assert.equal(mods.meritMultiplier, 1.1);
});

test("V3 Slice 1: unlocked Daqin relics grant +2% permanent merit bonus each and match relicLore catalog", async () => {
  assert.ok(storeModule);
  const loreMod = await import("../client/src/data/relicLore.ts").catch(() => null);
  assert.ok(loreMod, "relicLore module should exist");
  assert.equal(loreMod.DAQIN_RELIC_LORE.length, 8);
  for (const entry of loreMod.DAQIN_RELIC_LORE) {
    assert.ok(entry.id && entry.name && entry.eraTag && entry.lore.length >= 10);
  }

  const storage = createMemoryStorage();
  const store = new storeModule.SaveStore(storage);
  store.recordResult(
    {
      levelId: "ch01_lv01",
      outcome: "departed",
      stars: 2,
      score: { baseTotal: 700, moisturePenalty: 0, synergyBonus: 0, triggeredSynergies: [], finalScore: 700 },
      earnedMerit: 700,
      earnedCoins: 700,
      doubledByAd: false,
    },
    ["grain_bag", "bronze_ding", "shangyang_fangsheng"]
  );
  // 3 unlocked entries -> +6% permanent merit bonus
  assert.equal(store.getEffectiveModifiers().meritMultiplier, 1.06);
});
