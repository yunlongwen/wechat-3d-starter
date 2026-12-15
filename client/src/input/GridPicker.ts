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
