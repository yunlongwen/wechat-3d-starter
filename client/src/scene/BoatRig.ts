import type { BalanceState, GridDimensions, VoxelOffset } from "../core/types";

export interface TiltAngles {
  rollDeg: number;
  pitchDeg: number;
}

export interface LocalVec3 {
  x: number;
  y: number;
  z: number;
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function round4(n: number): number {
  return Math.round(n * 10000) / 10000;
}

export class BoatRigMath {
  readonly dimensions: GridDimensions;
  readonly cellSize: number;
  readonly deckBaseY: number;
  readonly maxSafeRollDeg = 18;
  readonly maxSafePitchDeg = 12;
  readonly capsizeRollDeg = 42;
  readonly capsizePitchDeg = 28;

  constructor(dimensions: GridDimensions, cellSize = 1.0, deckBaseY = 0.5) {
    this.dimensions = { ...dimensions };
    this.cellSize = cellSize;
    this.deckBaseY = deckBaseY;
  }

  computeTargetTilt(balance: BalanceState): TiltAngles {
    const rollSign = balance.rollMoment === 0 ? 0 : balance.rollMoment > 0 ? 1 : -1;
    const pitchSign = balance.pitchMoment === 0 ? 0 : balance.pitchMoment > 0 ? 1 : -1;

    if (balance.status === "capsized") {
      return {
        rollDeg: rollSign * this.capsizeRollDeg,
        pitchDeg: pitchSign * this.capsizePitchDeg,
      };
    }

    const rollMag = clamp(balance.rollRatio, 0, 1.35) * this.maxSafeRollDeg;
    const pitchMag = clamp(balance.pitchRatio, 0, 1.35) * this.maxSafePitchDeg;
    return {
      rollDeg: round4(rollSign * rollMag),
      pitchDeg: round4(pitchSign * pitchMag),
    };
  }

  stepTilt(current: TiltAngles, target: TiltAngles, alpha: number): TiltAngles {
    const t = clamp(alpha, 0, 1);
    return {
      rollDeg: round4(current.rollDeg + (target.rollDeg - current.rollDeg) * t),
      pitchDeg: round4(current.pitchDeg + (target.pitchDeg - current.pitchDeg) * t),
    };
  }

  cellToLocalPos(cell: VoxelOffset): LocalVec3 {
    const cx = (this.dimensions.width - 1) / 2;
    const cz = (this.dimensions.length - 1) / 2;
    return {
      x: round4((cell.x - cx) * this.cellSize),
      y: round4(this.deckBaseY + (cell.y + 0.5) * this.cellSize),
      z: round4((cell.z - cz) * this.cellSize),
    };
  }
}
