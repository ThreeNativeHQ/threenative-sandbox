// Offline build after blender -b -P tools/hand.py. Requires @gltf-transform/{core,functions} v4 and sharp.
import { homedir } from 'node:os'
import sharp from 'sharp'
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
const walk = root.listAnimations().find((clip) => clip.getName().endsWith('_Walk'))
const carry = root.listAnimations().find((clip) => clip.getName() === 'WalkCarry')
for (const channel of carry.listChannels()) {
  if (channel.getTargetPath() === 'scale') continue
  const sampler = channel.getSampler()
  const values = sampler.getOutput()
  const start = values.getElement(0, [])
  const end = values.getElement(values.getCount() - 1, [])
  if (start.some((v, i) => Math.abs(v - end[i]) > 1e-5)) throw Error('Open carry loop')
  channel.getTargetNode().setTranslation([0, 0, 0]).setRotation([0, 0, 0, 1])
  walk.addSampler(sampler).addChannel(channel)
}
carry.dispose()
await doc.transform(prune({ keepAttributes: true }), unpartition())
// Bake dust, pores and darkened folds in material space, retaining the original UVs.
// The local albedo contrast locates narrow folds that disappear under mip filtering.
async function bakePalm(material) {
  const color = material.getBaseColorTexture()
  const source = sharp(color.getImage())
  const { data: skin, info } = await source.clone().raw().toBuffer({ resolveWithObject: true })
  const smooth = await source.clone().blur(6).raw().toBuffer()
  const broad = await source.clone().blur(22).raw().toBuffer()
  const ao = await sharp(material.getOcclusionTexture().getImage()).raw().toBuffer()
  const raw = { width: info.width, height: info.height, channels: 3 }
  let seed = 17
  const grains = Buffer.alloc(raw.width * raw.height)
  for (let i = 0; i < grains.length; i++) {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
    grains[i] = seed >>> 24
  }
  const noise = (sigma) =>
    sharp(grains, { raw: { ...raw, channels: 1 } })
      .greyscale()
      .blur(sigma)
      .raw()
      .toBuffer()
  const [dust, streaks] = await Promise.all([noise(1.5), noise(7)])
  const diffuse = Buffer.alloc(skin.length)
  for (let i = 0; i < grains.length; i++) {
    const p = 3 * i
    const fold = Math.max(0, smooth[p + 1] - skin[p + 1])
    const cavity = Math.max(0, broad[p + 1] - smooth[p + 1])
    const dirt = Math.max(0, 128 - streaks[i]) * 1.8 + Math.max(0, 118 - dust[i]) * 0.5
    const grit = (grains[i] - 128) * 0.12 + (dust[i] - 128) * 0.22
    const shade =
      grit -
      dirt * (0.42 + Math.min(0.6, cavity * 0.05)) -
      fold * 0.84 -
      cavity * 0.78 -
      (255 - ao[p]) * 0.24
    for (let j = 0; j < 3; j++) {
      diffuse[p + j] = Math.min(255, Math.max(12, skin[p + j] + shade))
    }
  }
  color.setImage(await sharp(diffuse, { raw }).jpeg({ quality: 91 }).toBuffer())
}
await bakePalm(root.listMaterials().find((material) => material.getName() === 'hand'))

for (const mesh of root.listMeshes()) {
  for (const primitive of mesh.listPrimitives()) {
    if (!primitive.getAttribute('TEXCOORD_0') || !primitive.getAttribute('NORMAL')) {
      throw Error('Missing arm UVs or normals')
    }
  }
}
await io.write('public/arms.glb', doc)
