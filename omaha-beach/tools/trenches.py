"""Bake modular earthworks. Run blender -b --factory-startup -P tools/trenches.py."""

import sys
from math import cos, pi, sin
from pathlib import Path
from random import Random
from tempfile import TemporaryDirectory

import bpy
import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parent))
from fort_shading import bake_shade

bpy.ops.wm.read_factory_settings(use_empty=True)
public = Path.cwd() / "public"
out = public / "trenches"
out.mkdir(exist_ok=True)
rng = Random(61244)
roll = rng.uniform
wood, dirt, sack, tin = range(4)
# One material per module so the bluff can instance whole trench sections.
tile = 768
atlas = np.ones((tile*2, tile*2, 4), dtype="f")
noise = np.random.default_rng(1944)
v, u = np.mgrid[:tile, :tile]
for i, file in enumerate(["weathered_planks", "excavated_soil_wall", "coast_sand_01", "rusty_metal_02"]):
    img = bpy.data.images.load(str(public / (file + ".jpg")))
    img.scale(tile, tile)
    pix = np.empty(tile * tile * 4, dtype="f")
    img.pixels.foreach_get(pix)
    rgb = pix.reshape((tile, tile, 4))[:, :, :3]
    gray = rgb.mean(axis=2)
    if i == wood:
        # Long, broken fibres on dark, rain-greyed oak that matches the reference trench timber.
        grain = noise.normal(0, .13, (1, tile)) + noise.normal(0, .06, gray.shape)
        grain *= .75 + .25 * np.sin(v*.051 + np.sin(u*.31))
        rgb = np.maximum(.01, (rgb-.235)*1.12 + [.152,.136,.122]) * (1+grain[:,:,None])
    if i == dirt:
        rgb = rgb**1.45 * [.88,1.04,1.2]
    if i == sack:
        weave = .98 + .11*np.cos(u*2.07) + .12*np.cos(v*2.07 + np.sin(u*.1))
        stain = .91 + .09*np.cos(u*.045+np.sin(v*.08))*np.sin(v*.05)
        rgb = (gray**1.5 * weave * stain)[:,:,None] * [1.4,1.13,.78]
    if i == tin:
        rust = np.clip((rgb[:,:,0]-rgb[:,:,2]-.10)*2.35,0,1)[:,:,None]
        steel = gray[:,:,None]**1.6 * [.49,.54,.58]
        rgb = (steel*(1-rust) + gray[:,:,None]*rust*[.68,.30,.14]) * noise.normal(1,.085,(tile,tile,1))
    x, y = i % 2 * tile, i // 2 * tile
    atlas[y:y+tile, x:x+tile, :3] = np.clip(rgb,0,1)
image = bpy.data.images.new("Trench surfaces", tile*2, tile*2, float_buffer=True)
image.pixels.foreach_set(atlas.ravel())
material = bpy.data.materials.new("Oak, earth, sacking and iron")
material.use_nodes = True
shader = material.node_tree.nodes.get("Principled BSDF")
shader.inputs["Roughness"].default_value = 0.91
tex = material.node_tree.nodes.new("ShaderNodeTexImage")
with TemporaryDirectory() as tmp:
    image.filepath_raw = str(Path(tmp) / "trench.jpg")
    image.file_format = "JPEG"
    image.save(quality=83)
    tex.image = bpy.data.images.load(image.filepath_raw)
    tex.image.pack()
material.node_tree.links.new(tex.outputs[0], shader.inputs["Base Color"])

verts, faces, uvs, colors, smooth = [], [], [], [], []


