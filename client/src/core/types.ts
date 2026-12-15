export type RotationY = 0 | 90 | 180 | 270;

export type CargoTag = "heavy" | "fragile" | "moisture_sensitive" | "relic";

export interface VoxelOffset {
  x: number;
  y: number;
  z: number;
}

export interface GridDimensions {
  width: number;  // X axis (left <-> right, roll)
  height: number; // Y axis (bottom -> top, layer)
  length: number; // Z axis (bow <-> stern, pitch)
}

export interface CargoDefinition {
  id: string;
  name: string;
  era: string;
  voxels: VoxelOffset[];
  weight: number;
  baseScore: number;
  tags: CargoTag[];
  synergyGroup?: string;
}

export interface SynergyRule {
  id: string;
  name: string;
  groups: [string, string];
  bonusRate: number; // e.g. 0.2 means +20% on participating pair's baseScore sum
}

export interface PlacedCargo {
  instanceId: string;
  definition: CargoDefinition;
  origin: VoxelOffset;
  rotation: RotationY;
  occupiedCells: VoxelOffset[];
}

export type PlacementRejectReason =
  | "out_of_bounds"
  | "overlap"
  | "unsupported"
  | "crushes_fragile";

export interface PlacementResult {
  ok: boolean;
  reason?: PlacementRejectReason;
  placed?: PlacedCargo;
}

export interface ScoreBreakdown {
  baseTotal: number;
  moisturePenalty: number;
  synergyBonus: number;
  triggeredSynergies: string[];
  finalScore: number;
}

export type BalanceStatus = "safe" | "warning" | "critical" | "capsized";

export interface BoatStabilitySpec {
  rollThreshold: number;
  pitchThreshold: number;
  warningRatio?: number; // default 0.7
  heightFactorPerLayer?: number; // default 0.25
}

export interface BalanceState {
  rollMoment: number;
  pitchMoment: number;
  rollRatio: number;
  pitchRatio: number;
  status: BalanceStatus;
  recoveryStepsUsed: number;
}
