"""blender -b --factory-startup --python-exit-code 1 -P tools/debris.py
Author metre-scale set pieces, mark the Blender assets, then export the project catalog.
"""
from math import pi, sin, cos, tau, copysign
from pathlib import Path
from random import Random

import bpy
import numpy as np
from mathutils import Vector as V, Euler, Matrix
from mathutils.bvhtree import BVHTree

bpy.ops.wm.read_factory_settings(use_empty=True)
rng = Random(1944)
pick = rng.uniform
library = Path.home() / 'Documents/Blender/Assets/Omaha'
catalog = Path(__file__).resolve().parents[1] / 'assets/debris'
library.mkdir(parents=True, exist_ok=True)
catalog.mkdir(parents=True, exist_ok=True)
wood, oak, dark, rust, iron, edge = 'a38461','785239','302d29','915138','434747','a49880'
olive, green, cloth, tan, seam, gold = '575844','43452f','928061','c4a779','594a38','ba924e'
red, white, black, slate, yellow = 'be492b','e2d9bb','292a28','707b7c','e4aa30'

# Tileable pitting, sun bleaching and rust flecks. Vertex colours carry paint and occlusion.
noise = np.random.default_rng(44)
def field(n):
    t = np.arange(128) * n / 128
    i = t.astype(int)
    a = noise.normal(size=(n,n))
    for _ in range(2):
        a = (a[:,i]*(1-t+i) + a[:,(i+1)%n]*(t-i)).T
    return a

wear = field(6)*.55 + field(20)*.45 + field(55)*.5 + field(128)*.52
rgba = np.ones((128,128,4), dtype=np.float32)
rgba[:,:,:3] = (.81 + .115*wear[:,:,None]) * (1 - np.maximum(0, -wear[:,:,None]-1)*[0,.16,.26])
image = bpy.data.images.new('Salt and grit', width=128, height=128, alpha=False)
image.pixels.foreach_set(rgba.clip(0,1).ravel())
image.pack()
mat = bpy.data.materials.new('Weathered paint')
mat.use_nodes = True
nodes = mat.node_tree.nodes
shader = nodes.get('Principled BSDF')
shader.inputs['Roughness'].default_value = .84
tex = nodes.new('ShaderNodeTexImage')
tex.image = image
paint = nodes.new('ShaderNodeVertexColor')
paint.layer_name = 'Paint'
mix = nodes.new('ShaderNodeMixRGB')
mix.blend_type = 'MULTIPLY'
mix.inputs[0].default_value = 1
link = mat.node_tree.links.new
link(tex.outputs[0],mix.inputs[1])
link(paint.outputs[0],mix.inputs[2])
link(mix.outputs[0],shader.inputs[0])

verts, faces, colors, objects = [], [], [], []
identity = Matrix.Identity(4)
frame = identity

def pose(p, rot=(0,0,0)):
    return Matrix.Translation(p) @ Euler(rot).to_matrix().to_4x4()

def face(ids, color):
    faces.append(ids)
    colors.append(color)

def shell(rows, color, transform=identity, caps=True, loop=False):
    start, n = len(verts), len(rows[0])
    m = frame @ transform
    verts.extend(m @ V(p) for row in rows for p in row)
    if caps:
        face(list(reversed(range(start,start+n))), color)
    for i in range(len(rows) if loop else len(rows)-1):
        a, b = start+n*i, start+n*((i+1)%len(rows))
        for j in range(n):
            k = (j+1)%n
            face([a+j,a+k,b+k,b+j],color)
    if caps:
        face(list(range(len(verts)-n,len(verts))),color)

def box(p, size, color, rot=(0,0,0), bevel=.009):
    x,y,z = [s/2 for s in size]
    r = min(bevel,x*.4,y*.4,z*.4)
    rows = []
    for h,d in [(-z,.8*r),(-z+r,0),(z-r,0),(z,.8*r)]:
        rows.append([(a*(x-u),b*(y-v),h) for a,b,u,v in
                     [(1,-1,r,d),(1,-1,d,r),(1,1,d,r),(1,1,r,d),
                      (-1,1,r,d),(-1,1,d,r),(-1,-1,d,r),(-1,-1,r,d)]])
    shell(rows,color,pose(p,rot))

