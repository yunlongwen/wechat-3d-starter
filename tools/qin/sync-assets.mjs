import { createHash } from "node:crypto";
import { readFileSync, readdirSync, writeFileSync, renameSync, mkdirSync, existsSync, statSync } from "node:fs";
import path from "node:path";
import { createStore, sync } from "../assets-sync.mjs";

const base = path.resolve(import.meta.dirname, "../../artifacts/qin");
const origin = "https://wechat-game.s3.bitiful.net/";
const sha = bytes => createHash("sha256").update(bytes).digest("hex");
// Only compiled game meshes, never raw project files or private artifacts.
const names = ["player", "infantry", "cavalry", "boss", "wolf", "tower", "courtyard", "beacon", "flame"];
export function manifest(web = path.join(base, "web")) {
    return names.flatMap(name => {
        const dir = `resources/${name}`;
        const files = readdirSync(path.join(web, dir)).filter(f => /^\w+(?:\.\d+)?\.lm$/.test(f) && f.split(".")[0] === name);
        if (files.length !== 1) throw new Error(`无法确定 ${name} 主网格，请检查导入结果`);
        if (name === "player") files.push("Visage.lm", "Silk0.lm", "Silk1.lm", "Sleeves.lm");
        return files.map(mesh => {
            const file = `${dir}/${mesh}`;
            const body = readFileSync(path.join(web, file));
            if (!body.subarray(2, 16).toString().startsWith("LAYAMODEL:")) throw new Error(`非 Laya 网格 ${file}`);
            const key = `qin/meshes/${sha(body)}.lm`;
            return { file, key, body, url: origin + key };
        });
    });
}

async function verify(items) {
    for (const { url, body, file } of items) {
        const response = await fetch(url, { redirect: "error", signal: AbortSignal.timeout(15000) });
        if (!response.ok) throw new Error(`${file} 公开读取失败 HTTP ${response.status}`);
        if (sha(new Uint8Array(await response.arrayBuffer())) !== sha(body)) throw new Error(`${file} 公开回读 SHA-256 不一致`);
        console.log(`公开回读及 SHA-256 校验通过 ${file}`);
    }
}

export function prepareWechat(items, output = base) {
    const root = path.join(output, "wechat");
    const bundle = path.join(root, "js/bundle.js");
    const code = readFileSync(path.join(output, "web/js/bundle.js"), "utf8");
    const mapping = Object.fromEntries(items.map(item => [item.file, item.url]));
    const remoteCode = `globalThis.__qinMeshes = ${JSON.stringify(mapping)};\n${code}`;
    const current = readFileSync(bundle, "utf8");
    if (current !== code && current !== remoteCode) throw new Error("双端代码不同，请重新构建");
    const staging = path.join(output, "offloaded");
    for (const { file, body } of items) {
        const src = path.join(root, file);
        if (!existsSync(src) && current === remoteCode) continue;
        if (!readFileSync(src).equals(body)) throw new Error(`双端网格不同 ${file}`);
    }
    for (const { file } of items) {
        const src = path.join(root, file);
        if (!existsSync(src)) continue;
        const dest = path.join(staging, file);
        mkdirSync(path.dirname(dest), { recursive: true });
        renameSync(src, dest);
    }
    writeFileSync(bundle, remoteCode);
    const bytes = readdirSync(root, { recursive: true }).reduce((sum, file) => {
        const entry = statSync(path.join(root, file));
        return sum + (entry.isFile() ? entry.size : 0);
    }, 0);
    console.log(`微信主包文件共 ${bytes} 字节，${items.length} 个云端网格`);
}

async function main() {
    const action = process.argv[2];
    if (process.argv.length > 3 || ![undefined, "--apply", "--verify", "--prepare"].includes(action)) throw new Error("仅支持 --apply、--verify 或 --prepare");
    const items = manifest();
    for (const { file, body, url } of items) console.log(file, body.length, url);
    if (!action) return;
    if (action === "--apply") {
        const writes = await sync(items, createStore("application/octet-stream"));
        console.log(`已签名回读 ${items.length} 个网格，新增 ${writes} 个`);
    }
    await verify(items);
    if (action === "--prepare" || action === "--apply") prepareWechat(items);
}

if (import.meta.main) main().catch(error => {
    console.error(error.$metadata ? `${error.name} HTTP ${error.$metadata.httpStatusCode}` : error.message);
    process.exitCode = 1;
});
