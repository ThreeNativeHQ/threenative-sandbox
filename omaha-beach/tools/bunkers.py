"""Run from the game directory with blender -b --factory-startup -P tools/bunkers.py."""
import sys
from math import sin, cos, pi
from pathlib import Path

import bmesh
import bpy
from mathutils import Vector

sys.path.insert(0, str(Path(__file__).resolve().parent))
from fort_shading import bake_shade

root = Path.cwd() / 'public'
if bpy.app.background:
    bpy.ops.wm.read_factory_settings(use_empty=True)

def material(name, rgb):
    m = bpy.data.materials.new(name)
    m.diffuse_color = (*rgb, 1)
    m.use_nodes = True
    shader = m.node_tree.nodes.get('Principled BSDF')
    shader.inputs['Base Color'].default_value = m.diffuse_color
    shader.inputs['Roughness'].default_value = .89
    return m

stone = material('Board cast concrete', (.49,.45,.38))
top = material('Worn aggregate', (.43,.4,.33))
camo = material('Faded olive', (.24,.26,.18))
iron = material('Oxidised steel', (.14,.105,.082))
black = material('Recess', (.013,.011,.009))
bolt = material('Edges', (.29,.22,.15))

def part(name,x,y):
    global group
    group = bpy.data.collections.new(name)
    bpy.context.scene.collection.children.link(group)
    group.instance_offset = (x,y,0)

def loft(rings, mat=stone, bevel=.025):
    n = len(rings[0][1])
    verts = [(x,y,z) for z,points in rings for x,y in points]
    faces = [tuple(reversed(range(n))), tuple(range(len(verts)-n,len(verts)))]
    for j in range(0,len(verts)-n,n):
        for i in range(n):
            a,b = j+i,j+(i+1)%n
            faces.append((a,b,b+n,a+n))
    mesh = bpy.data.meshes.new(mat.name)
    mesh.from_pydata(verts, [], faces)
    mesh.materials.append(mat)
    obj = bpy.data.objects.new(mat.name,mesh)
    group.objects.link(obj)
    obj.location = group.instance_offset
    if bevel:
        edge = obj.modifiers.new('Worn arris','BEVEL')
        edge.width = bevel
        edge.segments = 2 if bevel > .08 else 1
    return obj

def rect(x,y,w,d,c=0):
    a,b = w/2,d/2
    points = [(-a,-b),(a,-b),(a,b),(-a,b)] if not c else [
        (-a+c,-b),(a-c,-b),(a,-b+c),(a,b-c),(a-c,b),(-a+c,b),(-a,b-c),(-a,-b+c)]
    return [(x+u,y+v) for u,v in points]

def box(x,y,z,w,d,h,mat=stone,c=0,bevel=.025):
    p = rect(x,y,w,d,c)
    return loft([(z,p),(z+h,p)],mat,bevel)

part('bunker',0,0)
box(0,0,0,10,8,2.08,c=1.2)
for s in [-1,1]:
    box(3.79*s,0,2.08,2.42,8,1.95,c=.64,mat=camo)
box(0,2.54,2.08,5.3,2.9,1.95,black)
loft([(4.03,rect(0,0,10,8,1.18)),(4.73,rect(0,0,10,8,1.18)),
      (5.24,rect(0,0,9.48,7.48,1.03)),(5.61,rect(0,0,8.48,6.48,.81))],camo,.14)
for i in range(3):
    box(0,-3.82,1.48+i*.2,6.4-.53*i,2.3-.63*i,.2,c=.48)

def ring(x,y,r,n=16):
    return [(x+r*cos((i+.5)*2*pi/n),y+r*sin((i+.5)*2*pi/n)) for i in range(n)]

def disc(x,y,z,r,h,mat=iron,n=16):
    p = ring(x,y,r,n)
    return loft([(z,p),(z+h,p)],mat,0 if r<.06 else min(.014,r*.13))

def stud(x,y,z,r=.042):
    obj = disc(0,0,0,r,.032,bolt,6)
    obj.rotation_euler.x = pi/2
    obj.location += Vector((x,y,z))

def band(y,z,w):
    box(0,y,z,w,.21,.26,iron)
    for i in range(-int(w),int(w)+1):
        stud(i*.47,y-.108,z+.13)

band(-4,4,7.6)
for s in [-1,1]:
    for i in range(3):
        box(s*(2.34+.16*i),-3.06-.24*i,2.08,.32,.65,1.95,iron if not i else stone)
    box(s*3.84,-3.79,2.08,1.48,.56,.62,c=.18)
    box(s*3.84,-3.79,3.33,1.48,.56,.7,c=.18,mat=camo)
    box(s*3.84,-3.993,2.7,1.12,.035,.63,black)
box(0,-3.77,2.08,5.3,.42,.12,iron)
box(0,-2.45,3.86,5.15,2.24,.17,black)


part('lookout',12,0)
box(0,0,0,9.4,8,2.6,c=1.6)
box(0,.73,2.6,7.7,5.8,1.11,black,c=1.25)
box(0,0,2.6,8.7,7.47,.14,iron,c=1.4)
for s in [-1,1]:
    box(s*4,1,2.6,1.38,5.86,1.11,c=.62)
loft([(3.71,rect(0,0,9.5,8.1,1.62)),(4.96,rect(0,0,9.5,8.1,1.62)),
      (5.48,rect(0,0,8.4,7,1.36))],stone,.08)