def spin(p, profile, color, rot=(0,0,0), n=16, aspect=1):
    shell([[(r*cos(t*tau/n),aspect*r*sin(t*tau/n),h) for t in range(n)] for h,r in profile],color,pose(p,rot))

def tube(a,b,r,color,n=8):
    a,b = V(a),V(b)
    spin(a,[(0,r),((b-a).length,r)],color,(b-a).to_track_quat('Z','Y').to_euler(),n)

def line(points,r,color,n=6):
    for a,b in zip(points,points[1:]):
        tube(a,b,r,color,n)

def beam(a,b,w,d,color):
    a,b = V(a),V(b)
    box((a+b)/2,(w,d,(b-a).length),color,(b-a).to_track_quat('Z','Y').to_euler())

def ring(p,r,s,color,rot=(0,0,0),aspect=1,n=24,band=None):
    rows = []
    for i in range(n):
        a = tau*i/n
        rows.append([((r+s*cos(b))*cos(a),(r*aspect+s*cos(b))*sin(a),-s*sin(b))
                     for b in (j*tau/8 for j in range(8))])
    if band:
        for i in range(n):
            shell([rows[i],rows[(i+1)%n]],band if i%6 < 2 else color,pose(p,rot),False)
    else:
        shell(rows,color,pose(p,rot),False,True)

def sack(p,size,color,rot=(0,0,0)):
    def bulge(t):
        return copysign(abs(t)**.52,t)
    x,y,z = [s/2 for s in size]
    rows = []
    for h,r in [(-.96,.59),(-.55,.9),(-.04,1),(.05,1.035),(.17,.98),(.72,.84),(.96,.56)]:
        rows.append([(r*x*bulge(cos(t)),r*y*bulge(sin(t)),z*(h+.09*sin(4*t+.9*h)))
                     for t in (j*tau/16 for j in range(16))])
    shell(rows,color,pose(p,rot))

def label(p, words, width, color, rot=(pi/2,0,0)):
    font = bpy.data.curves.new('Stencil','FONT')
    font.body, font.align_x, font.align_y = words,'CENTER','CENTER'
    font.resolution_u = 2
    font.space_line = .83
    obj = bpy.data.objects.new('Stencil',font)
    bpy.context.collection.objects.link(obj)
    bpy.context.view_layer.update()
    mesh = obj.to_mesh()
    m = frame @ pose(p,rot) @ Matrix.Scale(width/obj.dimensions.x,4)
    start = len(verts)
    verts.extend(m @ v.co for v in mesh.vertices)
    for f in mesh.polygons:
        face([start+i for i in f.vertices],color)
    bpy.data.objects.remove(obj,do_unlink=True)
    bpy.data.curves.remove(font)

def finish(name):
    global frame
    frame = identity
    offset = min(v.z for v in verts)
    for v in verts:
        v.z -= offset
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata(verts,[],faces)
    mesh.update()
    mesh.materials.append(mat)
    uv = mesh.uv_layers.new()
    paint = mesh.color_attributes.new(name='Paint',type='BYTE_COLOR',domain='CORNER')
    tree = BVHTree.FromPolygons(verts,faces)
    shade = {}
    for f,c in zip(mesh.polygons,colors):
        normal = f.normal
        axis = max(range(3),key=lambda k:abs(normal[k]))
        rgb = [i/255 for i in bytes.fromhex(c)]
        for j in f.loop_indices:
            i = mesh.loops[j].vertex_index
            v = verts[i]
            if i not in shade:
                origin = v+mesh.vertices[i].normal*.003
                blocked = sum(tree.ray_cast(origin,d,.24)[0] is not None for d in
                              [(0,0,1),(.8,0,.6),(-.8,0,.6),(0,.8,.6),(0,-.8,.6)])
                shade[i] = pick(.95,1.08)*(1-.085*blocked)*min(1,.77+v.z*3)
            paint.data[j].color_srgb = [min(1,x*shade[i]*1.17) for x in rgb]+[1]
            uv.data[j].uv = (v[(axis+1)%3]*1.8,v[(axis+2)%3]*1.8)
    obj = bpy.data.objects.new(name,mesh)
    bpy.context.collection.objects.link(obj)
    obj.asset_mark()
    obj.asset_generate_preview()
    obj.asset_data.description = 'Omaha beach • '+name.replace('-',' ')
    obj.asset_data.tags.new('Omaha')
    objects.append(obj)
    verts.clear()
    faces.clear()
    colors.clear()

