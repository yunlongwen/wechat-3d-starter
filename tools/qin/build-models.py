import math
from pathlib import Path

import bpy

OUT = Path(__file__).resolve().parent / "assets"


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


def box(name, size, loc, material, rot=(0, 0, 0)):
    bpy.ops.mesh.primitive_cube_add(size=1, location=loc, rotation=rot)
    obj = bpy.context.object
    obj.scale = size
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    return _label(obj, name, material)


def cone(name, r1, r2, depth, loc, material, rot=(0, 0, 0), sides=6):
    bpy.ops.mesh.primitive_cone_add(vertices=sides, radius1=r1, radius2=r2, depth=depth, location=loc, rotation=rot)
    return _label(bpy.context.object, name, material)


def ico(name, radius, loc, material, subdiv=1, scale=(1, 1, 1), rot=(0, 0, 0)):
    bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=subdiv, radius=radius, location=loc, rotation=rot)
    obj = bpy.context.object
    obj.scale = scale
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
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
    iron = mat("Armor", (44, 52, 66), 0.55, 0.35)
    bronze = mat("Bronze", (205, 152, 52), 0.35, 0.7)
    skin = mat("Skin", (224, 168, 122), 0.8)
    tunic = mat("Tunic", (128, 42, 34), 0.9)
    legs = mat("Legs", (40, 42, 52), 0.9)
    for side in (-1, 1):
        box("Boot", (0.17, 0.25, 0.58), (side * 0.15, 0.0, 0.29), legs)
    cone("Tunic", 0.36, 0.27, 0.44, (0, 0, 0.80), tunic, sides=8)
    cone("Chest", 0.30, 0.34, 0.48, (0, 0, 1.16), iron, sides=8)
    cone("Belt", 0.32, 0.32, 0.09, (0, 0, 0.95), bronze, sides=8)
    for side in (-1, 1):
        ico("Pauldron", 0.16, (side * 0.33, 0.0, 1.36), iron, subdiv=1, scale=(1.0, 0.9, 0.8))
        box("Arm", (0.13, 0.42, 0.13), (side * 0.30, 0.16, 1.18), iron, rot=(0.15, 0, 0))
        ico("Hand", 0.08, (side * 0.20, 0.38, 1.14), skin, subdiv=1)
    ico("Head", 0.17, (0, 0.02, 1.52), skin, subdiv=1)
    ico("Helmet", 0.195, (0, 0.01, 1.56), iron, subdiv=1, scale=(1.0, 1.0, 0.82))
    cone("Crest", 0.055, 0.0, 0.20, (0, 0.02, 1.80), bronze, sides=6)
    box("NeckGuard", (0.30, 0.10, 0.16), (0, -0.14, 1.42), iron)
    export("player")


def build_crossbow():
    clear()
    wood = mat("Wood", (96, 60, 36), 0.85)
    bronze = mat("Bronze", (205, 152, 52), 0.35, 0.7)
    string = mat("String", (214, 210, 190), 0.6)
    bolt = mat("Bolt", (200, 168, 78), 0.5, 0.3)
    box("Stock", (0.10, 0.86, 0.10), (0, 0.22, 0.0), wood)
    box("StockRear", (0.12, 0.22, 0.08), (0, -0.24, -0.02), wood)
    for side in (-1, 1):
        box("Limb", (0.44, 0.075, 0.075), (side * 0.24, 0.53, 0.03), wood, rot=(0, 0, -side * 0.30))
    box("String", (1.04, 0.025, 0.025), (0, 0.48, 0.03), string)
    box("Mount", (0.18, 0.12, 0.13), (0, 0.60, 0.02), bronze)
    box("Grip", (0.09, 0.10, 0.17), (0, -0.10, -0.10), bronze)
    cone("Bolt", 0.025, 0.025, 0.60, (0, 0.36, 0.085), bolt, rot=(-math.pi / 2, 0, 0), sides=5)
    cone("BoltTip", 0.05, 0.0, 0.16, (0, 0.72, 0.085), bronze, rot=(-math.pi / 2, 0, 0), sides=5)
    export("crossbow")