disc(0,0,5.48,2.79,.12,iron,8)
disc(0,0,5.6,2.7,.81,iron,8)
disc(0,0,6.41,2.75,.09,bolt,8)
disc(0,0,6.5,2.12,.67,black,8)
for x,y in ring(0,0,2.61,8):
    disc(x,y,6.5,.09,.67)
loft([(7.17,ring(0,0,2.86,8)),(7.32,ring(0,0,2.86,8)),(7.92,ring(0,0,2.08,8))],iron)
for i in range(8):
    a = i*pi/4
    for j in range(-2,3):
        for h in [5.73,6.27,7.24]:
            r = 2.64 if h>7 else 2.49
            obj = disc(0,0,0,.046,.054,bolt,6)
            obj.rotation_euler = (pi/2,0,a)
            obj.location += Vector((r*sin(a)+j*.41*cos(a),-r*cos(a)+j*.41*sin(a),h))


def map_faces(obj):
    mesh = obj.data
    uv = mesh.uv_layers.active or mesh.uv_layers.new()
    for face in mesh.polygons:
        normal = face.normal
        horizontal = abs(normal.z) > .78
        u = Vector((1,0,0)) if horizontal else Vector((-normal.y,normal.x,0)).normalized()
        v = Vector((0,1,0)) if horizontal else Vector((0,0,1))
        for idx in face.loop_indices:
            point = mesh.vertices[mesh.loops[idx].vertex_index].co
            if face.material_index == 1 or obj.active_material in (wood,iron,linen,canvas):
                point = point * 3.2
            uv.data[idx].uv = (point.dot(u)/7.4+.5,point.dot(v)/6.4+.04)

def texture(mat,path):
    nodes = mat.node_tree.nodes
    src = nodes.new('ShaderNodeTexImage')
    src.image = bpy.data.images.load(str(root/path),check_existing=True)
    src.location = (-640,275)
    mat.node_tree.links.new(src.outputs[0],nodes.get('Principled BSDF').inputs['Base Color'])
    nodes.active = src

texture(top,'bunkers/formwork.jpg')
texture(stone,'bunkers/formwork.jpg')
texture(iron,'rusty_metal_02.jpg')


def rod(a,b,r,mat=iron,n=8):
    direction = Vector(b)-Vector(a)
    obj = disc(0,0,0,r,direction.length,mat,n)
    obj.rotation_euler = direction.to_track_quat('Z','Y').to_euler()
    obj.location += Vector(a)
    return obj

def door(x,y,z,yaw=0,kind='wheel',hand=1):
    from mathutils import Matrix
    start = len(group.objects)
    def plate(w,h,r,d,depth,base,mat):
        outline = []
        for i in range(4):
            for j in range(5):
                angle = (i+j/4)*pi/2
                outline.append(((w/2-r)*(1 if i in (0,3) else -1)+r*cos(angle),
                                base+h/2+(h/2-r)*(1 if i<2 else -1)+r*sin(angle)))
        ob = loft([(d,outline),(d+depth,outline)],mat,.009)
        ob.rotation_euler.x=pi/2
    wheel = kind=='wheel'
    slit = kind=='slit'
    plate(1.27,2.4,.22 if wheel else .02,-.055,.105,0,iron)
    plate(1.13,2.27,.025 if slit else .16,.05,.042,.065,iron)
    for s in [-1,1]:
        for j in range(10):
            stud(.504*s,-.09,.26+j*.208,.024)
        for j in range(-2,3):
            stud(j*.163,-.09,1.2+s*1.063,.022)
    for h in [.48,1.82]:
        rod((-.617,-.12,h-.108),(-.617,-.12,h+.108),.055,iron)
        for u in ([-.06] if wheel else [-.491] if slit else [-.491,.44]):
            w = 1.1 if wheel else .31
            box(u,-.133,h-.066,w,.081,.132,iron,bevel=.012)
            for j in range(-2,3) if wheel else [-1,1]:
                stud(u+j*w*.185,-.174,h,.02)
    if slit:
        box(0,-.112,1.48,.45,.08,.315,iron)
        box(0,-.159,1.54,.355,.022,.19,black)
        box(0,-.19,1.5,.42,.09,.035,bolt)
    else:
        h = 1.18 if wheel else 1.58
        if not wheel:
            plate(.48,.56,.085,.092,.075,h-.29,iron)
            box(0,-.15,.45,.061,.074,1.02,iron)
            box(-.43,-.15,1.13,.38,.065,.055,bolt)
        rod((0,-.11,h),(0,-.21,h),.08 if wheel else .175,iron,20)
        rod((0,-.18,h),(0,-.29,h),.053,bolt,12)
        radius = .207 if wheel else .107
        points = ring(0,h,radius,24)
        for j,(u,v) in enumerate(points):
            a,b = points[j-1]
            rod((a,-.272,b),(u,-.272,v),.021,bolt)
            if j%4==0:
                rod((0,-.272,h),(u,-.272,v),.014,iron)
    if wheel or slit:
        for h in [.95,1.34]:
            rod((.395,-.095,h),(.395,-.191,h),.023,bolt)
        rod((.395,-.191,.95),(.395,-.191,1.34),.025,iron)
    offset = group.instance_offset
    transform = Matrix.Translation(offset+Vector((x,y,z))) @ Matrix.Rotation(yaw,4,'Z') @ Matrix.Diagonal((hand,1,1,1)) @ Matrix.Translation(-offset)
    bpy.context.view_layer.update()
    for obj in list(group.objects)[start:]:
        obj.matrix_world = transform @ obj.matrix_world