def helmet(p):
    spin(p,[(0,.159),(.013,.162),(.021,.145),(.08,.137),(.123,.108),(.149,.072),(.16,.03)],olive,aspect=1.1)
    ring((p[0],p[1],p[2]+.011),.159,.005,edge,aspect=1.1)

def pouch(p,scale=1):
    global frame
    old = frame
    frame = frame @ pose(p) @ Matrix.Scale(scale,4)
    sack((0,0,.085),(.24,.18,.17),cloth)
    box((0,-.057,.16),(.229,.1,.034),tan,(.27,0,0))
    box((0,-.09,.109),(.049,.024,.104),seam)
    tube((0,-.102,.084),(0,-.11,.084),.012,gold)
    frame = old

helmet((-.19,.09,0))
helmet((.189,.2,0))
ring((.08,-.19,.056),.209,.054,slate,band=seam)
ring((.418,-.14,.066),.155,.046,black,(0,.13,0),band=cloth)
finish('helmets')
pouch((-.22,.14,0),2)
pouch((.29,.18,0),1.85)
for x in range(4):
    pouch((x*.235-.354,-.18,0),.92)
finish('field-packs')
sack((-.15,0,.049),(.45,.64,.1),olive)
for s in (-1,1):
    sack((-.15+s*.247,.04,.05),(.16,.49,.11),olive,(0,0,s*.32))
    sack((.42+s*.095,0,.074),(.19,.48,.16),tan)
    pouch((-.15+s*.103,.009,.085),.67)
for y in [-.132,.106]:
    box((.42,y,.15),(.39,.04,.021),seam)
finish('jacket')
# Flat, inert silhouettes in the abandoned equipment piles.
for i in range(4):
    frame = pose((pick(-.12,.12),i*.17-.25,.033),(0,0,pick(-.14,.14)))
    box((-.32,0,0),(.345,.104,.061),oak,(0,0,.11))
    box((-.04,.024,0),(.31,.069,.057),iron)
    box((.198,.041,0),(.268,.052,.049),oak)
    tube((.31,.05,0),(.56,.05,0),.014,black)
    box((-.03,-.037,0),(.086,.082,.043),black,(0,0,.14))
finish('discarded-gear')
for i in range(3):
    tube((0,0,.4),(.53*cos(i*tau/3),.53*sin(i*tau/3),.021),.03,iron)
box((0,0,.506),(.46,.16,.18),iron)
tube((.19,0,.52),(.95,0,.52),.052,black,16)
for i in range(9):
    ring((.23+i*.074,0,.52),.052,.004,iron,(0,pi/2,0),n=12)
for i in range(23):
    t = i/22
    box((-.09,-.09-.58*t*t,.038+.5*(1-t)**2),(.103,.031,.025),gold,(t-.98,0,0))
finish('abandoned-tripod')
for i in range(5):
    y = i*.113-.23
    tube((-.61,y,.06),(.52,y,.06),.054,olive,12)
    for x in [-.48,.36]:
        tube((x,y,.06),(x+.04,y,.06),.058,edge,12)
pouch((.586,-.219,0))
finish('tube-bundle')
box((0,0,.22),(.32,.19,.44),olive)
for z in [.08,.34]:
    box((0,0,z),(.329,.2,.028),green)
for x in [-.115,0,.115]:
    tube((x,0,.436),(x,0,.492),.028,iron,12)
