import assert from 'node:assert/strict';
import test from 'node:test';
import { covering, fuseRemaining, GATE_Z, RAID_SPAWN_Z, raidLane } from '../tools/qin/Raid.ts';

test('three waves have six mirrored, alternating raids and leave the boss slot free', () => {
    const schedule = (seed:number) => [8,14,18].map((count,wave) =>
        Array.from({length:count}, (_,i)=>raidLane(seed,wave+1,i+1)).filter(Boolean));
    assert.deepEqual(schedule(42),[[-1],[1,-1],[1,-1,1]]);
    assert.deepEqual(schedule(7),[[1],[-1,1],[-1,1,-1]]);
    assert.equal(raidLane(42,3,18),0);
});
test('side lock works on narrow screens and center cannot cover both sides',()=>{
    for (const limit of [.35, .9, 1.7, 2.8, 5.5]) {
        for (const lane of [-1,1] as const) {
            assert.ok(covering(limit*lane,limit,lane));
            assert.equal(covering(0,limit,lane),false);
            assert.equal(covering(-limit*lane,limit,lane),false);
        }
    }
});
test('fuse expires exactly at the gate',()=>{
    assert.equal(fuseRemaining(RAID_SPAWN_Z),1);
    assert.ok(Math.abs(fuseRemaining((RAID_SPAWN_Z+GATE_Z)/2)-.5)<1e-6);
    assert.equal(fuseRemaining(GATE_Z),0);
    assert.equal(fuseRemaining(0),0);
});
