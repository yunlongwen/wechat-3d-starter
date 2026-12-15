from pathlib import Path
import math
import bpy
import bmesh

OUT_DIR = Path(__file__).resolve().parents[1] / "client/assets/resources/daqin"
OUT_DIR.mkdir(parents=True, exist_ok=True)


def reset_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def make_mat(name, rgb, roughness=0.65, metallic=0.0):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    bsdf = mat.node_tree.nodes.get("Principled BSDF")
    if bsdf:
        bsdf.inputs["Base Color"].default_value = (*rgb, 1.0)
        bsdf.inputs["Roughness"].default_value = roughness
        bsdf.inputs["Metallic"].default_value = metallic
    mat.diffuse_color = (*rgb, 1.0)
    return mat


def add_bevel(obj, width=0.025, segments=1):
    bpy.context.view_layer.objects.active = obj
    mod = obj.modifiers.new("Bevel", "BEVEL")
    mod.width = width
    mod.segments = segments
    bpy.ops.object.modifier_apply(modifier=mod.name)


def add_box(name, loc, dims, mat, rot=(0, 0, 0), bevel=0.02):
    bpy.ops.mesh.primitive_cube_add(size=1.0, location=loc, rotation=rot)
    obj = bpy.context.object
    obj.name = name
    obj.dimensions = dims
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    obj.data.materials.append(mat)
    if bevel > 0:
        add_bevel(obj, min(bevel, min(dims) * 0.22), 1)
    return obj


def add_cyl(name, loc, radius, depth, mat, verts=14, rot=(0, 0, 0)):
    bpy.ops.mesh.primitive_cylinder_add(vertices=verts, radius=radius, depth=depth, location=loc, rotation=rot)
    obj = bpy.context.object
    obj.name = name
    obj.data.materials.append(mat)
    return obj


def add_uv_sphere(name, loc, scale, mat, segs=14, rings=10):
    bpy.ops.mesh.primitive_uv_sphere_add(segments=segs, ring_count=rings, radius=0.5, location=loc)
    obj = bpy.context.object
    obj.name = name
    obj.scale = scale
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    obj.data.materials.append(mat)
    return obj


def export_glb(filename):
    path = OUT_DIR / filename
    bpy.ops.export_scene.gltf(filepath=str(path), export_format="GLB", export_yup=True)
    print(f"Exported {path.name}: {path.stat().st_size} bytes")