tube((-.115,0,.47),(-.146,0,.94),.006,edge)
box((0,-.104,.22),(.034,.019,.44),seam)
ring((.335,-.15,.049),.122,.013,black)
for y in [-.269,-.031]:
    tube((.332,y-.03,.052),(.332,y+.03,.052),.054,iron,14)
line([(.13,0,.408),(.23,0,.28),(.236,.04,.01),(.18,-.26,.008),(.33,-.27,.02)],.006,black)
finish('field-radio')
for y in [-.31,.31]:
    tube((-1.11,y,.092),(1.11,y,.092),.025,wood)
    for x in [-.65,0,.65]:
        ring((x,y,.064),.061,.009,iron,(pi/2,0,0),n=12)
for i in range(8):
    t = (i-3.5)/4
    box((0,t*.312,.077+.029*t*t),(1.79,.082,.013),cloth,(.186*t,0,0))
box((.54,-.49,.108),(.45,.291,.21),olive)
box((.54,-.337,.299),(.453,.023,.23),green,(-.16,0,0))
for x in [.439,.638]:
    box((x,-.49,.218),(.166,.223,.034),white)
    for w,h in [(.107,.034),(.034,.107)]:
        box((x,-.49,.237),(w,h,.004),red)
finish('stretcher')

def crate(p,open_top=False,metal=False):
    global frame
    frame = pose(p)
    c = green if metal else wood
    box((0,0,.024),(.62,.404,.048),c)
    for s in [-1,1]:
        box((s*.29,0,.167),(.035,.39,.324),c)
        for i in range(3):
            box((0,s*.19,.058+i*.109),(.607,.032,.107),c if metal or i!=1 else oak)
        for x in [-.23,.23]:
            box((x,s*.211,.164),(.041,.015,.33),iron if not metal else olive)
        box((s*.318,0,.244),(.033,.158,.04),iron)
    if not open_top:
        box((0,0,.342),(.63,.425,.038),olive if metal else wood)
        for x in [-.23,.23]:
            box((x,0,.363),(.041,.423,.012),iron)
    label((0,-.208,.168),'US  44' if metal else 'SUPPLY',.267,tan if metal else dark)

crate((-.254,.097,0))
crate((.401,-.12,0),True)
for i in range(7):
    tube((-.224+i*.074,-.144,.225),(-.224+i*.074,.144,.225),.033,seam,12)
finish('wooden-crates')
crate((-.27,.15,0),metal=True)
crate((-.27,.15,.367),metal=True)
crate((.38,-.1,0),True,True)
box((0,.139,.45),(.62,.418,.032),olive,(.61,0,0))
finish('metal-cases')
for i in range(7):
    frame = pose((pick(-.21,.21),pick(-.15,.15),.024),(pi/2,0,pick(0,tau)))
    spin((0,0,0),[(-.073,.023),(-.062,.023),(-.06,.02),(.064,.018),(.065,.015),(.045,.015)],gold,n=12)
finish('spent-brass')

def drum(p,rot):
    global frame
    frame = pose(p,rot)
    spin((0,0,0),[(-.435,.286),(-.395,.287),(.41,.287),(.435,.28)],olive,n=24)
    for z in [-.429,-.16,.156,.43]:
        ring((0,0,z),.284,.014,rust)
    tube((.17,0,.43),(.17,0,.453),.033,iron)

drum((-.25,.14,.443),(0,0,0))
drum((.438,.006,.3),(pi/2,0,-.24))
frame = identity
box((-.48,-.34,.201),(.324,.155,.402),green)
for s in [-1,1]:
    beam((-.48-.14*s,-.421,.039),(-.48+.14*s,-.421,.349),.018,.018,olive)
    beam((-.48+s*.081,-.34,.394),(-.48+s*.081,-.34,.46),.026,.026,olive)
