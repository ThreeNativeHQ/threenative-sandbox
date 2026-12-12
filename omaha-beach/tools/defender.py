"""Run blender -b -P tools/defender.py after tools/ranger.py."""
from pathlib import Path
import bpy, math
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
    a, b, c = (rig.data.bones[f"{k}{s}"].head_local for k in ("Arm","Fore","Hand"))
    u, v, w = Vector((.90*s,.26,5.66)), Vector((1.62*s,.29,4.88)), Vector((2.20*s,-.10,4.37))
    def align(start, dest, vec, aim):
        q = vec.rotation_difference(aim)
        return Matrix.Translation(dest) @ q.to_matrix().to_4x4() @ Matrix.Translation(-start)
    arms[s] = (align(u,a,v-u,b-a),align(v,b+Vector((s*.045,-.13,-.06)),w-v,c-b),
               Matrix.Translation(c+Vector((-.015*s,.07,.015))) @ Matrix.Scale(.86,4) @ align(w,Vector(),Vector((s*.32,-.24,-.48)),Vector((s*.05,-.35,-.13))))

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
        arm = ramp((abs(x)-.69)/.42) if obj.active_material.name in ("Skin", "Wermarcht") else 0
        if abs(x)<1.24: arm *= ramp((z-3.85)/.65)
        # Relax the fully extended fingers in the source pose.
        if obj.active_material.name == "Skin" and z < 4 and abs(x) > 2.4:
            knuckle = Vector((s*2.5, y, 3.96))
            bend = Quaternion((0, 1, 0), s * 1.68 * ramp((4-z)/.34) * ramp((abs(x)-2.4)/.1))
            v.co = knuckle + bend @ (v.co-knuckle)
        fore = ramp((abs(x)-z+3.26+.43)/.86)
        hand = int(obj.active_material.name == "Skin" and abs(x)>1.96)
        if arm:
            a,b,c = arms[s]
            fixed = c @ v.co if hand else (a @ v.co).lerp(b @ v.co,fore)
            v.co = v.co.lerp(fixed,arm)
            if not hand:
                # Keep small fabric gathers near elbows and cuffs in the silhouette.
                t = (abs(x)-z+3.26)*.68
                fold = math.sin(21*t + 4*y) + .33*math.sin(38*t-8*y)
                v.co += v.normal * (.025*fold*arm)
            if hand:
                hand = ramp((-v.co.y - 1.16)/.12)
        leg = ramp((3.78-z)/.76) * (1-arm)
        calf = ramp((2.23-z)/.73)
        chest = ramp((z-3.78)/.72) * (1-arm)
        for name, weight in [(f"Arm{s}",arm*(1-fore)*(1-hand)), (f"Fore{s}",arm*fore*(1-hand)),
                             (f"Hand{s}",arm*hand), (f"Thigh{s}", leg*(1-calf)), (f"Shin{s}", leg*calf),
                             ("Chest", chest), ("Hips", 1-arm-leg-chest)]:
            if weight > 0:
                groups[name].add([v.index], weight, "REPLACE")
    ratio = {"Skin": .45, "Gear": .55, "material": .4}.get(obj.active_material.name, .8000)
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
