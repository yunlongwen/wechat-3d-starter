from pathlib import Path

import bpy


def part(name, finish, color, boxes):
    material = bpy.data.materials.new(finish)
    material.diffuse_color = (*color, 1)
    material.roughness = 0.65
    pieces = []
    for location, dimensions in boxes:
        bpy.ops.mesh.primitive_cube_add(size=1, location=location)
        piece = bpy.context.object
        piece.dimensions = dimensions
        bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
        piece.data.materials.append(material)
        bevel = piece.modifiers.new("Edge", "BEVEL")
        bevel.width = min(0.035, min(dimensions) / 4)
        bevel.segments = 1
        bpy.ops.object.modifier_apply(modifier=bevel.name)
        pieces.append(piece)
    bpy.ops.object.select_all(action="DESELECT")
    for piece in pieces:
        piece.select_set(True)
    if len(pieces) > 1:
        bpy.ops.object.join()
    obj = bpy.context.object
    obj.name = name
    obj.data.name = name
    if name == "Body":
        mesh = obj.data
        for face in mesh.polygons:
            axes = sorted(range(3), key=lambda axis: abs(face.normal[axis]))[:2]
            for index in face.loop_indices:
                point = mesh.vertices[mesh.loops[index].vertex_index].co
                mesh.uv_layers.active.data[index].uv = tuple(
                    point[axis] / obj.dimensions[axis] + 0.5 for axis in axes
                )


bpy.ops.wm.read_factory_settings(use_empty=True)
part("Body", "Fabric", (0.95, 0.36, 0.04), [((0, 0, 0), (1.48, 1.24, 1.16))])
rails = []
for sign in (-1, 1):
    for side in (-1, 1):
        rails.append(((0, sign * 0.59, side * 0.55), (1.6, 0.16, 0.16)))
        rails.append(((sign * 0.72, 0, side * 0.55), (0.16, 1.2, 0.16)))
        rails.append(((sign * 0.72, side * 0.59, 0), (0.16, 0.16, 1.06)))
part("Frame", "Midnight", (0.028, 0.065, 0.115), rails)
part("Clasp", "Brass", (1.0, 0.57, 0.09), [
    ((0, -0.68, 0.42), (0.34, 0.09, 0.36)),
    ((-0.37, 0, 0.6), (0.09, 1.19, 0.06)),
    ((0.37, 0, 0.6), (0.09, 1.19, 0.06)),
])
output = Path(__file__).resolve().parents[1] / "client/assets/resources/crate.glb"
bpy.ops.export_scene.gltf(filepath=str(output), export_format="GLB", export_yup=True)
print(output, output.stat().st_size, "bytes")
