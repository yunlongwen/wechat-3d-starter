import type {
  BalanceState,
  CargoDefinition,
  PlacedCargo,
  PlacementResult,
  RotationY,
  ScoreBreakdown,
  SynergyRule,
  VoxelOffset,
} from "./types";

export interface GridLike {
  getPlaced(): PlacedCargo[];
  place(definition: CargoDefinition, origin: VoxelOffset, rotation?: RotationY): PlacementResult;
  remove(instanceId: string): boolean;
  evaluateScore(synergyRules?: SynergyRule[]): ScoreBreakdown;
}

export interface BalanceSolverLike {
  evaluate(placed: PlacedCargo[]): BalanceState;
  step(placed: PlacedCargo[]): BalanceState;
  resetRecovery(): void;
}

export interface SessionConfig {
  levelId: string;
  starTargets: [number, number, number];
  synergyRules: SynergyRule[];
  cargoQueue: CargoDefinition[];
  baseDockCapacity?: number;
  meritMultiplier?: number;
}

export interface SessionSnapshot {
  levelId: string;
  hand: CargoDefinition[];
  nextPreview: CargoDefinition | null;
  dock: CargoDefinition[];
  dockCapacity: number;
  placedCount: number;
  score: ScoreBreakdown;
  balance: BalanceState;
  canDepart: boolean;
  extraDockAdUsed: boolean;
  reorganizeAdsUsed: number;
}

export interface SessionResult {
  levelId: string;
  outcome: "departed" | "abandoned";
  stars: 0 | 1 | 2 | 3;
  score: ScoreBreakdown;
  earnedMerit: number;
  earnedCoins: number;
  doubledByAd: boolean;
}

interface PlacementHistoryEntry {
  instanceId: string;
  definition: CargoDefinition;
  source: "hand" | "dock";
}

export class SessionManager {
  private readonly grid: GridLike;
  private readonly solver: BalanceSolverLike;
  private readonly config: SessionConfig;
  private readonly remainingQueue: CargoDefinition[];
  private readonly hand: CargoDefinition[] = [];
  private readonly dock: CargoDefinition[] = [];
  private readonly history: PlacementHistoryEntry[] = [];
  private dockCapacity: number;
  private readonly meritMultiplier: number;
  private balanceState: BalanceState;
  private extraDockAdUsed = false;
  private reorganizeAdsUsed = 0;

  constructor(grid: GridLike, solver: BalanceSolverLike, config: SessionConfig) {
    this.grid = grid;
    this.solver = solver;
    this.config = config;
    this.remainingQueue = config.cargoQueue.slice();
    this.dockCapacity = config.baseDockCapacity ?? 1;
    this.meritMultiplier = config.meritMultiplier ?? 1;
    this.refillHand();
    this.balanceState = this.solver.evaluate(this.grid.getPlaced());
  }

  private refillHand(): void {
    while (this.hand.length < 3 && this.remainingQueue.length > 0) {
      const next = this.remainingQueue.shift();
      if (next) this.hand.push(next);
    }
  }

  getState(): SessionSnapshot {
    const score = this.grid.evaluateScore(this.config.synergyRules);
    return {
      levelId: this.config.levelId,
      hand: this.hand.slice(),
      nextPreview: this.remainingQueue.length > 0 ? this.remainingQueue[0] : null,
      dock: this.dock.slice(),
      dockCapacity: this.dockCapacity,
      placedCount: this.grid.getPlaced().length,
      score,
      balance: { ...this.balanceState },
      canDepart: this.canDepart(),
      extraDockAdUsed: this.extraDockAdUsed,
      reorganizeAdsUsed: this.reorganizeAdsUsed,
    };
  }

  canDepart(): boolean {
    if (this.balanceState.status === "capsized") return false;
    const score = this.grid.evaluateScore(this.config.synergyRules);
    return score.finalScore >= this.config.starTargets[0];
  }

