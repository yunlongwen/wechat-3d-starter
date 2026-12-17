import type { EnemyType } from './Gaits';

export const BASE_INTERVAL = .55;
export const BASE_DAMAGE = .75;
export const MAX_HEARTS = 5;
export const MAX_PAN = 1.45;
export const attackProfile = {
    infantry: { radius: 1.13, duration: 1.2, damage: 1, reach: 18 },
    cavalry:  { radius: 1.18, duration: 1.05, damage: 1, reach: 16 },
    wolf:     { radius: 1.26, duration: 1, damage: 1, reach: 5 },
    boss:     { radius: 1.6, duration: 1.3, damage: 2, reach: 21 },
};

type Ground = { x: number; z: number };

// One hostile attack at a time. Copy the coordinates: a moving player's
// Transform must never drag a committed strike along with it.
export class Strike {
    readonly type: EnemyType;
    readonly sourceId: number;
    readonly x: number;
    readonly z: number;
    readonly fromX: number;
    readonly fromZ: number;
    readonly height: number;
    elapsed = 0;
    constructor(type: EnemyType, id: number, from: Ground, height: number, target: Ground) {
        this.type = type;
        this.sourceId = id;
        this.x = target.x;
        this.z = target.z;
        this.fromX = from.x;
        this.fromZ = from.z;
        this.height = height;
    }
    get profile() { return attackProfile[this.type]; }
    get progress() { return Math.min(1, this.elapsed / this.profile.duration); }
    get flight() { return Math.max(0, (this.progress - .28) / .72); }
    get windup() { return Math.sin(Math.PI * Math.min(1, this.progress / .35)); }
    damageAt(p: Ground) {
        return Math.hypot(p.x - this.x, p.z - this.z) <= this.profile.radius ? this.profile.damage : 0;
    }
}

// Smooth camera in the middle, hard constraint at the edges. Match the limit
// used for movement so a sudden direction reversal cannot crop the hero.
export function followX(previous: number, x: number, safe: number, dt: number): number {
    const desired = Math.max(-MAX_PAN, Math.min(MAX_PAN, x * .47));
    const next = previous + (desired - previous) * -Math.expm1(-10 * dt);
    return Math.max(x - safe, Math.min(x + safe, next));
}
