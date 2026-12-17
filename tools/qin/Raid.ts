// Fire riders stay in their lane until the gate, then join the ordinary attack.
export const GATE_Z = -10.6;
export const RAID_SPAWN_Z = -20.4;
export const FIRE_DAMAGE = 18;
export const BLAST_RADIUS = 3.8;
export type Lane = -1 | 1;

// Seeded mirror, independent from card rolls. One lesson, two attacks, three attacks.
export function raidLane(seed: number, wave: number, slot: number): Lane | 0 {
    if (wave < 1 || wave > 3 || slot < 2 || (slot - 2) % 6 !== 0) return 0;
    const index = (slot - 2) / 6;
    if (index >= wave) return 0;
    const previous = wave * (wave - 1) / 2;
    return ((seed + previous + index) & 1) ? 1 : -1;
}

export function covering(x: number, limit: number, lane: Lane): boolean {
    return x * lane >= Math.min(.72, Math.max(.12, limit * .38));
}

export function fuseRemaining(z: number): number {
    return Math.min(1, Math.max(0, (GATE_Z - z) / (GATE_Z - RAID_SPAWN_Z)));
}