def build_infantry():
    clear()
    tunic = mat("Tunic", (150, 62, 46), 0.9)
    iron = mat("Iron", (110, 116, 126), 0.5, 0.4)
    skin = mat("Skin", (218, 162, 118), 0.8)
    wood = mat("Wood", (116, 78, 48), 0.9)
    bronze = mat("Bronze", (192, 142, 52), 0.4, 0.6)
    dark = mat("Dark", (42, 44, 50), 0.9)
    for side in (-1, 1):
        box("Leg", (0.16, 0.22, 0.54), (side * 0.14, 0, 0.27), dark)
    cone("Tunic", 0.33, 0.26, 0.60, (0, 0, 0.86), tunic, sides=8)
    for side in (-1, 1):
        box("Arm", (0.11, 0.34, 0.11), (side * 0.30, 0.10, 1.00), tunic, rot=(0.15, 0, 0))
    ico("Head", 0.16, (0, 0.01, 1.36), skin, subdiv=1)
    cone("Helmet", 0.19, 0.075, 0.26, (0, 0.0, 1.52), iron, sides=7)
    cone("Spike", 0.035, 0.0, 0.14, (0, 0, 1.72), iron, sides=5)
    cone("Spear", 0.028, 0.028, 1.90, (0.38, 0.10, 1.22), wood, sides=5)
    cone("SpearTip", 0.06, 0.0, 0.24, (0.38, 0.10, 2.29), iron, sides=5)
    bpy.ops.mesh.primitive_cylinder_add(vertices=8, radius=0.30, depth=0.07, location=(-0.38, 0.24, 0.96), rotation=(math.pi / 2, 0, 0))
    _label(bpy.context.object, "Shield", wood)
    ico("ShieldBoss", 0.085, (-0.38, 0.29, 0.96), bronze, subdiv=1)
    export("infantry")


def build_cavalry():
    clear()
    horse = mat("Horse", (98, 66, 44), 0.9)
    mane = mat("Mane", (42, 32, 26), 0.95)
    rider = mat("Rider", (56, 110, 168), 0.9)
    iron = mat("Iron", (110, 116, 126), 0.5, 0.4)
    skin = mat("Skin", (218, 162, 118), 0.8)
    wood = mat("Wood", (0.34, 0.23, 0.14), 0.9)
    bronze = mat("Bronze", (192, 142, 52), 0.4, 0.6)
    box("Body", (0.52, 1.25, 0.52), (0, 0, 1.14), horse)
    box("Chest", (0.58, 0.45, 0.60), (0, 0.45, 1.17), horse)
    box("Neck", (0.28, 0.30, 0.64), (0, 0.70, 1.52), horse, rot=(-0.50, 0, 0))
    box("Head", (0.25, 0.48, 0.27), (0, 1.00, 1.76), horse, rot=(-0.25, 0, 0))
    for side in (-1, 1):
        cone("Ear", 0.055, 0.0, 0.18, (side * 0.10, 0.86, 2.00), mane, sides=4)
        for front in (-1, 1):
            box("Leg", (0.15, 0.16, 0.92), (side * 0.20, front * 0.46, 0.46), horse)
            box("Hoof", (0.17, 0.18, 0.12), (side * 0.20, front * 0.46, 0.06), mane)
    cone("Tail", 0.09, 0.02, 0.62, (0, -0.74, 1.18), mane, rot=(0.75, 0, 0), sides=5)
    box("Saddle", (0.58, 0.70, 0.13), (0, -0.05, 1.46), mane)
    cone("RiderTorso", 0.24, 0.20, 0.55, (0, -0.05, 1.82), rider, sides=7)
    for side in (-1, 1):
        box("RiderArm", (0.10, 0.32, 0.10), (side * 0.24, 0.10, 1.82), rider, rot=(0.2, 0, 0))
    ico("RiderHead", 0.15, (0, -0.03, 2.20), skin, subdiv=1)
    cone("RiderHelmet", 0.17, 0.07, 0.22, (0, -0.03, 2.32), iron, sides=7)
    cone("RiderCrest", 0.035, 0.0, 0.13, (0, -0.03, 2.50), bronze, sides=5)
    cone("Lance", 0.03, 0.03, 2.0, (0.30, 0.45, 1.95), wood, rot=(-0.85, 0, 0), sides=5)
    cone("LanceTip", 0.06, 0.0, 0.24, (0.30, 1.21, 2.68), bronze, rot=(-0.85, 0, 0), sides=5)
    box("Pennant", (0.03, 0.28, 0.18), (0.30, 0.98, 2.30), rider)
    export("cavalry")