part('door',19,-14)
door(0,0,0)
part('door-latch',21,-14)
door(0,0,0,kind='latch')
part('door-slit',23,-14)
door(0,0,0,kind='slit',hand=-1)

canvas = material('Canvas',(.22,.194,.13))
linen = material('Linen',(.46,.41,.32))
lamp = material('Opal glass',(.98,.71,.33))
glass = lamp.node_tree.nodes.get('Principled BSDF')
glass.inputs['Emission Color'].default_value = (1,.69,.35,1)
glass.inputs['Emission Strength'].default_value = 3

def room():
    box(0,3.46,1.79,10,.48,2.72)
    for s in [-1,1]:
        box(4.76*s,.71,1.79,.48,5.02,2.72)
    # Partition with an open connecting doorway and a low lintel.
    for y,d in [(-.96,1.68),(2.56,1.32)]:
        box(.92,y,1.79,.34,d,2.72)
    box(.92,.89,4.12,.34,2.02,.39)
    for y in [-.11,1.89]:
        box(.92,y,1.79,.4,.09,2.33,iron)
    # Vent trunk, slip joints and louvres.
    for i in range(8):
        x = -3.92+1.12*i
        box(x,2.96,3.86,1.12,.49,.4,iron)
        box(x-.54,2.96,3.84,.047,.54,.44,bolt)
    for x in [-3.91,2.8]:
        box(x,2.69,3.88,.67,.08,.35,black)
        for i in range(9):
            box(x-.28+i*.07,2.635,3.91,.026,.04,.29,bolt)
    for h in [3.47,3.55,3.63]:
        rod((-4.42,3.14,h),(4.45,3.14,h),.022)
        rod((-4.43,-1.34,h),(-4.43,3.14,h),.022)
    for x in [-3.1,-1.2,2.05]:
        box(x,3.13,3.4,.22,.18,.31,iron)
        rod((x,3.14,2.71),(x,3.14,3.4),.028)
        box(x,3.14,2.56,.17,.18,.21,iron)
        stud(x,3.03,2.66)
    for x in [-1.52,2.45]:
        rod((x,.84,4.43),(x,3.15,4.43),.04)
        disc(x,.84,4.38,.21,.13,iron)
        disc(x,.84,4.26,.156,.12,lamp)
    for y in [-.63,1.65]:
        for u in [3.47,4.4]:
            for v in [y-.98,y+.98]:
                rod((u,v,1.79),(u,v,3.72),.034)
        for h in [2.14,3.03]:
            box(3.94,y,h,.99,2.08,.095,iron)
            box(3.94,y,h+.095,.91,2,.145,canvas,bevel=.069)
            box(3.94,y+.72,h+.24,.68,.4,.132,linen,bevel=.065)
            box(3.94,y-.56,h+.23,.935,.59,.09,camo,bevel=.04)
    for x in [-4.27,-3.53]:
        for y in [-.62,1.46]:
            box(x,y,1.79,.088,.088,.79,iron)
    box(-3.9,.42,2.58,.96,2.32,.08,canvas)
    box(-3.91,.16,2.66,.68,.87,.012,linen)
    for y in [-.43,1.16]:
        disc(-3.94,y,2.66,.087,.145,iron)
    for i in range(3):
        box(-3.93,2.46,1.79+i*.42,.94,.8,.407,canvas)
        for dx in [-.31,.31]:
            box(-3.93+dx,2.46,1.79+i*.42,.056,.82,.42,iron)

def room_floor(y, z, depth):
    # The slab's four corners are outside the walls. Sample the shade inside too.
    slab = box(0,y,z,10,depth,1.79-z)
    mesh = bmesh.new()
    mesh.from_mesh(slab.data)
    surface = max(mesh.faces, key=lambda f: f.normal.z)
    bmesh.ops.subdivide_edges(mesh, edges=list(surface.edges), cuts=11, use_grid_fill=True)
    mesh.to_mesh(slab.data)
    mesh.free()
    slab.data.update()

part('bunk-room',-11,-4)
room_floor(.71,1.57,5.98)
room()

part('entrance',24,0)
room_floor(0,0,7.4)
room()
box(0,.95,4.51,10,5.5,.55)
box(-3.41,-1.56,1.79,2.22,.48,2.72)
box(2.41,-1.56,1.79,4.22,.48,2.72)
box(-1,-1.56,4.29,2.6,.48,.22)

for s in [-1,1]:
    loft([(1.79,rect(4.52*s,-2.68,.94,2.04)),(2.32,rect(4.52*s,-2.68,.94,2.04)),
          (5.06,rect(4.52*s,-1.76,.94,.24))])
    box(-1+s*1.32,-1.8,1.79,.12,.22,2.56,iron)
box(-1,-1.88,4.31,3.17,.31,.23,iron)
door(-1.92,-2.18,1.8,-.8)
door(-.05,-2.18,1.8,.8,'latch',-1)
for z in [2.11,3.93]:
    box(2.04,-1.84,z,1.5,.12,.6,iron)
    box(2.04,-1.912,z+.05,1.38,.04,.5,black)
    for i in range(5):
        box(2.04,-1.955,z+.09+.097*i,1.36,.085,.035,bolt)



def hatch(x,y,z):
    disc(x,y,z,.83,.075,black,32)
    disc(x,y,z+.075,.77,.085,iron,32)
    for s in [-1,1]:
        box(x+.53*s,y,z+.21,.05,.36,.05,bolt)
        for k in [-1,1]:
            box(x+.53*s,y+.16*k,z+.16,.05,.05,.08,bolt)

