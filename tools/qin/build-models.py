import math
from pathlib import Path

import bpy

OUT = Path(__file__).resolve().parent / "assets"

# 夜蓝 + 火光暖橙 + 黑铁青铜 的低多边形调色板（sRGB 0-255）
IRON = (38, 44, 56)
IRON_LIGHT = (72, 82, 98)
STEEL = (150, 162, 176)
BRONZE = (198, 150, 56)
BRONZE_DARK = (140, 100, 38)
LEATHER = (78, 54, 34)
LEATHER_DARK = (46, 32, 22)
RED_DEEP = (120, 32, 28)
RED_BRIGHT = (178, 48, 38)
SKIN = (224, 170, 124)
STONE = (124, 132, 144)
STONE_LIGHT = (150, 158, 168)
STONE_DARK = (90, 98, 110)
ROOF = (44, 54, 70)
WOOD = (94, 64, 38)
WOOD_DARK = (58, 40, 26)
CLOTH = (26, 28, 34)
HORSE = (98, 68, 46)
HORSE_DARK = (56, 38, 26)
FUR = (84, 96, 118)
FUR_LIGHT = (128, 140, 162)
FUR_DARK = (48, 56, 72)
EYE_CYAN = (110, 240, 220)
EMBER = (96, 44, 18)
PINE = (32, 62, 50)
PINE_LIGHT = (44, 78, 62)
ROCK = (70, 88, 112)
ROCK_LIGHT = (90, 110, 136)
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


def frustum(name, w1, d1, w2, d2, z1, z2, material, center=(0, 0), top=(0, 0)):
    cx, cy = center
    tx, ty = top
    hw1, hd1 = w1 / 2, d1 / 2
    hw2, hd2 = w2 / 2, d2 / 2
    verts = [
        (cx - hw1, cy - hd1, z1), (cx + hw1, cy - hd1, z1), (cx + hw1, cy + hd1, z1), (cx - hw1, cy + hd1, z1),
        (cx + tx - hw2, cy + ty - hd2, z2), (cx + tx + hw2, cy + ty - hd2, z2),
        (cx + tx + hw2, cy + ty + hd2, z2), (cx + tx - hw2, cy + ty + hd2, z2),
    ]
    faces = [(3, 2, 1, 0), (4, 5, 6, 7), (0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7)]
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata(verts, [], faces)
    mesh.update()
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    bpy.context.view_layer.objects.active = obj
    obj.select_set(True)
    bpy.ops.object.mode_set(mode="EDIT")
    bpy.ops.mesh.select_all(action="SELECT")
    bpy.ops.mesh.normals_make_consistent(inside=False)
    bpy.ops.object.mode_set(mode="OBJECT")
    obj.select_set(False)
    return _label(obj, name, material)


def export(name):
    parts = [obj for obj in bpy.context.scene.objects if obj.type == "MESH"]
    groups = {}
    for obj in parts:
        groups.setdefault(obj.data.materials[0].name, []).append(obj)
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


