import type { SessionResult } from "./SessionManager";

export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

export type UpgradeKind = "stability" | "dock" | "merit";

export interface SaveData {
  merit: number;
  coins: number;
  levelStars: Record<string, number>;
  unlockedRelics: string[];
  upgrades: {
    stability: number;
    dock: number;
    merit: number;
  };
}

export interface EffectiveModifiers {
  stabilityMultiplier: number;
  extraDockSlots: number;
  meritMultiplier: number;
}

const STORAGE_KEY = "daqin_cargo_port_save_v1";

const UPGRADE_COSTS: Record<UpgradeKind, number[]> = {
  stability: [300, 600, 1000, 1600],
  dock: [450],
  merit: [350, 700, 1200, 1800],
};

function createDefaultSave(): SaveData {
  return {
    merit: 0,
    coins: 0,
    levelStars: {},
    unlockedRelics: [],
    upgrades: {
      stability: 0,
      dock: 0,
      merit: 0,
    },
  };
}

export function createPlatformStorage(): StorageLike {
  const g = globalThis as any;
  if (typeof g.wx !== "undefined" && typeof g.wx.getStorageSync === "function") {
    return {
      getItem(key: string): string | null {
        try {
          const val = g.wx.getStorageSync(key);
          return typeof val === "string" && val.length > 0 ? val : null;
        } catch {
          return null;
        }
      },
      setItem(key: string, value: string): void {
        try {
          g.wx.setStorageSync(key, value);
        } catch {
          // ignore storage quota errors
        }
      },
    };
  }
  if (typeof g.localStorage !== "undefined") {
    return g.localStorage as StorageLike;
  }
  const mem = new Map<string, string>();
  return {
    getItem: (k) => mem.get(k) ?? null,
    setItem: (k, v) => { mem.set(k, v); },
  };
}

export class SaveStore {
  private readonly storage: StorageLike;
  private data: SaveData;

  constructor(storage: StorageLike = createPlatformStorage()) {
    this.storage = storage;
    this.data = this.load();
  }

  private load(): SaveData {
    const raw = this.storage.getItem(STORAGE_KEY);
    if (!raw) return createDefaultSave();
    try {
      const parsed = JSON.parse(raw) as Partial<SaveData>;
      const def = createDefaultSave();
      return {
        merit: typeof parsed.merit === "number" ? parsed.merit : def.merit,
        coins: typeof parsed.coins === "number" ? parsed.coins : def.coins,
        levelStars: parsed.levelStars ? { ...parsed.levelStars } : {},
        unlockedRelics: Array.isArray(parsed.unlockedRelics) ? parsed.unlockedRelics.slice() : [],
        upgrades: {
          stability: parsed.upgrades?.stability ?? 0,
          dock: parsed.upgrades?.dock ?? 0,
          merit: parsed.upgrades?.merit ?? 0,
        },
      };
    } catch {
      return createDefaultSave();
    }
  }

  private persist(): void {
    this.storage.setItem(STORAGE_KEY, JSON.stringify(this.data));
  }

  getData(): SaveData {
    return {
      merit: this.data.merit,
      coins: this.data.coins,
      levelStars: { ...this.data.levelStars },
      unlockedRelics: this.data.unlockedRelics.slice(),
      upgrades: { ...this.data.upgrades },
    };
  }

  getUpgradeCost(kind: UpgradeKind): number | null {
    const lvl = this.data.upgrades[kind];
    const table = UPGRADE_COSTS[kind];
    return lvl < table.length ? table[lvl] : null;
  }

  purchaseUpgrade(kind: UpgradeKind): boolean {
    const cost = this.getUpgradeCost(kind);
    if (cost === null || this.data.coins < cost) return false;
    this.data.coins -= cost;
    this.data.upgrades[kind] += 1;
    this.persist();
    return true;
  }

  recordResult(result: SessionResult, relicIds: string[] = []): void {
    this.data.merit += result.earnedMerit;
    this.data.coins += result.earnedCoins;
    const prev = this.data.levelStars[result.levelId] ?? 0;
    if (result.stars > prev) {
      this.data.levelStars[result.levelId] = result.stars;
    }
    for (const rid of relicIds) {
      if (!this.data.unlockedRelics.includes(rid)) {
        this.data.unlockedRelics.push(rid);
      }
    }
    this.persist();
  }

  getEffectiveModifiers(): EffectiveModifiers {
    const relicBonus = this.data.unlockedRelics.length * 0.02;
    return {
      stabilityMultiplier: Math.round((1 + this.data.upgrades.stability * 0.15) * 100) / 100,
      extraDockSlots: this.data.upgrades.dock,
      meritMultiplier: Math.round((1 + this.data.upgrades.merit * 0.1 + relicBonus) * 100) / 100,
    };
  }
}