def vent(x,y,z):
    box(x,y,z,.74,.74,.07,iron)
    disc(x,y,z,.19,1.25)
    disc(x,y,z+.1,.23,.1)
    for dy,r in [(0,.29),(-.32,.24)]:
        pipe = disc(0,0,0,r,.57 if not dy else .04,black if dy else iron)
        pipe.location += Vector((x,y+.24+dy*2,z+1.25))
        pipe.rotation_euler.x = pi/2
    for i in range(-2,3):
        box(x+.075*i,y-.448,z+1.07,.023,.04,.36,bolt)

part('hatch',1,-8)
box(0,0,0,4,4,.38,c=.09)
hatch(.7,.58,.38)
part('vent',6,-8)
box(0,0,0,4,4,.38,c=.09)
vent(-.51,-.29,.38)
part('stairs',11,-8)
for i in range(12):
    box(0,-1.84+i*.32,0,1.78,.32,.2*(i+1),bevel=.012)
box(0,2.5,0,1.78,1,2.4)
box(-1.05,.5,0,.32,5,3.18)
loft([(0,rect(1.05,.5,.32,5)),(.55,rect(1.05,.5,.32,5)),(2.95,rect(1.05,2.41,.32,1.18))])
rail = box(0,0,0,.073,4.34,.074,iron)
rail.location += Vector((-.77,-.075,1.93))
rail.rotation_euler.x = .557
for y in [-1.57,1.41]:
    box(-.82,y,1.92+.62*y,.2,.075,.07,iron)
part('wall',16,-6)
box(0,0,0,4,.44,2.8)
part('corner',16,-10)
box(0,1.78,0,4,.44,2.8)
box(1.78,-.22,0,.44,3.56,2.8)
part('corridor',27,-8)
box(0,0,0,4,4,.22)
for s in [-1,1]:
    box(s*1.78,0,.22,.44,4,2.58)
    for z in [2.18,2.26,2.34]:
        box(s*1.495,0,z,.055,4,.05,iron)
    for y in [-1.65,0,1.65]:
        box(s*1.49,y,2.12,.15,.09,.32,bolt)


# Bake runoff and faded field paint into portable base colours.
import numpy as np
from tempfile import TemporaryDirectory

def pixels(path,size):
    image = bpy.data.images.load(str(root/path),check_existing=True).copy()
    image.scale(size,size)
    data = np.empty(size*size*4,dtype=np.float32)
    image.pixels.foreach_get(data)
    bpy.data.images.remove(image)
    return data.reshape(size,size,4)[:,:,:3]

def bake(mat,rgb):
    size = len(rgb)
    image = bpy.data.images.new(mat.name,size,size,float_buffer=True)
    image.pixels.foreach_set(np.dstack((rgb,np.ones((size,size),np.float32))).astype('f').ravel())
    with TemporaryDirectory() as tmp:
        path = str(Path(tmp)/'surface.jpg')
        image.filepath_raw = path
        image.file_format = 'JPEG'
        image.save(quality=89)
        src = mat.node_tree.nodes.get('Image Texture')
        src.image = bpy.data.images.load(path)
        src.image.name = mat.name + '.jpg'
        src.image.pack()
    bpy.data.images.remove(image)

def age():
    n = 1536
    y,x = np.mgrid[:n,:n].astype('f') * (2*pi/n)
    rng = np.random.default_rng(42)
    def noise(w,h):
        values = rng.normal(size=(h,w)).astype('f')
        rows = np.array([np.interp(x[0]*w/(2*pi),range(w),row,period=w) for row in values])
        v = y*h/(2*pi)
        i = v.astype(int)
        return rows[i%h,np.arange(n)]*(1-v+i)+rows[(i+1)%h,np.arange(n)]*(v-i)
    form = pixels('bunkers/formwork.jpg',n)
    cracks = pixels('cracked_concrete_wall.jpg',n)
    rgb = form*.66 + cracks*.34
    flecks = noise(240,240)
    stain = noise(8,6)*.24+noise(23,18)*.14+flecks*.10
    drip = np.clip(noise(110,3)*.5+noise(35,3)*.42-.62,0,1)
    runoff = np.clip(noise(65,3)+.56*noise(245,6)-1.34,0,1)
    v = y/(2*pi)
    # The casemates stand 1.7 m into the bluff: grade sits near v .31 and the roof edge near v .83.
    # Soot runs down from the roof in soft streaks and the foot stays damp, as on the reference casemate.
    streak = np.clip(noise(46,2)*.5+noise(120,3)*.38-.2,0,1)*np.clip((.86-v)*4,0,1)
    damp = np.clip((.45-v)*6+.3*noise(14,9),0,1)
    rgb = rgb*.5+rgb.mean(axis=2,keepdims=True)*.5
    rgb = (rgb*.72+stain[:,:,None]*.34)*(1-drip[:,:,None]*[.55,.58,.6])
    rgb *= 1-streak[:,:,None]*[.46,.45,.42]
    bake(top,rgb*.75)
    rgb *= 1-damp[:,:,None]*[.6,.56,.63]
    rgb *= 1-runoff[:,:,None]*[.20,.39,.48]
    concrete = ((rgb-.4)*1.25+.37)*[1.04,.98,.86]
    bake(stone,concrete)
    mask = np.clip(4*(noise(6,6)+.33*noise(11,9)+.09*flecks-.19),0,1)
    tan = np.clip(5*(noise(6,6)+.09*flecks-.6),0,1)
    # Paint faded over the same weathered pour, so camouflaged casemates match the plain ones.
    bake(camo,concrete*(1-mask[:,:,None]*[.34,.24,.4])*(1-tan[:,:,None]*[.08,.16,.28]))
    oxide = pixels('rusty_metal_02.jpg',512)
    bake(iron,oxide*.115+oxide.mean(axis=2,keepdims=True)*[.084,.112,.14]+.018)

