import assert from 'node:assert/strict'
import { test } from 'node:test'
import { readFileSync, readdirSync } from 'node:fs'
import { createServer } from 'vite'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { Group, Raycaster, Vector3 } from 'three'

const library = 'assets/village/'
function readModel(file) {
  const data = readFileSync(library + file)
  assert.equal(data.toString('ascii', 0, 4), 'glTF', file)
  assert.equal(data.readUInt32LE(8), data.length, file)
  const model = JSON.parse(data.subarray(20, 20 + data.readUInt32LE(12)))
  assert.ok(model.meshes.length && model.meshes.every(mesh => mesh.primitives.every(p => p.attributes.COLOR_0 !== undefined)), file)
  if (file === 'houses.glb') {
    assert.ok(model.materials.some(m => m.normalTexture))
    assert.ok(model.materials.find(m => m.name === 'Pendant').emissiveFactor[0] > 0)
    assert.ok(model.materials.some(m => m.name === 'Lacquer'))
  }
  assert.ok((model.images ?? []).every(image => Number.isInteger(image.bufferView)), file)
  return { data, model }
}

test('village library ships textured modules and the same house bundle as the game', () => {
  const files = readdirSync(library).filter(f => f.endsWith('.glb'))
  assert.equal(files.length, 40)
  for (const file of files) readModel(file)
  assert.ok(readModel('houses.glb').data.equals(readFileSync('public/village/houses.glb')))
  assert.ok(readFileSync('tools/web-assets.txt', 'utf8').split('\n').includes('village/houses.glb'))
})

test('furniture keeps its grain, relief and transparent clock lens in the game bundle', () => {
  const { nodes, meshes, materials, textures, images } = readModel('houses.glb').model
  const parts = prefix => nodes.filter(n => n.name.startsWith(prefix))
    .map(n => materials[meshes[n.mesh].primitives[0].material])
  const chairs = parts('painted_wooden_chair_01')
  assert.equal(chairs.length, 6)
  for (const chair of chairs) {
    const map = chair.pbrMetallicRoughness.baseColorTexture
    assert.match(images[textures[map.index].source].name, /rough_wood/)
    assert.ok(chair.normalTexture)
  }
  const lenses = parts('mantel_clock_01_glass')
  assert.equal(lenses.length, 3)
  for (const lens of lenses) assert.equal(lens.alphaMode, 'BLEND')
  for (const name of ['wooden_bookshelf_worn', 'painted_wooden_cabinet_02', 'mantel_clock_01.']) {
    const [finish] = parts(name)
    assert.ok(finish.normalTexture && finish.pbrMetallicRoughness.metallicRoughnessTexture, name)
  }
})

