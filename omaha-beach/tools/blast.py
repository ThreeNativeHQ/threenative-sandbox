"""blender -b -t 2 -P tools/blast.py — pieces in the shared uniform's rest axes, in metres."""
from math import sin, cos, tau
from pathlib import Path
from random import Random
import sys
import bpy
import numpy as np
from mathutils import Vector

print(bpy.data.filepath, bpy.app.version_string, bpy.app.background)
bpy.ops.wm.read_factory_settings(use_empty=True)
rng = Random(1944)
verts, faces, colors, uv = [], [], [], []


def tissue_maps():
    # Periodic value noise follows the UV seams around each loop.
    random = np.random.default_rng(44)
    y, x = np.mgrid[0:512, 0:256] / np.array([512, 256])[:, None, None]

    def noise(w, h):
        grid = random.random((h, w))
        u, v = x*w, y*h
        i, j = u.astype(int), v.astype(int)
        a, b = u-i, v-j
        a, b = a*a*(3-2*a), b*b*(3-2*b)
        def row(k):
            return grid[k, i]*(1-a) + grid[k, (i+1)%w]*a
        return row(j)*(1-b) + row((j+1)%h)*b

    fold = noise(6, 15)*.7 + noise(12, 30)*.3
    capillary = noise(9, 16)*.64 + noise(23, 38)*.27 + noise(54, 89)*.09
    veins = np.exp(-((capillary-.52)/.024)**2)
    fibers = noise(96, 28)*.55 + noise(160, 68)*.45
    fine = noise(128, 256)
    tint = .46 + .37*fold + .18*fibers + .09*fine
    diffuse = (tint-.26*veins, tint**2-.24*veins, tint**2-.09*veins)
    relief = fold*3 + fibers*.36 + fine*.11 + veins*.21
    dx = np.roll(relief, 1, 1)-np.roll(relief, -1, 1)
    dy = np.roll(relief, 1, 0)-np.roll(relief, -1, 0)
    length = np.sqrt(1+dx*dx+dy*dy)
    normal = tuple(.5+.5*c/length for c in (dx, dy, 1))
    packed = (np.ones_like(x), .13+.27*fold+.08*fibers-.06*veins, np.zeros_like(x))

    def bake(name, channels):
        image = bpy.data.images.new(name, width=256, height=512, alpha=False)
        if name != 'Tissue':
            image.colorspace_settings.name = 'Non-Color'
        rgba = np.stack((*channels, np.ones_like(x)), axis=-1)
        image.pixels.foreach_set(rgba.clip(0, 1).astype('float32').ravel())
        image.pack()
        return image
    return bake('Tissue', diffuse), bake('Fibers', normal), bake('Wetness', packed)


maps = tissue_maps()


def tissue(tree, bsdf):
    diffuse, normal, packed = [tree.nodes.new('ShaderNodeTexImage') for _ in maps]
    for i, (node, image) in enumerate(zip((diffuse, normal, packed), maps)):
        node.image = image
        node.location = (-850, 300-i*360)
    link = tree.links.new
    link(diffuse.outputs[0], bsdf.inputs['Base Color'])
    tangent = tree.nodes.new('ShaderNodeNormalMap')
    tangent.location = (-450, -110)
    link(normal.outputs[0], tangent.inputs[1])
    link(tangent.outputs[0], bsdf.inputs['Normal'])
    split = tree.nodes.new('ShaderNodeSeparateColor')
    split.location = (-450, -430)
    link(packed.outputs[0], split.inputs[0])
    for index, name in [(1, 'Roughness'), (2, 'Metallic')]:
        link(split.outputs[index], bsdf.inputs[name])


def surface(rings, color, noise=0):
    start = len(verts)
    n = len(rings[0])
    repeat = max(4, min(14, len(rings)-1))
    for j, ring in enumerate(rings):
        shade = rng.uniform(.72, 1.12)
        for i, point in enumerate(ring):
            v = Vector(point) + Vector(rng.uniform(-noise, noise) for _ in range(3))
            verts.append((v.x, -v.z, v.y))
            colors.append(tuple(c * shade * rng.uniform(.78, 1.16) for c in color) + (1,))
            if j:
                a = start + j*n + i
                b = start + j*n + (i+1) % n
                faces.append((a-n, a, b, b-n))
                u, v = i/n, j/repeat
                prev = (j-1)/repeat
                uv.extend([(u, prev), (u, v), (u+1/n, v), (u+1/n, prev)])


def lathe(profile, color, noise=0, width=1):
    surface([[(width*r*cos(i*tau/24), y, r*sin(i*tau/24)) for i in range(24)]
             for y, r in profile], color, noise)