texture(camo,'bunkers/formwork.jpg')
age()


group = bpy.data.collections['bunker']
# Faceted brow over a recessed, stepped apron.
def brow(w,d):
    return [(-w,-3.86),(-w+.76,-d),(w-.76,-d),(w,-3.86),(w,-3.28),(-w,-3.28)]
loft([(4,brow(2.84,4.64)),(4.27,brow(2.84,4.64))],iron)
loft([(4.27,brow(2.84,4.64)),(4.82,brow(2.84,4.64)),
      (5.25,brow(2.62,4.28)),(5.59,brow(2.35,3.65))],camo,.085)
for i in range(-5,6):
    stud(i*.38,-4.65,4.13)
box(0,-1.12,2.086,4.75,5.17,.04,black)
disc(0,-2.42,2.13,1.51,.06,iron,32)
disc(0,-2.42,2.19,1.39,.015,black,32)
hatch(.26,.55,5.61)
for name in ['bunker','lookout']:
    group = bpy.data.collections[name]
    box(0,3.95,2.08,5.16,.19,1.95 if name=='bunker' else 1.63)
    box(0,4.06,1.78,1.56,.16,2.56,black)
    door(0,4.21,1.8,pi)
group = bpy.data.collections['entrance']
vent(2.8,2,5.06)
hatch(-2.72,1,5.06)


part('ladder',16,-14)
for s in [-1,1]:
    points = [(s*.36,0,0)]+[(s*.36,.25-.25*cos(i*pi/10),2.74+.25*sin(i*pi/10)) for i in range(11)]
    for a,b in zip(points,points[1:]):
        rod(a,b,.034)
for i in range(8):
    rod((-.36,0,.21+i*.32),(.36,0,.21+i*.32),.028)

for opened in [False,True]:
    part('shutter-open' if opened else 'shutter',19+3*opened,-17)
    box(0,0,0,2.4,.12,.84,iron)
    box(0,-.071,.14,2.09,.052,.56,black)
    for x in range(-5,6):
        for z in [.064,.776]: stud(x*.21,-.067,z,.022)
    if opened:
        for z in [.145,.665]:
            loft([(z,[( -.85,-.47),(.85,-.47),(1.06,-.09),(-1.06,-.09)]),
                  (z+.04,[(-.85,-.47),(.85,-.47),(1.06,-.09),(-1.06,-.09)])],iron)
        box(0,-.1,.33,1.93,.05,.18,iron)
    else:
        flap=box(0,0,0,2.12,.055,.61,iron)
        flap.location+=Vector((0,-.36,.135))
        flap.rotation_euler.x=-.41
        for x in [-.88,-.31,.31,.88]:
            box(x,-.14,.64,.075,.085,.17,bolt)
            stud(x,-.18,.74,.02)

part('trench-channel',-5,-12)
box(0,0,0,4.8,5,.25)
for s in [-1,1]:
    box(s*1.32,0,.25,.26,5,2.32)
    box(s*1.925,0,.25,.95,5,1.94,c=.09)
part('dogleg',-11,-12)
box(0,0,0,5,5,.2)
for s in [-1,1]:
    box(s*2.29,0,.2,.42,5,2.6)
    box(-s*1.525,s*2.28,.2,1.11,.44,2.6)
    box(s*1.84,s*2.28,.2,.48,.44,2.6)
    box(s*.315,s*2.28,2.4,2.57,.44,.4)
    for x in [-.94,1.57]:
        box(x*s,s*2.28,.2,.07,.49,2.21,iron)
    box(.315*s,s*2.28,2.36,2.56,.49,.07,iron)
    box(s*1.285,s*.73,.2,1.59,.38,2.6)
part('observation-ring',-18,-4)
for i in range(8):
    a=i*pi/4
    for z,h,d in [(0,1.33,.74),(1.33,.7,.55),(2.03,.8,.74)]:
        if z==1.33 and i%2==0: continue
        def sector(r):
            return [(u*cos(a)-v*sin(a),u*sin(a)+v*cos(a)) for u,v in
                    [(r,-r*.414),(r,r*.414),(r-d,(r-d)*.414),(r-d,-(r-d)*.414)]]
        loft([(z,sector(2.34)),(z+h-.18,sector(2.34)),(z+h,sector(2.17 if z>2 else 2.34))])
    loft([(2.83,sector(1.91)),(2.9,sector(1.91))],iron)
# The aggregate fractures behind the skim coat. Keep both cast faces flat.
import random
rng = random.Random(1944)
rand = rng.uniform
grit = material('Fractured aggregate',(.18,.165,.14))
texture(grit,'cracked_concrete_wall.jpg')
grain = pixels('cracked_concrete_wall.jpg',768).mean(axis=2)
grain *= np.random.default_rng(12).uniform(.58,1.24,grain.shape)
bake(grit,grain[:,:,None]*[.52,.495,.46])

def fracture(name,verts,faces,skin):
    mesh=bpy.data.meshes.new(name)
    mesh.from_pydata(verts,[],faces)
    mesh.materials.append(stone)
    mesh.materials.append(grit)
    for face in mesh.polygons:
        face.material_index = 0 if face.index in skin else 1
    obj=bpy.data.objects.new(name,mesh)
    group.objects.link(obj)
    obj.location = group.instance_offset
    return obj