# 1. Curved Qin River Cargo Boat (unit hull centered at origin, deck at z=0.45 in Blender Z-up -> Y=0.45 in glTF Y-up)
def build_boat():
    reset_scene()
    wood_dark = make_mat("QinDarkWood", (0.19, 0.12, 0.08), roughness=0.72)
    wood_deck = make_mat("QinDeckWood", (0.34, 0.23, 0.14), roughness=0.68)
    crimson = make_mat("QinCrimson", (0.55, 0.11, 0.09), roughness=0.42)
    gold = make_mat("QinGold", (0.85, 0.66, 0.20), roughness=0.30, metallic=0.82)
    black_silk = make_mat("QinBlackFlag", (0.07, 0.07, 0.08), roughness=0.78)

    # Hull body (width ~3.6, length ~4.8 along Y in Blender -> Z in glTF)
    # Build sculpted tapering hull mesh using bmesh
    mesh = bpy.data.meshes.new("HullMesh")
    bm = bmesh.new()
    # Cross-section stations along Y (bow at -Y -> -Z in glTF, stern at +Y -> +Z in glTF)
    stations = [
        (-3.35, 0.12, 0.16, 0.55, 1.05),  # raised pointed bow tip
        (-2.65, 0.85, 1.25, 0.10, 0.68),  # bow flare
        (-2.10, 1.55, 1.88, 0.00, 0.52),  # front cargo bulkhead
        ( 0.00, 1.68, 1.96, 0.00, 0.48),  # midship
        ( 2.15, 1.52, 1.84, 0.00, 0.56),  # rear cargo bulkhead
        ( 2.95, 1.10, 1.48, 0.16, 0.82),  # raised stern deck
    ]
    rings = []
    for y, bw, tw, zb, zt in stations:
        v_bl = bm.verts.new((-bw, y, zb))
        v_br = bm.verts.new(( bw, y, zb))
        v_tr = bm.verts.new(( tw, y, zt))
        v_tl = bm.verts.new((-tw, y, zt))
        rings.append((v_bl, v_br, v_tr, v_tl))
    for i in range(len(rings) - 1):
        a, b = rings[i], rings[i + 1]
        for k in range(4):
            kn = (k + 1) % 4
            bm.faces.new((a[k], a[kn], b[kn], b[k]))
    bm.faces.new(rings[0][::-1])
    bm.faces.new(rings[-1])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(mesh)
    bm.free()
    hull_obj = bpy.data.objects.new("QinHull", mesh)
    bpy.context.collection.objects.link(hull_obj)
    hull_obj.data.materials.append(wood_dark)

    # Recessed flat cargo deck planks at z = 0.44
    for ix in range(-3, 4):
        add_box(f"Plank_{ix}", (ix * 0.46, 0.0, 0.43), (0.43, 4.15, 0.05), wood_deck, bevel=0.008)

    # Crimson gunwale rails + gold rivets along port & starboard
    for side in (-1, 1):
        add_box(f"Rail_{side}", (side * 1.82, 0.0, 0.62), (0.16, 4.35, 0.24), crimson, bevel=0.025)
        add_box(f"Trim_{side}", (side * 1.83, 0.0, 0.76), (0.18, 4.40, 0.05), gold, bevel=0.01)
        for iy in range(-2, 3):
            add_box(f"Stud_{side}_{iy}", (side * 1.92, iy * 0.9, 0.62), (0.05, 0.10, 0.10), gold, bevel=0.01)

    # Decorative bronze dragon-prow ornament at bow tip
    add_box("ProwPillar", (0, -3.32, 1.18), (0.18, 0.24, 0.42), crimson, bevel=0.03)
    add_box("ProwGold", (0, -3.40, 1.44), (0.24, 0.30, 0.16), gold, bevel=0.02)

    # Stern cabin eaves & Qin war banner mast
    add_box("SternDeck", (0, 2.55, 0.86), (2.7, 0.85, 0.22), crimson, bevel=0.03)
    add_box("SternRail", (0, 2.92, 1.06), (2.6, 0.12, 0.24), gold, bevel=0.015)
    add_cyl("Mast", (1.15, 2.55, 1.95), 0.06, 2.2, wood_dark, verts=10)
    add_box("BannerTop", (1.58, 2.55, 2.86), (0.95, 0.05, 0.05), gold, bevel=0.01)
    add_box("QinBanner", (1.58, 2.55, 2.52), (0.92, 0.04, 0.62), black_silk, bevel=0.005)
    add_box("QinBannerGold", (1.58, 2.55, 2.22), (0.94, 0.05, 0.08), gold, bevel=0.005)
    add_box("QinBannerEmblem", (1.58, 2.53, 2.55), (0.28, 0.06, 0.28), gold, rot=(0, math.radians(45), 0), bevel=0.01)

    export_glb("daqin_boat.glb")


# 2. Plump Hemp Grain Bag (1x1x1, base at z=0, centered X/Y)
def build_grain_bag():
    reset_scene()
    hemp = make_mat("HempCloth", (0.76, 0.60, 0.36), roughness=0.88)
    rope = make_mat("Rope", (0.42, 0.25, 0.12), roughness=0.85)
    add_uv_sphere("BagBody", (0, 0, 0.36), (0.82, 0.78, 0.72), hemp, segs=12, rings=8)
    add_cyl("BagNeck", (0, 0, 0.71), 0.16, 0.14, hemp, verts=10)
    add_cyl("BagKnot", (0, 0, 0.64), 0.22, 0.07, rope, verts=12)
    add_cyl("RopeBand", (0, 0, 0.36), 0.42, 0.06, rope, verts=12)
    export_glb("grain_bag.glb")


