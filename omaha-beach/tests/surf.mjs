import assert from 'node:assert/strict'
import { test } from 'node:test'
import * as T from 'three'
import { createServer } from 'vite'
import { coastVisibility } from '../src/beach.js'

async function loadModule(t, path) {
  const server = await createServer({
    server: { middlewareMode: true, hmr: false, ws: false, watch: null },
    optimizeDeps: { noDiscovery: true },
  })
  t.after(() => server.close())
  return server.ssrLoadModule(path)
}

test('shore-facing water keeps every visible wave cell and restores the full grid offshore', async t => {
  const { channel } = await loadModule(t, '/src/sea.ts')
  const scene = new T.Scene()
  scene.fog = new T.FogExp2(0x676973, 0.0095)
  const sea = channel(scene, new T.Texture(), new T.Texture(), () => 0)
  const g = sea.mesh.geometry, p = g.attributes.position, original = g.index.array.slice()
  const camera = new T.PerspectiveCamera(68, 16/9, .035, 1600)
  const cull = coastVisibility([sea.mesh], [], new T.DirectionalLight())
  const projected = new T.Vector3()
  for (const [x, yaw] of [[0,0], [-168,-.45], [170,.45]]) {
    camera.position.set(x, .8, 25)
    camera.rotation.set(-.04, yaw, .04, 'YXZ')
    cull(camera)
    if (!yaw) assert.ok(g.drawRange.count / 3 < 20000)
    const drawn = new Set(g.index.array.subarray(0, g.drawRange.count))
    for (let i = 0; i < p.count; i++) {
      projected.set(p.getX(i), .3, p.getZ(i)).project(camera)
      if (Math.abs(projected.x) < 1 && Math.abs(projected.y) < 1 && Math.abs(projected.z) < 1)
        assert.ok(drawn.has(i), 'missing vertex ' + i + ' at x=' + x)
    }
  }
  camera.rotation.y = Math.PI
  cull(camera)
  assert.deepEqual(g.index.array, original)
})

test('the map preserves both edges of each inland row and restores the walking surface', () => {
  const g = new T.PlaneGeometry(10, 10, 4, 3).rotateX(-Math.PI/2)
  const full = g.index
  const camera = new T.PerspectiveCamera(58, 1, .1, 1600)
  const cull = coastVisibility([new T.Mesh(g)], [], new T.DirectionalLight(), g)
  camera.position.set(0,152,201)
  camera.lookAt(0,0,0)
  cull(camera)
  assert.equal(g.drawRange.count, full.count / 2)
  assert.deepEqual([...new Set(g.index.array)].sort((a,b) => a-b), [0,2,4,5,7,9,10,12,14,15,17,19])
  camera.position.set(0,1,10)
  cull(camera)
  assert.equal(g.index, full)
  assert.equal(g.drawRange.count, full.count)
})

test('a planted step leaves foam behind until it fades, and a new landing clears the patch', async t => {
  const { footWakes } = await loadModule(t, '/src/sea.ts')
  const wake = footWakes()
  const runner = { x: -168, z: 21, yaw: 0, phase: 3, down: false }
  const squad = [runner]
  const foam = () => wake.field.foamAt(-168, 21)
  wake.update(0, squad)
  assert.equal(foam(), 0)
  runner.phase += .2
  wake.update(1/60, squad)
  assert.ok(foam() > .3)
  const version = wake.map.version
  wake.update(1/60, squad)
  assert.equal(wake.map.version, version, 'pausing should skip the water upload')
  runner.z = 20
  for (let i = 2; i <= 30; i++) wake.update(i/60, squad)
  assert.ok(foam() > .03 && wake.field.foamAt(-168, 20) < .02)
  assert.ok(wake.field.energy() > 0)
  runner.down = true
  for (let i = 31; i <= 240; i++) {
    runner.phase += .2
    wake.update(i/60, squad)
  }
  assert.ok(foam() < .03 && wake.field.foamAt(-168, 20) < .02)
  for (let i = 241; i <= 900; i++) wake.update(i/60, squad)
  const settled = wake.map.version
  wake.update(16, squad)
  assert.equal(wake.map.version, settled, 'still water should stop uploads')
  runner.down = false
  runner.phase += Math.PI
  wake.update(16.01, squad)
  assert.ok(wake.field.foamAt(-168, 20) > .3)
  wake.update(0, [{ ...runner, x: 170, down: false }])
  assert.ok(wake.field.contains(170, 21))
  assert.equal(wake.field.energy(), 0)
  assert.equal(wake.field.foam.some(Boolean), false)
})

