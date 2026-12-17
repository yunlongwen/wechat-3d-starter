import { execFileSync } from "node:child_process";
import { setDefaultResultOrder } from "node:dns";
import { chmodSync, lstatSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, renameSync, rmSync, statSync } from "node:fs";
import path from "node:path";

const root = path.resolve(import.meta.dirname, "..");
const versions = new Map([
    [undefined, ["M3", "m2.0.4", "preview.png"]],
    ["--remote", ["M4", "m4.0.2", "preview-m4.png"]],
    ["--crate", ["M5", "m5.0.1", "preview-m5.png"]],
    ["--wood", ["M5", "m5.0.2", "preview-m5-wood.png"]],
    ["--m6", ["M6", "m6", "preview-m6.png"]],
    ["--m7", ["M7", "m7", "preview-m7.png"]],
    ["--qin", ["QIN", "qin", "preview-qin.png"]]
]);
const output = path.join(root, "artifacts/private");

async function preview() {
    if (process.argv.length > 3 || !versions.has(process.argv[2])) {
        throw new Error("预览版本参数仅允许留空或指定 --remote、--crate、--wood、--m6、--m7、--qin 中的一项");
    }
    const [stage, build, filename] = versions.get(process.argv[2]);
    const projectPath = path.join(root, "artifacts", build, "wechat");
    const missing = ["WX_APPID", "WX_PRIVATE_KEY_PATH"].filter(name => !process.env[name]?.trim());
    if (missing.length) throw new Error(`缺少环境变量 ${missing.join(", ")}`);
    const appid = process.env.WX_APPID.trim();
    if (!/^wx[0-9a-f]{16}$/.test(appid)) throw new Error("WX_APPID 格式不正确");
    const privateKeyPath = realpathSync(process.env.WX_PRIVATE_KEY_PATH);
    const key = statSync(privateKeyPath);
    if (!key.isFile() || !key.size || (key.mode & 0o077)) {
        throw new Error("请提供有效的私钥文件并将权限设为 600");
    }
    if (privateKeyPath.startsWith(root + path.sep)) throw new Error("请将密钥移至工作区外");
    const entries = ["game.js", "js/bundle.js", ["M6", "M7", "QIN"].includes(stage) ? "Scene.ls" : "resources/checkerboard.png"];
    if (process.argv[2] === "--wood") entries.push("resources/wood.jpg");
    if (stage === "M5") entries.push("resources/crate@0.lh", "resources/crate/Body.lm", "resources/crate/Frame.lm", "resources/crate/Clasp.lm");
    for (const entry of entries) {
        if (!statSync(path.join(projectPath, entry)).size) throw new Error(`小游戏产物为空 ${entry}`);
    }
    JSON.parse(readFileSync(path.join(projectPath, "game.json"), "utf8"));
    const config = JSON.parse(readFileSync(path.join(projectPath, "project.config.json"), "utf8"));
    if (config.compileType !== "game") throw new Error("构建目录并非微信小游戏");
    process.umask(0o077);
    mkdirSync(output, { recursive: true, mode: 0o700 });
    if (!lstatSync(output).isDirectory()) throw new Error("无效的预览码目录");
    chmodSync(output, 0o700);
    setDefaultResultOrder("ipv4first");
    const { default: ci } = await import("miniprogram-ci");
    const project = new ci.Project({ appid, type: "miniGame", projectPath, privateKeyPath });
    const temporary = mkdtempSync(path.join(output, "preview-"));
    try {
        const image = path.join(temporary, "code.png");
        await ci.preview({
            project,
            desc: `${stage} · ${build}`,
            setting: { useProjectConfig: true },
            threads: 2,
            qrcodeFormat: "image",
            qrcodeOutputDest: image,
            onProgressUpdate: () => {}
        });
        execFileSync("python3", ["-c", `
import sys
from PIL import Image
with Image.open(sys.argv[1]) as image:
    image.load()
    darkest, lightest = image.convert('L').getextrema()
    if image.width != image.height or image.width < 64 or darkest == lightest:
        raise ValueError('Invalid preview image')
    if image.format != 'PNG':
        image.save(sys.argv[1], 'PNG')
`, image]);
        chmodSync(image, 0o600);
        const destination = path.join(output, filename);
        renameSync(image, destination);
        console.log(`微信预览码已生成 ${destination}`);
    } finally {
        rmSync(temporary, { recursive: true, force: true });
    }
}

try {
    await preview();
    process.exit(0);
} catch (error) {
    const message = String(error.message ?? error).replace(/https?:\/\/\S+/g, "[URL]");
    console.error(message.split("-----BEGIN")[0].slice(0, 500));
    process.exit(1);
}