# 3. Three-legged Bronze Ding Cauldron (2x2x1 footprint -> 1.56 x 1.56 in cell units, centered)
def build_bronze_ding():
    reset_scene()
    bronze = make_mat("BronzePatina", (0.14, 0.42, 0.36), roughness=0.35, metallic=0.78)
    gold = make_mat("BronzeGold", (0.84, 0.66, 0.22), roughness=0.28, metallic=0.85)
    # 4 corner bronze legs
    for sx in (-0.42, 0.42):
        for sy in (-0.42, 0.42):
            add_cyl(f"Leg_{sx}_{sy}", (sx, sy, 0.16), 0.11, 0.32, bronze, verts=10)
    # Main rectangular cauldron body
    add_box("DingBody", (0, 0, 0.48), (1.28, 1.28, 0.46), bronze, bevel=0.05)
    add_box("DingBelt", (0, 0, 0.50), (1.34, 1.34, 0.10), gold, bevel=0.02)
    add_box("DingRim", (0, 0, 0.73), (1.38, 1.38, 0.08), gold, bevel=0.02)
    # Twin upright ears
    for sx in (-0.54, 0.54):
        add_box(f"Ear_{sx}", (sx, 0, 0.88), (0.12, 0.32, 0.24), bronze, bevel=0.02)
    export_glb("bronze_ding.glb")


# 4. Ceramic Sichuan Salt Jar (1x1x1)
def build_salt_jar():
    reset_scene()
    clay = make_mat("SaltClay", (0.85, 0.79, 0.70), roughness=0.55)
    seal = make_mat("CrimsonSeal", (0.68, 0.16, 0.12), roughness=0.45)
    rope = make_mat("JarRope", (0.48, 0.31, 0.16), roughness=0.82)
    add_cyl("JarBase", (0, 0, 0.12), 0.26, 0.24, clay, verts=14)
    add_uv_sphere("JarBelly", (0, 0, 0.38), (0.72, 0.72, 0.62), clay, segs=14, rings=10)
    add_cyl("JarNeck", (0, 0, 0.66), 0.20, 0.14, clay, verts=14)
    add_cyl("JarSeal", (0, 0, 0.74), 0.22, 0.10, seal, verts=14)
    add_cyl("JarCord", (0, 0, 0.64), 0.22, 0.05, rope, verts=14)
    export_glb("salt_jar.glb")


# 5. Bamboo Law Scrolls Bundle (1x2x1 along Y -> Z in glTF)
def build_bamboo_scrolls():
    reset_scene()
    bamboo = make_mat("Bamboo", (0.82, 0.72, 0.46), roughness=0.55)
    ribbon = make_mat("QinRibbon", (0.65, 0.12, 0.11), roughness=0.50)
    jade = make_mat("JadeEnd", (0.32, 0.68, 0.56), roughness=0.25, metallic=0.1)
    # 3 stacked scroll rolls oriented along Y (length 1.45)
    for lx, lz in [(-0.18, 0.20), (0.18, 0.20), (0.0, 0.48)]:
        add_cyl(f"Scroll_{lx}_{lz}", (lx, 0, lz), 0.17, 1.42, bamboo, verts=12, rot=(math.radians(90), 0, 0))
        for sy in (-0.73, 0.73):
            add_cyl(f"Cap_{lx}_{lz}_{sy}", (lx, sy, lz), 0.10, 0.06, jade, verts=10, rot=(math.radians(90), 0, 0))
    for sy in (-0.36, 0.36):
        add_box(f"Ribbon_{sy}", (0, sy, 0.34), (0.72, 0.10, 0.62), ribbon, bevel=0.015)
    export_glb("bamboo_scrolls.glb")


# 6. Shang Yang Fangsheng Standard Measure Box (1x1x1 heavy black & gold)
def build_fangsheng():
    reset_scene()
    obsidian = make_mat("QinLacquer", (0.11, 0.10, 0.10), roughness=0.32, metallic=0.15)
    gold = make_mat("MeasureGold", (0.86, 0.68, 0.22), roughness=0.26, metallic=0.85)
    add_box("BaseChest", (0, 0, 0.26), (0.80, 0.80, 0.52), obsidian, bevel=0.03)
    add_box("GoldTrim", (0, 0, 0.50), (0.84, 0.84, 0.06), gold, bevel=0.01)
    add_box("MeasureCup", (0, 0, 0.65), (0.50, 0.44, 0.24), gold, bevel=0.02)
    add_box("Handle", (0.36, 0, 0.65), (0.22, 0.12, 0.08), gold, bevel=0.01)
    export_glb("shangyang_fangsheng.glb")