def build_player():
    clear()
    iron = mat("Armor", IRON, 0.5, 0.35)
    iron2 = mat("ArmorTrim", IRON_LIGHT, 0.45, 0.4)
    bronze = mat("Bronze", BRONZE, 0.35, 0.65)
    leather = mat("Leather", LEATHER, 0.85)
    dark = mat("LeatherDark", LEATHER_DARK, 0.9)
    skin = mat("Skin", SKIN, 0.8)
    cloth = mat("Cloth", RED_DEEP, 0.92)
    wood = mat("Wood", WOOD, 0.85)
    for side in (-1, 1):
        box("Boot", (0.19, 0.30, 0.16), (side * 0.16, 0.05, 0.08), dark, bev=0.03)
        box("BootCuff", (0.20, 0.22, 0.14), (side * 0.16, 0.0, 0.22), leather, bev=0.03)
        frustum("Shin", 0.19, 0.20, 0.15, 0.16, 0.28, 0.74, iron, center=(side * 0.16, 0))
    frustum("Robe", 0.68, 0.56, 0.60, 0.48, 0.58, 1.00, cloth)
    box("TassetF", (0.46, 0.07, 0.44), (0.0, 0.27, 0.80), iron, rot=(0.12, 0, 0), bev=0.02)
    box("TassetB", (0.46, 0.07, 0.44), (0.0, -0.27, 0.80), iron, rot=(-0.12, 0, 0), bev=0.02)
    for side in (-1, 1):
        box("TassetS", (0.07, 0.44, 0.42), (side * 0.31, 0.0, 0.80), iron, rot=(0, -side * 0.12, 0), bev=0.02)
    frustum("Cuirass1", 0.56, 0.42, 0.54, 0.40, 0.98, 1.16, iron)
    box("BandLine1", (0.57, 0.43, 0.045), (0, 0, 1.16), iron2)
    frustum("Cuirass2", 0.54, 0.40, 0.57, 0.43, 1.18, 1.36, iron)
    box("BandLine2", (0.58, 0.44, 0.045), (0, 0, 1.36), iron2)
    frustum("Cuirass3", 0.57, 0.43, 0.50, 0.37, 1.38, 1.56, iron)
    cyl("Mirror", 0.105, 0.05, (0, 0.225, 1.30), bronze, rot=(math.pi / 2, 0, 0), sides=8)
    box("Belt", (0.60, 0.46, 0.10), (0, 0, 1.00), leather, bev=0.02)
    box("Buckle", (0.12, 0.06, 0.11), (0, 0.23, 1.00), bronze)
    for side in (-1, 1):
        box("Pauldron1", (0.28, 0.36, 0.14), (side * 0.39, 0.0, 1.53), iron, rot=(0, side * 0.32, 0), bev=0.03)
        box("Pauldron2", (0.22, 0.30, 0.11), (side * 0.47, 0.0, 1.42), iron2, rot=(0, side * 0.58, 0), bev=0.02)
        box("UpperArm", (0.12, 0.15, 0.30), (side * 0.36, 0.03, 1.30), cloth, rot=(0.15, 0, 0))
        box("Bracer", (0.11, 0.36, 0.11), (side * 0.30, 0.24, 1.17), iron, rot=(0.55, 0, side * -0.15), bev=0.02)
        ico("Hand", 0.07, (side * 0.22, 0.42, 1.10), skin, subdiv=1)
    ico("Head", 0.155, (0, 0.02, 1.68), skin, subdiv=1, scale=(0.95, 0.95, 1.05))
    ico("Helmet", 0.185, (0, 0.0, 1.73), iron, subdiv=1, scale=(1.0, 1.0, 0.86))
    box("BrowBand", (0.35, 0.32, 0.06), (0, 0.02, 1.64), bronze, bev=0.015)
    box("NeckGuard", (0.34, 0.11, 0.24), (0, -0.15, 1.56), iron, rot=(0.22, 0, 0), bev=0.02)
    for side in (-1, 1):
        box("CheekGuard", (0.07, 0.22, 0.20), (side * 0.17, -0.04, 1.58), iron, bev=0.015)
    cyl("TopKnot", 0.055, 0.14, (0, 0.0, 1.95), dark, sides=7)
    cyl("TopKnotRing", 0.072, 0.035, (0, 0.0, 1.89), bronze, sides=7)
    ico("TopKnotBun", 0.07, (0, 0.0, 2.04), cloth, subdiv=1)
    cyl("Quiver", 0.075, 0.42, (0.28, -0.20, 0.98), leather, rot=(0.30, 0.0, 0.28), sides=7)
    for index in range(3):
        px = 0.28 + (index - 1) * 0.045
        cyl("QuiverArrow", 0.016, 0.52, (px, -0.24 - index * 0.012, 1.22), wood, rot=(0.30, 0.0, 0.28), sides=5)
        box("Fletch", (0.04, 0.02, 0.09), (px + 0.02, -0.30 - index * 0.012, 1.44), cloth)
    export("player")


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