box((-.48,-.34,.46),(.188,.026,.027),olive)
finish('fuel-dump')
crate((-.285,.156,0))
crate((.366,.143,0),True)
frame = identity
for x,y in [(-.158,-.31),(.14,-.21),(.261,-.338),(.202,.12)]:
    spin((x,y,.079),[(-.079,.062),(-.07,.058),(.07,.058),(.079,.062)],rust,n=14)
    ring((x,y,.155),.059,.004,edge,n=14)
finish('ration-tins')
for x,y,r in [(-.28,0,.19),(.137,.21,.214),(.294,-.204,.159)]:
    for z in [.025,.29]:
        tube((x,y,z-.014),(x,y,z+.014),r,oak,18)
        ring((x,y,z+.013),r*.24,.01,iron,n=12)
    tube((x,y,.03),(x,y,.28),r*.75,black,18)
    for j in range(10):
        ring((x,y,.043+j*.024),r*.765,.013,dark,n=16)
line([(-.37,0,.067),(-.599,-.169,.012),(-.45,-.412,.012),(.24,-.55,.012),(.61,-.32,.012),(.5,0,.012)],.012,black)
finish('cable-reels')
for name in ['dog-green','easy-red','fox-green']:
    box((0,0,.748),(.082,.083,1.497),oak,(0,-.031,0))
    for i in range(3):
        box((-.04,-.059,1.041+i*.15),(.709,.054,.149),white)
    label((-.04,-.089,1.192),name.upper().replace('-','\n'),.519,red if name=='easy-red' else green)
    for x in [-.341,.261]:
        for z in [1.034,1.336]:
            tube((x,-.088,z),(x,-.096,z),.009,iron)
    finish(name)
for i in range(3):
    x,y = (i-1)*.458,.199 if i==1 else -.134
    sack((x,y,.091),(.469,.321,.177),cloth,(0,0,i*.55))
    h = 1.209-i*.079
    tube((x,y,.023),(x+.066,y,h+.03),.015,oak)
    for j in range(8):
        a = j*.044
        beam((x+.061+a,y+.049*sin(15*a),h-.145-.21*a),
             (x+.105+a,y+.049*sin(15*(a+.044)),h-.155-.21*a),.009,.276,red if i==0 or i==1 and j<4 else yellow)
finish('signal-flags')
for i in range(3):
    sack((i*.419-.42,.15,.11),(.553,.338,.205),cloth,(0,0,(1-i)*.38))
sack((-.168,.15,.302),(.54,.33,.193),tan)
spin((.131,-.109,.004),[(0,.127),(.055,.124),(.089,.073),(.141,.09),(.258,.081),(.287,.112),(.326,.062),(.362,.057)],iron)
spin((.131,-.109,.14),[(0,.09),(.06,.098),(.12,.084)],tan)
ring((.131,-.109,.313),.129,.008,iron,(pi/2,0,0),aspect=1.36)
spin((-.343,-.089,.11),[(-.204,.105),(-.18,.106),(.084,.045),(.17,.045)],white,(pi/2,0,0))
box((.411,-.18,.018),(.22,.307,.027),oak,(0,0,-.171))
box((.411,-.18,.035),(.192,.266,.008),white,(0,0,-.171))
finish('signal-post')
for i,(x,y) in enumerate([(-.24,.23),(.28,.111),(-.201,-.241)]):
    ring((x,y,.099+i*.034),.309,.074,white if i==1 else red,(.13*i,.067,0),band=tan)
    ring((x,y,.073+i*.034),.401,.011,seam,(.13*i,.067,0))
for i in range(4):
    ring((.426,-.356,.022+.029*i),.147,.018,tan,aspect=.74)
finish('life-rings')
# Broken clinker hull and the torn bow section of a landing craft.
for s in [-1,1]:
    for i in range(6):
        x = 1.59-pick(0,.59)
        beam((-1.63,s*(.53+i*.056),.12+i*.16),(x,s*(.53+i*.056),.12+i*.16),
             .069,.164,slate if i>1 else oak)
    for x in [-1.53,-.87,-.25,.53]:
        beam((x,s*.453,.07),(x,s*.742,1.06),.1,.095,wood)
