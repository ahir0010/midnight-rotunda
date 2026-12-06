"""
Bake the Midnight Rotunda's lighting in Cycles.

Input  (from scripts/export-hall.mjs):  blender/in/hall.glb, blender/in/lights.json
Output (consumed by the site):          public/assets/baked/hall.glb       static hall with UV0 (textures) + UV1 (lightmap)
                                        public/assets/baked/lm_<group>.png  lightmaps, sqrt-encoded 8-bit
                                        public/assets/baked/lightmaps.json  per-group decode scale

Run:  blender -b --factory-startup --python blender/bake_hall.py -- [--samples 512] [--groups rotunda,vestibule] [--size-scale 1]

What is baked: full diffuse irradiance (direct + indirect, with soft shadows) from every lamp, the moon
through the oculus and the moonlit lunettes, onto the static architecture and the shelf carcasses.
The ~90k instanced books take part as occluders/bouncers but stay real-time on the site.
"""
import bpy, bmesh, json, math, os, sys, time
import numpy as np
from mathutils import Vector

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
IN_GLB = os.path.join(HERE, "in", "hall.glb")
IN_LIGHTS = os.path.join(HERE, "in", "lights.json")
OUT = os.path.join(ROOT, "public", "assets", "baked")

argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
def arg(name, default):
    return argv[argv.index(name) + 1] if name in argv else default
SAMPLES = int(arg("--samples", "512"))
ONLY = [g for g in arg("--groups", "").split(",") if g]
SIZE_SCALE = float(arg("--size-scale", "1"))

# lightmap resolution per bake group
SIZES = {"rotunda": 4096, "rotunda-shelves": 4096, "vestibule": 2048}
WING_SIZE = 4096
SHELF_KEYS = {"boards", "sides", "backs", "trim"}
METALS = {"brass", "gilt"}  # stay real-time (specular); used as occluders only

# rough linear albedo of each site material (for colour bleeding)
ALBEDO = {
    "wood": (0.085, 0.048, 0.03), "trim": (0.08, 0.045, 0.028), "boards": (0.09, 0.05, 0.032), "sides": (0.08, 0.045, 0.028),
    "featuredBoards": (0.1, 0.057, 0.036), "featuredSides": (0.09, 0.052, 0.033), "featuredTrim": (0.09, 0.052, 0.033),
    "woodDark": (0.03, 0.02, 0.014), "backs": (0.025, 0.017, 0.012), "featuredBacks": (0.02, 0.014, 0.01),
    "plaster": (0.3, 0.27, 0.23), "dome": (0.27, 0.26, 0.24), "marble": (0.5, 0.47, 0.43), "marbleDark": (0.05, 0.045, 0.04),
    "tiles": (0.33, 0.3, 0.26), "parquet": (0.1, 0.06, 0.037), "leatherTop": (0.035, 0.07, 0.035), "books": (0.06, 0.028, 0.02),
    "brass": (0.75, 0.55, 0.28), "gilt": (0.7, 0.5, 0.24), "lunetteGlass": (0.01, 0.015, 0.03),
}
K = 100.0           # global power scale (keeps Cycles well above its light-sampling thresholds)
TO_W = 4 * math.pi / 683.0

def log(*a):
    print("[bake]", *a, flush=True)

# ------------------------------------------------------------------ scene
bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
scene.render.engine = "CYCLES"
prefs = bpy.context.preferences.addons["cycles"].preferences
prefs.compute_device_type = "OPTIX"
prefs.get_devices()
for d in prefs.devices:
    d.use = d.type == "OPTIX"
scene.cycles.device = "GPU"
scene.cycles.samples = SAMPLES
scene.cycles.use_denoising = False
scene.cycles.max_bounces = 6
scene.cycles.diffuse_bounces = 4
scene.cycles.glossy_bounces = 2
scene.cycles.transparent_max_bounces = 2
scene.cycles.light_sampling_threshold = 0.0
scene.cycles.sample_clamp_indirect = 20.0
scene.render.bake.margin = 6
scene.render.bake.use_clear = True

bpy.ops.import_scene.gltf(filepath=IN_GLB, merge_vertices=True)  # exporter writes unindexed triangles
objs = [o for o in scene.objects if o.type == "MESH"]
log("imported", len(objs), "meshes")

