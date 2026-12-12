"""Bake the supplied prop into the idle pose of the first-person arm animation."""
from pathlib import Path
import math
import bpy
from mathutils import Matrix, Vector

root = Path(__file__).resolve().parents[1]
source = next((Path.home() / "Downloads/ww2-game").glob("m1_garand*.glb"))
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=str(source))
bpy.ops.object.select_all(action="DESELECT")
model = bpy.data.objects["defaultMaterial"]
assert len(model.data.polygons) == 17518
model.select_set(True)
original = model.matrix_world.copy()
model.parent = None
# Match the two glove centres measured on frame 0 in the supplied idle clip.
right, left = Vector((-.1, -.035, .197)), Vector((-.052, -.35, .143))
rotation = Vector((0, -1, 0)).rotation_difference(left - right).to_matrix().to_4x4()
offset = right - rotation @ Vector((.008, .136, -.006))
model.matrix_world = (Matrix.Translation(offset) @ rotation @ Matrix.Rotation(math.pi, 4, 'Z')
                      @ Matrix.Scale(.50, 4) @ original)
# Keep the three embedded maps within the Store's first-frame texture budget.
for image in bpy.data.images:
    if image.size[:] == (4096, 4096):
        image.scale(2048, 2048)
# Grade the walnut toward the worn, near-black stock of a field rifle; metal keeps its texture.
import numpy as np
bsdf = next(n for n in model.active_material.node_tree.nodes if n.type == "BSDF_PRINCIPLED")
base = bsdf.inputs["Base Color"].links[0].from_node.image
px = np.empty(base.size[0] * base.size[1] * 4, np.float32)
base.pixels.foreach_get(px)
rgb = px.reshape(-1, 4)[:, :3]
luma = rgb @ np.array([.2126, .7152, .0722], np.float32)
wood = np.clip((rgb[:, 0] - rgb[:, 2]) / np.maximum(rgb[:, 0], 1e-4) * 2.5 - .6, 0, 1)[:, None]
graded = (luma[:, None] + (rgb - luma[:, None]) * .35) * .63
rgb[:] = rgb + (graded - rgb) * wood
base.pixels.foreach_set(px)
# Oiled wood stays matte so only the metal edges catch the sky.
orm = next(l.from_node for l in bsdf.inputs["Roughness"].links).inputs[0].links[0].from_node.image
op = np.empty(orm.size[0] * orm.size[1] * 4, np.float32)
orm.pixels.foreach_get(op)
g = op.reshape(-1, 4)[:, 1]
g[:] = g + (np.maximum(g, .78) - g) * wood[:, 0]
# Worn metal: bevel rims (strong normal-map tilt) go blue-grey and polished; damp smears vary the gloss.
nrm = bsdf.inputs["Normal"].links[0].from_node.inputs["Color"].links[0].from_node.image
assert nrm.size[:] == orm.size[:] == base.size[:]
npx = np.empty(len(px), np.float32)
nrm.pixels.foreach_get(npx)
n = npx.reshape(-1, 4)
edge = np.clip((np.hypot(n[:, 0] * 2 - 1, n[:, 1] * 2 - 1) - .35) * 3, 0, 1) * (1 - wood[:, 0])
rgb[:] = rgb + edge[:, None] * np.array([.1, .11, .12], np.float32)
side = base.size[0]
rng = np.random.default_rng(7)
def field(cells):
    t = np.linspace(0, cells - 1, side)
    rows = np.array([np.interp(t, np.arange(cells), r) for r in rng.random((cells, cells))])
    return np.array([np.interp(t, np.arange(cells), c) for c in rows.T]).T.ravel().astype(np.float32)
# Noise cells sized to the UV islands (~100 px), so blotches land inside each part, not across parts.
smear, grime, scuff = field(97), field(49), field(193)
# Parkerized metal: faint oily darkening, slightly glossier where the oil sits, polished scuffs that only catch light.
metal = (1 - wood[:, 0]) * (1 - edge)
rgb[:] = rgb * (1 - metal * .16 * (1 - grime))[:, None]
rgb[:] = rgb * (1 + (1 - wood) * np.array([-.08, -.02, .07], np.float32))  # cool blued cast on steel
worn = np.clip((scuff - .76) * 6, 0, 1) * metal
# Micro-scratches: short thin strokes on the steel, a little brighter and glossier.
count = 2600 * side // 2048
start, angle = rng.random((count, 2)) * side, rng.random(count) * np.pi
length = rng.uniform(4, 22, count) * side / 2048
steps = np.linspace(0, 1, 24)
xs = (start[:, 0, None] + np.cos(angle)[:, None] * length[:, None] * steps).astype(int).clip(0, side - 1)
ys = (start[:, 1, None] + np.sin(angle)[:, None] * length[:, None] * steps).astype(int).clip(0, side - 1)
scratch = np.zeros(side * side, np.float32)
scratch[(ys * side + xs).ravel()] = np.repeat(rng.uniform(.4, 1, count), steps.size)
worn_wood = scratch * wood[:, 0]
scratch *= metal
rgb[:] = rgb + scratch[:, None] * np.array([.05, .055, .06], np.float32)
g[:] = g - scratch * .15
# Handled stock: pale dings and scrapes through the finish.
rgb[:] = rgb + worn_wood[:, None] * np.array([.05, .04, .035], np.float32)
# Dirty stock: grime pools in blotches across the wood.
rgb[:] = rgb * (1 - wood[:, 0] * .25 * (1 - grime))[:, None]
g[:] = np.clip((g - edge * .65 - worn * .35) * (.8 + .4 * smear) * (1 - metal * .25 * (1 - grime)), .05, 1)
# The heel stamp is half worn away: fade its pale letters and shallow the engraving on that plate.
img = rgb.reshape(side, side, 3)
plate = (slice(side - 1175 * side // 2048, side - 1050 * side // 2048), slice(1625 * side // 2048, 1750 * side // 2048))
img[plate] = img[plate] * .3 + img[plate].mean((0, 1)) * .55
ns = n.reshape(side, side, 4)
ns[plate + (slice(0, 3),)] = ns[plate + (slice(0, 3),)] * .4 + np.array([.5, .5, 1], np.float32) * .6
nrm.pixels.foreach_set(npx)
base.pixels.foreach_set(px)
orm.pixels.foreach_set(op)
bpy.ops.export_scene.gltf(filepath=str(root / "public/prop.glb"), use_selection=True,
                          export_image_format='JPEG', export_jpeg_quality=94)
