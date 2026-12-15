import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

test("cargo crate is a self-contained low-poly GLB with a UV-mapped body", () => {
    const file = readFileSync(new URL("../client/assets/resources/crate.glb", import.meta.url));
    assert.equal(file.toString("ascii", 0, 4), "glTF");
    assert.equal(file.readUInt32LE(4), 2);
    assert.equal(file.readUInt32LE(8), file.length);
    assert.ok(file.length < 100 * 1024);
    const model = JSON.parse(file.toString("utf8", 20, 20 + file.readUInt32LE(12)));
    assert.ok(model.buffers.every(buffer => !buffer.uri));
    const meshes = model.meshes.flatMap(mesh => mesh.primitives);
    const triangles = meshes.reduce((sum, primitive) => sum + model.accessors[primitive.indices].count / 3, 0);
    assert.ok(triangles > 12 && triangles < 1000);
    const body = model.nodes.find(node => node.name === "Body");
    const [surface] = model.meshes[body.mesh].primitives;
    assert.equal(model.materials[surface.material].name, "Fabric");
    assert.equal(model.accessors[surface.attributes.TEXCOORD_0].type, "VEC2");
    assert.deepEqual(body.scale ?? [1, 1, 1], [1, 1, 1]);
    const bounds = model.accessors[surface.attributes.POSITION];
    assert.ok(bounds.max.every((value, axis) => value - bounds.min[axis] <= 1.5));
});
