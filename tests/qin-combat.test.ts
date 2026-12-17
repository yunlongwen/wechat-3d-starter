import assert from 'node:assert/strict';
import test from 'node:test';
import { BASE_DAMAGE, BASE_INTERVAL, MAX_PAN, Strike, followX } from '../tools/qin/Combat.ts';
import { laneLimit } from '../tools/qin/Motion.ts';

test('base shots to defeat infantry, cavalry and wolves increase', () => {
    assert.equal(BASE_INTERVAL, .55);
    assert.equal(BASE_DAMAGE, .75);
    assert.equal(Math.ceil(3 / BASE_DAMAGE), 4);
    assert.equal(Math.ceil(2 / BASE_DAMAGE), 3);
});

test('locked strike keeps its ground position when the player and attacker move', () => {
    const target = { x: 0, z: -3 }, from = { x: -1, z: -14 };
    const shot = new Strike('infantry', 1, from, 1.45, target);
    from.z += 2;
    target.x += 1.25;
    shot.elapsed = shot.profile.duration;
    assert.equal(shot.fromZ, -14);
    assert.equal(shot.x, 0);
    assert.equal(shot.flight, 1);
    assert.equal(shot.damageAt(target), 0);
    assert.equal(shot.damageAt({ x: 0, z: -3 }), 1);
});

test('boss hits harder and only the outer red ring defines the hit area', () => {
    for (const type of ['infantry','cavalry','wolf','boss'] as const) {
        const shot = new Strike(type, 1, {x: 0,z:-10}, 1, {x:0,z:0});
        assert.equal(shot.damageAt({x:shot.profile.radius,z:0}), type === 'boss' ? 2 : 1);
        assert.equal(shot.damageAt({x:0,z:shot.profile.radius+.001}), 0);
        assert.equal(shot.flight, 0);
        assert.ok(shot.profile.duration >= 1);
    }
});

test('panning keeps the hero visible on reversal and adds lateral dodge space', () => {
    for (const width of [320,390,428]) {
        const stageWidth = width*750/844;
        const old = laneLimit(-3,stageWidth,750,60,12,7,-38.7,1.26);
        const safe = laneLimit(-3,stageWidth,750,65,12.8,7.8,-38.7,1.26);
        const edge = safe + MAX_PAN;
        assert.ok(edge > old + 2);
        let camera = 0;
        for (const x of [edge,-edge,0,edge]) {
            camera = followX(camera,x,safe,1/60);
            assert.ok(Math.abs(x-camera) <= safe + 1e-6);
            assert.ok(Math.abs(camera) <= MAX_PAN + 1e-6);
        }
    }
});