def build_wolf():
    clear()
    fur = mat("Fur", (92, 100, 118), 0.95)
    belly = mat("Belly", (156, 168, 186), 0.95)
    dark = mat("Dark", (40, 42, 50), 0.95)
    eye = mat("Eye", (232, 52, 40), 0.3)
    box("Body", (0.55, 1.35, 0.55), (0, 0, 0.74), fur)
    box("Chest", (0.62, 0.45, 0.62), (0, 0.42, 0.75), fur)
    box("Belly", (0.42, 1.05, 0.14), (0, 0, 0.48), belly)
    box("Head", (0.42, 0.42, 0.40), (0, 0.88, 0.92), fur)
    box("Snout", (0.22, 0.30, 0.20), (0, 1.14, 0.84), fur)
    ico("Nose", 0.055, (0, 1.29, 0.86), dark, subdiv=1)
    for side in (-1, 1):
        cone("Ear", 0.09, 0.0, 0.28, (side * 0.15, 0.86, 1.20), dark, sides=4)
        ico("Eye", 0.05, (side * 0.13, 1.10, 0.98), eye, subdiv=1)
        cone("Fang", 0.03, 0.0, 0.12, (side * 0.07, 1.24, 0.72), belly, rot=(math.pi, 0, 0), sides=4)
        for front in (-1, 1):
            box("Leg", (0.16, 0.18, 0.62), (side * 0.22, front * 0.42, 0.31), fur)
    cone("Tail", 0.12, 0.02, 0.70, (0, -0.82, 0.88), fur, rot=(0.85, 0, 0), sides=5)
    for index in range(3):
        cone("Ridge", 0.07, 0.0, 0.22, (0, -0.30 + index * 0.30, 1.05), dark, sides=4)
    export("wolf")


def build_boss():
    clear()
    armor = mat("Armor", (48, 54, 70), 0.5, 0.4)
    bronze = mat("Bronze", (205, 152, 52), 0.35, 0.7)
    crimson = mat("Crimson", (136, 36, 38), 0.9)
    skin = mat("Skin", (214, 156, 110), 0.8)
    dark = mat("Dark", (32, 34, 40), 0.9)
    steel = mat("Steel", (152, 164, 180), 0.35, 0.7)
    for side in (-1, 1):
        box("Leg", (0.32, 0.42, 1.15), (side * 0.34, 0, 0.58), dark)
    cone("Skirt", 0.72, 0.60, 0.60, (0, 0, 1.35), armor, sides=8)
    cone("Torso", 0.62, 0.74, 0.85, (0, 0, 1.95), armor, sides=8)
    cone("Belt", 0.68, 0.68, 0.14, (0, 0, 1.72), bronze, sides=8)
    for side in (-1, 1):
        ico("Pauldron", 0.32, (side * 0.78, 0.0, 2.32), armor, subdiv=1, scale=(1, 0.9, 0.8))
        box("Arm", (0.24, 0.62, 0.24), (side * 0.74, 0.26, 1.95), armor, rot=(0.2, 0, 0))
        ico("Hand", 0.14, (side * 0.66, 0.56, 1.78), skin, subdiv=1)
    ico("Head", 0.30, (0, 0.02, 2.62), skin, subdiv=1)
    cone("Helmet", 0.34, 0.14, 0.42, (0, 0.0, 2.84), armor, sides=8)
    for side in (-1, 1):
        cone("Horn", 0.075, 0.0, 0.45, (side * 0.32, 0.04, 3.02), bronze, rot=(0, side * 0.55, 0), sides=5)
    box("Cape", (1.02, 0.10, 1.55), (0, -0.44, 1.85), crimson, rot=(0.12, 0, 0))
    cone("Halberd", 0.05, 0.05, 3.2, (1.02, 0.30, 1.85), dark, sides=5)
    box("HalberdBlade", (0.07, 0.16, 0.80), (1.02, 0.36, 3.30), steel)
    box("HalberdAxe", (0.46, 0.09, 0.52), (0.80, 0.36, 3.14), steel)
    export("boss")


def build_beacon():
    clear()
    stone = mat("Stone", (132, 136, 142), 0.9)
    stone_dark = mat("StoneDark", (98, 102, 109), 0.95)
    bronze = mat("Bronze", (200, 148, 52), 0.4, 0.65)
    ember = mat("Ember", (86, 40, 18), 0.9)
    box("Base", (2.2, 2.2, 0.50), (0, 0, 0.25), stone_dark)
    box("Mid", (1.7, 1.7, 0.55), (0, 0, 0.78), stone)
    box("Top", (1.25, 1.25, 0.55), (0, 0, 1.33), stone)
    for sx in (-1, 1):
        for sy in (-1, 1):
            box("Corner", (0.24, 0.24, 0.30), (sx * 0.50, sy * 0.50, 1.74), stone_dark)
    cone("Brazier", 0.30, 0.48, 0.35, (0, 0, 1.80), bronze, sides=8)
    ico("Coals", 0.30, (0, 0, 1.94), ember, subdiv=1, scale=(1, 1, 0.5))
    for step in range(3):
        box("Step", (0.9, 0.35, 0.16), (0, 1.16 + step * 0.30, 0.42 - step * 0.14), stone_dark)
    export("beacon")