def three_to_blender(v):
    x, y, z = v
    return Vector((x, -z, y))

# ------------------------------------------------------------------ materials
def make_mat(name, key, emit=None):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    nt = m.node_tree
    bsdf = nt.nodes.get("Principled BSDF")
    col = ALBEDO.get(key, (0.2, 0.2, 0.2))
    bsdf.inputs["Base Color"].default_value = (*col, 1)
    bsdf.inputs["Roughness"].default_value = 0.6
    if key in METALS:
        bsdf.inputs["Metallic"].default_value = 1.0
        bsdf.inputs["Roughness"].default_value = 0.35
    if emit:
        bsdf.inputs["Emission Color"].default_value = (*emit[0], 1)
        bsdf.inputs["Emission Strength"].default_value = emit[1]
    return m

def key_of(o):
    return o.name.split("|")[1].split(".")[0]
def group_of(o):
    g, k = o.name.split("|")[0], key_of(o)
    if g == "rotunda" and k in SHELF_KEYS:
        return "rotunda-shelves"
    if k in METALS:
        return "occluders"
    return g

for o in objs:
    k, g = key_of(o), group_of(o)
    emit = None
    if k == "lunetteGlass":
        emit = ((0.13, 0.2, 0.38), 0.9 * K / 683.0 * 6)
    mat = make_mat(f"{k}@{g}", k, emit)
    o.data.materials.clear()
    o.data.materials.append(mat)

# ------------------------------------------------------------------ lights
lights = json.load(open(IN_LIGHTS))
world = bpy.data.worlds.new("night")
scene.world = world
world.use_nodes = True
bg = world.node_tree.nodes["Background"]
bg.inputs["Color"].default_value = (0.02, 0.03, 0.06, 1)
bg.inputs["Strength"].default_value = 0.0
for i, L in enumerate(lights):
    col = tuple(L["color"])
    if L["type"] == "point":
        d = bpy.data.lights.new(f"p{i}", "POINT")
        d.energy = L["intensity"] * TO_W * K
        d.shadow_soft_size = 0.5 if L["intensity"] > 60 else 0.08
    elif L["type"] == "spot":
        d = bpy.data.lights.new(f"s{i}", "SPOT")
        d.energy = L["intensity"] * TO_W * K
        d.spot_size = 2 * L["angle"]
        d.spot_blend = L["penumbra"]
        d.shadow_soft_size = 0.04
    elif L["type"] == "directional":
        d = bpy.data.lights.new(f"d{i}", "SUN")
        d.energy = L["intensity"] / 683.0 * K
        d.angle = math.radians(0.6)
    elif L["type"] == "hemisphere":
        bg.inputs["Color"].default_value = (*col, 1)
        bg.inputs["Strength"].default_value = L["intensity"] / 683.0 * K * 0.5
        continue
    else:
        continue
    d.color = col
    ob = bpy.data.objects.new(d.name, d)
    scene.collection.objects.link(ob)
    ob.location = three_to_blender(L["position"])
    if "target" in L:
        direction = three_to_blender(L["target"]) - ob.location
        ob.rotation_euler = direction.to_track_quat("-Z", "Y").to_euler()
log("lights", len(lights))

# ------------------------------------------------------------------ bake groups
groups = {}
for o in objs:
    g = group_of(o)
    if g in ("occluders", "emitters"):
        continue
    groups.setdefault(g, []).append(o)
if ONLY:
    groups = {g: v for g, v in groups.items() if g in ONLY}
os.makedirs(OUT, exist_ok=True)
manifest_path = os.path.join(OUT, "lightmaps.json")
manifest = json.load(open(manifest_path)) if os.path.exists(manifest_path) else {}

def unwrap(group_objs):
    bpy.ops.object.select_all(action="DESELECT")
    for o in group_objs:
        if "Lightmap" not in o.data.uv_layers:
            o.data.uv_layers.new(name="Lightmap")
        o.data.uv_layers.active = o.data.uv_layers["Lightmap"]
        o.select_set(True)
    bpy.context.view_layer.objects.active = group_objs[0]
    bpy.ops.object.mode_set(mode="EDIT")
    bpy.ops.mesh.select_all(action="SELECT")
    bpy.ops.uv.smart_project(angle_limit=math.radians(60), island_margin=0.0, area_weight=0.0, correct_aspect=True, scale_to_bounds=False)
    bpy.ops.uv.pack_islands(rotate=True, margin=0.0015)
    bpy.ops.object.mode_set(mode="OBJECT")

