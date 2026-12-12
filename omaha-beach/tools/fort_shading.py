"""Bake short-range ambient occlusion into the kit's vertex colours in Blender."""
from math import cos, sin, sqrt
from mathutils import Vector
from mathutils.bvhtree import BVHTree


def bake_shade(mesh, wear=None):
    # Equal-area directions keep the result stable across adjoining surfaces.
    rays = []
    for i in range(48):
        z = (i + .5) / 24 - 1
        r = sqrt(1 - z*z)
        rays.append(Vector((r*cos(i*2.399963), r*sin(i*2.399963), z)))
    tree = BVHTree.FromPolygons([v.co for v in mesh.vertices], [f.vertices for f in mesh.polygons])
    shade = []
    for v in mesh.vertices:
        normal = v.normal
        origin = v.co + normal*.012
        covered = total = 0
        for ray in rays:
            weight = normal.dot(ray)
            if weight <= 0:
                continue
            total += weight
            distance = tree.ray_cast(origin, ray, 3.5)[3]
            if distance is not None:
                covered += weight*(1-distance/3.5)
        shade.append(1 - .78*covered/max(total, .001))
    if wear is None:
        wear = mesh.color_attributes.new(name="COLOR_0", type="BYTE_COLOR", domain="CORNER")
    for loop, c in zip(mesh.loops, wear.data):
        r, g, b, a = c.color
        factor = shade[loop.vertex_index]
        c.color = (r*factor, g*factor, b*factor, a)
