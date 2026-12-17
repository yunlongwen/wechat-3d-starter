import { stageModel } from "./laya-color.mjs";
import { execFileSync } from "node:child_process";
import { cpSync, mkdirSync, mkdtempSync, rmSync } from "node:fs";
import { homedir } from "node:os";
import path from "node:path";

const root = path.resolve(import.meta.dirname, "../..");
const output = path.join(root, "artifacts/qin");
const cli = process.env.CLI || path.join(homedir(), ".local/share/game-layaair/layaair");
mkdirSync(output, { recursive: true });
const project = mkdtempSync(path.join(output, "prototype-"));
try {
    for (const entry of ["client.laya", "tsconfig.json", "settings", "assets/Scene.ls", "assets/Scene.ls.meta", "src/Main.ts.meta"]) {
        cpSync(path.join(root, "client", entry), path.join(project, entry), { recursive: true });
    }
    cpSync(path.join(import.meta.dirname, "Main.ts"), path.join(project, "src", "Main.ts"));
    for (const script of ["Motion.ts", "Gaits.ts", "Raid.ts", "Combat.ts", "Build.ts"]) {
        cpSync(path.join(import.meta.dirname, script), path.join(project, "src", script));
    }
    mkdirSync(path.join(project, "assets/resources"), { recursive: true });
    for (const model of ["player", "crossbow", "infantry", "cavalry", "wolf", "boss", "beacon", "tower", "rampart", "banner", "mountain", "arrow", "pine", "rock", "brazier", "courtyard", "flame"]) {
        stageModel(path.join(import.meta.dirname, "assets", `${model}.glb`), path.join(project, "assets/resources", `${model}.glb`));
    }
    mkdirSync(path.join(project, "local"));
    for (const [platform, folder] of [["web", "web"], ["wxgame", "wechat"]]) {
        const destination = path.join(output, folder);
        mkdirSync(destination, { recursive: true });
        execFileSync(cli, ["build", platform, "-p", project, "-o", destination], { stdio: "inherit" });
    }
} finally {
    rmSync(project, { recursive: true, force: true });
}
