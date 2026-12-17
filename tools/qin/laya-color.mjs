import { readFileSync, writeFileSync } from 'node:fs';
import assert from 'node:assert/strict';

// LayaAir 3.4.4 reads COLOR_0 as four floats, then applies pow(rgb, 2.2).
// Keep the distributed Blender GLB linear. Adapt only the CLI's temporary copy.
export function stageModel(source, target) {
    const glb = readFileSync(source);
    const end = 20 + glb.readUInt32LE(12);
    const doc = JSON.parse(glb.toString('utf8', 20, end));
    const bin = glb.subarray(end + 8);
    const views = doc.bufferViews;
    const colors = new Set(doc.meshes.flatMap(m => m.primitives.map(p => p.attributes.COLOR_0)));
    colors.delete(undefined);
    if (!colors.size) return writeFileSync(target, glb);
    const parts = views.map(view => bin.subarray(view.byteOffset ?? 0, (view.byteOffset ?? 0) + view.byteLength));
    for (const id of colors) {
        const acc = doc.accessors[id];
        const view = views[acc.bufferView];
        assert.equal(acc.componentType, 5126);
        assert.equal(acc.type, 'VEC3');
        assert.equal(acc.byteOffset ?? 0, 0);
        assert.equal(view.byteLength, 12 * acc.count);
        const rgb = parts[acc.bufferView];
        const rgba = Buffer.alloc(acc.count * 16);
        for (let i = 0; i < acc.count; i++) {
            for (const offset of [0, 4, 8]) {
                const value = rgb.readFloatLE(i * 12 + offset);
                assert.ok(value >= 0 && value <= 1);
                rgba.writeFloatLE(value ** (1 / 2.2), i * 16 + offset);
            }
            rgba.writeFloatLE(1, i * 16 + 12);
        }
        acc.type = 'VEC4';
        parts[acc.bufferView] = rgba;
    }
    let size = 0;
    for (const [i, view] of views.entries()) {
        view.byteOffset = size;
        view.byteLength = parts[i].length;
        size += (view.byteLength + 3) & ~3;
    }
    doc.buffers[0].byteLength = size;
    const json = Buffer.from(JSON.stringify(doc));
    const n = (json.length + 3) & ~3;
    const output = Buffer.alloc(28 + n + size);
    glb.copy(output, 0, 0, 20);
    output.writeUInt32LE(output.length, 8);
    output.writeUInt32LE(n, 12);
    json.copy(output, 20);
    output.fill(32, 20 + json.length, 20 + n);
    output.writeUInt32LE(size, 20 + n);
    output.write('BIN\0', 24 + n);
    for (const [i, view] of views.entries()) parts[i].copy(output, 28 + n + view.byteOffset);
    writeFileSync(target, output);
}