test('village models and planting fit the streets, cottage entrances and story tables', async t => {
  const server = await createServer({
    server: { middlewareMode: true, hmr: false, ws: false, watch: null },
    optimizeDeps: { noDiscovery: true },
  })
  t.after(() => server.close())
  const { planVillage, roofFires } = await server.ssrLoadModule('/src/inland.ts')
  const { houses, rooms, church, solids, isRoad } = await server.ssrLoadModule('/src/inland-layout.js')
  const { isLane } = await server.ssrLoadModule('/src/inland-layout.js')
  for (const [x, z, w, d] of solids) {
    for (const margin of [0.28, 2, 3]) {
      assert.ok(isLane(x + w + margin - 0.01, z - d - margin + 0.01, margin))
    }
  }
  const { borders } = await server.ssrLoadModule('/src/fern.ts')
  for (const [x, z, w, d] of [...rooms.map(r => r.home), church]) {
    const plants = borders.filter(p => Math.abs(p.z - z - d) < 1.5 && Math.abs(p.x - x) < w + 1)
    assert.ok(plants.length >= 2, 'bare frontage ' + x)
    assert.ok(plants.every(p => Math.abs(p.x - x) > 1.6), 'foliage in doorway')
  }
  for (const { x, z } of borders) {
    assert.ok(!isRoad(x, z))
    assert.ok(!solids.some(([a, b, w, d]) => Math.abs(x - a) < w && Math.abs(z - b) < d))
  }
  const { data, model } = readModel('houses.glb')
  const loader = new GLTFLoader()
  loader.register(() => ({ name: 'skipImageDecode', loadTexture: () => Promise.resolve(null) }))
  const { scene } = await loader.parseAsync(data.buffer.slice(data.byteOffset, data.byteOffset + data.length), '')
  // Mapped surfaces can be tinted white. Plain glass and metal rely on vertex
  // colour alone, which Blender can lose on secondary material slots.
  const plain = new Set(model.materials.filter(m => !m.pbrMetallicRoughness.baseColorTexture).map(m => m.name))
  assert.ok(plain.has('Glazing'))
  scene.traverse(o => {
    if (!o.isMesh || !plain.has(o.material.name)) return
    const paint = o.geometry.getAttribute('color')
    const ceiling = o.material.name === 'Glazing' ? 0.2 : 0.98
    for (let i = 0; i < paint.count; i++)
      assert.ok((paint.getX(i) + paint.getY(i) + paint.getZ(i)) / 3 < ceiling, o.name)
  })
  const group = new Group()
  const { buildings } = planVillage(() => 0)
  const { dressVillage, villageKit } = await server.ssrLoadModule('/src/village-props.ts')
  const kit = villageKit(scene)
  function triangles(root) {
    let count = 0
    root.traverse(o => { if (o.isMesh) count += (o.geometry.index?.count ?? o.geometry.attributes.position.count) / 3 })
    return count
  }
  assert.equal(triangles(kit), triangles(scene))
  dressVillage(group, () => 0, kit, buildings)
  assert.ok(group.children.some(mesh => mesh.material.name === 'mantel_clock_01' && mesh.userData.drawDistance === 64))
  group.updateMatrixWorld(true)
  assert.ok(group.children.length && group.children.every(child => child.isInstancedMesh))
  const draws = new Set()
  for (const mesh of group.children) {
    const { color, position, normal, uv } = mesh.geometry.attributes
    assert.ok([color, normal, uv].every(a => a?.count === position.count), mesh.name)
    if (mesh.material.transparent) continue
    const key = mesh.name.split(':').slice(0, 2).join(':') + ':' + mesh.material.uuid
    assert.ok(!draws.has(key), 'duplicate material draw ' + mesh.name)
    draws.add(key)
  }
  assert.equal(scene.children.length, 22)
  const deployed = new Set(group.children.map(child => child.name.split(':')[0]))
  for (const model of scene.children) assert.ok(deployed.has(model.name.replace('Bourg_', 'Bourg ')), model.name)

  function hit(x, y, z, dx, dy, dz, limit) {
    return new Raycaster(new Vector3(x, y, z), new Vector3(dx, dy, dz), 0, limit).intersectObject(group)[0]
  }
  assert.ok(hit(5, 30, -242, 0, -1, 0, 17), 'missing church tower')
  assert.ok(hit(12.8, 3, -236, 0, -1, 0, 2), 'missing saloon')
  const { barricades } = await server.ssrLoadModule('/src/village-sites.js')
  assert.equal(barricades.length, 6)
  for (const site of barricades) {
    const [x, z] = site
    assert.ok(solids.includes(site))
    assert.ok(hit(x, 4, z, 0, -1, 0, 3.5), 'missing barricade at ' + site)
  }
  for (const [x, z] of houses) assert.ok(hit(x, 14, z, 0, -1, 0, 12), 'missing roof at '+ [x, z])
  for (const [x, y, z] of roofFires) {
    // A surviving crossbeam can run through the centre of the break.
    const heights = [-0.25, 0, 0.25].map(dx => hit(x + dx, 10, z, 0, -1, 0, 10).point.y)
    assert.ok(heights.filter(h => h < y - 1).length >= 2, 'slate covers fire at ' + x)
    assert.ok(hit(x + 2, 10, z, 0, -1, 0, 10).point.y > y - 0.4, 'missing intact slope')
  }
  for (const { home: [x, z, , d], table: [tx, tz] } of rooms) {
    for (const offset of [-0.32, 0, 0.32])
      assert.ok(!hit(x + offset, 1.5, z + d + 1, 0, 0, -1, d + 1), 'blocked entry ' + x)
    assert.ok(hit(x + 1.6, 1.5, z + d + 1, 0, 0, -1, 1.6))
    assert.ok(Math.abs(hit(tx + 0.47, 1.6, tz, 0, -1, 0, 1).point.y - 0.9475) < 0.001)
  }
})
