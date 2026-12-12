"""blender -b art/village/Village.blend --python-exit-code 1 -P tools/village.py"""
from functools import cache
from pathlib import Path
import re
import unicodedata

import bpy
import numpy as np
from mathutils import Matrix

D = bpy.data
root = Path(__file__).resolve().parents[1] / 'assets/village'
root.mkdir(parents=True, exist_ok=True)
scene = D.scenes.new('GLB export')
bpy.context.window.scene = scene
assert bpy.app.background, 'Use an isolated background file for game conversion'

@cache
def surface(image, normal, roughness, metal, finish):
    material = D.materials.new(finish or (image.name if image else 'Village trim'))
    material.use_nodes = True
    nodes = material.node_tree.nodes
    bs = nodes.get('Principled BSDF')
    bs.inputs['Base Color'].default_value = (1, 1, 1, 1)
    bs.inputs['Roughness'].default_value = roughness
    bs.inputs['Metallic'].default_value = metal
    if finish == 'Pendant':
        bs.inputs['Emission Color'].default_value = (1, 0.64, 0.27, 1)
        bs.inputs['Emission Strength'].default_value = 3
    if image:
        size = 1024 if image.size[0] >= 2048 else 512
        if image.size[0] > size:
            image.scale(size, size)
        texture = nodes.new('ShaderNodeTexImage')
        texture.image = image
        material.node_tree.links.new(texture.outputs[0], bs.inputs['Base Color'])
    if normal:
        if normal.size[0] > 512:
            normal.scale(512, 512)
        texture = nodes.new('ShaderNodeTexImage')
        texture.image = normal
        mapped = nodes.new('ShaderNodeNormalMap')
        mapped.inputs['Strength'].default_value = 0.14 if finish == 'Lacquer' else 0.6
        material.node_tree.links.new(texture.outputs[0], mapped.inputs['Color'])
        material.node_tree.links.new(mapped.outputs[0], bs.inputs['Normal'])
    if image and image.name.startswith('rough_plasterbrick'):
        material.use_backface_culling = False
    else:
        material.use_backface_culling = True
    return material

