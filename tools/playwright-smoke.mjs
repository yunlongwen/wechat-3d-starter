import assert from "node:assert/strict";
import { createReadStream, mkdirSync, statSync } from "node:fs";
import { createServer } from "node:http";
import path from "node:path";
import { homedir } from "node:os";
import { chromium } from "playwright";

const buildDirectory = path.resolve(process.argv.slice(2).find(arg => !arg.startsWith("--")) ?? path.join(import.meta.dirname, "../artifacts/m4.0.2/web"));
const screenshotDirectory = path.join(buildDirectory, "screenshots");
const mimeTypes = new Map([
    [".html", "text/html; charset=utf-8"],
    [".js", "text/javascript; charset=utf-8"],
    [".json", "application/json; charset=utf-8"],
    [".png", "image/png"],
    [".jpg", "image/jpeg"],
    [".jpeg", "image/jpeg"],
    [".wasm", "application/wasm"],
    [".ls", "application/json; charset=utf-8"],
    [".lmat", "application/json; charset=utf-8"]
]);

statSync(path.join(buildDirectory, "index.html"));
mkdirSync(screenshotDirectory, { recursive: true });

const server = createServer((request, response) => {
    const pathname = decodeURIComponent(new URL(request.url ?? "/", "http://localhost").pathname);
    const requestPath = pathname === "/" ? "/index.html" : pathname;
    const filePath = path.resolve(buildDirectory, `.${requestPath}`);
    const relativePath = path.relative(buildDirectory, filePath);
    if (relativePath.startsWith("..") || path.isAbsolute(relativePath)) {
        response.writeHead(403).end();
        return;
    }

    try {
        const file = statSync(filePath);
        if (!file.isFile()) {
            response.writeHead(404).end();
            return;
        }
        response.writeHead(200, { "content-type": mimeTypes.get(path.extname(filePath)) ?? "application/octet-stream" });
        createReadStream(filePath).pipe(response);
    } catch {
        response.writeHead(404).end();
    }
});

await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));

let browser;
try {
    const prototype = process.argv.includes("--m6") || process.argv.includes("--m7") || process.argv.includes("--qin");
    const executablePath = process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH ||
        (prototype ? path.join(homedir(), ".local/share/game-chromium/chromium") : undefined);
    browser = await chromium.launch({
        headless: true,
        executablePath,
        args: ["--no-sandbox", "--enable-webgl", "--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--disable-dev-shm-usage"]
    });
    const page = await browser.newPage(prototype ? { viewport: { width: 390, height: 844 }, hasTouch: true } : { viewport: { width: 1000, height: 750 } });
    const pageErrors = [];
    const assetOrigin = "https://wechat-game.s3.bitiful.net/dev/probe/";
    const downloads = [];
    page.on("response", response => {
        if (response.url().startsWith(assetOrigin)) downloads.push(response.status());
    });
    page.on("pageerror", (error) => pageErrors.push(error.message));
    page.on("console", (message) => {
        if (message.type() === "error") {
            if (message.location().url.startsWith(assetOrigin) && /404|ERR_INTERNET_DISCONNECTED/.test(message.text())) return;
            pageErrors.push(message.text());
        }
    });

    const address = server.address();
    assert.ok(address && typeof address !== "string");
    const entry = process.argv.includes("--qin") ? `http://127.0.0.1:${address.port}/?quick=1&seed=42` : `http://127.0.0.1:${address.port}/`;
    const response = await page.goto(entry, { waitUntil: "load" });
    assert.equal(response.status(), 200, "game entry should load");
    function playerPosition() {
        const player = window.Laya?.stage?.getChildByName("Scene3D")?.getChildByName("Player");
        if (!player) return null;
        const { x, y, z } = player.transform.position;
        return { x, y, z };
    }
    try {
        await page.waitForFunction(playerPosition, null, { timeout: 30000 });
    } catch (error) {
        const diagnostics = await page.evaluate(() => {
            const stage = window.Laya?.stage;
            const children = [];
            for (let index = 0; index < (stage?.numChildren ?? 0); index++) {
                const child = stage.getChildAt(index);
                children.push({
                    name: child.name,
                    childNames: Array.from({ length: child.numChildren ?? 0 }, (_, childIndex) => child.getChildAt(childIndex).name)
                });
            }
            return { hasLaya: Boolean(window.Laya), stageChildren: children };
        });
        console.error(JSON.stringify({ pageErrors, diagnostics }, null, 2));
        throw error;
    }
    await page.locator("#splash").waitFor({ state: "detached", timeout: 10000 });
    if (prototype) {
        if (process.argv.includes("--qin")) {
            if (process.argv.includes("--raid-trials")) {
                const { raidTrials } = await import("./qin/raid-trials.mjs");
                await raidTrials(page, entry);
            } else {
                const { playQin } = await import("./qin/playtest.mjs");
                await playQin(page, screenshotDirectory);
            }
        } else {
            const { playBridge } = await import(process.argv.includes("--m7") ? "./m7/playtest.mjs" : "./m6/playtest.mjs");
            await playBridge(page, screenshotDirectory, playerPosition);
        }
    } else {
        await playStarter(page, playerPosition, downloads);
    }
    assert.deepEqual(pageErrors, [], "browser should report no JavaScript or console errors");
} finally {
    await browser?.close();
    await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
}

