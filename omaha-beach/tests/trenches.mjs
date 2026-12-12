import {readFile} from 'node:fs/promises'
import {test} from 'node:test'
import assert from 'node:assert/strict'
import {trenchSpacing} from '../src/inland-layout.js'

test('Blender trench modules carry the surface atlas and meet at the same seam', async () => {
  for (const name of ['straight','bench','tin','corner','tee','cross','steps','bridge','canopy','dugout','duckboards','bend','angled','alcove','bags','pit','shelter','storage','ladder','crater','revetment']) {
    const b = await readFile('public/trenches/'+name+'.glb')
    const doc = JSON.parse(b.subarray(20,20+b.readUInt32LE(12)))
    assert.match(doc.asset.generator,/Blender/)
    assert.equal(doc.meshes.length,1)
    assert.ok(doc.images[0].bufferView !== undefined)
    const p = doc.meshes[0].primitives[0]
    assert.ok(p.attributes.TEXCOORD_0 !== undefined && p.attributes.COLOR_0 !== undefined)
    if (['straight','bench','tin'].includes(name)) {
      const {min, max} = doc.accessors[p.attributes.POSITION]
      assert.ok(Math.abs(max[2]-min[2]-trenchSpacing)<.06,name)
      assert.ok(max[1]>1.8 && max[1]<2.2,name)
    }
  }
})

test('all library modules are placed and included in the store build', async () => {
  const { trenchYard } = await import('../src/inland-layout.js')
  const line = ['straight','bench','tin','canopy','duckboards','revetment']
  const yard = trenchYard.map(([name]) => name)
  assert.equal(new Set([...line, ...yard]).size, 21)
  const shipping = new Set((await readFile('tools/web-assets.txt','utf8')).split(/\r?\n/))
  assert.ok(!shipping.has('trench.glb'))
  async function model(name) {
    const b = await readFile('public/'+name+'.glb')
    return JSON.parse(b.subarray(20,20+b.readUInt32LE(12)))
  }
  const primitives = doc => doc.meshes.flatMap(m => m.primitives)
  const indexCount = doc => primitives(doc).reduce((n,p) => n + doc.accessors[p.indices].count, 0)
  for (const [file, parts] of [['trench-line',line], ['trench-yard',yard]]) {
    assert.ok(shipping.has(file+'.glb'))
    const pack = await model(file)
    for (const p of primitives(pack)) {
      const color = pack.accessors[p.attributes.COLOR_0]
      assert.ok(color.normalized && color.type === 'VEC4' && color.componentType === 5121, file+' needs four-byte colour')
    }
    let indices = 0
    for (const name of parts) {
      assert.ok(!shipping.has('trenches/'+name+'.glb'))
      indices += indexCount(await model('trenches/'+name))
    }
    assert.equal(indexCount(pack), indices)
    assert.ok(primitives(pack).some(p => p.extensions?.TN_discrete_lod?.counts.length))
    assert.ok(pack.images.length <= (file === 'trench-line' ? 1 : 2))
  }
})

test('the bridge approach is clear and the rear bank rises outside the rooms', async () => {
  const { trenchYard, yardOrigin, inlandHeight, stairHeight } = await import('../src/inland-layout.js')
  const [, cx, cz] = trenchYard.find(([name]) => name === 'crater')
  const { x, z } = yardOrigin
  assert.ok(Math.abs(cx + 9.42) > 2.8 || Math.abs(cz) > 6.5)
  assert.equal(stairHeight(x-9.42, z), 1.74)
  assert.equal(inlandHeight(x, z-3, 20), 20)
  assert.ok(inlandHeight(x, z-6, 20) > 21)
})
