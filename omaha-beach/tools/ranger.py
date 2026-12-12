"""Bake the local lineup or build the original public uniform with -- --field."""
from pathlib import Path
import math, sys
import bpy
from mathutils import Quaternion, Matrix, Vector

source = Path.home() / "Downloads/ww2-game/us_ranger_infantry_-_call_of_duty_2_hd.glb"
field = "--field" in sys.argv
output = Path(__file__).resolve().parents[1] / "public" / ("field.glb" if field else "ranger.glb")
bpy.ops.wm.read_factory_settings(use_empty=True)
if not field:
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
bone('Carry',chest.head,chest.tail,chest)
for s in (-1,1):
    thigh = bone(f"Thigh{s}",(.43*s,0,3.59),(.46*s,-.18,1.86),root)
    bone(f"Shin{s}",thigh.tail,(.49*s,.09,.39),thigh)
    arm = bone(f"Arm{s}",(.85*s,0,5.54),(1.58*s,-.45,4.87),chest)
    fore = bone(f"Fore{s}",arm.tail,(1.79*s,-1.41,4.36),arm)
    bone(f"Hand{s}",fore.tail,(1.81*s,-1.66,4.23),fore)
bpy.ops.object.mode_set(mode="OBJECT")

if not field:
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
            arm = ramp((abs(x)-.78)/.73)*ramp((z-3.5)/.35) if i==0 else 0
            leg = ramp((3.82-z)/.83)*(1-arm) if i==0 else 0
            fore = ramp((abs(x) - y - z + 3.22)/.76)
            hand = ramp((-y - 1.31 + (4.36-z)*.32)/.18)
            calf = ramp((2.21-z)/.7)
            trunk = ramp((z-3.78)/.69)
            weights = {f"Arm{s}":arm*(1-fore), f"Fore{s}":arm*fore*(1-hand),
                       f"Hand{s}":arm*fore*hand, f"Thigh{s}":leg*(1-calf), f"Shin{s}":leg*calf,
                       "Chest":trunk*(1-arm), "Hips":1-leg-arm-trunk*(1-arm)}
            for name, weight in weights.items():
                if weight>0:
                    groups[name].add([v.index],weight,"REPLACE")

else:
    sys.dont_write_bytecode = True
    sys.path.insert(0, str(Path(__file__).resolve().parent))
    from field_uniform import uniform
    meshes = [uniform(rig)]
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
prop.data.transform(Matrix.Scale(2.12,4))
prop.parent=rig
prop.modifiers.new("Run","ARMATURE").object=rig
prop.vertex_groups.new(name="Carry").add(list(range(len(prop.data.vertices))),1,"REPLACE")
meshes.append(prop)

scene = bpy.context.scene
scene.render.fps = 30
scene.frame_start, scene.frame_end = 0,88
local = output.parent / "local/ual"
jog = next(Path("assets/acquisitions").glob("*/*Jog_Fwd_Loop.glb"))

def rotate(name, rotation, frame):
    b = rig.pose.bones[name]
    q = b.bone.matrix_local.to_quaternion()
    b.rotation_quaternion = q.inverted() @ rotation @ q
    b.keyframe_insert(data_path="rotation_quaternion",frame=frame)
    return b

def pitch(a):
    return Quaternion((1,0,0),a)

def yaw(a):
    return Quaternion((0,0,1),a)