for y in range(-3,4):
    box((-.38,y*.161,.063),(pick(2.47,3.05),.159,.084),oak)
for i in range(6):
    box((-1.61,0,.123+i*.16),(.071,1.03+i*.112,.157),wood)
box((-.74,0,.644),(.35,1.42,.066),wood)
for x in [-.693,-.65]:
    line([(x,.227,.108),(x,-.35,.46),(x,-.829,1.015),(x,-.93,.113),(x+.201,-1.24,.03)],.022,tan)
finish('split-hull')
box((.6,0,.245),(3.61,2.48,.34),slate)
for i in range(17):
    box((-1.091+i*.209,0,.429),(.192,2.34,.043),wood)
for s in [-1,1]:
    box((.605,1.207*s,.913),(3.603,.106,1.32),slate)
    for z in [.384,1.584]:
        box((.6,1.204*s,z),(3.641,.151,.093),iron)
    for x in [-1.169,-.243,.64,1.519,2.348]:
        box((x,1.205*s,.938),(.076,.166,1.277),rust)
    tube((-1.18,1.143*s,1.486),(-3.311,1.136*s,.12),.023,iron)
    label((.192,-1.267*s,1.153),'LCVP',.714,white,(pi/2,0,0 if s==1 else pi))
frame = pose((-1.202,0,.39),(0,-.148,0))
box((-1.134,0,0),(2.268,2.337,.11),slate)
for i in range(9):
    for s in [-1,1]:
        box((-.187-i*.238,s*.739,.067),(.065,.686,.042),iron)
finish('landing-ramp')
ring((0,0,.234),.592,.198,black,aspect=2.26,n=40)
ring((0,0,.241),.786,.016,seam,aspect=1.95,n=40)
spin((0,0,0),[(0,.56),(.12,.574)],dark,n=32,aspect=2.3)
for y in [-.654,.049,.72]:
    box((0,y,.188),(.847,.212,.039),wood)
for s in [-1,1]:
    a,b = (s*.35,-.88,.46),(s*.83,1.167,.32)
    tube(a,b,.028,oak)
    beam(b,(s*.944,1.647,.284),.144,.046,wood)
finish('dinghy')
for i in range(6):
    x = i*.379-.948
    tube((x,-.17,.28),(x,.17,.28),.221,iron,18)
    for s in [-1,1]:
        ring((x,s*.177,.28),.157,.024,rust,(pi/2,0,0),n=14)
        tube((x,s*.17,.28),(x,s*.221,.28),.061,edge,12)
for j in range(2):
    for i in range(18):
        box((i*.12-1.02,0,.032+j*.497),(.108,.497,.062),dark)
        box((i*.12-1.02,0,.069*j-.002+j*.497),(.035,.519,.028),rust)
    for i in range(6):
        t = (i-2.5)*pi/6+j*pi
        box(((1 if j==0 else -1)*1.05+.257*cos(t),0,.28+.257*sin(t)),(.069,.497,.118),iron,(0,-t,0))
finish('track')
tube((0,-.27,.526),(0,.519,.526),.109,edge,16)
for i in range(4):
    frame = pose((0,0,.526),(0,i*pi/2+.41,0))
    sack((0,0,.32),(.287,.068,.48),gold,(.14,.18,-.42))
frame = identity
box((.711,.174,.46),(.066,.521,.906),rust,(.124,.171,0))
tube((.633,-.089,.035),(.791,-.196,1.089),.031,iron)
finish('propeller')
box((0,0,.531),(2.967,1.37,.201),olive)
box((-.924,0,.282),(.997,1.346,.401),green)
for s in [-1,1]:
    box((0,s*.47,.718),(3.279,.098,.112),rust)
    box((1.31,s*.671,.26),(.493,.062,.458),olive)
    tube((-.33,s*.55,.361),(.98,s*.55,.361),.036,iron)