# Flatten shader tints and the UV tiling into portable glTF attributes, keeping
# the bevels and full-resolution material graphs on the Blender masters.
@cache
def game_mesh(source):
    mesh = source.copy()
    n = len(mesh.loops)
    uv = np.empty(n * 2, 'f')
    mesh.uv_layers.active.data.foreach_get('uv', uv)
    patina = mesh.color_attributes.get('Patina')
    rgba = np.ones((n, 4), 'f')
    if patina:
        verts = np.empty(len(mesh.vertices)*4, 'f')
        patina.data.foreach_get('color', verts)
        indices = np.empty(n, 'i')
        mesh.loops.foreach_get('vertex_index', indices)
        rgba = verts.reshape(-1, 4)[indices]
        mesh.color_attributes.remove(patina)
    faces = np.empty(len(mesh.polygons), 'i')
    mesh.polygons.foreach_get('material_index', faces)
    sizes = np.empty(len(faces), 'i')
    mesh.polygons.foreach_get('loop_total', sizes)
    slots = np.repeat(faces, sizes)
    for i, mat in enumerate(mesh.materials):
        if not mat:
            continue
        # Imported furniture already has glTF-ready nodes, including packed
        # roughness/metalness, normal maps and the mantel clock's clear lens.
        if 'tone' not in mat and any(n.type == 'TEX_IMAGE' and n.image for n in mat.node_tree.nodes):
            for node in mat.node_tree.nodes:
                if node.type == 'TEX_IMAGE' and node.image and node.image.size[0] > 512:
                    node.image.scale(512, 512)
            continue
        mask = slots == i
        uv.reshape(-1, 2)[mask] /= mat.get('tile', 1)
        rgba[mask, :3] *= mat.get('tone', (1, 1, 1))
        image = next((node.image for node in mat.node_tree.nodes if node.type == 'TEX_IMAGE'
                      and node.image and node.image.colorspace_settings.name == 'sRGB'), None)
        if not image and 'tone' not in mat:
            rgba[mask, :3] *= mat.diffuse_color[:3]
        normal = next((node.image for node in mat.node_tree.nodes if node.type == 'TEX_IMAGE'
                       and node.image and 'nor_gl' in node.image.name and mat.get('diffuse')), None)
        bs = next(node for node in mat.node_tree.nodes if node.type == 'BSDF_PRINCIPLED')
        finish = None
        if mat.name == 'Frosted glass' and source.name.startswith('Salon'):
            finish = 'Pendant'
        elif mat.name.startswith('Glazing'):
            finish = 'Glazing'
        elif mat.name.startswith('Bleu nuit'):
            finish = 'Lacquer'
        mesh.materials[i] = surface(image, normal, bs.inputs['Roughness'].default_value,
                                    bs.inputs['Metallic'].default_value, finish)
    mesh.uv_layers.active.data.foreach_set('uv', uv)
    layer = mesh.color_attributes.new(name='Paint', type='BYTE_COLOR', domain='CORNER')
    layer.data.foreach_set('color', np.clip(rgba.ravel(), 0, 1))
    mesh.color_attributes.active_color = layer
    # Coalesce identical image slots so one surface takes one draw per mesh.
    slots = list(mesh.materials)
    mesh.materials.clear()
    for material in dict.fromkeys(slots):
        mesh.materials.append(material)
    indices = np.array([mesh.materials.find(m.name) for m in slots], 'i')
    mesh.polygons.foreach_set('material_index', indices[faces])
    mesh.update()
    if len(mesh.materials) == 1:
        return [mesh]
    # Blender 5.2 forces white on secondary slots of a shared vertex colour.
    # Split once per source so each glTF primitive keeps its authored paint.
    part = D.objects.new('Split', mesh)
    scene.collection.objects.link(part)
    with bpy.context.temp_override(active_object=part, object=part, selected_editable_objects=[part]):
        before = set(scene.objects)
        bpy.ops.mesh.separate(type='MATERIAL')
        parts = [part, *sorted(set(scene.objects) - before, key=lambda o: o.name)]
        meshes = [item.data for item in parts]
        for item in parts:
            scene.collection.objects.unlink(item)
    return meshes

def place(collection, parent, transform):
    local = transform @ Matrix.Translation(-collection.instance_offset)
    for obj in collection.all_objects:
        matrix = local @ obj.matrix_basis
        if obj.parent:
            matrix = local @ obj.parent.matrix_basis @ obj.matrix_parent_inverse @ obj.matrix_basis
        if obj.instance_collection:
            place(obj.instance_collection, parent, matrix)
        elif obj.type == 'MESH':
            for mesh in game_mesh(obj.data):
                part = D.objects.new(obj.name, mesh)
                scene.collection.objects.link(part)
                part.parent = parent
                part.matrix_basis = matrix
                part.select_set(True)

def export(groups, name):
    bpy.ops.object.select_all(action='DESELECT')
    for group in groups:
        parent = D.objects.new('Bourg_' + group.get('export', group.name), None)
        scene.collection.objects.link(parent)
        parent.select_set(True)
        place(group, parent, Matrix.Identity(4))
    bpy.ops.export_scene.gltf(filepath=str(root / (name + '.glb')), export_format='GLB',
        use_selection=True, use_active_scene=True, export_animations=False,
        export_vertex_color='NAME', export_vertex_color_name='Paint', export_all_vertex_colors=False,
        export_image_format='JPEG', export_jpeg_quality=79, export_yup=True)

houses = [g for g in D.collections if g.get('house') or g.get('export')]
assert len(houses) == 20
export(houses, 'houses')
for group in D.collections:
    if group.get('catalog'):
        slug = unicodedata.normalize('NFKD',group.name).encode('ascii','ignore').decode().lower()
        export([group], re.sub('[^a-z0-9]+', '-', slug))