def build_tower():
    clear()
    stone = mat("Stone", (126, 130, 137), 0.9)
    stone_dark = mat("StoneDark", (92, 96, 103), 0.95)
    wood = mat("Wood", (86, 58, 34), 0.9)
    roof = mat("Roof", (46, 50, 60), 0.85)
    dark = mat("Dark", (30, 30, 36), 0.9)
    bronze = mat("Bronze", (200, 148, 52), 0.4, 0.65)
    box("Base", (1.9, 1.9, 2.2), (0, 0, 1.1), stone)
    box("Plinth", (2.1, 2.1, 0.30), (0, 0, 0.15), stone_dark)
    box("Gallery", (1.55, 1.55, 0.55), (0, 0, 2.45), wood)
    for side in (-1, 1):
        box("Window", (0.26, 0.06, 0.55), (0, side * 0.96, 1.45 if side > 0 else 1.45), dark)
    cone("Roof", 1.66, 0.10, 0.95, (0, 0, 3.18), roof, rot=(0, 0, math.pi / 4), sides=4)
    cone("Finial", 0.075, 0.0, 0.38, (0, 0, 3.78), bronze, sides=5)
    export("tower")


def build_rampart():
    clear()
    stone = mat("Stone", (126, 130, 137), 0.9)
    stone_dark = mat("StoneDark", (92, 96, 103), 0.95)
    box("Wall", (4.0, 0.50, 0.95), (0, 0, 0.475), stone)
    box("Plinth", (4.0, 0.64, 0.24), (0, 0, 0.12), stone_dark)
    for index in range(4):
        box("Merlon", (0.55, 0.50, 0.44), (-1.5 + index, 0, 1.17), stone)
    export("rampart")


def build_banner():
    clear()
    wood = mat("Wood", (70, 48, 30), 0.9)
    cloth = mat("Cloth", (26, 26, 34), 0.95)
    bronze = mat("Bronze", (200, 148, 52), 0.4, 0.65)
    crimson = mat("Crimson", (150, 40, 36), 0.9)
    cone("Pole", 0.05, 0.05, 4.2, (0, 0, 2.1), wood, sides=6)
    cone("Finial", 0.09, 0.0, 0.28, (0, 0, 4.34), bronze, sides=5)
    box("Crossbar", (1.25, 0.055, 0.055), (0.58, 0, 3.95), wood)
    box("Cloth", (1.15, 0.03, 0.78), (0.62, 0, 3.52), cloth)
    box("Emblem", (0.34, 0.05, 0.34), (0.62, 0, 3.56), bronze)
    box("Trim", (1.15, 0.04, 0.10), (0.62, 0, 3.11), crimson)
    export("banner")


def build_mountain():
    clear()
    rock = mat("Rock", (74, 94, 120), 0.95)
    rock2 = mat("Rock2", (60, 78, 102), 0.95)
    cone("Peak", 1.0, 0.0, 1.0, (0, 0, 0.5), rock, sides=6)
    cone("Peak2", 0.62, 0.0, 0.72, (0.62, 0.30, 0.36), rock2, sides=5)
    export("mountain")


def build_arrow():
    clear()
    shaft = mat("Shaft", (98, 68, 38), 0.9)
    tip = mat("Tip", (216, 176, 66), 0.35, 0.7)
    fletch = mat("Fletch", (164, 44, 36), 0.9)
    cone("Shaft", 0.032, 0.032, 0.80, (0, 0, 0), shaft, rot=(-math.pi / 2, 0, 0), sides=5)
    cone("Tip", 0.075, 0.0, 0.24, (0, 0.50, 0), tip, rot=(-math.pi / 2, 0, 0), sides=5)
    box("FinA", (0.02, 0.18, 0.13), (0, -0.33, 0), fletch)
    box("FinB", (0.13, 0.18, 0.02), (0, -0.33, 0), fletch)
    export("arrow")


for builder in (
    build_player, build_crossbow, build_infantry, build_cavalry, build_wolf,
    build_boss, build_beacon, build_tower, build_rampart, build_banner,
    build_mountain, build_arrow,
):
    builder()