def build_infantry():
    clear()
    iron = mat("Iron", IRON, 0.5, 0.35)
    iron2 = mat("IronTrim", IRON_LIGHT, 0.45, 0.4)
    bronze = mat("Bronze", BRONZE, 0.35, 0.65)
    leather = mat("Leather", LEATHER, 0.85)
    dark = mat("Dark", LEATHER_DARK, 0.9)
    skin = mat("Skin", SKIN, 0.8)
    cloth = mat("Cloth", RED_DEEP, 0.92)
    flag = mat("Flag", RED_BRIGHT, 0.9)
    wood = mat("Wood", WOOD, 0.85)
    for side in (-1, 1):
        box("Boot", (0.18, 0.28, 0.15), (side * 0.15, 0.04, 0.075), dark, bev=0.03)
        frustum("Shin", 0.18, 0.19, 0.15, 0.16, 0.20, 0.66, iron, center=(side * 0.15, 0))
    frustum("Robe", 0.70, 0.56, 0.60, 0.46, 0.56, 1.00, cloth)
    box("TassetF", (0.42, 0.07, 0.40), (0, 0.26, 0.80), iron, rot=(0.12, 0, 0), bev=0.02)
    frustum("Cuirass1", 0.56, 0.42, 0.54, 0.40, 0.98, 1.16, iron)
    box("Line", (0.57, 0.43, 0.045), (0, 0, 1.17), iron2)
    frustum("Cuirass2", 0.54, 0.40, 0.56, 0.42, 1.19, 1.42, iron)
    box("Belt", (0.60, 0.46, 0.10), (0, 0, 1.00), leather, bev=0.02)
    box("Buckle", (0.11, 0.06, 0.10), (0, 0.23, 1.00), bronze)
    for side in (-1, 1):
        box("Pauldron", (0.26, 0.34, 0.13), (side * 0.38, 0.0, 1.48), iron, rot=(0, side * 0.32, 0), bev=0.03)
        box("UpperArm", (0.12, 0.15, 0.28), (side * 0.36, 0.03, 1.28), cloth, rot=(0.15, 0, 0))
    box("ArmR", (0.11, 0.34, 0.11), (0.40, 0.20, 1.24), iron, rot=(0.55, 0, -0.1), bev=0.02)
    ico("HandR", 0.07, (0.42, 0.36, 1.22), skin, subdiv=1)
    box("ArmL", (0.11, 0.32, 0.11), (-0.38, 0.20, 1.16), iron, rot=(0.55, 0, 0.1), bev=0.02)
    ico("HandL", 0.07, (-0.40, 0.36, 1.14), skin, subdiv=1)
    ico("Head", 0.155, (0, 0.02, 1.62), skin, subdiv=1, scale=(0.95, 0.95, 1.05))
    ico("Helmet", 0.185, (0, 0.0, 1.67), iron, subdiv=1, scale=(1.0, 1.0, 0.86))
    box("BrowBand", (0.34, 0.31, 0.055), (0, 0.02, 1.58), bronze, bev=0.015)
    box("NeckGuard", (0.33, 0.11, 0.22), (0, -0.15, 1.50), iron, rot=(0.22, 0, 0), bev=0.02)
    cone("Plume", 0.06, 0.0, 0.24, (0, -0.02, 1.92), flag, sides=5)
    box("CapeBack", (0.50, 0.05, 0.52), (0, -0.29, 1.22), cloth, rot=(-0.22, 0, 0), bev=0.015)
    box("CapeTrim", (0.50, 0.06, 0.08), (0, -0.35, 0.97), flag, rot=(-0.22, 0, 0))
    cyl("Shield", 0.34, 0.06, (-0.46, 0.40, 1.10), wood, rot=(math.pi / 2, 0, 0), sides=10)
    cyl("ShieldRim", 0.37, 0.035, (-0.46, 0.37, 1.10), bronze, rot=(math.pi / 2, 0, 0), sides=10)
    ico("ShieldBoss", 0.09, (-0.46, 0.44, 1.10), bronze, subdiv=1, scale=(1, 0.7, 1))
    cyl("Spear", 0.026, 2.05, (0.44, 0.30, 1.42), wood, sides=6)
    cone("SpearTip", 0.065, 0.0, 0.30, (0.44, 0.30, 2.60), iron, sides=5, scale=(0.42, 1, 1))
    cone("Tassel", 0.075, 0.02, 0.18, (0.44, 0.30, 2.36), flag, sides=6)
    export("infantry")


