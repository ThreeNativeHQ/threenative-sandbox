"""blender -b -P tools/tank-split.py — rebuild from the two untouched backups."""
import json
import math
import struct
from pathlib import Path

import bpy
import numpy as np
from mathutils import Quaternion, Vector

PUBLIC = Path(__file__).resolve().parents[1] / "public"
BACKUP = Path("/tmp/claude-1000/s/075964495221/scratchpad")
NAMES = ("Hull", "Turret", "Gun")


def classify(points, faces, sherman):
    # Join coincident UV/normal seams for connectivity only.
    keys, ids = np.unique(points.round(3), axis=0, return_inverse=True)
    parents = list(range(len(keys)))

    def root(i):
        while parents[i] != i:
            i = parents[i]
        return i

    triangles = ids.ravel()[faces]
    for a, b, c in triangles:
        parents[root(a)] = root(b)
        parents[root(c)] = root(b)
    islands = {}
    for i, v in enumerate(triangles[:, 0]):
        islands.setdefault(root(v), []).append(i)

    parts = np.zeros(len(faces), dtype=int)
    for group in islands.values():
        xyz = points[faces[group]].reshape(-1, 3)
        low, high = xyz.min(0), xyz.max(0)
        if sherman:
            # Keep the tall rear fittings and the fixed deck rim on the hull.
            if low[0] > -122 and high[2] > 183:
                parts[group] = 2 if low[0] > 112 and high[0] > 200 else 1
        elif low[2] > -165 and high[1] > 215:
            parts[group] = 2 if low[2] > 146 else 1
    return parts


def read_glb(path):
    data = path.read_bytes()
    size, = struct.unpack_from("<I", data, 12)
    return json.loads(data[20:20+size]), bytearray(data[28+size:])


def split(path, output, sherman):
    doc, binary = read_glb(path)
    nodes, meshes, accessors = doc["nodes"], doc["meshes"], doc["accessors"]
    body = nodes[3 if sherman else 0]
    mesh_id = body.pop("mesh")
    source = meshes[mesh_id]["primitives"][0]
    attrs = source["attributes"]
    slots = {**attrs, "indices": source["indices"]}
    arrays = {}
    for key, index in slots.items():
        a = accessors[index]
        view = doc["bufferViews"][a["bufferView"]]
        start = view.get("byteOffset", 0) + a.get("byteOffset", 0)
        dtype = {5126: "<f4", 5125: "<u4", 5123: "<u2"}[a["componentType"]]
        width = 2 if key == "TEXCOORD_0" else 3
        count = a["count"] // 3 if key == "indices" else a["count"]
        arrays[key] = np.frombuffer(binary, dtype, count*width, start).reshape(count, width).copy()

    points, faces = arrays["POSITION"], arrays["indices"]
    parts = classify(points, faces, sherman)
    # Ring and mantlet centres estimated from the mesh in its authored axes.
    pivots = np.array([(0, 0, 0), (-5.8, -0.6, 176), (106.4, -1.03733, 210.60834)]
                      if sherman else [(0, 0, 0), (0, 180, 0.78), (0, 219.54, 133.2)])
    parent = body
    offsets = {key: 0 for key in slots}
    # Repack the original separate streams in place. Leave image bytes and
    # material extensions untouched, including the mixed PNG/JPEG textures.
    for i, name in enumerate(NAMES):
        selected = faces[parts == i]
        used, remap = np.unique(selected, return_inverse=True)
        primitive = dict(source, attributes={})
        for key, index in slots.items():
            a = accessors[index].copy()
            if key == "indices":
                values = remap.ravel().astype(faces.dtype)
                assert np.array_equal(used[values], selected.ravel())
            else:
                values = arrays[key][used]
                if key == "POSITION":
                    values -= pivots[i]
                    np.testing.assert_allclose(values + pivots[i], points[used], atol=2e-5)
            a["count"] = len(values)
            if "min" in a:
                a["min"], a["max"] = values.min(0).tolist(), values.max(0).tolist()
            a["byteOffset"] = a.get("byteOffset", 0) + offsets[key]
            start = doc["bufferViews"][a["bufferView"]].get("byteOffset", 0) + a["byteOffset"]
            binary[start:start+values.nbytes] = values.tobytes()
            offsets[key] += values.nbytes
            if i:
                index = len(accessors)
                accessors.append(a)
            else:
                accessors[index] = a
            if key == "indices":
                primitive[key] = index
            else:
                primitive["attributes"][key] = index
        if i:
            mesh_id = len(meshes)
            meshes.append({})
        meshes[mesh_id] = {"name": name, "primitives": [primitive]}
        if i or not sherman:
            parent["children"] = [len(nodes)]
            parent = {"translation": (pivots[i] - pivots[max(i-1, 0)]).tolist()}
            nodes.append(parent)
        parent.update(name=name, mesh=mesh_id)
    assert offsets == {key: arr.nbytes for key, arr in arrays.items()}
    header = json.dumps(doc, separators=(",", ":")).encode()
    header += b" " * (-len(header) % 4)
    output.write_bytes(struct.pack("<4sIII4s", b"glTF", 2, 28+len(header)+len(binary),
                                   len(header), b"JSON") + header +
                       struct.pack("<I4s", len(binary), b"BIN\0") + binary)
    check, buf = read_glb(output)
    assert check == doc and buf == binary

    def tree(index, indent=""):
        node = check["nodes"][index]
        print(indent + node["name"], "T", node.get("translation", [0]*3),
              "R", node.get("rotation", [0, 0, 0, 1]) if "matrix" not in node else "Rx(-90°)")
        for child in node.get("children", []):
            tree(child, indent+"  ")

    tree(0)