def bake(name, path, end):
    before = set(scene.objects)
    bpy.ops.import_scene.gltf(filepath=str(path))
    nodes = set(scene.objects)-before
    donor = next((o for o in nodes if o.type == "ARMATURE"),None)
    def point(key):
        if donor:
            return donor.matrix_world @ donor.pose.bones[key].head
        return bpy.data.objects[key].matrix_world.translation

    def angle(a,b):
        d = point(b)-point(a)
        return math.atan2(d.y,-d.z)

    for frame in range(end+1):
        scene.frame_set(frame)
        shoulder = point("upperarm_l") - point("upperarm_r")
        aim = name in ("Crouch","Aim","Rifle","Burst")
        kick = 0
        if name in ("Rifle","Burst"):
            pulse = frame % (6 if name=="Burst" else 24)
            kick = max(0,1-abs(pulse-2)/2)*(.055 if name=="Burst" else .12)
        lean = {"Run":.29,"Crouch":.47,"Walk":.15}.get(name,.09)
        chest_q = yaw(.48*math.atan2(shoulder.y,shoulder.x)) @ pitch(lean-kick)
        rotate("Chest",chest_q,frame)
        # The two grips stay fixed in prop space. Solve the elbows rather than
        # changing the whole sleeve as the prop moves into the raised pose.
        slope = .015 + lean - kick if aim else -.48
        axis = yaw(-2.78) @ pitch(slope)
        origin = Vector((-.18,-2.28,5.98) if aim else (-.18,-2.13,4.92))
        if aim:
            origin.z += .45*(lean-.09)
        carry = rotate("Carry", axis, frame)
        pivot = carry.bone.head_local
        carry.location = carry.bone.matrix_local.to_quaternion().inverted() @ (origin-pivot+axis@pivot)
        carry.keyframe_insert(data_path="location",frame=frame)
        for s,side in [(-1,"r"),(1,"l")]:
            thigh = angle("thigh_"+side,"calf_"+side)
            shin = angle("calf_"+side,"foot_"+side)
            rotate(f"Thigh{s}",pitch(thigh*.85),frame)
            rotate(f"Shin{s}",pitch((shin-thigh)*.85),frame)
            upper, fore, hand = [rig.data.bones[f"{n}{s}"] for n in ("Arm","Fore","Hand")]
            shoulder = upper.head_local
            palm = origin + axis @ Vector((-.03,-.83,-.08) if s<0 else (-.03,-.18,-.035))
            # Place the wrists on either side of the chest, with the fingers wrapping under.
            grip = axis @ yaw(-math.pi + (.37 if s<0 else -.35)) @ Quaternion((0,1,0),.32 if s<0 else 2.15)
            if s < 0:
                grip = grip @ pitch(-.56)
            target = palm - grip @ (hand.tail_local - hand.head_local)
            if name == "Throw" and s < 0:
                motion = point("hand_r") - point("upperarm_r")
                reach = chest_q.inverted() @ motion.normalized()
                target = shoulder + reach*1.98
                grip = (hand.tail_local - hand.head_local).rotation_difference(reach)
            d = target - shoulder
            h = min(d.length,upper.length + fore.length - .005)
            direction = d.normalized()
            bend = Vector((s*.56,.3,-.95))
            bend -= direction * bend.dot(direction)
            projection = (upper.length**2 - fore.length**2 + h*h)/(2*h)
            joint = direction*projection + bend.normalized()*math.sqrt(max(0,upper.length**2-projection**2))
            upper_q = (upper.tail_local - shoulder).rotation_difference(joint)
            fore_q = (fore.tail_local - fore.head_local).rotation_difference(direction*h-joint)
            rotate(upper.name,upper_q,frame)
            rotate(fore.name,upper_q.inverted() @ fore_q,frame)
            rotate(hand.name,fore_q.inverted() @ grip,frame)
            assert d.length < h+.01, (name, frame, s, d.length-h)
        evaluated = meshes[0].evaluated_get(bpy.context.evaluated_depsgraph_get())
        hips = rig.pose.bones["Hips"]
        hips.location.y -= min(v.co.z for v in evaluated.data.vertices)
        hips.keyframe_insert(data_path="location",frame=frame)

    data = rig.animation_data
    action = data.action
    action.name = name
    data.action = None
    track = data.nla_tracks.new()
    track.name = name
    track.strips.new(name,0,action)
    track.mute = True
    for o in nodes:
        bpy.data.objects.remove(o,do_unlink=True)

bake("Run",jog,28)
bake("Walk",local/"Walk_Loop.glb",40)
bake("Crouch",local/"Crouch_Idle_Loop.glb",88)
bake("Throw",local/"OverhandThrow.glb",40)
for name in ("Idle","Aim","Rifle","Burst"):
    bake(name,local/"Idle_Loop.glb",75 if name in ("Idle","Aim") else 24)
for track in rig.animation_data.nla_tracks:
    track.mute = False
bpy.ops.object.select_all(action="DESELECT")
for obj in [rig,*meshes]:
    obj.select_set(True)
bpy.context.view_layer.objects.active=rig
limit = 512 if field else 1024
for image in bpy.data.images:
    if image.size[0] > limit:
        image.scale(limit,limit)
        image.pack()
scene.frame_set(1)
bpy.ops.export_scene.gltf(filepath=str(output),use_selection=True,export_animations=True,
    export_animation_mode="NLA_TRACKS",export_force_sampling=True,export_reset_pose_bones=True,
    export_vertex_color="ACTIVE" if field else "MATERIAL",
    export_image_format="JPEG",export_jpeg_quality=90)