# 7. Wood Crate (3x1x1 along X)
def build_wood_crate():
    reset_scene()
    wood = make_mat("PineWood", (0.58, 0.38, 0.20), roughness=0.72)
    frame = make_mat("DarkFrame", (0.32, 0.19, 0.10), roughness=0.75)
    iron = make_mat("IronCorner", (0.22, 0.23, 0.25), roughness=0.40, metallic=0.80)
    add_box("CrateBody", (0, 0, 0.36), (2.22, 0.72, 0.68), wood, bevel=0.02)
    for sx in (-1.04, 0.0, 1.04):
        add_box(f"Rib_{sx}", (sx, 0, 0.36), (0.14, 0.78, 0.74), frame, bevel=0.015)
    for sx in (-1.08, 1.08):
        add_box(f"Clamp_{sx}", (sx, 0, 0.68), (0.16, 0.80, 0.08), iron, bevel=0.01)
    export_glb("wood_crate.glb")


# 8. Qin Crossbow Case (2x1x1 along X)
def build_crossbow_case():
    reset_scene()
    lacquer = make_mat("WeaponLacquer", (0.24, 0.12, 0.10), roughness=0.38)
    gold = make_mat("WeaponGold", (0.85, 0.66, 0.20), roughness=0.28, metallic=0.85)
    add_box("CaseBase", (0, 0, 0.28), (1.46, 0.72, 0.52), lacquer, bevel=0.03)
    add_box("CaseLid", (0, 0, 0.58), (1.50, 0.76, 0.10), lacquer, bevel=0.02)
    # Relief crossbow silhouette on top
    add_box("BowStock", (0, 0, 0.65), (1.10, 0.14, 0.07), gold, bevel=0.01)
    add_box("BowProd", (0.32, 0, 0.65), (0.14, 0.56, 0.07), gold, bevel=0.01)
    for sx in (-0.42, 0.42):
        add_box(f"Clasp_{sx}", (sx, -0.37, 0.46), (0.16, 0.06, 0.22), gold, bevel=0.01)
    export_glb("qin_crossbow_case.glb")


# 9. L-shaped Chariot Frame + Wheel (cells: (0,0,0), (1,0,0), (0,0,1) -> centered around its 2x2 bounding box)
def build_chariot_frame_l():
    reset_scene()
    crimson = make_mat("ChariotRed", (0.62, 0.14, 0.12), roughness=0.45)
    gold = make_mat("ChariotGold", (0.86, 0.68, 0.22), roughness=0.28, metallic=0.85)
    wood = make_mat("WheelWood", (0.45, 0.27, 0.14), roughness=0.70)
    # In local voxel space, cell step = 0.78; center of (0,0),(1,0),(0,1) bbox is (0.39, 0.39)
    # Arm along +X: covers (-0.39..+0.39, -0.39)
    add_box("ArmX", (0.0, -0.39, 0.26), (1.44, 0.56, 0.42), crimson, bevel=0.03)
    # Arm along +Y (glTF +Z): covers (-0.39, -0.39..+0.39)
    add_box("ArmY", (-0.39, 0.0, 0.26), (0.56, 1.44, 0.42), crimson, bevel=0.03)
    # Upright chariot wheel mounted on the corner
    add_cyl("WheelRim", (-0.39, 0.42, 0.44), 0.36, 0.12, wood, verts=16, rot=(0, math.radians(90), 0))
    add_cyl("WheelHub", (-0.39, 0.42, 0.44), 0.12, 0.22, gold, verts=12, rot=(0, math.radians(90), 0))
    add_box("TrimGold", (0.38, -0.39, 0.49), (0.52, 0.58, 0.06), gold, bevel=0.01)
    export_glb("chariot_frame_l.glb")


if __name__ == "__main__":
    build_boat()
    build_grain_bag()
    build_bronze_ding()
    build_salt_jar()
    build_bamboo_scrolls()
    build_fangsheng()
    build_wood_crate()
    build_crossbow_case()
    build_chariot_frame_l()
    print("ALL 9 DAQIN 3D GLB ASSETS BUILT!")
