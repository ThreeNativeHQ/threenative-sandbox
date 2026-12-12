"""Blender batch import of the first complete figure in João's local lineup."""
from pathlib import Path
import math
import bpy
from mathutils import Quaternion, Matrix, Vector

source = Path.home() / "Downloads/ww2-game/us_ranger_infantry_-_call_of_duty_2_hd.glb"
output = Path(__file__).resolve().parents[1] / "public/ranger.glb"
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=str(source))
meshes = [o for o in bpy.context.scene.objects if o.type == "MESH"][:10]
assert len(meshes[0].data.vertices) == 3441, "Unexpected Ranger export"
bpy.ops.object.select_all(action="DESELECT")
bpy.ops.object.armature_add()
rig = bpy.context.object
rig.name = "Ranger"
bpy.ops.object.mode_set(mode="EDIT")
bones = rig.data.edit_bones
root = bones[0]
root.name = "Hips"
root.head, root.tail = (0,0,3.59), (0,0,4.13)

def bone(name, head, tail, parent):
    b = bones.new(name)
    b.head, b.tail, b.parent = head, tail, parent
    return b

chest = bone("Chest",root.tail,(0,0,5.83),root)
for s in (-1,1):
    thigh = bone(f"Thigh{s}",(.43*s,0,3.59),(.46*s,-.18,1.86),root)
    bone(f"Shin{s}",thigh.tail,(.49*s,.09,.39),thigh)
    bone(f"Arm{s}",(.85*s,0,5.54),(1.76*s,-1.4,4.27),chest)
bpy.ops.object.mode_set(mode="OBJECT")

def ramp(x):
    return min(1,max(0,x))

for i, obj in enumerate(meshes):
    world = obj.matrix_world.copy()
    obj.parent = rig
    obj.data.transform(world)
    obj.matrix_basis.identity()
    obj.matrix_parent_inverse.identity()
    obj.select_set(True)
    obj.modifiers.new("Run", "ARMATURE").object = rig
    groups = {b.name:obj.vertex_groups.new(name=b.name) for b in rig.data.bones}
    for v in obj.data.vertices:
        x,y,z = v.co
        # The inside seam on the right knee crosses the mesh origin.
        s = 1 if x>0 or (1.5<z<1.75 and x>-.006) else -1
        arm = ramp((abs(x)-.91)/.36)*ramp((z-3.7)/.35) if i==0 else 0
        leg = ramp((3.82-z)/.83) if i==0 else 0
        calf = ramp((2.21-z)/.7)
        trunk = ramp((z-3.78)/.69)
        weights = {f"Arm{s}":arm, f"Thigh{s}":leg*(1-calf), f"Shin{s}":leg*calf,
                   "Chest":trunk*(1-arm), "Hips":1-leg-arm-trunk*(1-arm)}
        for name, weight in weights.items():
            if weight>0:
                groups[name].add([v.index],weight,"REPLACE")

def pose(name, pitch, yaw, frame):
    b = rig.pose.bones[name]
    q = b.bone.matrix_local.to_quaternion()
    b.rotation_quaternion = q.inverted() @ Quaternion((0,0,1),yaw) @ Quaternion((1,0,0),pitch) @ q
    b.keyframe_insert(data_path="rotation_quaternion",frame=frame)

# Transfer sagittal motion in world space. The source and target use different bone rolls.
scene = bpy.context.scene
scene.render.fps = 30
scene.frame_start, scene.frame_end = 1,25
donor_path = next(Path("assets/acquisitions").glob("*/*Jog_Fwd_Loop.glb"))
bpy.ops.import_scene.gltf(filepath=str(donor_path))
donor = next(o for o in scene.objects if o.type == "ARMATURE" and o != rig)
def point(name):
    return donor.matrix_world @ donor.pose.bones[name].head

def angle(a,b):
    d = point(b)-point(a)
    return math.atan2(d.y,-d.z)

for frame in range(1,26):
    t = (frame-1)*28/24
    scene.frame_set(int(t),subframe=t%1)
    shoulder = point("upperarm_l") - point("upperarm_r")
    pose("Chest",.29,.48*math.atan2(shoulder.y,shoulder.x),frame)
    for s,side in [(-1,"r"),(1,"l")]:
        thigh = angle("thigh_"+side,"calf_"+side)
        shin = angle("calf_"+side,"foot_"+side)
        pose(f"Thigh{s}",thigh*.85,0,frame)
        pose(f"Shin{s}",(shin-thigh)*.85,0,frame)
        pose(f"Arm{s}",-.33 if s<0 else .16, .78 if s<0 else -.72,frame)
    scene.frame_set(frame)
    evaluated = meshes[0].evaluated_get(bpy.context.evaluated_depsgraph_get())
    hips = rig.pose.bones["Hips"]
    floor = min(v.co.z for v in evaluated.data.vertices)
    hips.location.y -= floor
    hips.keyframe_insert(data_path="location",frame=frame)
rig.animation_data.action.name = "Run"
# Bind a reduced prop to the same chest transform as the arms.
bpy.ops.import_scene.gltf(filepath=str(next(source.parent.glob("m1_garand*.glb"))))
prop = bpy.data.objects["defaultMaterial"]
prop.data.transform(prop.matrix_world)
prop.parent = None
prop.matrix_basis.identity()
bpy.context.view_layer.objects.active=prop
decimate=prop.modifiers.new("Distant mesh","DECIMATE")
decimate.ratio=.105
bpy.ops.object.modifier_apply(modifier=decimate.name)
def palm(s):
    joint = Vector((s*.85,0,5.54))
    hand = Vector((s*1.86,-1.56,4.27))
    swing = Quaternion((0,0,1),.78 if s<0 else -.72) @ Quaternion((1,0,0),-.33 if s<0 else .16)
    return joint + swing @ (hand-joint)
right,left=palm(-1),palm(1)
prop.data.transform(Matrix.Translation(right.lerp(left,.53)) @ (left-right).to_track_quat("Y","Z").to_matrix().to_4x4() @ Matrix.Scale(2.12,4))
prop.parent=rig
prop.modifiers.new("Run","ARMATURE").object=rig
prop.vertex_groups.new(name="Chest").add(list(range(len(prop.data.vertices))),1,"REPLACE")
meshes.append(prop)
bpy.ops.object.select_all(action="DESELECT")
for obj in [rig,*meshes]:
    obj.select_set(True)
bpy.context.view_layer.objects.active=rig
for image in bpy.data.images:
    if image.size[0] > 1024:
        image.scale(1024,1024)
        image.pack()
scene.frame_set(1)
bpy.ops.export_scene.gltf(filepath=str(output),use_selection=True,export_animations=True,
    export_animation_mode="ACTIVE_ACTIONS",export_force_sampling=True,export_reset_pose_bones=True,
    export_image_format="JPEG",export_jpeg_quality=90)
