// Optional lossless preview for testing without write access to the CDN.
// Run only on a fresh build. The production CDN path is sync-assets.mjs.
import { createRequire } from "node:module";
import { readFileSync, writeFileSync, renameSync, mkdirSync, readdirSync, statSync } from "node:fs";
import { deflateSync } from "node:zlib";
import assert from "node:assert/strict";
import path from "node:path";


const require = createRequire(import.meta.url);
const root = path.resolve(import.meta.dirname, "../../artifacts/qin");
const wx = path.join(root, "wechat");
const bundle = path.join(wx, "js/bundle.js");
const code = readFileSync(bundle, "utf8");
assert.equal(code, readFileSync(path.join(root, "web/js/bundle.js"), "utf8"), "请先重新构建");
const pako = require("pako/dist/pako_inflate.min.js");
const license = readFileSync(require.resolve("pako/LICENSE"), "utf8");
const decoder = readFileSync(require.resolve("pako/dist/pako_inflate.min.js"), "utf8");
// Keep the standalone preview independent of which rig parts are served by the CDN.
const items = readdirSync(path.join(root, "web/resources"), { recursive: true })
    .filter(name => name.endsWith(".lm")).sort().map(name => {
        const file = `resources/${name}`;
        return { file, body: readFileSync(path.join(root, "web", file)) };
    });
assert.ok(items.length > 0, "模型网格缺失");
const packed = deflateSync(Buffer.concat(items.map(item => item.body)), { level: 9 });
const decoded = pako.inflate(packed);
const offsets = [];
let pos = 0;
for (const { file, body } of items) {
    assert.ok(readFileSync(path.join(wx, file)).equals(body));
    assert.ok(body.equals(decoded.subarray(pos, pos + body.length)));
    offsets.push([file, pos, pos + body.length]);
    pos += body.length;
}
const init = `// Local preview only. Restore byte-exact Laya meshes before opening the scene.
(function(){
    const bytes = require("./inflate.js").inflate(new Uint8Array(wx.getFileSystemManager().readFileSync("meshes.bin")));
    for (const [file, start, end] of ${JSON.stringify(offsets)}) {
        Laya.Loader.preLoadedMap[Laya.URL.formatURL(file)] = bytes.buffer.slice(start, end);
    }
})();\n`;
writeFileSync(path.join(wx, "meshes.bin"), packed);
writeFileSync(path.join(wx, "js/inflate.js"), `/*! ${license} */\n${decoder}`);
writeFileSync(bundle, init + code);
for (const { file } of items) {
    const destination = path.join(root, "offloaded", file);
    mkdirSync(path.dirname(destination), { recursive: true });
    renameSync(path.join(wx, file), destination);
}
const bytes = readdirSync(wx, { recursive: true }).reduce((sum, file) => {
    const entry = statSync(path.join(wx, file));
    return sum + (entry.isFile() ? entry.size : 0);
}, 0);
console.log(`${items.length} meshes verified: ${decoded.length} -> ${packed.length}, main package ${bytes}`);