async function playStarter(page, playerPosition, downloads) {
    const waitTexture = state => page.waitForFunction(expected =>
        window.Laya.stage.getChildByName("TextureControls")?.getChildByName("TextureStatus")?.text === expected,
        state, { timeout: 15000 });
    const remote = process.argv.includes("--remote");
    const wood = process.argv.includes("--wood");
    if (wood || remote) await waitTexture(wood ? "Wood" : "A");
    if (process.argv.includes("--crate")) {
        const parts = await page.evaluate(() => {
            const player = window.Laya.stage.getChildByName("Scene3D").getChildByName("Player");
            return ["Body", "Frame", "Clasp"].filter(name => {
                const part = player.getChildByName(name);
                return part?.getComponent(window.Laya.MeshFilter)?.sharedMesh &&
                    part.getComponent(window.Laya.MeshRenderer)?.enabled;
            });
        });
        assert.deepEqual(parts, ["Body", "Frame", "Clasp"], "expected the imported cargo crate");
    }

    const readPlayerPosition = () => page.evaluate(playerPosition);

    const before = await readPlayerPosition();
    await page.screenshot({ path: path.join(screenshotDirectory, "before.png") });
    await page.mouse.move(250, 250);
    await page.mouse.down();
    await page.mouse.move(350, 300, { steps: 5 });
    await page.mouse.up();
    const after = await readPlayerPosition();
    await page.mouse.move(500, 400, { steps: 5 });
    await page.waitForTimeout(100);
    const afterRelease = await readPlayerPosition();
    await page.screenshot({ path: path.join(screenshotDirectory, "after.png") });

    assert.ok(after.x > before.x, `expected horizontal drag to increase x: ${before.x} -> ${after.x}`);
    assert.ok(after.z > before.z, `expected vertical drag to increase z: ${before.z} -> ${after.z}`);
    assert.deepEqual(afterRelease, after, "player should stop moving after release");

    await page.setViewportSize({ width: 390, height: 844 });
    await page.waitForFunction(() => window.Laya.stage.width < window.Laya.stage.height);
    const touch = (type, identifier, clientX, clientY) => page.evaluate((point) => {
        const target = document.querySelector("#layaCanvas");
        const finger = new Touch({ ...point, target, pageX: point.clientX + scrollX, pageY: point.clientY + scrollY });
        const active = point.type === "touchstart" || point.type === "touchmove";
        target.dispatchEvent(new TouchEvent(point.type, {
            bubbles: true, cancelable: true, changedTouches: [finger],
            touches: active ? [finger] : [], targetTouches: active ? [finger] : []
        }));
    }, { type, identifier, clientX, clientY });

    await touch("touchstart", 1, 240, 420);
    await touch("touchmove", 1, 120, 360);
    const dragged = await readPlayerPosition();
    assert.ok(dragged.x < after.x && dragged.z < after.z, "touch should move the player left and back");
    await touch("touchcancel", 1, 120, 360);
    await page.screenshot({ path: path.join(screenshotDirectory, "portrait.png") });
    const cancelled = await readPlayerPosition();
    assert.deepEqual(cancelled, dragged, "cancelling should stop the drag in place");
    await touch("touchstart", 2, 120, 360);
    await touch("touchmove", 2, 180, 390);
    await touch("touchend", 2, 180, 390);
    const resumed = await readPlayerPosition();
    assert.ok(resumed.x > cancelled.x && resumed.z > cancelled.z, "a new finger should work after cancellation");
    if (remote) {
        const tap = async (label, state) => {
            const clientX = await page.evaluate(name => {
                const button = window.Laya.stage.getChildByName("TextureControls").getChildByName(name);
                const center = button.localToGlobal(new window.Laya.Point(button.width / 2, button.height / 2));
                return center.x * innerWidth / window.Laya.stage.width;
            }, label);
            await touch("touchstart", 3, clientX, 768);
            await touch("touchend", 3, clientX, 768);
            await waitTexture(state);
        };
        if (wood) await tap("A", "A");
        await page.context().setOffline(true);
        await tap("B", "LOCAL");
        await touch("touchstart", 4, 180, 390);
        await touch("touchmove", 4, 140, 390);
        await touch("touchend", 4, 140, 390);
        assert.ok((await readPlayerPosition()).x < resumed.x, "offline fallback should stay draggable");
        await page.context().setOffline(false);
        await tap("Retry", "B");
        await page.screenshot({ path: path.join(screenshotDirectory, "remote-b.png") });
        await tap("A", "A");
        await page.screenshot({ path: path.join(screenshotDirectory, "rollback-a.png") });
        await tap("404", "LOCAL");
        await page.screenshot({ path: path.join(screenshotDirectory, "fallback.png") });
        await tap("Retry", "A");
        if (wood) {
            await page.context().setOffline(true);
            await tap("Wood", "Wood");
            await page.screenshot({ path: path.join(screenshotDirectory, "wood-offline.png") });
            await page.context().setOffline(false);
        }
        assert.ok(downloads.includes(404), "the missing object must return 404");
        assert.ok(downloads.filter(status => status === 200).length >= 2, "both remote versions should download");
        console.log({ downloads, remote: "A → offline → retry B → A → 404 → retry A" });
    }
    console.log(JSON.stringify({ before, after, afterRelease, cancelled, resumed, screenshots: screenshotDirectory, browser: "passed" }, null, 2));
}
