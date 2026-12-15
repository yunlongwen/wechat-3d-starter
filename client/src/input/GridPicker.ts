import type {
  CargoDefinition,
  GridDimensions,
  PlacementResult,
  RotationY,
  VoxelOffset,
} from "../core/types";

export interface PlaceableGridView {
  readonly dimensions: GridDimensions;
  canPlace(definition: CargoDefinition, origin: VoxelOffset, rotation?: RotationY): PlacementResult;
}

export interface GridHitResolution {
  origin: VoxelOffset;
  check: PlacementResult;
}

export function resolveGridHit(
  grid: PlaceableGridView,
  definition: CargoDefinition,
  rotation: RotationY,
  localXZ: { x: number; z: number },
  cellSize: number,
  activeLayer: number | null = null
): GridHitResolution | null {
  const cx = (grid.dimensions.width - 1) / 2;
  const cz = (grid.dimensions.length - 1) / 2;
  const gx = Math.round(localXZ.x / cellSize + cx);
  const gz = Math.round(localXZ.z / cellSize + cz);

  if (gx < 0 || gx >= grid.dimensions.width || gz < 0 || gz >= grid.dimensions.length) {
    return null;
  }

  if (activeLayer !== null) {
    const origin = { x: gx, y: activeLayer, z: gz };
    return { origin, check: grid.canPlace(definition, origin, rotation) };
  }

  let fallback: GridHitResolution | null = null;
  for (let y = 0; y < grid.dimensions.height; y++) {
    const origin = { x: gx, y, z: gz };
    const check = grid.canPlace(definition, origin, rotation);
    if (check.ok) {
      return { origin, check };
    }
    // Prefer specific rule failures (crushes_fragile / out_of_bounds) over generic overlap
    if (!fallback || check.reason === "crushes_fragile" || check.reason === "out_of_bounds") {
      fallback = { origin, check };
    }
  }
  return fallback;
}

export function findValidOrigins(
  grid: PlaceableGridView,
  definition: CargoDefinition,
  rotation: RotationY = 0,
  activeLayer: number | null = null
): VoxelOffset[] {
  const valid: VoxelOffset[] = [];
  const yStart = activeLayer === null ? 0 : activeLayer;
  const yEnd = activeLayer === null ? grid.dimensions.height - 1 : activeLayer;

  for (let y = yStart; y <= yEnd; y++) {
    if (y < 0 || y >= grid.dimensions.height) continue;
    for (let z = 0; z < grid.dimensions.length; z++) {
      for (let x = 0; x < grid.dimensions.width; x++) {
        const origin = { x, y, z };
        if (grid.canPlace(definition, origin, rotation).ok) {
          valid.push(origin);
        }
      }
    }
  }
  return valid;
}

export class ViewportController {
  readonly totalLayers: number;
  readonly maxYawDeg = 35;
  readonly minPitchDeg = 22;
  readonly maxPitchDeg = 68;
  readonly minDistance = 5.8;
  readonly maxDistance = 15.5;
  yawDeg = 0;
  pitchDeg = 42;
  distance = 10.4;
  activeLayer: number | null = null;

  constructor(totalLayers: number) {
    this.totalLayers = Math.max(1, totalLayers);
  }

  dragYaw(deltaDeg: number): number {
    this.yawDeg = Math.max(-this.maxYawDeg, Math.min(this.maxYawDeg, this.yawDeg + deltaDeg));
    return this.yawDeg;
  }

  orbitFree(deltaYawDeg: number, deltaPitchDeg: number): { yawDeg: number; pitchDeg: number } {
    this.yawDeg = ((this.yawDeg + deltaYawDeg + 540) % 360) - 180;
    this.dragPitch(deltaPitchDeg);
    return { yawDeg: this.yawDeg, pitchDeg: this.pitchDeg };
  }

  dragPitch(deltaDeg: number): number {
    this.pitchDeg = Math.max(this.minPitchDeg, Math.min(this.maxPitchDeg, this.pitchDeg + deltaDeg));
    return this.pitchDeg;
  }

  zoomByFactor(scaleRatio: number): number {
    if (!Number.isFinite(scaleRatio) || scaleRatio <= 0) return this.distance;
    const next = this.distance / scaleRatio;
    this.distance = Math.max(this.minDistance, Math.min(this.maxDistance, Math.round(next * 100) / 100));
    return this.distance;
  }

  zoomStep(delta: number): number {
    this.distance = Math.max(this.minDistance, Math.min(this.maxDistance, Math.round((this.distance + delta) * 100) / 100));
    return this.distance;
  }

  cycleLayer(): number | null {
    if (this.activeLayer === null) {
      this.activeLayer = 0;
    } else if (this.activeLayer + 1 < this.totalLayers) {
      this.activeLayer += 1;
    } else {
      this.activeLayer = null;
    }
    return this.activeLayer;
  }

  getLayerOpacity(layerY: number): number {
    if (this.activeLayer === null) return 1;
    return layerY > this.activeLayer ? 0.18 : 1;
  }
}
