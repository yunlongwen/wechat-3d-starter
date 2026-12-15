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
  yawDeg = 0;
  activeLayer: number | null = null;

  constructor(totalLayers: number) {
    this.totalLayers = Math.max(1, totalLayers);
  }

  dragYaw(deltaDeg: number): number {
    this.yawDeg = Math.max(-this.maxYawDeg, Math.min(this.maxYawDeg, this.yawDeg + deltaDeg));
    return this.yawDeg;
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
