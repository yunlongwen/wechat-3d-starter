import assert from 'node:assert/strict';
import test from 'node:test';
import { Draft, cores, cap, recipes, evolved, emptyBuild, volley, applyFrost, clearChill, thaw, type Skill } from '../tools/qin/Build.ts';

test('all four cores appear by pick two and guaranteed paths work in either order', () => {
    for (let seed=0;seed<100;seed++) for (const core of cores) {
        const deck = new Draft(seed);
        const first = deck.offer();
        assert.deepEqual(first,new Draft(seed).offer());
        deck.pick(first.includes(core) ? core : first[0]);
        const second = deck.offer();
        assert.ok(cores.every(c => first.includes(c) || second.includes(c)));
        if (!first.includes(core)) deck.pick(core);
        else if (seed%2) deck.pick(recipes[core]);
        while (!evolved(deck.levels,core)) {
            const next = deck.levels[core] === 3 ? recipes[core] : core;
            assert.ok(deck.offer().includes(next));
            const promised = deck.describe(next).ready;
            assert.deepEqual(deck.pick(next), promised);
        }
        assert.equal(deck.history.length,first.includes(core) ? 4 : 5);
    }
});
test('no duplicate, capped or exhausted choices throughout a complete run', () => {
    for (let seed=0;seed<400;seed++) {
        const deck = new Draft(seed);
        for(let step=0;step<9;step++) {
            const choices = deck.offer();
            assert.equal(new Set(choices).size,3);
            assert.ok(choices.every(id => deck.levels[id] < cap(id)));
            deck.pick(choices[(seed+step)%3]);
        }
    }
});
test('a shared support evolves both cores, leaving old projectiles unchanged', () => {
    const deck = new Draft(1);
    for (const id of ['multi','multi','multi','frost','frost','frost'] as Skill[]) deck.pick(id);
    const old = deck.levels;
    assert.deepEqual(deck.pick('speed'), ['multi','frost']);
    assert.equal(volley(old,3).angles.length,3);
    assert.equal(volley(deck.levels,3).angles.length,5);
    deck.pick('scatter');
    assert.equal(volley(deck.levels,3).angles.length,7);
    assert.throws(()=>deck.pick('scatter'));
});
test('frost expires, respects resistance and shatters only with evolution', () => {
    const frost = {...emptyBuild,frost:3};
    const a=clearChill(), b=clearChill();
    assert.equal(applyFrost(a,emptyBuild,false),undefined);
    applyFrost(a,frost,false); applyFrost(b,frost,true);
    assert.ok(thaw(a,.1)<thaw(b,.1));
    assert.equal(applyFrost(a,frost,false),'freeze');
    assert.equal(applyFrost(b,frost,true),'freeze');
    assert.ok(b.frozen<a.frozen);
    assert.equal(thaw(a,.5),0);
    assert.equal(applyFrost(a,frost,false),'slow');
    assert.equal(applyFrost(a,{...frost,speed:1},false),'shatter');
    assert.equal(applyFrost(a,frost,false),'slow');
    assert.equal(thaw(a,2),1);
    assert.equal(a.stacks,0);
});