def measure(path):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=str(path))
    bpy.context.view_layer.update()
    objects = [o for o in bpy.context.scene.objects if o.type == "MESH"]
    counts = {o.name: len(o.data.polygons) for o in objects}
    vertices = np.array([o.matrix_world @ v.co for o in objects for v in o.data.vertices])
    xyz = vertices[:, [0, 2, 1]] * [1, 1, -1]
    box = np.array([xyz.min(0), xyz.max(0)])
    print(path.name, counts, sum(counts.values()), "glTF world bounds", box)
    return sum(counts.values()), box


def render():
    scene = bpy.context.scene
    # Blender maps glTF XYZ to X,-Z,Y.
    turret, gun = bpy.data.objects["Turret"], bpy.data.objects["Gun"]
    turret.rotation_quaternion = Quaternion((0, -1, 0), math.radians(40))
    gun.rotation_quaternion = Quaternion((0, 0, -1), math.radians(8))
    bpy.context.view_layer.update()
    axis = gun.matrix_world.to_3x3() @ Vector((1, 0, 0))
    angles = np.degrees([math.atan2(axis.y, axis.x), math.asin(axis.z)])
    print("World yaw and elevation", angles)
    np.testing.assert_allclose(angles, [40, 8], atol=1e-4)
    bpy.ops.object.camera_add(location=(890, -1250, 740))
    cam = scene.camera = bpy.context.object
    cam.rotation_euler = (Vector((-30, 0, 140)) - cam.location).to_track_quat("-Z", "Y").to_euler()
    cam.data.type = "ORTHO"
    cam.data.ortho_scale = 790
    cam.data.clip_end = 4000
    scene.render.engine = "BLENDER_WORKBENCH"
    shade = scene.display.shading
    scene.view_settings.exposure = 1.6
    shade.color_type = "TEXTURE"
    shade.show_cavity = True
    shade.cavity_type = "BOTH"
    scene.render.resolution_x, scene.render.resolution_y = 1280, 840
    scene.render.resolution_percentage = 100
    bpy.ops.render.render()
    target = Path.home() / "Downloads/Omaha-mechanics/tank-split.png"
    try:
        bpy.data.images["Render Result"].save_render(str(target))
    except (OSError, RuntimeError):
        target = BACKUP / target.name
        bpy.data.images["Render Result"].save_render(str(target))
    print("Still", target)


for model in ("armor", "wreck"):
    original = BACKUP / f"{model}.orig.glb"
    destination = PUBLIC / f"{model}.glb"
    before, bounds = measure(original)
    split(original, destination, model == "wreck")
    after, result = measure(destination)
    assert before == after
    np.testing.assert_allclose(result, bounds, atol=0.00005, rtol=0)
render()
