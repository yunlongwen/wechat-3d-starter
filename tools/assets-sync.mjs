import { createHash } from "node:crypto";
import { PNG } from "pngjs";
import { GetObjectCommand, PutObjectCommand, S3Client } from "@aws-sdk/client-s3";

const bucket = "wechat-game";
const origin = `https://${bucket}.s3.bitiful.net`;
const digest = body => createHash("sha256").update(body).digest("hex");

export function probes() {
    return ["A", "B"].map(version => {
        const image = new PNG({ width: 128, height: 128 });
        for (let row = 0; row < image.height; row++) {
            for (let column = 0; column < image.width; column++) {
                const stripe = (column + row) % 32 < 13;
                const dot = Math.hypot(column % 32 - 16, row % 32 - 16) < 10;
                const color = version === "A"
                    ? (stripe ? 0xffda62ff : 0xe65124ff)
                    : (dot ? 0x63f2daff : 0x1843a3ff);
                image.data.writeUInt32BE(color, (row * image.width + column) * 4);
            }
        }
        const body = PNG.sync.write(image);
        return { version, key: `dev/probe/${digest(body)}.png`, body };
    });
}

export async function sync(items, store) {
    let writes = 0;
    for (const { key, body } of items) {
        let stored = await store.read(key);
        if (stored === undefined) {
            await store.create(key, body);
            writes++;
            stored = await store.read(key);
        }
        if (!stored || digest(stored) !== digest(body)) throw new Error(`SHA-256 不匹配 ${key}`);
    }
    return writes;
}

function createStore() {
    const { BITIFUL_ACCESS_KEY_ID: accessKeyId, BITIFUL_SECRET_ACCESS_KEY: secretAccessKey } = process.env;
    if (!accessKeyId || !secretAccessKey) throw new Error("缺少 BITIFUL_ACCESS_KEY_ID 或 BITIFUL_SECRET_ACCESS_KEY");
    const client = new S3Client({
        region: "cn-east-1", endpoint: "https://s3.bitiful.net", credentials: { accessKeyId, secretAccessKey },
        requestChecksumCalculation: "WHEN_REQUIRED", maxAttempts: 2
    });
    return {
        async read(key) {
            try {
                const result = await client.send(new GetObjectCommand({ Bucket: bucket, Key: key }));
                return await result.Body.transformToByteArray();
            } catch (error) {
                if (error.name === "NoSuchKey") return undefined;
                throw error;
            }
        },
        async create(key, body) {
            await client.send(new PutObjectCommand({
                Bucket: bucket, Key: key, Body: body, ContentType: "image/png", IfNoneMatch: "*",
                CacheControl: "public, max-age=31536000, immutable"
            }));
        }
    };
}

async function main() {
    const items = probes();
    for (const { version, key, body } of items) console.log(version, body.length, `${origin}/${key}`);
    if (process.argv.length === 2) return;
    if (process.argv.length !== 3 || !["--apply", "--verify"].includes(process.argv[2])) {
        throw new Error("仅支持 --apply 或 --verify");
    }
    if (process.argv[2] === "--apply") {
        const count = await sync(items, createStore());
        console.log(`已回读校验 ${items.length} 张贴图，本次新增 ${count} 张`);
    } else {
        for (const { key, body } of items) {
            const response = await fetch(`${origin}/${key}`, { redirect: "error", signal: AbortSignal.timeout(15000) });
            if (!response.ok) throw new Error(`公开访问失败 HTTP ${response.status}`);
            if (digest(new Uint8Array(await response.arrayBuffer())) !== digest(body)) throw new Error(`SHA-256 不匹配 ${key}`);
            console.log(`公开访问及 SHA-256 校验通过 ${key}`);
        }
    }
}

if (import.meta.main) main().catch(error => {
    console.error(error.$metadata ? `${error.name} HTTP ${error.$metadata.httpStatusCode}` : error.message);
    process.exitCode = 1;
});