def surface(rows, m, wrap=True, soft=False, shade=1, axis=0):
    # The grain runs in the long direction of each separate timber.
    base = len(verts)
    n = len(rows[0])
    verts.extend(v for row in rows for v in row)
    u, v = roll(0.02, 0.73), roll(0.02, 0.12)
    if m == wood:
        # Sample one photographed plank per timber. Keep board joints off the faces.
        center = np.mean(rows, axis=(0,1))
        strip = (int(u*100) % 10 + .5) / 10
    for j in range(len(rows) - 1):
        for k in range(n if wrap else n - 1):
            a, b = base + n * j + k, base + n * j + (k + 1) % n
            face = (a, b, b + n, a + n)
            faces.append(face)
            smooth.append(soft)
            for idx in face:
                p = verts[idx]
                if m == wood:
                    a, b = (axis+1)%3, (axis+2)%3
                    s = strip + .23 * (p[a]-center[a]+p[b]-center[b])
                    t = .35 + v*2 + .215 * (p[axis]-center[axis])
                elif m == sack:
                    s = u*.77 + .38 * ((idx-base)//n) / (len(rows)-1)
                    t = v + .48 * ((idx-base)%n) / n
                elif m == tin:
                    s = .5 + .26*p[1] + .17*(u-.35)
                    t = .12 + .42*p[2]
                else:
                    s = 0.49 + 0.115 * (p[0] + p[1] * 0.51)
                    t = 0.31 + 0.095 * (p[2] + p[1] - 0.42 * p[0])
                if m == 4:
                    s, t = (p[0] + 0.5 * p[1] + 2.56) * 0.177, (p[2] + 0.5 * p[1] + 1.2) * 0.2
                uvs.append(
                    ((m % 2 + 0.02 + 0.96 * (s % 1)) / 2, ((m // 2) % 2 + 0.02 + 0.96 * (t % 1)) / 2)
                    if m != 4
                    else (0.02 + 0.96 * s, 0.02 + 0.96 * t)
                )
                tone = shade * (0.54 + 0.46 * max(0, min(1, p[2] / 0.63)))
                if m == sack:
                    # Shadow where bags touch, with a pinched seam at the sides.
                    row, col = divmod(idx-base, n)
                    tone *= (.58 if row in (0,len(rows)-1) else 1) * (.56 if col in (3,9) else .75 if 4 <= col <= 8 else 1)
                elif m == wood and axis != 2:
                    tone *= 1.26 if p[2] > center[2] else .86
                colors.append(
                    (tone * 0.56, tone * 0.74, tone * 0.45, 1)
                    if m == sack and p[2] > 2.12
                    else (tone, tone, tone, 1)
                )


def plank(x, y, z, w, d, h, m=wood, angle=0, shade=1):
    a, b = w / 2, d / 2
    edge = min(0.011, a * 0.31, b * 0.31, h * 0.24)
    rings = []
    for dz, inset in [(0, edge), (edge, 0), (h - edge, 0), (h, edge)]:
        rings.append(
            [
                (x + u * cos(angle) - v * sin(angle), y + v * cos(angle) + u * sin(angle), z + dz)
                for u, v in [
                    (-a + inset, -b + inset),
                    (a - inset, -b + inset),
                    (a - inset, b - inset),
                    (-a + inset, b - inset),
                ]
            ]
        )
    axis = max(range(3), key=[w, d, h].__getitem__)
    col = roll(0.72, 1) * shade
    surface(rings, m, shade=col, axis=axis)
    for i in [0, -1]:
        r = rings[i] if i == -1 else rings[i][::-1]
        surface([[r[0], r[1]], [r[3], r[2]]], m, False, shade=col, axis=axis)


def bag(x, y, z, a=0, length=0.604):
    rows = []
    a += roll(-0.047, 0.047)
    tilt = roll(-0.014, 0.014)
    for t, r in [
        (-1, 0),
        (-0.91, 0.62),
        (-0.68, 0.96),
        (-0.22, 1),
        (0.26, 1.01),
        (0.7, 0.95),
        (0.92, 0.64),
        (1, 0),
    ]:
        row = []
        for i in range(12):
            c = -i * pi / 6
            u = length * t * 0.5
            v = 0.22 * r * sin(c) * roll(0.94, 1.07)
            h = 0.127 * r * cos(c) * roll(0.93, 1.09)
            row.append((x + u * cos(a) - v * sin(a), y + u * sin(a) + v * cos(a), z + 0.12 + h + tilt * t))
        rows.append(row)
    surface(rows, sack, soft=True, shade=roll(0.71, 1.04))


def export(name):
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata(verts, [], faces)
    mesh.materials.append(material)
    mesh.uv_layers.new().data.foreach_set("uv", np.array(uvs, dtype="f").ravel())
    color = mesh.color_attributes.new(name="Wear", type="BYTE_COLOR", domain="CORNER")
    color.data.foreach_set("color", np.array(colors, dtype="f").ravel())
    mesh.polygons.foreach_set("use_smooth", np.array(smooth, dtype=bool))
    bake_shade(mesh, color)
    ob = bpy.data.objects.new(name, mesh)
    bpy.context.scene.collection.objects.link(ob)
    bpy.ops.object.select_all(action="DESELECT")
    ob.select_set(True)
    bpy.context.view_layer.objects.active = ob
    bpy.ops.export_scene.gltf(
        filepath=str(out / (name + ".glb")),
        use_selection=True,
        export_animations=False,
        export_vertex_color="ACTIVE",
    )
    for data in (verts, faces, uvs, colors, smooth):
        data.clear()


half = 1.57


def boards(width=1.87):
    for x in [-0.59, 0.59]:
        plank(x, 0, -0.09, 0.1, 3.14, 0.106)
    for i in range(17):
        y = (i - 8) * 3.14 / 17
        plank(
            roll(-0.014, 0.014),
            y,
            0.016,
            width + roll(-0.024, 0.024),
            0.17,
            roll(0.061, 0.076),
            angle=roll(-0.006, 0.006),
        )
        for x in [-0.59, 0.59]:
            plank(x, y, 0.091, 0.021, 0.021, 0.008, tin, shade=0.46)


def bank(side, metal=False, bulk=False):
    start = len(verts)
    plank(1.445, 0, -0.21, 0.25, 3.14, 1.82, dirt)
    if metal:
        # One continuous UV projection across the folds, including the rolled top lip.
        profile = [(1.27 + .026*cos(i*pi/4), half-i*3.14/184) for i in range(185)]
        surface([[(x+offset, y, z) for x,y in profile] for z,offset in
                 [(-.11,0),(.25,0),(1.59,0),(1.62,.08)]], tin, False, True)
    else:
        for i in range(8):
            plank(1.286, 0, -0.11 + i * 0.215, 0.089, 3.14, 0.21)
    for y in [-1.44, 0, 1.44]:
        plank(1.18, y, -0.15, 0.145, 0.146, 1.85)
        for z in [0.37, 0.98, 1.51]:
            plank(1.109, y, z, 0.017, 0.035, 0.035, tin, shade=0.54)
    for i in range(5):
        bag(1.34, (i - 2) * 0.615, 1.59, pi / 2)
    if bulk:
        for i in range(4):
            bag(1.35, (i - 1.5) * 0.616, 1.796, pi / 2)
    for i in range(start, len(verts)):
        x, y, z = verts[i]
        verts[i] = (x * cos(side) - y * sin(side), x * sin(side) + y * cos(side), z)


for name in ["straight", "bench", "tin", "corner", "tee", "cross", "duckboards"]:
    boards(3.14 if name in ("corner", "tee", "cross") else 1.86)
    if name not in ("duckboards", "cross"):
        bank(0, name == "tin", True)
        if name != "tee":
            bank(pi / 2 if name == "corner" else pi, name == "tin")
    if name == "bench":
        for y in [-1.21, -0.24, 0.72]:
            plank(-1.16, y, 0.05, 0.082, 0.128, 1.14)
        for x in [-1.025, -0.82]:
            plank(x, -0.23, 1.19, 0.2, 2.41, 0.068)
    if name in ("cross", "tee", "corner"):
        for x in [-1.33, 1.33]:
            for y in [-1.33, 1.33]:
                if (name == "tee" and x > 0) or (name == "corner" and max(x, y) > 0):
                    continue
                plank(x, y, -0.18, 0.46, 0.46, 1.83, dirt)
                for k in range(8):
                    plank(x * 0.791, y, -0.09 + k * 0.215, 0.08, 0.481, 0.207)
                    plank(x, y * 0.791, -0.09 + k * 0.215, 0.481, 0.08, 0.207)
                plank(x * 0.774, y * 0.774, -0.17, 0.117, 0.117, 1.87)
                bag(x, y, 1.635, pi / 4, 0.494)
    export(name)


def canopy():
    for x in [-1.34, 1.34]:
        for y in [-1.34, 1.34]:
            plank(x, y, -0.17, 0.117, 0.117, 2.51)
        plank(x, 0, 2.2, 0.1, 3.08, 0.106)
        plank(0, x, 2.26, 3.06, 0.105, 0.09)
    # Sagging, perforated woven canopy with loose overlapping strips.
    for i in range(2):
        for j in range(41):
            row = []
            for k in range(42):
                uv = (j - 20) * 0.079
                t = (k - 20.5) * 0.077
                x, y = (uv, t) if i else (t, uv)
                h = 2.335 - 0.33 * (1 - (x / 1.38) ** 2) * (1 - (y / 1.38) ** 2)
                h -= max(0, abs(x) - 1.39, abs(y) - 1.39) * 1.68
                h += roll(-0.017, 0.017)
                w = roll(0.012, 0.038)
                row.append([(x + w * a * i, y + w * a * (1 - i), h + 0.009 * i) for a in [-1, 1]])
            for strip in [row, row[::-1]]:
                surface(strip, sack, False, True, roll(0.29, 0.61))


canopy()
export("canopy")

for name in ["steps", "bridge", "ladder", "bend"]:
    if name == "steps":
        for i in range(10):
            y = (i - 4.5) * 0.313
            plank(0, y, -0.1, 2, 0.321, 0.26 + 0.17 * i, dirt)
            plank(0, y, 0.16 + 0.17 * i, 2, 0.309, 0.059)
            for s in [-1, 1]:
                plank(1.17 * s, y, -0.1, 0.34, 0.32, 0.57 + 0.17 * i)
                if i % 2:
                    bag(1.17 * s, y - 0.15, 0.46 + 0.17 * i, pi / 2)
    elif name == "bridge":
        boards()
        for s in [-1, 1]:
            for y in [-1.52, 0, 1.52]:
                plank(s * 0.88, y, -0.19, 0.1, 0.105, 1.29)
            for h in [0.48, 0.98]:
                plank(s * 0.825, 0, h, 0.062, 3.14, 0.095)
    elif name == "ladder":
        for s in [-1, 1]:
            plank(0.435 * s, 0, 0, 0.087, 0.105, 2.39)
        for i in range(7):
            plank(0, -0.033, 0.23 + i * 0.316, 0.84, 0.092, 0.081)
    else:
        for i in range(17):
            a = (i + 0.5) * pi / 34
            plank(1.38 * cos(a) - 0.93, 1.38 * sin(a) - 0.93, 0, 1.78, 0.099, 0.087, angle=a)
    export(name)


def barricade(arc, layers):
    for j in range(layers):
        for i in range(arc):
            a = (i - arc * 0.5 + 0.5 + 0.42 * (j % 2)) * 0.338
            bag(1.74 * sin(a), 1.74 * cos(a), 0.196 * j, -a, 0.628)


for name in ["bags", "pit", "shelter"]:
    barricade(8 if name == "bags" else 15, 4 if name == "bags" else 6)
    if name != "bags":
        for x in [-1.09, 1.09]:
            plank(x, -1.25, -0.13, 0.14, 0.16, 1.54)
        plank(-0.85, 0, 0, 0.57, 0.76, 0.42)
        for y in [-0.24, 0.24]:
            plank(-0.85, y, 0, 0.59, 0.056, 0.44, tin)
    if name == "shelter":
        canopy()
    export(name)

for name in ["dugout", "storage"]:
    boards()
    for a in [0, pi / 2, pi]:
        bank(a, True)
    if name == "storage":
        for z in [0.15, 0.79, 1.45]:
            plank(0, 0.57, z, 2.2, 0.93, 0.091)
        for x in [-1, 0, 1]:
            plank(x, 0.56, 0.14, 0.09, 0.91, 1.35)
        for i in range(3):
            x, y, z = [(-0.55, 0.49, 0.24), (0.53, 0.49, 0.24), (-0.53, 0.42, 0.88)][i]
            plank(x, y, z, 0.71, 0.5, 0.414)
            for u in [-0.24, 0.24]:
                plank(x + u, y, z, 0.048, 0.53, 0.441, tin)
    else:
        for y in range(-8, 9):
            plank(0, 0.19 * y, 1.72, 3.12, 0.188, 0.18, wood)
        for x in [-1.07, 1.07]:
            plank(x, -1.43, 0, 0.171, 0.172, 1.84)
        for y in [-1.22, -0.78, -0.34, 0.1, 0.54, 0.98]:
            for x in [-1.225, -0.616, 0, 0.616, 1.225]:
                bag(x, y, 1.89)
    export(name)
rows = []
for r, z in [(0.01, 0.036), (0.5, 0.03), (0.83, 0.116), (1.14, 0.43), (1.36, 0.56), (1.75, 0.014)]:
    row = []
    for i in range(44):
        a = -pi * i / 22
        d = r * roll(0.93, 1.06)
        row.append((d * cos(a), d * sin(a), z * roll(0.84, 1.18)))
    rows.append(row)
surface(rows, dirt, soft=True)
export("crater")

# The angled run and its timber floor turn together.
boards()
bank(0)
bank(pi)
for i, (x, y, z) in enumerate(verts):
    angle = (y + half) * 0.23
    r = x + 1 / 0.23
    verts[i] = (r * cos(angle) - 1 / 0.23, r * sin(angle) - half, z)
export("angled")

# Concrete shelter and timber lintel.
timber = material
material = material.copy()
material.node_tree.nodes.get("Image Texture").image = bpy.data.images.load(str(public / "bunkers/formwork.jpg"))
plank(0, 0, -0.04, 3.1, 3.14, 0.19, 4)
for x in [-1.3, 1.3]:
    plank(x, 0, -0.2, 0.51, 3.14, 2.36, 4)
    plank(0.84 * x, -1.43, -0.1, 0.177, 0.183, 2.16)
plank(0, 1.32, -0.2, 2.22, 0.51, 2.36, 4)
plank(0, 0, 2.14, 3.12, 3.14, 0.56, 4)
plank(0, -1.48, 1.98, 2.21, 0.17, 0.16)
export("alcove")

material = timber
# Single revetment from the same timber set for the seawall and entrance.
for i in range(8):
    plank(0, 0, i * 0.215, 0.089, 3.10, 0.21, shade=.72)
for y in [-1.44, 0, 1.44]:
    plank(-0.106, y, -0.08, 0.145, 0.146, 1.91)
    for z in [0.37, 0.98, 1.51]:
        plank(-0.18, y, z, 0.017, 0.035, 0.035, tin, shade=0.54)
export("revetment")