def build_cavalry():
    clear()
    horse = mat("Horse", HORSE, 0.9)
    horse2 = mat("HorseDark", HORSE_DARK, 0.92)
    iron = mat("Iron", IRON, 0.5, 0.35)
    iron2 = mat("IronTrim", IRON_LIGHT, 0.45, 0.4)
    bronze = mat("Bronze", BRONZE, 0.35, 0.65)
    leather = mat("Leather", LEATHER, 0.85)
    skin = mat("Skin", SKIN, 0.8)
    cloth = mat("Cloth", RED_DEEP, 0.92)
    flag = mat("Flag", RED_BRIGHT, 0.9)
    wood = mat("Wood", WOOD, 0.85)
    box("Body", (0.55, 1.10, 0.55), (0, 0.0, 1.12), horse, bev=0.07)
    box("Chest", (0.60, 0.42, 0.62), (0, 0.42, 1.14), horse, bev=0.06)
    box("Rump", (0.56, 0.36, 0.56), (0, -0.50, 1.13), horse, bev=0.06)
    box("NeckLow", (0.28, 0.34, 0.50), (0, 0.62, 1.42), horse, rot=(-0.62, 0, 0), bev=0.04)
    box("NeckUp", (0.24, 0.42, 0.30), (0, 0.86, 1.66), horse, rot=(-0.95, 0, 0), bev=0.03)
    box("Head", (0.24, 0.44, 0.26), (0, 1.05, 1.80), horse, rot=(-0.35, 0, 0), bev=0.04)
    box("Snout", (0.17, 0.16, 0.16), (0, 1.22, 1.74), horse2, rot=(-0.35, 0, 0), bev=0.03)
    for side in (-1, 1):
        cone("Ear", 0.05, 0.0, 0.18, (side * 0.10, 0.92, 1.98), horse2, sides=4)
        for front in (-1, 1):
            box("LegUp", (0.16, 0.20, 0.55), (side * 0.20, front * 0.42, 0.62), horse, bev=0.03)
            box("LegLow", (0.11, 0.13, 0.42), (side * 0.20, front * 0.44, 0.22), horse2, bev=0.02)
            box("Hoof", (0.14, 0.16, 0.10), (side * 0.20, front * 0.44, 0.05), horse2)
    for index in range(4):
        cone("Mane", 0.075, 0.0, 0.22, (0, 0.54 + index * 0.15, 1.66 + index * 0.10), horse2, rot=(-0.3, 0, 0), sides=4)
    cone("Tail", 0.10, 0.02, 0.62, (0, -0.78, 1.12), horse2, rot=(0.85, 0, 0), sides=5)
    box("SaddleCloth", (0.64, 0.74, 0.36), (0, -0.06, 1.30), cloth, bev=0.03)
    box("SaddleClothTrim", (0.66, 0.12, 0.30), (0, -0.06, 1.26), flag)
    box("Saddle", (0.46, 0.58, 0.13), (0, -0.04, 1.51), leather, bev=0.03)
    frustum("RiderTorso", 0.46, 0.36, 0.40, 0.32, 1.54, 1.96, iron)
    box("RiderBand", (0.47, 0.37, 0.05), (0, 0, 1.76), iron2)
    box("RiderBelt", (0.50, 0.40, 0.09), (0, 0, 1.55), leather, bev=0.02)
    for side in (-1, 1):
        box("RiderPauldron", (0.22, 0.28, 0.11), (side * 0.30, 0.0, 1.94), iron, rot=(0, side * 0.3, 0), bev=0.02)
        box("RiderArm", (0.10, 0.30, 0.10), (side * 0.28, 0.16, 1.78), cloth, rot=(0.5, 0, 0))
    ico("RiderHead", 0.145, (0, -0.01, 2.13), skin, subdiv=1)
    ico("RiderHelmet", 0.175, (0, -0.02, 2.18), iron, subdiv=1, scale=(1, 1, 0.86))
    box("RiderBrow", (0.32, 0.29, 0.05), (0, 0.0, 2.09), bronze, bev=0.012)
    cone("RiderPlume", 0.055, 0.0, 0.26, (0, -0.03, 2.42), flag, sides=5)
    box("RiderCape", (0.44, 0.05, 0.62), (0, -0.30, 1.82), cloth, rot=(-0.32, 0, 0), bev=0.015)
    cyl("Lance", 0.028, 2.35, (0.34, 0.50, 2.02), wood, rot=(-0.72, 0, 0), sides=6)
    cone("LanceTip", 0.06, 0.0, 0.26, (0.34, 1.32, 2.86), iron, rot=(-0.72, 0, 0), sides=5, scale=(0.5, 1, 1))
    box("Pennant", (0.03, 0.34, 0.20), (0.34, 1.00, 2.50), flag, rot=(-0.2, 0, 0))
    export("cavalry")