def crack(origin,axis,up,start,width,length):
    verts,faces=[],[]
    pos=Vector(origin)
    angle=start
    for i in range(17):
        radius=width*(1-i/17)*rand(.45,1.15)
        delta=radius*(axis*cos(angle)-up*sin(angle))
        verts.extend((pos-delta,pos+delta))
        if i: faces.append((2*i-2,2*i-1,2*i+1,2*i))
        if i==6 and width>.004:
            crack(pos,axis,up,angle+rand(.65,1.2),width*.43,length*.47)
        angle+=rand(-.55,.55)
        pos=pos+(axis*sin(angle)+up*cos(angle))*(length/17)
    obj=fracture('Hairline',verts,faces,set())
    obj.data.materials[1]=black

def bent(a,b):
    start,end=Vector(a),Vector(b)
    mid=start.lerp(end,.73)+Vector((rand(-.04,.04),rand(-.06,.06),rand(-.035,.035)))
    rod(start,mid,.019)
    rod(mid,end,.019)

part('damaged-wall',1,-16)
verts,faces,skin=[],[],set()
# Use the same fracture silhouette through the depth, with independent spalling at both lips.
count=142
for i in range(count+1):
    z=2.8*i/count
    edge=np.interp(z,[0,.32,.54,.92,1.18,1.36,1.55,1.94,2.16,2.36,2.52,2.8],
                      [1.1,1.02,1.22,1.13,.81,.94,.56,.63,.85,.94,1.68,1.84])
    edge+=.035*sin(31*z)+.036*sin(67*z)+rand(-.04,.04)
    row=[(-2,-.23),(edge-rand(.07,.19),-.23)]
    for j in range(15):
        lip=abs(j-7)/7
        row.append((edge+rand(-.053,.055)-lip**6*.066,(j-7)*.027+rand(-.008,.008)))
    row.extend([(edge-rand(.08,.18),.23),(-2,.23)])
    n=len(row)
    verts.extend((x,y,z) for x,y in row)
    if i==0: continue
    for j in range(n):
        a,b=(i-1)*n+j,(i-1)*n+(j+1)%n
        if j in (0,n-2,n-1):
            skin.add(len(faces))
            faces.append((a,b,b+n,a+n))
        else:
            faces.extend([(a,b,b+n),(a,b+n,a+n)])
faces.extend([tuple(reversed(range(n))),tuple(range(count*n,(count+1)*n))])
fracture('Broken panel',verts,faces,skin)
for x,z,a,d in [(.62,1.96,-2.22,1.63),(1.06,.51,-1.23,.97),(.67,1.6,-.79,1.2),(-1.6,2.8,2.91,.68)]:
    crack((x,-.231,z),Vector((1,0,0)),Vector((0,0,1)),a,.009,d)
for i in range(3):
    bent((.94+i*.34,-.065,rand(-.02,.25)),(.93+i*.32,-.06,2.66))
for i in range(7):
    bent((.33,0,.32*i+.32),(rand(1.66,2.22),rand(-.15,.07),.32*i+rand(.24,.38)))

part('rubble',6,-16)
def slab(x,y,z,w,d,h,angle,steps):
    # Sample the outline at two scales so the chips follow a common broken edge.
    n=steps*8
    outline=[]
    for j in range(n):
        a=j*2*pi/n
        k=(1+.14*sin(a*3+angle)+.12*cos(5*a+2*y)+rand(-.055,.055))
        outline.append((w*k*cos(a),d*k*sin(a)))
    verts,faces,skin=[],[],set()
    for i in range(steps+1):
        t=i/steps
        for j,(u,v) in enumerate(outline):
            k=rand(.8,.97) if i in (0,steps) else rand(.947,1.045)
            level=t if i in (0,steps) else t+rand(-.41,.41)/steps
            verts.append((x+k*(u*cos(angle)-v*sin(angle)),y+k*(u*sin(angle)+v*cos(angle)),z+h*level))
            if i:
                a,b=(i-1)*n+j,(i-1)*n+(j+1)%n
                faces.extend([(a,b,b+n),(a,b+n,a+n)])
    skin.add(len(faces)+1)
    faces.extend([tuple(reversed(range(n))),tuple(range(n*steps,n*(steps+1)))])
    fracture('Spall',verts,faces,skin)
    if w>.36:
        crack((x,y,z+h+.001),Vector((1,0,0)),Vector((0,1,0)),angle,.006,d*.92)
        for s in [-1,1]:
            bent((x,y+s*.13,z+.48*h),(x+1.45*w,y+s*.22,z+rand(.08,.9)*h))
slab(-.94,0,0,.87,.55,.32,.16,10)
slab(.69,.1,0,.62,.51,.46,-.42,10)
slab(.1,.49,.36,.55,.31,.21,-.4,9)
for i in range(26):
    r=rand(.035,.142)
    slab(rand(-1.74,1.69),rand(-1.19,-.54),0,r,r*.76,r*.98,i,3)

part('angled-wall',-18,-11)
for i in range(3):
    angle=(i-1)*pi/6
    def arc(r):
        return [(rr*sin(a),3-rr*cos(a)) for rr,a in
                [(r,angle-pi/12),(r,angle+pi/12),(r-.45,angle+pi/12),(r-.45,angle-pi/12)]]
    loft([(0,arc(3)),(2.8,arc(3))],stone,.016)
for s in [-1,1]:
    for h in [.36,1.08,1.8,2.52]:
        rod((s*1.91,.99,h),(s*2.185,1.265,h),.021)