for x in [-1.051,1.067]:
    tube((x,-.686,.894),(x,.686,.894),.07,iron)
    for s in [-1,1]:
        ring((x,s*.69,.894),.261,.103,black,(pi/2,0,0))
        for j in range(18):
            t = j*tau/18
            box((x+.354*cos(t),s*.69,.894+.354*sin(t)),(.045,.197,.077),dark,(.08,-t,0))
        tube((x,s*.598,.894),(x,s*.791,.894),.17,olive,16)
        tube((x,s*.791,.894),(x,s*.827,.894),.078,iron,12)
box((-1.453,0,.298),(.079,1.354,.522),green)
for i in range(9):
    box((-1.499,.106*(i-4),.289),(.019,.056,.39),black)
for y in [-.584,.584]:
    tube((-1.485,y,.304),(-1.53,y,.304),.082,edge,14)
box((-1.631,0,.601),(.12,1.58,.128),iron)
finish('overturned-jeep')
for angle in [0,2.094,4.189]:
    frame = pose((0,0,.49),(.84,0,angle))
    box((0,0,0),(.026,.153,1.53),dark)
    for s in [-1,1]:
        box((0,.078*s,0),(.14,.022,1.562),rust)
finish('broken-cross')
for i in range(10):
    a = pick(-1,1)
    box((pick(-.51,.51),pick(-.43,.43),.039+i*.029),(pick(.891,1.937),.149,.082),wood if i%3 else oak,(.03,pick(-.14,.14),a))
finish('timbers')
frame = pose((0,0,.456),(-.61,0,.16))
for x in [-1.338,0,1.338]:
    box((x,0,0),(.108,.11,1.059),rust)
for s in [-1,1]:
    box((0,0,s*.467),(2.762,.109,.068),iron)
    for t in [-1,1]:
        beam((s*1.326,.057*t,.472*t),(0,.057*t,-.47*t),.072,.069,rust)
finish('collapsed-gate')
for s in [-1,1]:
    beam((s*.727,0,0),(s*.921,0,.841),.055,.047,rust)
    tube((-.91,0,.423+s*.163),(.91,0,.423+s*.163),.011,iron)
for j in range(5):
    ring((j*.391-.782,0,.36),.353,.011,iron,(0,pi/2,.19))
    for i in range(8):
        t = i*pi/4
        tube((j*.391-.826,.38*cos(t),.36+.38*sin(t)),(j*.391-.738,.327*cos(t),.36+.327*sin(t)),.008,rust,5)
for x in [-.481,.47]:
    sack((x,-.364,.38),(.362,.084,.614),cloth,(-.26,.22,0))
finish('tangled-wire')
helmet((-.332,.206,.011))
pouch((.28,-.15,0))
for i in range(12):
    box((pick(-.496,.43),pick(-.33,.431),.039),(pick(.111,.31),.075,.055),rng.choice([wood,iron,olive]),(0,.11,pick(0,6)))
finish('spoil')
# A shallow wet rim follows the existing crater floor.
shell([[(r*(1+.078*sin(5*a))*cos(a),r*.78*sin(a),z+.026*sin(7*a)*r) for a in
        (j*tau/28 for j in range(28))] for r,z in [(.599,.034),(.742,.127),(.96,.021)]],cloth, caps=False)
spin((0,0,0),[(.014,.676),(.062,.68)],'556460',n=26,aspect=.78)
for x in [-.495,.344]:
    box((x,.105,.124),(.14,.942,.043),wood,(.203,.091,x))
pouch((.121,-.211,.032),.784)
finish('waterlogged-pit')

assert len(objects) == 32
for i,obj in enumerate(objects):
    obj.location = (i%6*5,i//6*5,0)
bpy.ops.wm.save_as_mainfile(filepath=str(library/'Beach debris.blend'),compress=True)
for obj in objects:
    obj.location = (0,0,0)
    obj.select_set(True)
    bpy.context.view_layer.objects.active = obj
    bpy.ops.export_scene.gltf(filepath=str(catalog/(obj.name+'.glb')),use_selection=True,
        export_format='GLB',export_yup=True,export_vertex_color='ACTIVE',export_image_format='JPEG',
        export_jpeg_quality=83)
    obj.select_set(False)