def build_wolf():
    clear()
    fur = mat("Fur", FUR, 0.95)
    fur2 = mat("FurLight", FUR_LIGHT, 0.95)
    fur3 = mat("FurDark", FUR_DARK, 0.95)
    eye = mat("Eye", EYE_CYAN, 0.3)
    tooth = mat("Tooth", (232, 228, 214), 0.5)
    nose = mat("Nose", (24, 26, 32), 0.6)
    box("Chest", (0.62, 0.58, 0.60), (0, 0.40, 0.84), fur, bev=0.07)
    box("Waist", (0.48, 0.58, 0.46), (0, -0.10, 0.82), fur, bev=0.05)
    box("Haunch", (0.58, 0.52, 0.56), (0, -0.58, 0.82), fur, bev=0.06)
    box("Belly", (0.40, 0.92, 0.14), (0, -0.02, 0.53), fur2, bev=0.03)
    for index in range(7):
        angle = (index - 3) * 0.42
        cone("Ruff", 0.13, 0.0, 0.38, (math.sin(angle) * 0.34, 0.60, 0.98 + math.cos(angle) * 0.24), fur3,
             rot=(math.pi / 2 + 0.35, 0, -angle), sides=4)
    box("Head", (0.40, 0.36, 0.36), (0, 0.88, 1.02), fur, bev=0.05)
    box("Snout", (0.22, 0.32, 0.20), (0, 1.15, 0.94), fur, bev=0.03)
    ico("Nose", 0.055, (0, 1.31, 0.97), nose, subdiv=1)
    box("Jaw", (0.18, 0.28, 0.09), (0, 1.10, 0.82), fur3, bev=0.02)
    for side in (-1, 1):
        cone("Ear", 0.095, 0.0, 0.30, (side * 0.14, 0.86, 1.28), fur3, rot=(0, side * 0.2, 0), sides=4)
        ico("Eye", 0.048, (side * 0.135, 1.02, 1.09), eye, subdiv=1)
        cone("Fang", 0.030, 0.0, 0.12, (side * 0.075, 1.25, 0.86), tooth, rot=(math.pi, 0, 0), sides=4)
        cone("FangLow", 0.026, 0.0, 0.10, (side * 0.06, 1.20, 0.83), tooth, sides=4)
        for front in (-1, 1):
            box("LegUp", (0.16, 0.19, 0.44), (side * 0.24, front * 0.44, 0.46), fur, bev=0.03)
            box("LegLow", (0.11, 0.13, 0.32), (side * 0.24, front * 0.46, 0.18), fur3, bev=0.02)
            box("Paw", (0.15, 0.21, 0.10), (side * 0.24, front * 0.50, 0.05), fur3, bev=0.02)
    for index in range(5):
        cone("Ridge", 0.085, 0.0, 0.26, (0, -0.42 + index * 0.26, 1.10), fur3, rot=(-0.4, 0, 0), sides=4)
    cone("Tail1", 0.14, 0.05, 0.50, (0, -0.90, 0.96), fur3, rot=(0.95, 0, 0), sides=6)
    cone("Tail2", 0.09, 0.02, 0.40, (0, -1.06, 1.22), fur, rot=(1.25, 0, 0), sides=5)
    export("wolf")


