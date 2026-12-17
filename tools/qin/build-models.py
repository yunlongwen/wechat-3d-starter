import math
from pathlib import Path

import bpy

from sculpt import soldier, wolf, beacon, tower, banner, rampart, landscape, courtyard, flame

OUT = Path(__file__).resolve().parent / "assets"

# 夜蓝 + 火光暖橙 + 黑铁青铜 的低多边形调色板（sRGB 0-255）
STEEL = (150, 162, 176)
BRONZE = (198, 150, 56)
BRONZE_DARK = (140, 100, 38)
LEATHER_DARK = (46, 32, 22)
RED_BRIGHT = (178, 48, 38)
WOOD = (94, 64, 38)
WOOD_DARK = (58, 40, 26)
EMBER = (96, 44, 18)
ROCK = (70, 88, 112)
ROCK_DARK = (50, 64, 84)


def clear():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def srgb(c):
    return tuple(((v / 255.0) ** 2.2) for v in c)


def mat(name, color, roughness=0.85, metallic=0.0):
    linear = srgb(color)
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    bsdf = m.node_tree.nodes.get("Principled BSDF")
    if bsdf:
        bsdf.inputs["Base Color"].default_value = (*linear, 1)
        bsdf.inputs["Roughness"].default_value = roughness
        bsdf.inputs["Metallic"].default_value = metallic
    m.diffuse_color = (*linear, 1)
    m.roughness = roughness
    m.metallic = metallic
    return m


def _label(obj, name, material):
    obj.name = name
    obj.data.materials.append(material)
    return obj


def bevel(obj, width=0.025, segments=1):
    bpy.context.view_layer.objects.active = obj
    obj.select_set(True)
    mod = obj.modifiers.new("Bevel", "BEVEL")
    mod.width = width
    mod.segments = segments
    mod.limit_method = "ANGLE"
    mod.angle_limit = 0.6
    bpy.ops.object.modifier_apply(modifier=mod.name)
    obj.select_set(False)
    return obj


def box(name, size, loc, material, rot=(0, 0, 0), bev=0.0):
    bpy.ops.mesh.primitive_cube_add(size=1, location=loc, rotation=rot)
    obj = bpy.context.object
    obj.scale = size
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    _label(obj, name, material)
    if bev > 0:
        bevel(obj, bev)
    return obj


def cone(name, r1, r2, depth, loc, material, rot=(0, 0, 0), sides=6, scale=(1, 1, 1)):
    bpy.ops.mesh.primitive_cone_add(vertices=sides, radius1=r1, radius2=r2, depth=depth, location=loc, rotation=rot)
    obj = bpy.context.object
    if scale != (1, 1, 1):
        obj.scale = scale
        bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    return _label(obj, name, material)


def ico(name, radius, loc, material, subdiv=1, scale=(1, 1, 1), rot=(0, 0, 0)):
    bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=subdiv, radius=radius, location=loc, rotation=rot)
    obj = bpy.context.object
    obj.scale = scale
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    return _label(obj, name, material)


def cyl(name, radius, depth, loc, material, rot=(0, 0, 0), sides=8):
    bpy.ops.mesh.primitive_cylinder_add(vertices=sides, radius=radius, depth=depth, location=loc, rotation=rot)
    return _label(bpy.context.object, name, material)


def export(name):
    parts = [obj for obj in bpy.context.scene.objects if obj.type == "MESH"]
    groups = {}
    for obj in parts:
        groups.setdefault("Bolt" if obj.name in ("Bolt", "BoltTip") else obj.data.materials[0].name, []).append(obj)
    for mat_name, objs in groups.items():
        bpy.ops.object.select_all(action="DESELECT")
        for obj in objs:
            obj.select_set(True)
        bpy.context.view_layer.objects.active = objs[0]
        if len(objs) > 1:
            bpy.ops.object.join()
        bpy.context.view_layer.objects.active.name = mat_name
    bpy.ops.object.select_all(action="SELECT")
    path = OUT / f"{name}.glb"
    bpy.ops.export_scene.gltf(filepath=str(path), export_format="GLB", export_yup=True, use_selection=True)
    print(name, path.stat().st_size, "bytes")


