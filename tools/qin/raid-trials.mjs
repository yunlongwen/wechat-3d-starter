import assert from 'node:assert/strict';

// Run against the same scene as a normal game, substituting only a fixed clock
// and scripted movement/card choices. This does not measure rendering speed.
export async function raidTrials(page, entry) {
    await page.route('**/js/bundle.js', async route => {
        const response = await route.fetch();
        const source = await response.text();
        const clock = /const delta = Math\.min\(0\.1, Laya\.timer\.delta \/ (?:1e3|1000)\);/;
        assert.match(source, clock);
        const body = source.replace(clock,
            'window.trialScene = this; if (!window.stepTrial) return; const delta = 1/60;');
        await route.fulfill({ response, body });
    });
    const url = new URL(entry);
    url.searchParams.delete('quick');
    await page.goto(url.toString());
    await page.waitForFunction(() => window.__qinDebug?.().models.ready && window.trialScene);
    for (const seed of [42, 7, 11]) {
        for (const mode of ['center', 'left', 'follow', 'dodge', 'multi', 'pierce', 'boom', 'frost']) {
            const result = await page.evaluate(({ mode, seed }) => {
                const scene = window.trialScene;
                Laya.SoundManager.playSound = () => {};
                scene.restart(seed);
                if (scene.heartsLeft !== 5 || scene.strike || scene.dodges || scene.hitsTaken || scene.camera.transform.position.x) {
                    throw new Error('Retry must clear hazards and reset the camera and health');
                }
                const support = {multi:'speed',pierce:'crit',boom:'scatter',frost:'speed'}[mode];
                const evade = !!support || mode === 'dodge';
                let evolvedAt = 0;
                if (scene.draft.history.length || Object.values(scene.procs).some(Boolean)) throw new Error('Stale build on restart');
                window.stepTrial = true;
                let side = 0, appeared = 0, id = -1;
                for (let tick = 0; tick < 60 * 150; tick++) {
                    if (scene.state === 'upgrade') {
                        const time = scene.strike?.elapsed, hp = scene.heartsLeft;
                        const chill = scene.enemies.map(e => e.chill.frozen);
                        scene.onUpdate();
                        if (scene.strike?.elapsed !== time || scene.heartsLeft !== hp) throw new Error('Attack advanced while paused');
                        if (scene.enemies.some((e,i)=>e.chill.frozen !== chill[i])) throw new Error('Freeze advanced while paused');
                        const offered = scene.cards.filter(c => c.visible);
                        if (new Set(offered.map(c=>c.id)).size !== 3) throw new Error('Invalid offer');
                        const card = offered.find(c=>c.id===mode) ?? offered.find(c=>c.id===support) ?? offered[0];
                        scene.applyUpgrade(card);
                        if (!evolvedAt && window.__qinDebug().evolutions.includes(mode)) evolvedAt = scene.draft.history.length;
                    }
                    const rider = scene.enemies.find(enemy => enemy.raid);
                    if (rider && rider.id !== id) {
                        appeared = tick;
                        id = rider.id;
                    }
                    if ((mode === 'follow' || evade) && rider && tick - appeared > 24) side = rider.raid.lane;
                    if (mode === 'left') side = -1;
                    let x = 1.15 * side;
                    const strike = scene.strike;
                    if (evade && strike?.elapsed > .32) {
                        const edge = scene.horizontalLimit(-3) - .12;
                        x = [1.05*side, edge*side, -1.05*side, -edge*side, 0]
                            .find(v => Math.abs(v - strike.x) > strike.profile.radius + .21) ?? -Math.sign(strike.x)*edge;
                    }
                    scene.moveTarget = { x, z: -3 };
                    scene.onUpdate();
                    if (scene.state === 'win' || scene.state === 'lose') {
                        window.stepTrial = false;
                        return { seed, mode, evolvedAt, picks: scene.draft.history, procs: scene.procs, freezes:scene.freezes, state: scene.state, hp: scene.fireHp, intercepted: scene.intercepts,
                            hero: scene.heartsLeft, dodges: scene.dodges, hits: scene.hitsTaken, launched: scene.launched, blast: scene.blastHits, seconds: (tick / 60).toFixed(1) };
                    }
                }
                throw new Error(`Trial timeout ${seed}/${mode}`);
            }, { mode, seed });
            console.log(JSON.stringify(result));
            if (['multi','pierce','boom','frost'].includes(mode)) {
                assert.ok([4,5].includes(result.evolvedAt), 'selected route must evolve by the fifth pick');
                assert.ok(result.procs[mode] > 0, 'evolution must trigger in battle');
                assert.equal(result.picks.length,9);
            }
            if (['dodge','multi','pierce','boom','frost'].includes(mode)) {
                assert.equal(result.intercepted + result.launched, 6);
                assert.ok(result.intercepted >= 3 && result.dodges > 0 && result.hero > 0 && result.hp > 0);
                assert.equal(result.state, 'win');
            } else {
                assert.equal(result.state, 'lose');
                assert.equal(result.hero, 0);
                assert.ok(result.hp > 0 && result.hits > 0);
            }
        }
    }
}