part('aerial',12,-14)
box(0,0,0,.56,.56,.075,iron)
for x in [-.21,.21]:
    for y in [-.21,.21]:
        disc(x,y,.075,.038,.036,bolt,6)
disc(0,0,.075,.097,1.09)
disc(0,0,1.15,.054,.52)
disc(0,0,1.67,.014,2.92)
for s in [-1,1]:
    rod((s*.19,0,.07),(0,0,.59),.026)

part('exhaust',10,-14)
box(0,0,0,.64,.64,.09,iron)
disc(0,0,.09,.19,.86)
disc(0,0,.16,.23,.11)
for i in range(8):
    def elbow(j):
        a=j*pi/16
        return (0,.34*cos(a)-.34,.95+.34*sin(a))
    rod(elbow(i),elbow(i+1),.205,iron,20)
rod((0,-.32,1.29),(0,-.57,1.29),.22,iron,20)
rod((0,-.57,1.29),(0,-.58,1.29),.179,black,20)

part('stack',14,-14)
box(0,0,0,.51,.51,.6,iron)
disc(0,0,.6,.086,1.46)
disc(0,0,2.06,.123,.145)
disc(0,0,2.2,.09,.017,black)

# A return wall with a cable run, switch box and arch at the end of the passage.
part('gallery',-13,4)
box(0,0,0,8,4,.24)
box(0,1.8,.24,8,.4,2.64)
for y in [-1.56,1.18]:
    box(3.8,y,.24,.4,.87,2.64)
for i in range(12):
    a,b=pi*i/12,pi*(i+1)/12
    u,v=cos(a)-.18,cos(b)-.18
    # The arch follows the semicircle in the YZ plane.
    points=[(u,1.64+sin(a)),(u,2.88),(v,2.88),(v,1.64+sin(b))]
    arch=loft([(3.6,points),(4,points)],stone,0)
    arch.rotation_euler=(pi/2,0,pi/2)
for i in range(3):
    rod((-3.82,1.53,2.28+i*.078),(3.64,1.53,2.28+i*.078),.024)
    rod((-3.82+i*.075,1.53,.94),(-3.82+i*.075,1.53,2.28+i*.078),.025)
box(-3.74,1.51,.82,.3,.19,.25,iron)
for x in [-3,-1.6,.38,1.81,3.22]:
    box(x,1.52,2.21,.065,.16,.31,bolt)

# Cloth weave and timber separate the furnishings from poured concrete.
wood=material('Worn oak',(.2,.14,.075))
texture(wood,'weathered_planks.jpg')
texture(canvas,'bunkers/formwork.jpg')
texture(linen,'bunkers/formwork.jpg')
weave=pixels('bunkers/formwork.jpg',512).mean(axis=2)
weave *= np.random.default_rng(21).uniform(.71,1.22,weave.shape)
bake(canvas,weave[:,:,None]*[.38,.34,.21])
bake(linen,weave[:,:,None]*[.89,.77,.57])
for name in ['bunk-room','entrance']:
    group=bpy.data.collections[name]
    for ob in list(group.objects):
        if ob.active_material==canvas and ob.data.vertices[0].co.x < -2:
            ob.data.materials[0]=wood
        if ob.active_material==camo:
            ob.data.materials[0]=canvas
    for y in [-.63,1.65]:
        for h in [2.14,3.03]:
            for dy in [-.3,-.8]:
                box(3.94,y+dy,h+.32,.92,.023,.009,linen,bevel=.003)
            for k in range(4):
                rod((3.46,y-.8+k*.15,h+.24),(3.46,y-.68+k*.15,h+.25),.024,canvas)
    for i in range(3):
        box(-3.88,.92,2.66+.052*i,.44,.32,.05,canvas,bevel=.012)
        box(-3.88,.92,2.67+.052*i,.45,.29,.03,linen,bevel=.006)
    for i in range(7):
        box(-3.94,.05+i*.038,2.674,.37+.055*sin(i),.007,.002,iron,bevel=0)
    box(-3.06,0,2.23,.45,.46,.06,wood)
    for u in [-3.25,-2.87]:
        for y in [-.18,.18]:
            box(u,y,1.79,.047,.047,.45,wood)
    for y in [-.18,.18]:
        box(-2.87,y,2.25,.046,.046,.39,wood)
    box(-2.87,0,2.56,.047,.44,.11,wood)

# Join copies of the kit for one draw per material at the western trench.
def place(name,x,y,z=0,turn=0):
    from mathutils import Matrix
    src=bpy.data.collections[name]
    transform=Matrix.Translation(group.instance_offset+Vector((x,y,z))) @ Matrix.Rotation(turn,4,'Z') @ Matrix.Translation(-src.instance_offset)
    for ob in src.objects:
        clone=ob.copy()
        clone.data=ob.data.copy()
        group.objects.link(clone)
        clone.matrix_world=transform @ ob.matrix_world

bpy.context.view_layer.update()
part('west-post',-30,0)
place('trench-channel',0,-4.5,-.18)
place('corridor',0,0,-.17)
place('dogleg',0,4.5,-.13)
place('gallery',-6,4.5,-.17)
place('damaged-wall',-6,2.68,.06)
place('rubble',-4.89,1.9,.04)
place('angled-wall',-8.5,-.5,-.17,-.44)
place('corner',-7.5,-4,-.18)
place('wall',-3.5,-2.22,-.14)
place('stairs',5,-.8,-.08)
place('observation-ring',5,4.52,-.54)
place('ladder',-8,5.7,.07)
place('door-slit',-1.61,2,.07)
place('hatch',0,0,2.62)
place('vent',0,4.1,2.66)
place('stack',1.36,5.24,3.04)
place('aerial',-1.2,1.32,3)
place('exhaust',1.36,1,3)
place('shutter',-7,2.39,1.39)
place('shutter-open',-4,-2.48,1.38)
disc(5,4.52,2.13,1.82,.17,stone,8)