def build_crossbow():
    clear()
    wood = mat("Wood", WOOD, 0.85)
    wood2 = mat("WoodDark", WOOD_DARK, 0.9)
    bronze = mat("Bronze", BRONZE, 0.35, 0.65)
    bronze2 = mat("BronzeDark", BRONZE_DARK, 0.45, 0.55)
    string = mat("String", (208, 204, 186), 0.6)
    box("Stock", (0.085, 0.78, 0.09), (0, 0.16, 0.0), wood, bev=0.02)
    box("Butt", (0.11, 0.20, 0.14), (0, -0.30, -0.015), wood2, bev=0.02)
    box("Mount", (0.11, 0.11, 0.11), (0, 0.54, 0.01), bronze, bev=0.015)
    box("Rail", (0.035, 0.58, 0.03), (0, 0.28, 0.062), bronze2)
    for side in (-1, 1):
        box("LimbInner", (0.32, 0.055, 0.06), (side * 0.17, 0.60, 0.03), wood, rot=(0, 0, -side * 0.22), bev=0.012)
        box("LimbOuter", (0.27, 0.045, 0.05), (side * 0.44, 0.505, 0.03), wood, rot=(0, 0, -side * 0.62), bev=0.01)
        box("LimbTip", (0.07, 0.07, 0.075), (side * 0.56, 0.43, 0.03), bronze)
        box("Stirrup", (0.025, 0.16, 0.03), (side * 0.07, 0.64, -0.075), bronze2, rot=(0.5, 0, 0))
    box("String", (1.12, 0.018, 0.018), (0, 0.425, 0.03), string)
    cyl("Bolt", 0.018, 0.62, (0, 0.42, 0.098), wood, rot=(-math.pi / 2, 0, 0), sides=5)
    cone("BoltTip", 0.04, 0.0, 0.16, (0, 0.78, 0.098), bronze, rot=(-math.pi / 2, 0, 0), sides=5)
    box("Trigger", (0.045, 0.11, 0.035), (0, -0.06, -0.095), bronze2)
    box("TriggerGuard", (0.04, 0.17, 0.12), (0, -0.02, -0.075), bronze, bev=0.012)
    export("crossbow")


def build_arrow():
    clear()
    shaft = mat("Shaft", WOOD, 0.9)
    tip = mat("Tip", STEEL, 0.35, 0.7)
    fletch = mat("Fletch", RED_BRIGHT, 0.9)
    cone("Shaft", 0.020, 0.020, 0.74, (0, 0, 0), shaft, rot=(-math.pi / 2, 0, 0), sides=5)
    cone("Tip", 0.055, 0.0, 0.22, (0, 0.47, 0), tip, rot=(-math.pi / 2, 0, 0), sides=5, scale=(0.45, 1, 1))
    for angle in (0, math.pi / 3, 2 * math.pi / 3):
        box("Fin", (0.012, 0.18, 0.12), (0, -0.31, 0), fletch, rot=(0, angle, 0))
    box("Nock", (0.035, 0.05, 0.035), (0, -0.40, 0), tip)
    export("arrow")


def build_rock():
    clear()
    rock = mat("Rock", ROCK, 0.95)
    rock_d = mat("RockDark", ROCK_DARK, 0.95)
    ico("Boulder", 0.55, (0, 0, 0.34), rock, subdiv=1, scale=(1.15, 0.85, 0.72))
    ico("Boulder2", 0.32, (0.46, 0.14, 0.2), rock_d, subdiv=1, scale=(1.0, 0.9, 0.7))
    export("rock")


def build_brazier():
    clear()
    bronze = mat("Bronze", BRONZE, 0.4, 0.6)
    bronze_d = mat("BronzeDark", BRONZE_DARK, 0.5, 0.5)
    dark = mat("Dark", LEATHER_DARK, 0.9)
    ember = mat("Ember", EMBER, 0.9)
    for index in range(3):
        angle = index * math.tau / 3
        box("Leg", (0.05, 0.05, 0.86), (math.cos(angle) * 0.20, math.sin(angle) * 0.20, 0.42), dark,
            rot=(math.sin(angle) * 0.22, -math.cos(angle) * 0.22, 0), bev=0.01)
    cone("Bowl", 0.17, 0.31, .26, (0, 0, .93), bronze, sides=8)
    box("BowlRim", (0.56, 0.56, 0.06), (0, 0, 1.06), bronze_d, bev=0.02)
    ico("Coals", 0.25, (0, 0, 1.06), ember, subdiv=1, scale=(1, 1, 0.4))
    export("brazier")



if __name__ == "__main__":
    OUT.mkdir(exist_ok=True)
    for name in ("player", "infantry", "cavalry", "boss"):
        soldier(name)
    for builder in (wolf, beacon, tower, banner, rampart, landscape, courtyard, flame,
                    build_crossbow, build_arrow, build_rock, build_brazier):
        builder()