for g, gobjs in groups.items():
    t0 = time.time()
    size = int(SIZES.get(g, WING_SIZE) * SIZE_SCALE)
    log(f"group {g}: {len(gobjs)} objects, {size}px")
    unwrap(gobjs)
    img = bpy.data.images.new(f"lm_{g}", size, size, alpha=True, float_buffer=True)
    img.generated_color = (0, 0, 0, 0)
    for o in gobjs:
        mat = o.data.materials[0]
        nt = mat.node_tree
        n = nt.nodes.new("ShaderNodeTexImage")
        n.image = img
        uvn = nt.nodes.new("ShaderNodeUVMap")
        uvn.uv_map = "Lightmap"
        nt.links.new(uvn.outputs["UV"], n.inputs["Vector"])
        for x in nt.nodes:
            x.select = False
        n.select = True
        nt.nodes.active = n
    bpy.ops.object.select_all(action="DESELECT")
    for o in gobjs:
        o.select_set(True)
    bpy.context.view_layer.objects.active = gobjs[0]
    bpy.ops.object.bake(type="DIFFUSE", pass_filter={"DIRECT", "INDIRECT"}, margin=6, use_clear=True, target="IMAGE_TEXTURES")
    px = np.array(img.pixels[:], dtype=np.float32).reshape(size, size, 4)
    valid = px[..., 3] > 0.5
    rgb = px[..., :3]
    # light denoise: 3x3 box blur of valid texels only (indirect light is low-frequency)
    acc = np.zeros_like(rgb); cnt = np.zeros(valid.shape, np.float32)
    for dy in (-1, 0, 1):
        for dx in (-1, 0, 1):
            sh = np.roll(np.roll(rgb * valid[..., None], dy, 0), dx, 1)
            sv = np.roll(np.roll(valid.astype(np.float32), dy, 0), dx, 1)
            w = 1.0 if (dx == 0 and dy == 0) else 0.6
            acc += sh * w; cnt += sv * w
    rgb = np.where(valid[..., None], acc / np.maximum(cnt[..., None], 1e-6), 0)
    lum = rgb.mean(-1)[valid]
    scale = float(np.percentile(lum, 99.8) * 1.6) if lum.size else 1.0
    enc = np.sqrt(np.clip(rgb / max(scale, 1e-6), 0, 1))
    out = bpy.data.images.new(f"lm_{g}_8", size, size, alpha=False)
    o4 = np.ones((size, size, 4), np.float32)
    o4[..., :3] = enc
    out.pixels.foreach_set(o4.ravel())
    out.filepath_raw = os.path.join(OUT, f"lm_{g}.png")
    out.file_format = "PNG"
    out.save()
    manifest[g] = {"scale": scale, "size": size, "samples": SAMPLES, "seconds": round(time.time() - t0, 1)}
    json.dump(manifest, open(manifest_path, "w"), indent=1)
    log(f"group {g} done in {time.time() - t0:.0f}s, scale {scale:.4g}")

# ------------------------------------------------------------------ export
bpy.ops.object.select_all(action="DESELECT")
export_objs = [o for o in objs if group_of(o) not in ("occluders", "emitters")]
for o in export_objs:
    o.select_set(True)
    # strip bake nodes so no textures are written into the GLB
    for n in list(o.data.materials[0].node_tree.nodes):
        if n.type in ("TEX_IMAGE", "UVMAP"):
            o.data.materials[0].node_tree.nodes.remove(n)
    o.data.uv_layers.active = o.data.uv_layers[0]
bpy.ops.export_scene.gltf(filepath=os.path.join(OUT, "hall.raw.glb"), export_format="GLB", use_selection=True,
                          export_texcoords=True, export_normals=True, export_materials="EXPORT", export_yup=True, export_apply=True)
log("exported", len(export_objs), "objects")
