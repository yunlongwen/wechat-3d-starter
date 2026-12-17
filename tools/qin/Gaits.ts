// All cycles advance with distance travelled. Phase offsets describe footfalls,
// not which side of the screen the character is on.
export type EnemyType = 'infantry' | 'cavalry' | 'wolf' | 'boss';
export const cycleLength = { infantry: 1.16, cavalry: 2.14, wolf: 1.63, boss: 1.72 };
const positive = (x: number) => Math.max(0, x);

export function footfall(type: EnemyType, cycle: number, side: number, rear: boolean) {
    switch (type) {
        case 'cavalry': {
            // Three-beat canter: leading fore, diagonal pair, trailing hind.
            const t = cycle + (rear ? 1.53 : 0) + side * .765;
            return { pitch: 27 * Math.sin(t) + 5 * Math.sin(2*t), lift: .16 * positive(Math.cos(t)) ** 2, roll: 0 };
        }
        case 'wolf': {
            // Both forepaws reach while the hind legs gather under the body.
            const t = cycle + side * .19 + (rear ? Math.PI + .35 : 0);
            return { pitch: 36 * Math.sin(t) - 5, lift: .13 * positive(Math.cos(t)), roll: side * 5 };
        }
        case 'boss': {
            const plant = side * Math.sin(cycle);
            return { pitch: 17 * Math.tanh(1.9 * plant), lift: .17 * positive(side * Math.cos(cycle)) ** 3, roll: side * 5 };
        }
        case 'infantry':
            return { pitch: 18 * Math.sin(cycle) * side, lift: .085 * positive(Math.cos(cycle) * side), roll: side * 1.5 };
    }
}

export function posture(type: EnemyType, t: number) {
    const s = Math.sin(t), c = Math.cos(t);
    switch (type) {
        case 'infantry': // Braced shield, alternating shoulders.
            return { pitch: -7 + 1.4 * Math.sin(2*t), roll: 3.4*s, twist: 7*c, bounce: .042*c*c };
        case 'cavalry': // Horse rises under the rider between contacts.
            return { pitch: 5.4 * Math.sin(t-.6), roll: 1.8*c, twist: 0, bounce: .15 * positive(c) };
        case 'wolf': // Crouch, spring, hang, land.
            return { pitch: -3 + 8 * Math.sin(t+.45), roll: 3.2*c, twist: 4*s, bounce: .21 * positive(c) ** 2 - .045 };
        case 'boss': // Transfer weight over one foot, then settle on contact.
            return { pitch: -3 - 4 * s ** 8, roll: 5.8 * Math.tanh(1.6*c), twist: -8*s, bounce: .07*c*c - .042*s**8 };
    }
}