def build_boss():
    clear()
    iron = mat("Armor", IRON, 0.5, 0.35)
    iron2 = mat("ArmorTrim", IRON_LIGHT, 0.45, 0.4)
    bronze = mat("Bronze", BRONZE, 0.35, 0.65)
    bronze2 = mat("BronzeDark", BRONZE_DARK, 0.45, 0.55)
    crimson = mat("Crimson", RED_DEEP, 0.92)
    flag = mat("Flag", RED_BRIGHT, 0.9)
    skin = mat("Skin", SKIN, 0.8)
    dark = mat("Dark", LEATHER_DARK, 0.9)
    steel = mat("Steel", STEEL, 0.35, 0.7)
    for side in (-1, 1):
        box("Boot", (0.34, 0.44, 0.22), (side * 0.34, 0.06, 0.11), dark, bev=0.04)
        frustum("Shin", 0.32, 0.34, 0.28, 0.30, 0.22, 1.10, iron, center=(side * 0.34, 0))
    frustum("Robe", 1.02, 0.80, 0.86, 0.68, 1.02, 1.62, crimson)
    box("TassetF", (0.62, 0.09, 0.66), (0, 0.40, 1.32), iron, rot=(0.14, 0, 0), bev=0.03)
    box("TassetB", (0.62, 0.09, 0.66), (0, -0.40, 1.32), iron, rot=(-0.14, 0, 0), bev=0.03)
    for side in (-1, 1):
        box("TassetS", (0.09, 0.62, 0.62), (side * 0.46, 0, 1.32), iron, rot=(0, -side * 0.14, 0), bev=0.03)
    frustum("Torso1", 0.74, 0.56, 0.72, 0.54, 1.58, 1.90, iron)
    box("TorsoLine", (0.75, 0.57, 0.06), (0, 0, 1.90), iron2)
    frustum("Torso2", 0.72, 0.54, 0.78, 0.58, 1.93, 2.28, iron)
    box("TorsoLine2", (0.79, 0.59, 0.06), (0, 0, 2.28), iron2)
    frustum("Torso3", 0.78, 0.58, 0.66, 0.48, 2.31, 2.56, iron)
    cyl("Mirror", 0.16, 0.07, (0, 0.30, 2.12), bronze, rot=(math.pi / 2, 0, 0), sides=10)
    box("Belt", (0.82, 0.62, 0.14), (0, 0, 1.60), bronze2, bev=0.03)
    box("Buckle", (0.20, 0.08, 0.18), (0, 0.32, 1.60), bronze)
    for side in (-1, 1):
        box("Pauldron1", (0.40, 0.52, 0.20), (side * 0.56, 0.0, 2.56), iron, rot=(0, side * 0.30, 0), bev=0.04)
        box("Pauldron2", (0.32, 0.44, 0.15), (side * 0.68, 0.0, 2.38), iron2, rot=(0, side * 0.58, 0), bev=0.03)
        cone("Spike", 0.09, 0.0, 0.34, (side * 0.66, 0.0, 2.80), bronze, rot=(0, side * 0.35, 0), sides=5)
        box("UpperArm", (0.20, 0.24, 0.48), (side * 0.56, 0.04, 2.20), iron, rot=(0.16, 0, 0), bev=0.03)
        box("Bracer", (0.18, 0.42, 0.18), (side * 0.52, 0.34, 1.96), iron2, rot=(0.55, 0, side * -0.12), bev=0.03)
        ico("Hand", 0.11, (side * 0.46, 0.58, 1.82), skin, subdiv=1)
    ico("Head", 0.225, (0, 0.02, 2.84), skin, subdiv=1, scale=(0.95, 0.95, 1.05))
    ico("Helmet", 0.275, (0, 0.0, 2.92), iron, subdiv=1, scale=(1.0, 1.0, 0.86))
    box("BrowBand", (0.52, 0.48, 0.09), (0, 0.03, 2.80), bronze, bev=0.02)
    box("NeckGuard", (0.50, 0.15, 0.34), (0, -0.22, 2.70), iron, rot=(0.22, 0, 0), bev=0.03)
    for side in (-1, 1):
        box("Cheek", (0.10, 0.32, 0.30), (side * 0.25, -0.05, 2.72), iron, bev=0.02)
        cone("HornLow", 0.075, 0.035, 0.30, (side * 0.30, 0.04, 3.14), bronze, rot=(0, side * 0.55, 0), sides=6)
        cone("HornUp", 0.055, 0.0, 0.30, (side * 0.42, 0.04, 3.38), bronze, rot=(0, side * 0.15, 0), sides=6)
    cone("Plume", 0.09, 0.0, 0.34, (0, -0.02, 3.32), flag, sides=6)
    box("Cape", (0.96, 0.09, 1.55), (0, -0.52, 1.98), crimson, rot=(-0.14, 0, 0), bev=0.03)
    box("CapeEdge", (0.96, 0.10, 0.14), (0, -0.66, 1.24), flag, rot=(-0.14, 0, 0))
    for side in (-1, 1):
        for offset in (-0.16, 0.16):
            cyl("BackFlagPole", 0.022, 1.30, (side * 0.42 + offset, -0.52, 3.10), dark, rot=(0.25, side * 0.28, 0), sides=5)
            box("BackFlag", (0.30, 0.02, 0.36), (side * 0.56 + offset, -0.72, 3.56), flag, rot=(0.2, side * 0.28, 0))
    cyl("Halberd", 0.048, 3.5, (1.05, 0.36, 1.95), dark, sides=6)
    cone("HalberdTip", 0.075, 0.0, 0.36, (1.05, 0.36, 3.86), steel, sides=5)
    box("HalberdBlade", (0.07, 0.34, 0.86), (1.05, 0.42, 3.36), steel, bev=0.015)
    box("HalberdAxe", (0.56, 0.10, 0.62), (0.80, 0.42, 3.12), steel, bev=0.02)
    box("HalberdCollar", (0.16, 0.16, 0.14), (1.05, 0.38, 2.98), bronze, bev=0.02)
    export("boss")