def finish(name, rough, metal=0):
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata(verts, [], faces)
    assert not mesh.validate()
    for p in mesh.polygons:
        p.use_smooth = True
    attr = mesh.color_attributes.new(name='Color', type='FLOAT_COLOR', domain='POINT')
    for a, c in zip(attr.data, colors):
        a.color = c
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    bsdf = mat.node_tree.nodes.get('Principled BSDF')
    bsdf.inputs['Roughness'].default_value = rough
    bsdf.inputs['Metallic'].default_value = metal
    if name != 'Round':
        layer = mesh.uv_layers.new()
        for loop, coord in zip(layer.data, uv):
            loop.uv = coord
        tissue(mat.node_tree, bsdf)
    mesh.materials.append(mat)
    bpy.context.collection.objects.link(bpy.data.objects.new(name, mesh))
    verts.clear()
    colors.clear()
    uv.clear()
    faces.clear()


lathe([(-.16, .001), (-.16, .04), (-.15, .046), (.035, .046), (.086, .037),
       (.143, .016), (.16, .005), (.16, .001)], (.105, .115, .105))
for h in [-.136, -.115, .042]:
    lathe([(h, .044), (h+.003, .048), (h+.012, .048), (h+.014, .044)], (.59, .27, .08))
finish('Round', .34, .72)

for waist in [False, True]:
    r = .123 if waist else .081
    width = 1.56 if waist else 1
    lathe([(-.053, .002), (-.046, r*.6), (-.036, r), (.018, r), (.065, r*.76),
           (.078, .002)], (.155, .006, .008), .014, width)
    lathe([(-.025, r*.98), (-.047, r*1.04), (.047, r*1.04), (.055, r*.9)],
          (.048, .009, .006), .016, width)
    if waist:
        # Uneven loops spill over one hip. Parallel transport keeps each tube untwisted.
        for k in range(3):
            path = []
            for j in range(57):
                t = j/56
                a = t*tau*(2.25+k*.25)+k
                path.append(Vector((-.13+.45*t+.062*cos(a), -.043-(.11+.035*k)*t+.056*sin(a),
                                    .045*k-.04+.052*cos(a*.64))))
            rings = []
            u = Vector((0, 0, 1))
            for j, p in enumerate(path):
                tangent = (path[min(j+1,56)] - path[max(j-1,0)]).normalized()
                v = u.cross(tangent).normalized()
                u = tangent.cross(v)
                rings.append([p + (.018+.003*sin(j))*(u*cos(i*tau/9)+v*sin(i*tau/9)) for i in range(9)])
            for end in (0, -1):
                center = path[end]
                rings[end] = [center+(p-center)*.1 for p in rings[end]]
            surface(rings, (.39, .083+.018*k, .068+.019*k), .001)
    else:
        lathe([(-.083, .002), (-.08, .018), (-.03, .014)], (.46, .26, .14), .004)
    # Fat lobules and ragged strands break up the cut edge beneath the cloth.
    for i in range(24 if waist else 14):
        a = i*2.4 + rng.uniform(-.3, .3)
        length = .009 + .04*rng.random()**2
        reach = r * rng.uniform(.41, .94)
        x, z = width*reach*cos(a), reach*sin(a)
        lean = rng.uniform(-.017, .017)
        radius = rng.uniform(.5, 1.28)
        c = (.46, .21, .085) if i % 4 == 1 else (.255, .022, .022)
        surface([[(x+t*lean+radius*s*cos(j*tau/7), -.04+t*length, z+radius*s*sin(j*tau/7)) for j in range(7)]
                 for t, s in [(-1, .003), (-.85, .011), (-.31, .015), (0, .016), (.7, .005)]], c, .003)
    finish('Waist' if waist else 'Stump', .29)

out = Path(__file__).resolve().parents[1]/'public'/'blast.glb'
bpy.ops.export_scene.gltf(filepath=str(out), export_format='GLB', export_vertex_color='ACTIVE',
                          export_animations=False)
assert out.stat().st_size > 100000
if '--' in sys.argv:
    # Match glTF's vertex tint multiplication in the editable Blender preview.
    for name, offset in [('Round', -.53), ('Stump', -.26), ('Waist', .16)]:
        obj = bpy.data.objects[name]
        obj.location.x = offset
        tree = obj.active_material.node_tree
        base = tree.nodes.get('Principled BSDF').inputs['Base Color']
        tint = tree.nodes.new('ShaderNodeVertexColor')
        tint.layer_name = 'Color'
        tint.location = (-750, 570)
        if base.is_linked:
            mix = tree.nodes.new('ShaderNodeMixRGB')
            mix.blend_type = 'MULTIPLY'
            mix.inputs[0].default_value = 1
            mix.location = (-390, 380)
            tree.links.new(base.links[0].from_socket, mix.inputs[1])
            tree.links.new(tint.outputs[0], mix.inputs[2])
            tree.links.new(mix.outputs[0], base)
        else:
            tree.links.new(tint.outputs[0], base)
    for area in bpy.context.screen.areas:
        if area.type == 'VIEW_3D':
            view = area.spaces.active
            view.overlay.show_overlays = False
            view.shading.type = 'MATERIAL'
            view.region_3d.view_distance = 1.35
            view.region_3d.view_rotation = Vector((0, .56, -.82)).to_track_quat('-Z', 'Y')
    bpy.ops.wm.save_as_mainfile(filepath=str(Path(sys.argv[-1]).resolve()))
