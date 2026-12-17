// Horizontal movement is integrated independently of render rate. Angles are degrees.
export function wrap(degrees: number): number {
    return degrees - 360 * Math.floor((degrees + 180) / 360);
}

export function damp(value: number, target: number, rate: number, dt: number): number {
    return value + (target - value) * -Math.expm1(-rate * dt);
}

export function turn(value: number, target: number, rate: number, maxSpeed: number, dt: number): number {
    const step = damp(0, wrap(target - value), rate, dt);
    return wrap(value + Math.max(-maxSpeed * dt, Math.min(maxSpeed * dt, step)));
}

type Point = { x: number; z: number };
export class Travel {
    vx = 0;
    vz = 0;
    phase = 0;
    weight = 0;
    side = 0;
    forward = 0;
    yaw = 0;
    gaze = 0;
    hips = 0;
    twist = 0;
    time = 0;
    private remainder = 0;

    advance(pos: Point, target: Point, dt: number, resolve: (x: number, z: number) => Point): void {
        const step = 1 / 120;
        this.remainder += dt;
        while (this.remainder + 1e-9 >= step) {
            this.remainder -= step;
            this.time += step;
            const dx = target.x - pos.x, dz = target.z - pos.z;
            const length = Math.hypot(dx, dz);
            const factor = Math.min(8.6 / Math.max(.001, length), 10);
            const ax = dx * factor - this.vx, az = dz * factor - this.vz;
            const blend = Math.min(1, 76 * step / Math.max(.001, Math.hypot(ax, az)));
            this.vx += ax * blend;
            this.vz += az * blend;
            const next = resolve(pos.x + this.vx * step, pos.z + this.vz * step);
            this.vx = (next.x - pos.x) / step;
            this.vz = (next.z - pos.z) / step;
            pos.x = next.x;
            pos.z = next.z;
            const speed = Math.hypot(this.vx, this.vz);
            const stride = 1.18 + .19 * speed;
            this.phase += speed * step * 2 * Math.PI / stride;
            this.weight = damp(this.weight, Math.min(1, speed / 5.6), speed > 1 ? 22 : 15, step);
            const a = this.yaw * Math.PI / 180;
            this.side = damp(this.side, (Math.cos(a) * this.vx - Math.sin(a) * this.vz) / 8.6, 18, step);
            this.forward = damp(this.forward, -(Math.sin(a) * this.vx + Math.cos(a) * this.vz) / 8.6, 18, step);
        }
    }

    face(direction: number, dt: number): void {
        const old = this.yaw;
        this.gaze = turn(this.gaze, direction, 24, 820, dt);
        this.yaw = turn(this.yaw, direction, 16, 570, dt);
        this.hips = turn(this.hips, this.yaw - 24 * this.side, 11, 440, dt);
        this.twist = damp(this.twist, wrap(this.yaw - old) / Math.max(.001, dt) / 570, 12, dt);
    }
}

// The upright hero occupies a swept radius even when the scarf and arms rotate.
// Project the side planes of the fixed, downward-pitched camera at chest height.
export function laneLimit(z: number, width: number, height: number, fov: number,
    cameraY: number, cameraZ: number, pitch: number, scale: number): number {
    const tilt = -pitch * Math.PI / 180;
    const slope = Math.tan(fov * Math.PI / 360) * Math.max(0, width - 12) / Math.max(height, 1);
    const depth = (cameraZ - z) * Math.cos(tilt) + (cameraY - 1.85 * scale) * Math.sin(tilt);
    const margin = scale * 1.44 * Math.hypot(1, slope * Math.cos(tilt));
    return Math.min(5.5, Math.max(0, depth * slope - margin));
}

export type Heading = 'combat' | 'pivot' | 'return' | 'reacquire';

export class ReturnTurn {
    state: Heading = 'combat';
    bearing = 180;
    private settled = 0;

    // Choose a facing before taking a step. On a short flick the released
    // destination is still pending while the character turns in place.
    update(m: Travel, dx: number, dz: number, held: boolean): boolean {
        const back = dz > .075 && dz > Math.abs(dx) * .18;
        const redirect = dz < -.09 || (Math.abs(dx) > .16 && Math.abs(dz) < .12 * Math.abs(dx));
        if (back && this.canAim) {
            this.state = 'pivot';
            this.bearing = Math.atan2(-dx, -dz) * 180 / Math.PI;
            this.settled = 0;
        }
        if (this.state === 'pivot' || this.state === 'return') {
            if (back) this.bearing = Math.atan2(-dx, -dz) * 180 / Math.PI;
            const finished = !held && dz < .045 && Math.abs(m.vz) < .46;
            if (redirect || finished) {
                this.state = 'reacquire';
                this.settled = 0;
            } else {
                const error = Math.abs(wrap(this.bearing - m.yaw));
                if (error < 22) this.state = 'return';
                if (error > 58) this.state = 'pivot';
                if (this.state === 'pivot') {
                    m.vx = m.vz = 0;
                    return false;
                }
            }
        }
        if (this.state === 'reacquire' && dz < -.09 && Math.abs(m.yaw) > 70) {
            m.vx = m.vz = 0;
            return false;
        }
        return true;
    }

    get canAim(): boolean {
        return this.state === 'combat' || this.state === 'reacquire';
    }

    facing(aim: number): number {
        if (!this.canAim) return this.bearing;
        // Face the gate again even if a pursuer is directly behind the player.
        return this.state === 'reacquire' && Math.abs(wrap(aim)) > 70 ? 0 : aim;
    }

    finish(m: Travel, aim: number, dt: number): boolean {
        const aligned = Math.abs(wrap(aim - m.yaw)) < 5;
        if (this.state === 'reacquire') {
            const facingGate = Math.abs(wrap(this.facing(aim) - m.yaw)) < 5;
            this.settled = facingGate && m.vz < .45 ? this.settled + dt : 0;
            if (this.settled >= .065) this.state = 'combat';
        }
        return this.state === 'combat' && aligned;
    }
}
