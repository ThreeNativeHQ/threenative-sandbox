"""Original public character, in the shared rig's Blender rest coordinates."""
import math
import random
import bpy
import numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree
from field_head import head
from field_pack import pack


def uniform(rig):
    verts, faces, colors, joints, smooth = [], [], [], [], []
    rng = random.Random(1944)

    def shell(bone, color, layers, soft=True):
        start, width = len(verts), len(layers[0])
        for layer in layers:
            for v in layer:
                verts.append(Vector(v))
                colors.append(color)
                joints.append(bone)
        faces.append(tuple(range(start+width-1, start-1, -1)))
        for j in range(len(layers)-1):
            for i in range(width):
                a, b = start+i, start+(i+1)%width
                if soft:
                    smooth.append(len(faces))
                faces.append((a,b,b+width,a+width))
            start += width
        faces.append(tuple(range(start,start+width)))

    def ring(bone, color, rows, n=12):
        angles = [i*math.tau/n for i in range(n)]
        shell(bone, color, [[(x+rx*math.cos(a),y+ry*math.sin(a),z) for a in angles]
                            for z,x,y,rx,ry in rows])

    def box(bone, color, center, size, bevel=.025):
        x,y,z = center
        w,d,h = (v/2 for v in size)
        b = min(bevel, min(w,d,h)*.72)
        def layer(height, inset):
            u,v = w-inset,d-inset
            cut = b-inset
            return [(x+i,y+j,z+height) for i,j in [
                (u,-v+cut),(u,v-cut),(u-cut,v),(-u+cut,v),
                (-u,v-cut),(-u,-v+cut),(-u+cut,-v),(u-cut,-v)
            ]][::1 if b else 2]
        layers = [layer(-h,b*.78),layer(-h+b,0),layer(h-b,0),layer(h,b*.78)] if b else [layer(-h,0),layer(h,0)]
        shell(bone,color,layers,False)

    def sleeve(bone, color, profile, shift=0, count=12):
        arm = rig.data.bones[bone]
        axis = arm.tail_local-arm.head_local
        u = axis.orthogonal().normalized()
        v = axis.normalized().cross(u)
        layers = []
        for t,r in profile:
            center = arm.head_local + axis*t + u*shift
            layer = []
            for i in range(count):
                theta = math.tau*i/count
                crease = .055*math.sin(3*theta+5*t) + .04*math.cos(5*theta-2*t)
                seam = .043*math.sin(theta+4*t)
                layer.append(center + axis*seam + (u*math.cos(theta)+v*math.sin(theta))*r*(1+crease))
            layers.append(layer)
        shell(bone,color,layers)

    jacket, trouser, web, belt = 0x867956, 0x5d5842, 0x887b53, 0x564d37
    ring('Chest',jacket,[(3.84,0,0,.72,.47),(4.05,0,0,.74,.46),(4.21,0,0,.8,.52),
        (4.29,0,0,.76,.48),(4.57,0,0,.82,.52),(5.13,0,0,.9,.55),(5.43,0,0,.94,.49),
        (5.56,0,0,.88,.44),(5.68,0,0,.54,.36),(5.73,0,0,.32,.3)],20)
    ring('Chest',0x675e42,[(5.62,0,0,.47,.4),(5.83,0,0,.36,.35)])
    ring('Hips',jacket,[(3.49,0,0,.85,.54),(3.7,0,0,.82,.54),(4.02,0,0,.73,.49)])
    ring('Hips',belt,[(3.83,0,0,.86,.58),(4.06,0,0,.82,.55)],20)
    box('Hips',0x9b8960,(0,-.58,3.95),(.26,.08,.2))
    box('Chest',0x71664c,(0,-.515,4.96),(.095,.08,1.26))
    for s in [-1,1]:
        box('Chest',jacket,(s*.36,-.487,4.99),(.45,.13,.49))
        box('Chest',0x998960,(s*.36,-.513,5.16),(.48,.16,.17))
        for k in range(3):
            x = s*(.275+k*.24)
            y = -.6*math.sqrt(1-(x/.94)**2)
            box('Hips',web,(x,y,3.9),(.218,.24,.36))
            box('Hips',0x776e4c,(x,y-.015,4.003),(.235,.255,.14))
        box('Hips',belt,(s*.78,.21,3.73),(.32,.53,.58),.1)
        box('Hips',web,(s*.78,.21,3.93),(.36,.56,.23),.06)
        sleeve(f'Arm{s}',jacket,[(-.19,.07),(-.15,.17),(-.04,.27),(.15,.315),(.39,.31),(.54,.27),
            (.61,.307),(.67,.266),(.77,.295),(.84,.263),(.96,.287),(1.07,.24)])
        sleeve(f'Fore{s}',jacket,[(-.16,.2),(.04,.291),(.11,.238),(.18,.28),(.23,.248),(.35,.291),
            (.5,.272),(.62,.225),(.69,.255),(.75,.216),(.81,.241),(.89,.202),(.96,.179)])
        sleeve(f'Fore{s}',belt,[(.85,.215),(.99,.204)])
        sleeve(f'Hand{s}',0x886049,[(-.2,.112),(.45,.153),(.92,.158),(1.13,.112)])
        for i in range(4):
            sleeve(f'Hand{s}',0x986950,[(.72,.04),(1.05,.064),(1.32,.054),(1.42,.025)],
                (i-1.5)*.091,7)
        sleeve(f'Hand{s}',0xa37253,[(.24,.044),(.56,.078),(.96,.058),(1.08,.032)],.129*s,8)
        x = .46*s
        ring(f'Thigh{s}',trouser,[(1.67,x,-.15,.25,.29),(1.87,x,-.17,.328,.375),
             (2.03,x,-.15,.34,.33),(2.31,x,-.13,.32,.37),(2.94,x,-.06,.38,.44),
             (3.39,x,0,.416,.46),(3.67,x,0,.35,.37)],14)
        x = .49*s
        shin = f'Shin{s}'
        ring(shin,trouser,[(.84,x,0,.21,.23),(.99,x,0,.29,.31),(1.12,x,0,.32,.34),
            (1.23,x,-.04,.29,.29),(1.47,x,-.08,.32,.33),(1.68,x,-.12,.29,.31),
            (1.86,x,-.17,.31,.36),(2.04,x,-.18,.21,.23)])
        ring(shin,0x736442,[(.32,x,.09,.23,.24),(.54,x,.06,.238,.26),(.95,x,0,.258,.28)])
        for z in (.46,.82):
            ring(shin,belt,[(z,x,.1-z*.1,.27,.291),(z+.07,x,.1-z*.1,.27,.29)])
        ring(shin,0x302921,[(0,x,-.155,.227,.54),(.09,x,-.155,.241,.554),(.11,x,-.155,.224,.538)],14)
        ring(shin,0x4e3929,[(.09,x,-.155,.225,.536),(.2,x,-.16,.227,.52),(.27,x,-.11,.215,.44),
            (.39,x,.035,.212,.29),(.54,x,.072,.21,.23)],14)

    head(ring,box)
    pack(ring,box)
    mesh = bpy.data.meshes.new('Field uniform')
    mesh.from_pydata(verts,[],faces)
    for idx in smooth:
        mesh.polygons[idx].use_smooth = True
    mesh.update()
    obj = bpy.data.objects.new('DrawCall_0_Field',mesh)
    bpy.context.collection.objects.link(obj)
    obj.parent = rig
    obj.modifiers.new('Field','ARMATURE').object = rig
    for joint in sorted(set(joints)):
        obj.vertex_groups.new(name=joint).add([i for i,b in enumerate(joints) if b==joint],1,'REPLACE')

    # Bake crevice shade into the cloth, straps and face once in the rest pose.
    tree = BVHTree.FromPolygons(verts,faces)
    color = mesh.color_attributes.new(name='Color',type='BYTE_COLOR',domain='POINT')
    for i,vertex in enumerate(mesh.vertices):
        normal = vertex.normal
        shade = 0
        for _ in range(20):
            ray = Vector([rng.uniform(-1,1) for _ in range(3)]).normalized()
            if ray.dot(normal)<0:
                ray.negate()
            distance = tree.ray_cast(vertex.co+normal*.012,ray,.42)[3]
            if distance is not None:
                shade += (.42-distance)/.42
        light = (1-.032*shade)*rng.uniform(.91,1.05)
        # Dark wet cuffs, salt on the shoulders, and mud on the lower trousers.
        light *= .79 + .29 * min(1,max(0,(vertex.co.z-2.5)/2.9))
        color.data[i].color_srgb = [((colors[i]>>shift)&255)/255*light for shift in (16,8,0)]+[1]
    mat = bpy.data.materials.new('Field cloth')
    mat.diffuse_color = (1,1,1,1)
    mat.roughness = .87
    # Project a small tiling textile in bind space so the weave follows the bones.
    uv = mesh.uv_layers.new()
    for face in mesh.polygons:
        axis = max(range(3), key=lambda i: abs(face.normal[i]))
        for index in face.loop_indices:
            x,y,z = verts[mesh.loops[index].vertex_index]
            u,v = [(y,z),(x,z),(x,y)][axis]
            uv.data[index].uv = (u*.68,v*.68)
    gen = np.random.default_rng(1944)
    y,x = np.indices((256,256))
    pattern = .78 + .09*np.cos((x+y)*math.pi*.5) + .08*np.cos(y*math.pi)
    for n,amount in [(8,.06),(24,.051),(60,.065),(128,.056),(256,.09)]:
        z = gen.standard_normal((n,n))
        i,j = x*n//256,y*n//256
        a,b = x*n/256-i,y*n/256-j
        pattern += amount*((1-b)*((1-a)*z[j,i]+a*z[j,(i+1)%n])+b*((1-a)*z[(j+1)%n,i]+a*z[(j+1)%n,(i+1)%n]))
    rgba = np.ones((256,256,4),dtype=np.float32)
    rgba[:,:,:3] = np.clip(pattern,.21,1)[:,:,None]
    cloth = bpy.data.images.new('Damp canvas',width=256,height=256)
    cloth.pixels.foreach_set(rgba.ravel())
    cloth.pack()
    mat.use_nodes = True
    texture = mat.node_tree.nodes.new('ShaderNodeTexImage')
    texture.image = cloth
    mat.node_tree.links.new(texture.outputs['Color'],mat.node_tree.nodes['Principled BSDF'].inputs['Base Color'])
    mesh.materials.append(mat)
    return obj
