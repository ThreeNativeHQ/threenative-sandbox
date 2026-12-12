// Offline build after blender -b -P tools/hand.py. Requires @gltf-transform/{core,functions} v4.
import { homedir } from 'node:os'
import { NodeIO, VertexLayout } from '@gltf-transform/core'
import { mergeDocuments, prune, unpartition } from '@gltf-transform/functions'

const io = new NodeIO().setVertexLayout(VertexLayout.SEPARATE)
const doc = await io.read(homedir() + '/Downloads/ww2-game/fps_animations_sniper_rifle.glb')
const root = doc.getRoot()
for (const clip of root.listAnimations()) {
  if (!/_(Walk|Idle)$/.test(clip.getName())) clip.dispose()
}
for (const mesh of root.listMeshes()) {
  for (const primitive of mesh.listPrimitives()) primitive.dispose()
  mesh.dispose()
}
for (const skin of root.listSkins()) skin.dispose()
mergeDocuments(doc, await io.read('/tmp/omaha-hand.glb'))
const [rig, arm] = root.listScenes()
for (const child of arm.listChildren()) rig.addChild(child)
arm.dispose()
await doc.transform(prune({ keepAttributes: true }), unpartition())
for (const mesh of root.listMeshes()) {
  for (const primitive of mesh.listPrimitives()) {
    if (!primitive.getAttribute('TEXCOORD_0') || !primitive.getAttribute('NORMAL')) {
      throw Error('Missing arm UVs or normals')
    }
  }
}
await io.write('public/arms.glb', doc)
