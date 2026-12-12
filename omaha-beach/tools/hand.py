"""Pose the supplied bare left arm for the camera-space socket in viewmodel.ts."""
from pathlib import Path
import math
import bpy
import bmesh
from mathutils import Matrix, Vector

source = Path.home() / "Downloads/ww2-game/rifle_animated.glb"
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=str(source))
bpy.context.scene.frame_set(0)
dg = bpy.context.evaluated_depsgraph_get()
bpy.ops.object.select_all(action="DESELECT")
for original, name in [('Object_7','Palm'), ('Object_9','Cuff')]:
    obj = bpy.data.objects[original]
    pose = obj.evaluated_get(dg)
    mesh = bpy.data.meshes.new_from_object(pose, preserve_all_data_layers=True, depsgraph=dg)
    # Copy just the connected left arm from the two-arm source.
    bm = bmesh.new()
    bm.from_mesh(mesh)
    right = [v for v in bm.verts if any(obj.vertex_groups[g.group].name.startswith('R_')
             and g.weight > 0 for g in obj.data.vertices[v.index].groups)]
    bmesh.ops.delete(bm, geom=right, context='VERTS')
    bm.to_mesh(mesh)
    bm.free()
    mesh.transform(Matrix.Translation((-.019, -.233, -.067)) @ Matrix.Diagonal((.56,.60,.58,1))
                   @ Matrix.Rotation(math.pi,4,'Z') @ pose.matrix_world)
    # Open the palm toward the camera, blending at the knuckles so fingertips stay put.
    for v in mesh.vertices:
        weight = max(0, min(1, (-v.co.z + .008) / .106))
        v.co += weight * Vector((-.028, -.076, -.029))
        if name == 'Cuff':
            v.co += Vector((-.01, -.014, -.012))
            v.co.x += min(0, v.co.z + .14) * .36
    if name == 'Cuff':
        # Trace the two loops at the wrist, adding a raised stitched hem.
        lip = [17, 18, 160, 107, 110, 60, 57, 58, 66, 67, 112, 113, 189, 28, 26, 20]
        inside = [16, 23, 158, 106, 105, 59, 56, 63, 65, 69, 111, 115, 188, 27, 25, 19]
        bm = bmesh.new()
        bm.from_mesh(mesh)
        bm.verts.ensure_lookup_table()
        colors = bm.loops.layers.float_color.new('Thread')

        for face in bm.faces:
            for loop in face.loops:
                loop[colors] = (1, 1, 1, 1)
        uv = bm.loops.layers.uv.active
        rows = []
        for a, b in zip(lip, inside):
            start, end = bm.verts[a], bm.verts[b]
            rows.append((start.co.copy(), end.co.copy(), end.normal.copy(),
                         end.link_loops[0][uv].uv.copy()))
        last = None
        for i in range(len(rows) + 1):
            a, b, normal, tex = rows[i % len(rows)]
            point = a.lerp(b, .34)
            along = (b - a).normalized()
            row = [bm.verts.new(point + normal * h + along * w)
                   for h, w in [(-.005,-.004),(.002,-.003),(.003,0),(.002,.003),(-.005,.004)]]
            if last:
                for j in range(4):
                    face = bm.faces.new((last[j], last[j+1], row[j+1], row[j]))
                    face.normal_update()
                    if face.normal.dot(normal) < 0:
                        face.normal_flip()
                    for loop in face.loops:
                        loop[uv].uv = tex
                        value = .36 if j in [0,3] else 1.8
                        loop[colors] = (value, value, value, 1)
            last = row
        bm.to_mesh(mesh)
        bm.free()
    part = bpy.data.objects.new(name, mesh)
    bpy.context.scene.collection.objects.link(part)
    part.select_set(True)
    if name == 'Cuff':
        # Weld the split shading seams before rounding the triangulated folds.
        bm = bmesh.new()
        bm.from_mesh(mesh)
        bmesh.ops.remove_doubles(bm, verts=list(bm.verts), dist=0.00001)
        # Relax the bent forearm without disturbing the wrist opening or stitched seam.
        forearm = [v for v in bm.verts if v.co.z - v.co.x - v.co.y > .24]
        for _ in range(3):
            bmesh.ops.smooth_vert(bm, verts=forearm, factor=.55, use_axis_x=True, use_axis_y=True, use_axis_z=True)
        for face in bm.faces:
            face.smooth = True
        bm.to_mesh(mesh)
        bm.free()
        bpy.context.view_layer.objects.active = part
        folds = part.modifiers.new('Sleeve folds', 'SUBSURF')
        folds.levels = 1
        bpy.ops.object.modifier_apply(modifier=folds.name)
# Match the donor's 1.25 s stride. Each footfall dips before the wrists settle.
carry = bpy.data.objects.new('WalkCarry', None)
bpy.context.scene.collection.objects.link(carry)
carry.select_set(True)
bpy.context.scene.render.fps = 24
for frame in range(31):
    phase = math.tau * frame / 30
    shift = math.sin(phase)
    dip = math.cos(2 * phase) + .24 * math.cos(4 * phase - .5)
    carry.location = (-.197 + .012 * shift, -.13 + .005 * math.sin(2 * phase), -.024 - .006 * dip)
    carry.rotation_euler = (-.28 - .017 * math.cos(2 * phase - .65),
                            .22 + .024 * math.sin(phase - .5), .405 + .025 * shift)
    carry.keyframe_insert('location', frame=frame)
    carry.keyframe_insert('rotation_euler', frame=frame)
carry.animation_data.action.name = 'WalkCarry'
bpy.ops.export_scene.gltf(filepath='/tmp/omaha-hand.glb', use_selection=True,
                          export_vertex_color='ACTIVE', export_image_format='JPEG', export_jpeg_quality=94)