test('shore and road reflections sample the sky once at a fixed mip across the panorama seam', async t => {
  t.mock.method(T.TextureLoader.prototype, 'loadAsync', async () => new T.Texture())
  const { terrainMaterial } = await loadModule(t, '/src/terrain.ts')
  const sky = new T.Texture()
  const terrain = await terrainMaterial(...Array.from({ length: 4 }, () => new T.Texture()), sky, new T.DataTexture())
  for (const [name, material] of Object.entries(terrain)) {
    const nodes = new Set([material.emissiveNode])
    for (const node of nodes) for (const child of node.getChildren()) nodes.add(child)
    const samples = [...nodes].filter(n => n.isTextureNode && n.value === sky && n.uvNode)
    assert.equal(samples.length, 1, name)
    assert.ok(samples[0].levelNode?.value > 0, name + ' needs a filtered reflection at the seam')
  }
})

test('offscreen static instances skip LOD selection and return when the camera turns', async () => {
  const { InstancedBatch } = await import('@threenative/core')
  const geometry = new T.BoxGeometry()
  const batch = new InstancedBatch({
    geometry, material: new T.MeshBasicMaterial(),
    lods: [{ distance: 40, geometry: new T.BoxGeometry() }],
  })
  for (const x of [-60, 0, 60]) batch.place({ position: [x, 0, -10] })
  const mesh = batch.build()
  const original = mesh.instanceMatrix.array.slice()
  const camera = new T.PerspectiveCamera(60, 1, .1, 200)
  const sun = new T.DirectionalLight()
  sun.position.set(60, 10, -10)
  sun.target.position.set(60, 0, -10)
  mesh.castShadow = true
  const parent = new T.Group().add(mesh)
  const cull = coastVisibility([], [mesh], sun)
  cull(camera)
  assert.equal(mesh.count, 2, 'keep the offscreen shadow caster')
  assert.equal(mesh.instanceMatrix.array[28], 60)
  parent.visible = false
  cull(camera)
  assert.equal(mesh.count, 0)
  parent.visible = true
  sun.position.x = sun.target.position.x = 100
  cull(camera)
  assert.equal(mesh.count, 1)
  assert.equal(mesh.instanceMatrix.array[12], 0)
  const version = mesh.instanceMatrix.version
  cull(camera)
  assert.equal(mesh.instanceMatrix.version, version)
  camera.lookAt(-60, 0, -10)
  cull(camera)
  assert.equal(mesh.instanceMatrix.array[12], -60)
  camera.position.z = 120
  camera.lookAt(0, 0, 0)
  cull(camera)
  assert.equal(mesh.count, 3)
  assert.deepEqual(mesh.instanceMatrix.array, original)
})

test('empty beach LOD partitions skip render work and can return on the next frame', async () => {
  const { InstancedBatch, updateModelLods } = await import('@threenative/core')
  const { prepareScenery } = await import('../src/beach.js')
  const scene = new T.Scene()
  const camera = new T.PerspectiveCamera(60, 1, .1, 200)
  const batch = new InstancedBatch({
    geometry: new T.BoxGeometry(), material: new T.MeshBasicMaterial(),
    lods: [{ distance: 40, geometry: new T.BoxGeometry() }],
  })
  batch.place({ position: [0, 0, -10] })
  const mesh = batch.build({ parent: scene })
  prepareScenery(scene, [mesh])
  for (const z of [0, 100, 0]) {
    camera.position.z = z
    updateModelLods(scene, camera, 810)
    scene.onBeforeRender()
    assert.deepEqual(mesh.children.map(o => o.visible), [z === 0, z !== 0])
    scene.onAfterRender()
    assert.ok(mesh.children.every(o => o.visible))
  }
})

test('fixed beach scenery uses the engine static path only while attached', async () => {
  const { isStatic } = await import('@threenative/core')
  const { prepareScenery } = await import('../src/beach.js')
  const scene = new T.Scene(), rock = new T.Mesh(new T.BoxGeometry())
  rock.position.set(7, 2, -9)
  scene.add(rock)
  prepareScenery(scene, [rock])
  assert.ok(isStatic(rock))
  assert.deepEqual(new T.Vector3().setFromMatrixPosition(rock.matrixWorld).toArray(), [7, 2, -9])
  scene.remove(rock)
  assert.ok(!isStatic(rock))
  assert.ok(rock.matrixAutoUpdate && rock.matrixWorldAutoUpdate)
})

test('village shadows keep upstream casters and skip those projecting away from the view', () => {
  const camera = new T.PerspectiveCamera(60, 1, .1, 200)
  const sun = new T.DirectionalLight()
  sun.position.set(30, 20, 0)
  Object.assign(sun.shadow.camera, { left: -50, right: 50, top: 50, bottom: -50 })
  const buildings = [-15, 15].map(x => {
    const mesh = new T.Mesh(new T.BoxGeometry(2, 12, 2))
    mesh.position.set(x, 6, -10)
    mesh.castShadow = true
    return mesh
  })
  const cull = coastVisibility([], buildings, sun)
  cull(camera)
  assert.deepEqual(buildings.map(mesh => mesh.castShadow), [false, true])
  camera.lookAt(-15, 0, -10)
  cull(camera)
  assert.ok(buildings[0].visible && buildings[0].castShadow)
})
