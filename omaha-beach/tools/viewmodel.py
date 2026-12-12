"""Bake the supplied prop into the idle pose of the first-person arm animation."""
from pathlib import Path
import math
import bpy
from mathutils import Matrix, Vector

root = Path(__file__).resolve().parents[1]
source = next((Path.home() / "Downloads/ww2-game").glob("m1_garand*.glb"))
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=str(source))
bpy.ops.object.select_all(action="DESELECT")
model = bpy.data.objects["defaultMaterial"]
assert len(model.data.polygons) == 17518
model.select_set(True)
original = model.matrix_world.copy()
model.parent = None
# Match the two glove centres measured on frame 0 in the supplied idle clip.
right, left = Vector((-.1, -.035, .197)), Vector((-.052, -.35, .143))
rotation = Vector((0, -1, 0)).rotation_difference(left - right).to_matrix().to_4x4()
offset = right - rotation @ Vector((.008, .136, -.006))
model.matrix_world = (Matrix.Translation(offset) @ rotation @ Matrix.Rotation(math.pi, 4, 'Z')
                      @ Matrix.Scale(.50, 4) @ original)
# Keep the three embedded maps within the Store's first-frame texture budget.
for image in bpy.data.images:
    if image.size[:] == (4096, 4096):
        image.scale(2048, 2048)
bpy.ops.export_scene.gltf(filepath=str(root / "public/prop.glb"), use_selection=True,
                          export_image_format='JPEG', export_jpeg_quality=94)
