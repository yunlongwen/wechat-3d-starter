import type {
  BalanceState,
  BalanceStatus,
  BoatStabilitySpec,
  GridDimensions,
  PlacedCargo,
} from "./types";

function round4(n: number): number {
  return Math.round(n * 10000) / 10000;
}

export class BalanceSolver {
  private readonly centerX: number;
  private readonly centerZ: number;
  private readonly rollThreshold: number;
  private readonly pitchThreshold: number;
  private readonly warningRatio: number;
  private readonly heightFactorPerLayer: number;
  private recoveryStepsUsed = 0;

  constructor(dimensions: GridDimensions, spec: BoatStabilitySpec) {
    this.centerX = (dimensions.width - 1) / 2;
    this.centerZ = (dimensions.length - 1) / 2;
    this.rollThreshold = spec.rollThreshold;
    this.pitchThreshold = spec.pitchThreshold;
    this.warningRatio = spec.warningRatio ?? 0.7;
    this.heightFactorPerLayer = spec.heightFactorPerLayer ?? 0.25;
  }

  evaluate(placed: PlacedCargo[]): BalanceState {
    let rollMoment = 0;
    let pitchMoment = 0;

    for (const item of placed) {
      const cells = item.occupiedCells;
      if (cells.length === 0) continue;
      let sumX = 0;
      let sumY = 0;
      let sumZ = 0;
      for (const c of cells) {
        sumX += c.x;
        sumY += c.y;
        sumZ += c.z;
      }
      const avgX = sumX / cells.length;
      const avgY = sumY / cells.length;
      const avgZ = sumZ / cells.length;
      const heightFactor = 1 + this.heightFactorPerLayer * avgY;

      rollMoment += item.definition.weight * (avgX - this.centerX) * heightFactor;
      pitchMoment += item.definition.weight * (avgZ - this.centerZ) * heightFactor;
    }

    rollMoment = round4(rollMoment);
    pitchMoment = round4(pitchMoment);
    const rollRatio = round4(Math.abs(rollMoment) / this.rollThreshold);
    const pitchRatio = round4(Math.abs(pitchMoment) / this.pitchThreshold);
    const maxRatio = Math.max(rollRatio, pitchRatio);

    let status: BalanceStatus = "safe";
    if (maxRatio > 1) {
      status = "critical";
    } else if (maxRatio >= this.warningRatio) {
      status = "warning";
    }

    return {
      rollMoment,
      pitchMoment,
      rollRatio,
      pitchRatio,
      status,
      recoveryStepsUsed: this.recoveryStepsUsed,
    };
  }

  step(placed: PlacedCargo[]): BalanceState {
    const base = this.evaluate(placed);
    if (base.status === "critical") {
      this.recoveryStepsUsed += 1;
      const finalStatus: BalanceStatus =
        this.recoveryStepsUsed > 1 ? "capsized" : "critical";
      return {
        ...base,
        status: finalStatus,
        recoveryStepsUsed: this.recoveryStepsUsed,
      };
    }
    this.recoveryStepsUsed = 0;
    return {
      ...base,
      recoveryStepsUsed: 0,
    };
  }

  resetRecovery(): void {
    this.recoveryStepsUsed = 0;
  }
}