for obj in bpy.context.scene.objects:
    if obj.type != 'MESH':
        continue
    map_faces(obj)
    if obj.active_material == stone and len(obj.data.materials) == 1:
        obj.data.materials.append(top)
        for face in obj.data.polygons:
            if face.normal.z > .78:
                face.material_index = 1


# Show the same beach props used by fortifications.ts and coast.ts beside the new modules.
def beach_props(file, wanted):
    bpy.ops.import_scene.gltf(filepath=str(root/file))
    sources=list(bpy.context.selected_objects)
    for key,(name,x,scale) in wanted.items():
        source=next(obj for obj in sources if obj.type=='MESH' and obj.name==key)
        part(name,x,-22)
        copy=source.copy()
        copy.data=source.data.copy()
        copy.data.transform(source.matrix_world)
        copy.parent=None
        copy.matrix_world.identity()
        group.objects.link(copy)
        coords=[v.co for v in copy.data.vertices]
        center=Vector([(min(v[i] for v in coords)+max(v[i] for v in coords))/2 for i in range(3)])
        center.z=min(v.z for v in coords)
        for point in coords: point.xyz=(point-center)*scale
        copy.location=group.instance_offset
        if name=='hedgehog':
            copy.data.materials.clear()
            copy.data.materials.append(iron)
            map_faces(copy)
    for ob in sources:
        bpy.data.objects.remove(ob,do_unlink=True)

beach_props('props.glb',{'2':('sandbags',1,.89),'0':('wire-fence',9,.56),'0.001':('wire-coil',14,.6)})
beach_props('hedge.glb',{'Object_6':('hedgehog',19,2)})
# The trench kit's sandbags cap the radio post's front roof edge, as on the reference casemate.
from mathutils import Matrix
group=bpy.data.collections['entrance']
bpy.ops.import_scene.gltf(filepath=str(root/'trenches/bags.glb'))
src=bpy.context.selected_objects[0]
sacking=src.active_material
next(n for n in sacking.node_tree.nodes if n.type=='VERTEX_COLOR').layer_name='COLOR_0'
for x in [-2.5,2.3]:
    ob=src.copy()
    ob.data=src.data.copy()
    group.objects.link(ob)
    ob.matrix_world=Matrix.Translation(group.instance_offset+Vector((x,-1.7,5.04))) @ Matrix.Diagonal((1,.7,.62,1)) @ src.matrix_world
bpy.data.objects.remove(src,do_unlink=True)

# Collapse only the export copies so repeated sites cost one draw per material.
if bpy.app.background:
    # Blender 5.2's ACTIVE export whitens every material after the first.
    # Bind the same RGB channel explicitly to each surface.
    for mat in (stone, top, camo, iron, black, bolt, lamp, canvas, linen, wood, grit):
        nodes, links = mat.node_tree.nodes, mat.node_tree.links
        base = nodes.get('Principled BSDF').inputs['Base Color']
        shade = nodes.new('ShaderNodeVertexColor')
        shade.layer_name = 'COLOR_0'
        mix = nodes.new('ShaderNodeMix')
        mix.data_type, mix.blend_type = 'RGBA', 'MULTIPLY'
        mix.inputs[0].default_value = 1
        if base.is_linked:
            links.new(base.links[0].from_socket, mix.inputs[6])
        else:
            mix.inputs[6].default_value = base.default_value
        links.new(shade.outputs[0], mix.inputs[7])
        links.new(mix.outputs[2], base)
    for module in bpy.context.scene.collection.children:
        if not module.objects: continue
        bpy.ops.object.select_all(action='DESELECT')
        for obj in module.objects:
            obj.select_set(True)
            obj.location -= module.instance_offset
        bpy.context.view_layer.objects.active = module.objects[0]
        bpy.ops.object.convert(target='MESH')
        if len(module.objects)>1: bpy.ops.object.join()
        model = bpy.context.object
        model.name = module.name
        model.data.name = module.name
        if module.name not in ('wire-fence','wire-coil','sandbags','hedgehog'):
            # Corner samples alone shade a whole wall like its darkest joint. Add samples across long faces.
            mesh = bmesh.new()
            mesh.from_mesh(model.data)
            for _ in range(3):
                long = [e for e in mesh.edges if e.calc_length() > 1.5]
                bmesh.ops.subdivide_edges(mesh, edges=long, cuts=1, use_grid_fill=True)
            mesh.to_mesh(model.data)
            mesh.free()
            # Imported trench bags bring their own seam shading. Join filled every other loop with black.
            wear = model.data.color_attributes.get('Color')
            if wear:
                wear.name = 'COLOR_0'
                for face in model.data.polygons:
                    if model.data.materials[face.material_index] != sacking:
                        for k in face.loop_indices:
                            wear.data[k].color = (1,1,1,1)
            bake_shade(model.data, wear)
        path = root if module.name == 'bunker' else root/'bunkers'
        bpy.ops.export_scene.gltf(filepath=str(path/(module.name+'.glb')), use_selection=True,
                                  export_format='GLB',export_animations=False,export_vertex_color='MATERIAL')
