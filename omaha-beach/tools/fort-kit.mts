// Pack the Blender exports for the game. Keep each editable module available in the library.
import { createHash } from 'node:crypto'
import { readFile, writeFile } from 'node:fs/promises'
import { trenchYard } from '../src/inland-layout.js'

const assets = (process.env.THREENATIVE_ENGINE ?? new URL('../../../threenative-engine',import.meta.url).pathname) + '/packages/assets'
const { Document, NodeIO, VertexLayout } = await import(assets+'/node_modules/@gltf-transform/core/dist/index.js')
const { dedup, join, mergeDocuments, unpartition, weld } = await import(assets+'/node_modules/@gltf-transform/functions/dist/index.js')
const { generateDiscreteLod } = await import(assets+'/src/lod/generate.ts')
const { TNDiscreteLod } = await import(assets+'/src/lod/extension.ts')
const { EXTMeshoptCompression, KHRMaterialsEmissiveStrength } = await import(assets+'/node_modules/@gltf-transform/extensions/dist/index.js')
const { MeshoptEncoder } = await import(assets+'/node_modules/meshoptimizer/index.js')
await MeshoptEncoder.ready
const io = new NodeIO().setVertexLayout(VertexLayout.SEPARATE).registerExtensions([TNDiscreteLod, KHRMaterialsEmissiveStrength, EXTMeshoptCompression])
  .registerDependencies({'meshopt.encoder':MeshoptEncoder})

async function pack(file: string, parts: (string|number)[][], joined = false) {
  const kit = new Document()
  const scene = kit.createScene(file)
  for (const [path,x=0,z=0,turn=0,y=0] of parts) {
    const source = await io.readBinary(await readFile('public/'+path+'.glb'))
    const node = source.getRoot().listNodes()[0]
    const name = String(path).split('/').pop()
    node.setName(name)
    if (!joined) {
      const [u,v,w] = node.getTranslation()
      node.setTranslation([u+scene.listChildren().length*(file==='trench-line'?4:15),v,w])
    } else {
      const a = Number(turn)*Math.PI/4
      node.setTranslation([x,y,z]).setRotation([0,Math.sin(a),0,Math.cos(a)])
    }
    const map = mergeDocuments(kit, source)
    scene.addChild(map.get(node))
    map.get(source.getRoot().listScenes()[0]).dispose()
  }
  await kit.transform(unpartition(),dedup())
  if (joined) await kit.transform(join())
  await kit.transform(weld())
  // Pack Blender's float RGB and 16-bit RGBA into WebGPU's normalized RGBA8.
  for (const mesh of kit.getRoot().listMeshes()) for (const part of mesh.listPrimitives()) {
    const color = part.getAttribute('COLOR_0')
    const packed = new Uint8Array(color.getCount()*4)
    const rgba = [1,1,1,1]
    for (let i=0; i<color.getCount(); i++) {
      color.getElement(i, rgba)
      for (let j=0; j<4; j++) packed[4*i+j] = Math.round(255*rgba[j])
    }
    color.setType('VEC4').setArray(packed).setNormalized(true)
  }
  const base = await io.writeBinary(kit)
  await generateDiscreteLod(kit, {
    cutout:false,
    generation:{errorTargets:[.0015,.006,.02],minTriangles:1000,minTrianglesScope:'primitive'},
  },file,createHash('sha256').update(base).digest('hex'),{},undefined,{preserveVertices:true})
  if (file !== 'trench-line') kit.createExtension(EXTMeshoptCompression).setRequired(true)
  const bytes = await io.writeBinary(kit)
  if (!kit.getRoot().listMeshes().length) throw Error(file)
  await writeFile('public/'+file+'.glb',bytes)
}
await pack('bluff-posts',[['bunker'],['bunkers/lookout'],['bunkers/entrance'],['bunkers/west-post']])
await pack('trench-line',['straight','bench','tin','canopy','duckboards','revetment'].map(n=>['trenches/'+n]))
await pack('trench-yard',trenchYard.map(([n,...pose])=>['trenches/'+n,...pose]),true)
