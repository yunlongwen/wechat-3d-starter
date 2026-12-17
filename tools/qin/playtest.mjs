import assert from "node:assert/strict";
import path from "node:path";

export async function playQin(page, directory) {
    const screenshot = name => page.screenshot({ path: path.join(directory, `${name}.png`) });
    const wait = (condition, timeout = 120000) => page.waitForFunction(condition, undefined, { timeout });
    const debug = () => page.evaluate(() => window.__qinDebug?.());
    const touch = (type, identifier, clientX, clientY) => page.evaluate((point) => {
        const target = document.querySelector("#layaCanvas");
        const finger = new Touch({ ...point, target, pageX: point.clientX + scrollX, pageY: point.clientY + scrollY });
        const active = point.type === "touchstart" || point.type === "touchmove";
        target.dispatchEvent(new TouchEvent(point.type, {
            bubbles: true, cancelable: true, changedTouches: [finger],
            touches: active ? [finger] : [], targetTouches: active ? [finger] : []
        }));
    }, { type, identifier, clientX, clientY });
    const start = { x: 190, y: 620, id: 1 };
    const position = () => page.evaluate(() => {
        const node = window.Laya?.stage?.getChildByName("Scene3D")?.getChildByName("Player");
        return node ? { x: node.transform.position.x, z: node.transform.position.z } : null;
    });
    const tapCard = async (stageX, stageY, id) => {
        const css = await page.evaluate(({ sx, sy }) => ({
            x: sx * innerWidth / window.Laya.stage.width,
            y: sy * innerHeight / window.Laya.stage.height
        }), { sx: stageX, sy: stageY });
        await touch("touchstart", id, css.x, css.y);
        await touch("touchend", id, css.x, css.y);
    };

    // 入口 URL 已由 harness 注入 ?quick=1&seed=42，全程种子可复现
    await wait(() => window.Laya.stage.getChildByName("Scene3D")?.getChildByName("Player") != null);
    await wait(() => window.__qinDebug?.() != null);
    await wait(() => window.__qinDebug?.().models?.ready === true, 30000);
    const models = (await debug()).models;
    for (const name of ["player", "crossbow", "infantry", "cavalry", "wolf", "boss", "beacon", "tower", "rampart", "banner", "mountain", "arrow", "pine", "rock", "brazier", "courtyard", "flame"]) {
        assert.equal(models[name], true, `model ${name} should be loaded`);
    }

    const rig = await page.evaluate(() => {
        const { stage, Shader3D, MeshRenderer } = window.Laya;
        const player = stage.getChildByName("Scene3D").getChildByName("Player");
        return ["StrideL", "StrideR"].every(name => player.getChildByName(name)
            ?.getComponent(MeshRenderer)?.sharedMaterial?.hasDefine(Shader3D.getDefineByName("ENABLEVERTEXCOLOR")));
    });
    assert.ok(rig, "player GLB must retain both painted leg pivots");

    const joints = await page.evaluate(() => {
        const p = Laya.stage.getChildByName('Scene3D').getChildByName('Player');
        const torso = p.getChildByName('player.001') ?? p.getChildByName('player');
        return ['L','R'].every(s => p.getChildByName('Stride'+s)?.getChildByName('Shin'+s)?.getChildByName('Foot'+s))
            && ['Visage','Sleeves','Silk0','Silk1'].every(n => torso.getChildByName(n))
            && !!torso.getChildByName('Sleeves').getChildByName('Crossbow')?.getChildByName('Bolt');
    });
    assert.ok(joints, 'joint hierarchy and held model must load');

    // 1) 初始状态
    let state = await debug();
    assert.equal(state.seed, 42, "seed should be parsed from the URL");
    assert.equal(state.state, "play");
    assert.equal(state.wave, 1);
    assert.equal(state.heroHp, 5);
    assert.equal(state.interval, .55);
    assert.equal(state.damage, .75);
    assert.ok(state.motion.limit > 3.6);
    assert.equal(state.coins, 0);
    assert.equal(state.upgradeChoices.length, 0, "no upgrade panel at start");
    assert.equal(state.rndPreview.length, 5, "rng preview should be recorded");
    const seed42Preview = state.rndPreview.slice();
    const initial = await position();
    assert.deepEqual(initial, { x: 0, z: -3 });
    await screenshot("01-start");

    // 2) 拖动走位（绝对映射，向关外移动）
    await touch("touchstart", 1, 190, 620);
    await wait(() => window.Laya.stage.getChildByName("HintText")?.visible === false);
    await touch("touchmove", 1, 190, 430);
    await touch("touchmove", 1, 190, 380);
    await touch("touchend", 1, 190, 380);
    await wait(() => window.Laya.stage.getChildByName("Scene3D")?.getChildByName("Player")?.transform?.position?.z < -4, 10000);
    const moved = await position();
    assert.ok(moved.z < initial.z - 1, "drag upward must move the player toward the frontier");
    await screenshot("02-move");

    // Real touch events, one flick per telegraph. Use the same input path as a phone.
    await page.evaluate(() => {
        let last = null;
        const evade = () => {
            const state = window.__qinDebug?.();
            if (!state || state.state === 'win' || state.state === 'lose') return;
            if (state.state === 'play' && state.strike && state.strike.progress > .2) {
                const { x, z, type } = state.strike;
                const key = `${x}:${z}:${type}:${state.dodges+state.hitsTaken}`;
                if (last !== key) {
                    last = key;
                    const target = document.querySelector('#layaCanvas');
                    for (const eventName of ['touchstart','touchmove','touchend']) {
                        const clientX = eventName === 'touchstart' ? 190 : x > 0 ? 115 : 265;
                        const finger = new Touch({ target, identifier: 82, clientX, clientY: 570, pageX: clientX, pageY: 570 });
                        const touches = eventName === 'touchend' ? [] : [finger];
                        target.dispatchEvent(new TouchEvent(eventName, {bubbles:true, cancelable:true, changedTouches:[finger], touches, targetTouches:touches}));
                    }
                }
            }
            requestAnimationFrame(evade);
        };
        requestAnimationFrame(evade);
    });
    // 3) 敌人出现 + 击杀获得金币
    await wait(() => window.Laya.stage.getChildByName("Scene3D")?.getChildByName("Enemy") != null);
    await screenshot("03-battle");
    await wait(() => (window.__qinDebug?.().coins ?? 0) > 0, 60000);
    const muzzleDistance = (await debug()).lastReleaseDistance;
    assert.ok(muzzleDistance > 1.15 && muzzleDistance < 1.85,
        `arrows must leave the crossbow muzzle, not the player center (got ${muzzleDistance.toFixed(2)})`);

    // 4) 第 2 波出现骑兵
    await wait(() => (window.__qinDebug?.().wave ?? 0) >= 2, 60000);
    await wait(() => (window.__qinDebug?.().enemies ?? []).some(e => e.type === "cavalry"), 60000);

    // 5) 击杀积累触发升级三选一
    await wait(() => window.__qinDebug?.().state === "upgrade", 60000);
    state = await debug();
    assert.equal(state.upgradeChoices.length, 3, "three choices must be offered");
    await page.waitForTimeout(200);
    await screenshot("04-upgrade");

    // 6) 点击卡片生效
    const cards = await page.evaluate(() => window.__qinDebug?.().cards ?? []);
    const visible = cards.filter(card => card.visible);
    assert.equal(visible.length, 3, "three cards must be visible");
    const preferred = visible.find(card => card.id === "scatter")
        ?? visible.find(card => card.id === "multi")
        ?? visible.find(card => card.id === "pierce")
        ?? visible.find(card => card.id === "boom")
        ?? visible.find(card => card.id === "speed")
        ?? visible.find(card => card.id === "crit")
        ?? visible[0];
    await tapCard(preferred.x + preferred.width / 2, preferred.y + preferred.height / 2, 5);
    await wait(() => window.__qinDebug?.().state === "play", 15000);
    state = await debug();
    assert.ok(state.upgradesTaken.includes(preferred.id), `upgrade ${preferred.id} should be taken`);
    await page.waitForTimeout(200);
    await screenshot("05-after-upgrade");

    // 战斗期辅助：等待条件，期间自动点掉后续升级面板
    const battleUntil = async (check, timeout = 90000) => {
        const deadline = Date.now() + timeout;
        let id = 10;
        while (Date.now() < deadline) {
            const current = await debug();
            assert.notEqual(current.state, "lose", JSON.stringify(current));
            const stuck = current.enemies.find(enemy => enemy.blocked);
            assert.equal(stuck, undefined, `enemy must not clip through buildings: ${JSON.stringify(stuck)}`);
            if (check(current)) return current;
            if (current.state === "upgrade") {
                const panelCards = await page.evaluate(() => window.__qinDebug?.().cards ?? []);
                const card = panelCards.find(item => item.visible);
                if (card) {
                    id++;
                    await tapCard(card.x + card.width / 2, card.y + card.height / 2, id);
                }
            }
            await page.waitForTimeout(300);
        }
        throw new Error("battleUntil timed out: " + JSON.stringify(await debug()));
    };
    // 7) 升级效果按类别断言
    if (preferred.id === "pierce") {
        await battleUntil(d => d.statPierceHits > 0);
    } else if (preferred.id === "boom") {
        await battleUntil(d => d.statBoomHits > 0);
    } else if (preferred.id === "scatter" || preferred.id === "multi") {
        const beforeStats = (await debug()).shotStats;
        state = await battleUntil(d => d.shotStats.shots > beforeStats.shots && d.lastShotCount > 1);
        assert.ok(state.lastShotCount > 1, `multi-shot upgrade must fire >1 arrows (got ${state.lastShotCount})`);
        const rounds = state.shotStats.shots - beforeStats.shots;
        assert.ok(state.shotStats.arrows - beforeStats.arrows > rounds, "bonus arrows should exceed the base volley count");
    }

    // 8) 第 3 波出现巨狼与 Boss（bossSpawned 为一次性标志，不受存活时间影响）
    await battleUntil(d => d.wave >= 3 && d.enemies.some(e => e.type === "wolf"));
    await battleUntil(d => d.bossSpawned === true);

    // 9) 胜利
    const win = await battleUntil(d => d.state === "win", 180000);
    assert.ok(win.heroHp > 0 && win.dodges > 0);
    console.log({ hero: win.heroHp, dodges: win.dodges, hits: win.hitsTaken });
    const result = await page.evaluate(() => window.Laya.stage.getChildByName("ResultText")?.text);
    assert.equal(result, "关隘守住！");
    const resultVisible = await page.evaluate(() => window.Laya.stage.getChildByName("ResultText")?.visible);
    assert.equal(resultVisible, true, "result banner should be visible on win");
    await page.waitForTimeout(250);
    await screenshot("06-win");

    // 10) 种子可复现：同 seed 重载一致，不同 seed 不同（仅读取调试数据，不注入触摸）
    await page.reload();
    await wait(() => window.__qinDebug?.() != null);
    const reloaded = await debug();
    assert.equal(reloaded.seed, 42);
    assert.deepEqual(reloaded.rndPreview, seed42Preview, "same seed must reproduce the same rng stream");
    const otherUrl = new URL(page.url());
    otherUrl.searchParams.set("seed", "7");
    await page.goto(otherUrl.toString());
    await wait(() => window.__qinDebug?.() != null);
    const otherSeed = await debug();
    assert.equal(otherSeed.seed, 7);
    assert.notDeepEqual(otherSeed.rndPreview, seed42Preview, "different seed must produce a different rng stream");

    console.log({ initial, moved, result, upgradesTaken: state.upgradesTaken, seed: 42, screenshots: directory });
}