  stashToDock(handIndex: number): boolean {
    if (handIndex < 0 || handIndex >= this.hand.length) return false;
    if (this.dock.length >= this.dockCapacity) return false;
    const [item] = this.hand.splice(handIndex, 1);
    this.dock.push(item);
    this.refillHand();
    return true;
  }

  placeFromHand(handIndex: number, origin: VoxelOffset, rotation: RotationY = 0): PlacementResult {
    if (handIndex < 0 || handIndex >= this.hand.length) {
      return { ok: false, reason: "out_of_bounds" };
    }
    const def = this.hand[handIndex];
    const res = this.grid.place(def, origin, rotation);
    if (!res.ok || !res.placed) return res;
    this.hand.splice(handIndex, 1);
    this.history.push({ instanceId: res.placed.instanceId, definition: def, source: "hand" });
    this.refillHand();
    this.balanceState = this.solver.step(this.grid.getPlaced());
    return res;
  }

  placeFromDock(dockIndex: number, origin: VoxelOffset, rotation: RotationY = 0): PlacementResult {
    if (dockIndex < 0 || dockIndex >= this.dock.length) {
      return { ok: false, reason: "out_of_bounds" };
    }
    const def = this.dock[dockIndex];
    const res = this.grid.place(def, origin, rotation);
    if (!res.ok || !res.placed) return res;
    this.dock.splice(dockIndex, 1);
    this.history.push({ instanceId: res.placed.instanceId, definition: def, source: "dock" });
    this.balanceState = this.solver.step(this.grid.getPlaced());
    return res;
  }

  undoLast(): boolean {
    const entry = this.history.pop();
    if (!entry) return false;
    if (!this.grid.remove(entry.instanceId)) return false;
    if (entry.source === "dock" && this.dock.length < this.dockCapacity) {
      this.dock.unshift(entry.definition);
    } else {
      // Return to front of hand; push overflow back to front of queue
      this.hand.unshift(entry.definition);
      if (this.hand.length > 3) {
        const overflow = this.hand.pop();
        if (overflow) this.remainingQueue.unshift(overflow);
      }
    }
    this.solver.resetRecovery();
    this.balanceState = this.solver.evaluate(this.grid.getPlaced());
    return true;
  }

  useExtraDockAd(): boolean {
    if (this.extraDockAdUsed) return false;
    this.extraDockAdUsed = true;
    this.dockCapacity += 1;
    return true;
  }

  useRescueReorganizeAd(): boolean {
    if (this.reorganizeAdsUsed >= 2) return false;
    this.reorganizeAdsUsed += 1;
    for (let i = 0; i < 2; i++) {
      if (!this.undoLast()) break;
    }
    this.solver.resetRecovery();
    this.balanceState = this.solver.evaluate(this.grid.getPlaced());
    return true;
  }

  depart(useDoubleAd = false): SessionResult {
    const score = this.grid.evaluateScore(this.config.synergyRules);
    const [s1, s2, s3] = this.config.starTargets;
    let stars: 0 | 1 | 2 | 3 = 0;
    if (score.finalScore >= s3) stars = 3;
    else if (score.finalScore >= s2) stars = 2;
    else if (score.finalScore >= s1) stars = 1;

    const baseReward = Math.round(score.finalScore * this.meritMultiplier);
    const mult = useDoubleAd ? 2 : 1;
    return {
      levelId: this.config.levelId,
      outcome: "departed",
      stars,
      score,
      earnedMerit: baseReward * mult,
      earnedCoins: baseReward * mult,
      doubledByAd: useDoubleAd,
    };
  }

  abandonWithFallback(): SessionResult {
    const score = this.grid.evaluateScore(this.config.synergyRules);
    const fallback = Math.round(score.finalScore * 0.3 * this.meritMultiplier);
    return {
      levelId: this.config.levelId,
      outcome: "abandoned",
      stars: 0,
      score,
      earnedMerit: fallback,
      earnedCoins: fallback,
      doubledByAd: false,
    };
  }
}
