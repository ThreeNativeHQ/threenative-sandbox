"""Run blender -b -P tools/defender.py after tools/ranger.py."""
from pathlib import Path
import bpy
from mathutils import Matrix, Quaternion, Vector

public = Path(__file__).resolve().parents[1] / "public"
source = Path.home() / "Downloads/ww2-game/ww2_german_wehrmacht_soldier.glb"
bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
scene.render.fps = 30
scene.frame_start, scene.frame_end = 0, 88
bpy.ops.import_scene.gltf(filepath=str(public / "ranger.glb"))
rig = next(o for o in scene.objects if o.type == "ARMATURE")
carry = bpy.data.objects["defaultMaterial"]
before = set(scene.objects)
bpy.ops.import_scene.gltf(filepath=str(source))
meshes = [o for o in scene.objects if o not in before and o.type == "MESH"]
body = next(o for o in meshes if o.active_material.name == "Wermarcht")
body.name = "DrawCall_0_Defender"

def ramp(x):
    return min(1, max(0, x))

# Match the wider A-pose to the Ranger's rest shoulders and wrists.
arms = {}
for s in (-1, 1):
    shoulder = rig.data.bones[f"Arm{s}"].head_local
    turn = Vector((s*1.51, -.36, -1.47)).rotation_difference(Vector((s*1.01, -1.56, -1.27)))
    arms[s] = Matrix.Translation(shoulder) @ turn.to_matrix().to_4x4() @ Matrix.Translation(-shoulder)

for obj in meshes:
    obj.data.transform(Matrix.Translation((0, 0, 3.64)) @ Matrix.Scale(3.64, 4) @ obj.matrix_world)
    obj.parent = rig
    obj.matrix_basis.identity()
    obj.matrix_parent_inverse.identity()
    obj.modifiers.new("Pose", "ARMATURE").object = rig
    groups = {b.name: obj.vertex_groups.new(name=b.name) for b in rig.data.bones}
    for v in obj.data.vertices:
        x, y, z = v.co
        s = 1 if x > 0 else -1
        arm = ramp((abs(x)-.69)/.42) if z > 3.44 and obj.active_material.name in ("Skin", "Wermarcht") else 0
        # Relax the fully extended fingers in the source pose.
        if obj.active_material.name == "Skin" and z < 4 and abs(x) > 2.4:
            knuckle = Vector((s*2.5, y, 3.96))
            bend = Quaternion((0, 1, 0), s * 1.68 * ramp((4-z)/.34) * ramp((abs(x)-2.4)/.1))
            v.co = knuckle + bend @ (v.co-knuckle)
        if arm:
            v.co = v.co.lerp(arms[s] @ v.co, arm)
        leg = ramp((3.78-z)/.76) * (1-arm)
        calf = ramp((2.23-z)/.73)
        chest = ramp((z-3.78)/.72) * (1-arm)
        for name, weight in [(f"Arm{s}", arm), (f"Thigh{s}", leg*(1-calf)), (f"Shin{s}", leg*calf),
                             ("Chest", chest), ("Hips", 1-arm-leg-chest)]:
            if weight > 0:
                groups[name].add([v.index], weight, "REPLACE")
    ratio = {"Skin": .45, "Gear": .55, "material": .4}.get(obj.active_material.name, .8)
    bpy.context.view_layer.objects.active = obj
    reduce = obj.modifiers.new("Distance", "DECIMATE")
    reduce.ratio = ratio
    bpy.ops.object.modifier_move_to_index(modifier=reduce.name, index=0)
    bpy.ops.object.modifier_apply(modifier=reduce.name)
    for node in obj.active_material.node_tree.nodes:
        if node.type == "TEX_IMAGE":
            size = {"Skin":512, "material":128}.get(obj.active_material.name, 1024)
            if node.image.size[0] > size:
                node.image.scale(size, size)
                node.image.pack()

# Replant the soles for the different boot profile in every clip.
data = rig.animation_data
hips = rig.pose.bones["Hips"]
assert len(data.nla_tracks) == 8
for track in data.nla_tracks:
    data.action = track.strips[0].action
    for frame in range(round(data.action.frame_range[1])+1):
        scene.frame_set(frame)
        evaluated = body.evaluated_get(bpy.context.evaluated_depsgraph_get())
        hips.location.y -= min(v.co.z for v in evaluated.data.vertices)
        hips.keyframe_insert(data_path="location", frame=frame)
data.action = None
for track in data.nla_tracks:
    track.mute = False
bpy.ops.object.select_all(action="DESELECT")
for obj in [rig, carry, *meshes]:
    obj.select_set(True)
bpy.context.view_layer.objects.active = rig
scene.frame_set(1)
bpy.ops.export_scene.gltf(filepath=str(public / "local/defender.glb"), use_selection=True,
    export_animation_mode="NLA_TRACKS", export_force_sampling=True, export_reset_pose_bones=True,
    export_image_format="JPEG", export_jpeg_quality=87)
