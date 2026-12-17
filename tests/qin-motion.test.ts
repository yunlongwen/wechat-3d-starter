import assert from 'node:assert/strict';
import test from 'node:test';
import { Travel, turn, wrap, laneLimit, ReturnTurn } from '../tools/qin/Motion.ts';

function run(fps: number) {
    const motion = new Travel();
    const p = { x: 0, z: -3 };
    let peak = 0;
    const samples: number[] = [];
    for (let frame = 0; frame < fps * 3; frame++) {
        const t = frame / fps;
        const goal = t < .5 ? {x: 3, z: -5} : {x: -2, z: -6};
        motion.advance(p, goal, 1/fps, (x,z) => ({x,z}));
        motion.face(t < .5 ? 40 : -65, 1/fps);
        peak = Math.max(peak, Math.hypot(motion.vx,motion.vz));
        if ((frame+1) % (fps/10) === 0) samples.push(p.x,p.z,motion.phase);
    }
    assert.ok(Math.hypot(p.x+2,p.z+6)<1e-5);
    assert.ok(peak < 8.61 && peak > 8);
    assert.ok(Math.abs(motion.yaw + 65) < .001);
    assert.ok(motion.weight < .001);
    return samples;
}

test('30/60/120 Hz drag, reverse and settle preserve travel distance and gait', () => {
    assert.deepEqual(run(30), run(60));
    assert.deepEqual(run(60), run(120));
});

test('turning through 180 degrees takes the short path and stays bounded', () => {
    assert.ok(wrap(turn(178,-178,16,570,1/60)-178) > 0);
    assert.equal(turn(0,135,16,570,1/60), 9.5);
});

test('pushing against a boundary does not keep the feet cycling', () => {
    const motion = new Travel(), p = { x: 0, z: 0 };
    for (let i=0; i<120; i++) motion.advance(p,{x: 4,z: 0},1/60,(x,z)=>({x:Math.min(1,x),z}));
    assert.equal(p.x,1);
    assert.equal(motion.vx,0);
    assert.ok(motion.weight < .001);
});

import { footfall, posture } from '../tools/qin/Gaits.ts';

test('the camera leaves space for the turning silhouette at both edges and all depths', () => {
    for (const width of [320, 360, 390, 428, 768]) {
        for (let z = -9; z <= .6; z += .1) {
            const limit = laneLimit(z, width, 844, 60, 12, 7, -38.7, 1.26);
            assert.ok(limit >= 0 && limit <= 5.5);
            const a = 38.7*Math.PI/180;
            for (let k = 0; k < 360; k += 5) {
                const angle = k*Math.PI/180;
                const depth = (7-z-1.8*Math.sin(angle))*Math.cos(a)+(12-2.3)*Math.sin(a);
                const pixel = 844 * (limit+1.8*Math.cos(angle)) / (2 * Math.tan(Math.PI/6) * depth);
                assert.ok(Math.abs(pixel) < width/2);
            }
        }
    }
});

for (const hz of [30,60,120]) {
    test(`turn before returning and hold fire through both turns at ${hz}Hz`, () => {
        const m = new Travel(), heading = new ReturnTurn();
        const pos = {x:0,z:-8}, dest = {x:.75,z:-3};
        const dt = 1/hz;
        let walked = false, resumed = false;
        for (let i=0; i<hz*3; i++) {
            const held = i < hz*1.6;
            const permitted = heading.update(m, dest.x-pos.x, dest.z-pos.z, held);
            const previousZ = pos.z;
            m.advance(pos, permitted ? dest : pos, dt, (x,z)=>({x,z}));
            m.face(heading.facing(8), dt);
            const ready = heading.finish(m,8,dt);
            if (heading.state === 'pivot') assert.equal(previousZ, pos.z);
            if (pos.z - previousZ > .001) {
                assert.ok(Math.abs(wrap(m.yaw-heading.bearing)) < 22);
                walked = true;
            }
            if (held || heading.state !== 'combat') assert.equal(ready,false);
            if (ready) { assert.ok(Math.abs(m.yaw-8) < 5); resumed=true; }
        }
        assert.ok(walked && resumed);
    });
}

test('a horizontal drag stays in combat, a short retreat flick persists after release', () => {
    const m = new Travel(), h = new ReturnTurn();
    assert.equal(h.update(m,2,.02,true),true);
    assert.equal(h.finish(m,0,.01),true);
    assert.equal(h.update(m,0,1.2,false),false);
    assert.equal(h.finish(m,0,.01),false);
    assert.equal(h.state,'pivot');
    m.yaw = 179;
    assert.equal(h.update(m,0,1.2,false),true);
    assert.equal(h.state,'return');
    assert.equal(h.update(m,0,-2,true),false);
    assert.equal(h.state,'reacquire');
});

test('enemy gait curves have distinct contacts and weight shifts', () => {
    const types = ['infantry','cavalry','wolf','boss'] as const;
    assert.equal(new Set(types.map(type=>JSON.stringify(posture(type,1)))).size,4);
    assert.equal(new Set(types.map(type=>JSON.stringify(footfall(type,1,1,false)))).size,4);
    assert.deepEqual(footfall('cavalry',1,1,false),footfall('cavalry',1,-1,true));
    assert.ok(footfall('wolf',1,1,false).pitch * footfall('wolf',1,1,true).pitch < 0);
    assert.ok(posture('boss',Math.PI/2).bounce < 0);
});

test('a target behind the player cannot bypass the turn back to the gate', () => {
    const m = new Travel(), h = new ReturnTurn();
    h.update(m,0,2,true);
    m.yaw = 180;
    h.update(m,0,0,false);
    assert.equal(h.facing(180),0);
    assert.equal(h.finish(m,180,.1),false);
    m.yaw = 0;
    assert.equal(h.finish(m,180,.1),false);
    assert.equal(h.state,'combat');
    assert.equal(h.facing(180),180);
});