def build_beacon():
    clear()
    stone = mat("Stone", STONE, 0.9)
    stone_l = mat("StoneLight", STONE_LIGHT, 0.9)
    stone_d = mat("StoneDark", STONE_DARK, 0.95)
    wood = mat("Wood", WOOD_DARK, 0.9)
    ember = mat("Ember", EMBER, 0.9)
    bronze = mat("Bronze", BRONZE, 0.4, 0.6)
    box("Plinth", (2.6, 2.6, 0.30), (0, 0, 0.15), stone_d, bev=0.04)
    for side in (-1, 1):
        box("WallLR", (0.32, 2.30, 0.95), (side * 1.00, 0, 0.78), stone, bev=0.03)
        box("WallFB", (2.30, 0.32, 0.95), (0, side * 1.00, 0.78), stone, bev=0.03)
        for pos in (-0.82, -0.28, 0.28, 0.82):
            box("MerlonLR", (0.34, 0.36, 0.34), (side * 1.00, pos, 1.42), stone_l, bev=0.025)
            box("MerlonFB", (0.36, 0.34, 0.34), (pos, side * 1.00, 1.42), stone_l, bev=0.025)
    box("Pit", (1.74, 1.74, 0.18), (0, 0, 0.34), ember, bev=0.02)
    ico("Coals", 0.62, (0, 0, 0.52), ember, subdiv=1, scale=(1, 1, 0.38))
    for angle in (0.55, -0.55):
        cyl("Log", 0.11, 1.35, (0, 0, 0.66), wood, rot=(0.2, 0, angle), sides=6)
    cyl("Log2", 0.10, 1.25, (0, 0, 0.72), wood, rot=(0.3, 0.3, 1.4), sides=6)
    cyl("Brazier", 0.30, 0.36, (0, 0, 0.72), bronze, sides=8)
    export("beacon")


def build_tower():
    clear()
    stone = mat("Stone", STONE, 0.9)
    stone_l = mat("StoneLight", STONE_LIGHT, 0.9)
    stone_d = mat("StoneDark", STONE_DARK, 0.95)
    wood = mat("Wood", WOOD, 0.85)
    wood_d = mat("WoodDark", WOOD_DARK, 0.9)
    roof = mat("Roof", ROOF, 0.85)
    dark = mat("Dark", (28, 30, 36), 0.9)
    bronze = mat("Bronze", BRONZE, 0.35, 0.65)
    box("Plinth", (2.6, 2.6, 0.35), (0, 0, 0.175), stone_d, bev=0.04)
    box("Base", (2.1, 2.1, 2.3), (0, 0, 1.50), stone, bev=0.05)
    for sx in (-1, 1):
        for sy in (-1, 1):
            box("Quoin", (0.28, 0.28, 2.3), (sx * 0.92, sy * 0.92, 1.50), stone_d, bev=0.02)
    box("Band", (2.16, 2.16, 0.14), (0, 0, 1.48), stone_d)
    box("Gate", (0.78, 0.14, 1.10), (0, 1.06, 0.90), dark)
    cyl("GateArch", 0.39, 0.14, (0, 1.06, 1.45), dark, rot=(math.pi / 2, 0, 0), sides=10)
    for side in (-1, 1):
        box("Slit", (0.10, 0.06, 0.48), (side * 0.55, 1.06, 2.10), dark)
    box("Gallery", (2.55, 2.55, 0.16), (0, 0, 2.74), wood, bev=0.03)
    for sx in (-1, 1):
        for sy in (-1, 1):
            box("Post", (0.14, 0.14, 0.52), (sx * 1.05, sy * 1.05, 3.05), wood_d, bev=0.02)
    for side in (-1, 1):
        box("RailFB", (2.1, 0.08, 0.12), (0, side * 1.10, 3.02), wood_d)
        box("RailLR", (0.08, 2.1, 0.12), (side * 1.10, 0, 3.02), wood_d)
    frustum("RoofLow", 2.85, 2.85, 1.45, 1.45, 3.30, 3.92, roof)
    for sx in (-1, 1):
        for sy in (-1, 1):
            box("EaveTip", (0.42, 0.16, 0.12), (sx * 1.42, sy * 1.42, 3.36), roof, rot=(0, sx * -0.35, sy * 0.35 if sx > 0 else sy * -0.35))
    frustum("RoofUp", 1.55, 1.55, 0.20, 0.20, 3.90, 4.50, roof)
    box("Ridge", (0.55, 0.12, 0.14), (0, 0, 4.30), roof)
    cone("Finial", 0.085, 0.0, 0.42, (0, 0, 4.72), bronze, sides=6)
    box("Plaque", (0.52, 0.06, 0.24), (0, 1.10, 2.42), bronze, bev=0.015)
    export("tower")


