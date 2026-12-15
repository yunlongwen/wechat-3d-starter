import type {
  CargoDefinition,
  GridDimensions,
  PlacedCargo,
  PlacementResult,
  RotationY,
  ScoreBreakdown,
  SynergyRule,
  VoxelOffset,
} from "./types";

function cellKey(cell: VoxelOffset): string {
  return `${cell.x},${cell.y},${cell.z}`;
}

export function rotateVoxels(voxels: VoxelOffset[], rotation: RotationY): VoxelOffset[] {
  const rotated = voxels.map((v) => {
    switch (rotation) {
      case 0:
        return { x: v.x, y: v.y, z: v.z };
      case 90:
        return { x: -v.z, y: v.y, z: v.x };
      case 180:
        return { x: -v.x, y: v.y, z: -v.z };
      case 270:
        return { x: v.z, y: v.y, z: -v.x };
    }
  });
  let minX = Infinity;
  let minZ = Infinity;
  for (const r of rotated) {
    if (r.x < minX) minX = r.x;
    if (r.z < minZ) minZ = r.z;
  }
  return rotated.map((r) => ({
    x: r.x - minX,
    y: r.y,
    z: r.z - minZ,
  }));
}

export class CargoGrid {
  readonly dimensions: GridDimensions;
  private readonly cells = new Map<string, PlacedCargo>();
  private readonly placed: PlacedCargo[] = [];
  private nextInstanceSeq = 1;

  constructor(dimensions: GridDimensions) {
    this.dimensions = { ...dimensions };
  }

  getPlaced(): PlacedCargo[] {
    return this.placed.slice();
  }

  canPlace(
    definition: CargoDefinition,
    origin: VoxelOffset,
    rotation: RotationY = 0
  ): PlacementResult {
    const occupiedCells = rotateVoxels(definition.voxels, rotation).map((v) => ({
      x: origin.x + v.x,
      y: origin.y + v.y,
      z: origin.z + v.z,
    }));

    for (const cell of occupiedCells) {
      if (
        cell.x < 0 ||
        cell.x >= this.dimensions.width ||
        cell.y < 0 ||
        cell.y >= this.dimensions.height ||
        cell.z < 0 ||
        cell.z >= this.dimensions.length
      ) {
        return { ok: false, reason: "out_of_bounds" };
      }
    }

    for (const cell of occupiedCells) {
      if (this.cells.has(cellKey(cell))) {
        return { ok: false, reason: "overlap" };
      }
    }

    const isHeavy = definition.tags.includes("heavy");
    const selfKeys = new Set(occupiedCells.map(cellKey));
    for (const cell of occupiedCells) {
      if (cell.y === 0) continue;
      const belowKey = cellKey({ x: cell.x, y: cell.y - 1, z: cell.z });
      if (selfKeys.has(belowKey)) continue;
      const belowCargo = this.cells.get(belowKey);
      if (!belowCargo) {
        return { ok: false, reason: "unsupported" };
      }
      if (isHeavy && belowCargo.definition.tags.includes("fragile")) {
        return { ok: false, reason: "crushes_fragile" };
      }
    }

    return { ok: true };
  }

  place(
    definition: CargoDefinition,
    origin: VoxelOffset,
    rotation: RotationY = 0
  ): PlacementResult {
    const check = this.canPlace(definition, origin, rotation);
    if (!check.ok) return check;

    const occupiedCells = rotateVoxels(definition.voxels, rotation).map((v) => ({
      x: origin.x + v.x,
      y: origin.y + v.y,
      z: origin.z + v.z,
    }));

    const item: PlacedCargo = {
      instanceId: `cargo_${this.nextInstanceSeq++}`,
      definition,
      origin: { ...origin },
      rotation,
      occupiedCells,
    };

    for (const cell of occupiedCells) {
      this.cells.set(cellKey(cell), item);
    }
    this.placed.push(item);

    return { ok: true, placed: item };
  }

  remove(instanceId: string): boolean {
    const idx = this.placed.findIndex((p) => p.instanceId === instanceId);
    if (idx === -1) return false;
    const [removed] = this.placed.splice(idx, 1);
    for (const cell of removed.occupiedCells) {
      this.cells.delete(cellKey(cell));
    }
    return true;
  }

  evaluateScore(synergyRules: SynergyRule[] = []): ScoreBreakdown {
    let baseTotal = 0;
    let moisturePenalty = 0;
    for (const item of this.placed) {
      baseTotal += item.definition.baseScore;
      if (
        item.definition.tags.includes("moisture_sensitive") &&
        item.occupiedCells.some((c) => c.y === 0)
      ) {
        moisturePenalty += Math.round(item.definition.baseScore * 0.3);
      }
    }

    let synergyBonus = 0;
    const triggeredSynergies: string[] = [];
    const seenPairs = new Set<string>();
    const dirs: VoxelOffset[] = [
      { x: 1, y: 0, z: 0 },
      { x: -1, y: 0, z: 0 },
      { x: 0, y: 1, z: 0 },
      { x: 0, y: -1, z: 0 },
      { x: 0, y: 0, z: 1 },
      { x: 0, y: 0, z: -1 },
    ];

    if (synergyRules.length > 0) {
      for (const item of this.placed) {
        const g1 = item.definition.synergyGroup;
        if (!g1) continue;
        for (const cell of item.occupiedCells) {
          for (const d of dirs) {
            const neighbor = this.cells.get(
              cellKey({ x: cell.x + d.x, y: cell.y + d.y, z: cell.z + d.z })
            );
            if (!neighbor || neighbor.instanceId === item.instanceId) continue;
            const g2 = neighbor.definition.synergyGroup;
            if (!g2) continue;
            const pairKey =
              item.instanceId < neighbor.instanceId
                ? `${item.instanceId}|${neighbor.instanceId}`
                : `${neighbor.instanceId}|${item.instanceId}`;
            if (seenPairs.has(pairKey)) continue;

            for (const rule of synergyRules) {
              const [rgA, rgB] = rule.groups;
              if ((g1 === rgA && g2 === rgB) || (g1 === rgB && g2 === rgA)) {
                seenPairs.add(pairKey);
                synergyBonus += Math.round(
                  (item.definition.baseScore + neighbor.definition.baseScore) * rule.bonusRate
                );
                triggeredSynergies.push(rule.name);
                break;
              }
            }
          }
        }
      }
    }

    return {
      baseTotal,
      moisturePenalty,
      synergyBonus,
      triggeredSynergies,
      finalScore: baseTotal - moisturePenalty + synergyBonus,
    };
  }
}