def build_rampart():
    clear()
    stone = mat("Stone", STONE, 0.9)
    stone_l = mat("StoneLight", STONE_LIGHT, 0.9)
    stone_d = mat("StoneDark", STONE_DARK, 0.95)
    box("Plinth", (4.0, 0.68, 0.26), (0, 0, 0.13), stone_d, bev=0.03)
    box("Wall", (4.0, 0.52, 0.95), (0, 0, 0.73), stone, bev=0.03)
    for index in range(4):
        x = -1.5 + index
        box("Brick", (0.52, 0.07, 0.24), (x, 0.28, 0.50), stone_d if index % 2 else stone_l)
        box("Merlon", (0.56, 0.52, 0.44), (x, 0, 1.72), stone, bev=0.03)
        box("MerlonCap", (0.62, 0.58, 0.09), (x, 0, 1.98), stone_l, bev=0.02)
    box("StringCourse", (4.0, 0.58, 0.08), (0, 0, 1.225), stone_d)
    export("rampart")


def build_banner():
    clear()
    wood = mat("Wood", WOOD_DARK, 0.9)
    cloth = mat("Cloth", CLOTH, 0.95)
    bronze = mat("Bronze", BRONZE, 0.35, 0.65)
    crimson = mat("Crimson", RED_BRIGHT, 0.9)
    box("Base", (0.42, 0.42, 0.22), (0, 0, 0.11), (stone := mat("Stone", STONE_DARK, 0.9)), bev=0.03)
    cyl("Pole", 0.045, 4.4, (0, 0, 2.3), wood, sides=7)
    cone("Finial", 0.10, 0.0, 0.34, (0, 0, 4.62), bronze, sides=6)
    cyl("Ring", 0.07, 0.06, (0, 0, 4.42), bronze, sides=7)
    box("Crossbar", (1.42, 0.055, 0.055), (0.66, 0, 4.16), wood)
    box("Cloth", (1.30, 0.035, 0.88), (0.70, 0, 3.66), cloth)
    box("Emblem", (0.42, 0.06, 0.42), (0.70, 0, 3.72), bronze)
    box("EmblemInner", (0.24, 0.07, 0.24), (0.70, 0, 3.72), cloth)
    box("Trim", (1.30, 0.045, 0.10), (0.70, 0, 3.18), crimson)
    for x in (0.28, 1.12):
        box("Tail", (0.14, 0.04, 0.14), (x, 0, 3.10), cloth, rot=(0, 0.78, 0))
    export("banner")


def build_mountain():
    clear()
    rock = mat("Rock", ROCK, 0.95)
    rock_l = mat("RockLight", ROCK_LIGHT, 0.95)
    rock_d = mat("RockDark", ROCK_DARK, 0.95)
    cone("Peak", 1.0, 0.0, 1.0, (0, 0, 0.5), rock, sides=6)
    cone("Peak2", 0.68, 0.0, 0.78, (0.60, 0.22, 0.39), rock_l, sides=5)
    cone("Peak3", 0.52, 0.0, 0.62, (-0.58, -0.12, 0.31), rock_d, sides=5)
    export("mountain")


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


def build_pine():
    clear()
    trunk = mat("Trunk", WOOD_DARK, 0.9)
    pine = mat("Pine", PINE, 0.93)
    pine_l = mat("PineLight", PINE_LIGHT, 0.93)
    cyl("Trunk", 0.12, 0.75, (0, 0, 0.375), trunk, sides=6)
    cone("Tier1", 0.66, 0.0, 0.92, (0, 0, 1.02), pine, sides=6)
    cone("Tier2", 0.50, 0.0, 0.82, (0, 0, 1.58), pine_l, sides=6)
    cone("Tier3", 0.34, 0.0, 0.72, (0, 0, 2.08), pine, sides=6)
    export("pine")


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
    frustum("Bowl", 0.30, 0.30, 0.52, 0.52, 0.80, 1.06, bronze)
    box("BowlRim", (0.56, 0.56, 0.06), (0, 0, 1.06), bronze_d, bev=0.02)
    ico("Coals", 0.25, (0, 0, 1.06), ember, subdiv=1, scale=(1, 1, 0.4))
    export("brazier")


for builder in (
    build_player, build_crossbow, build_infantry, build_cavalry, build_wolf,
    build_boss, build_beacon, build_tower, build_rampart, build_banner,
    build_mountain, build_arrow, build_pine, build_rock, build_brazier,
):
    builder()
