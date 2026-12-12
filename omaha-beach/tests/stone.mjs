import { readFile } from 'node:fs/promises'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { createServer } from 'vite'

import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js'
import { test } from 'node:test'
// The split tank models: Hull > Turret > Gun, as tools/tank-split.py exports them.
function tankStub() {
  const gun = new T.Mesh(new T.BoxGeometry(2, 0.2, 0.2).translate(1, 0, 0), new T.MeshStandardMaterial())
  gun.name = 'Gun'
  const turret = new T.Group()
  turret.name = 'Turret'
  turret.add(gun)
  return new T.Group().add(new T.Mesh(new T.BoxGeometry(), new T.MeshStandardMaterial()), turret)
}
import assert from 'node:assert/strict'
import * as T from 'three'
import { beachHeight, coastVisibility } from '../src/beach.js'

test('hill sampler follows the stretched rows and triangle diagonals', () => {
  const grid = new T.PlaneGeometry(2, 2, 3, 4).rotateX(-Math.PI / 2)
  const p = grid.attributes.position
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i),
      z = p.getZ(i)
    p.setXYZ(i, x + x ** 3, x * z + z ** 2, z + z ** 3 * 6)
  }
  const hill = new T.Mesh(grid)
  for (const z of [-6.5, -2.1, -1, 0.73, 2.4, 6.8]) {
    const ray = new T.Raycaster(new T.Vector3(0.5, 20, z), new T.Vector3(0, -1, 0))
    assert.ok(Math.abs(beachHeight(grid, 0.5, z) - ray.intersectObject(hill)[0].point.y) < 1e-6)
  }
})

test('real cliff and rock scans have no exposed open edges, and shrub stems reach the ground', async (t) => {
  const server = await createServer({
    server: { middlewareMode: true, hmr: false, ws: false, watch: null },
    optimizeDeps: { noDiscovery: true },
  })
  t.after(() => server.close())
  const { scatterCoast, loadFlora } = await server.ssrLoadModule('/src/foliage.ts')
  const { ground } = await server.ssrLoadModule('/src/coast.ts')
  // Keep the whole width of the path walkable, including its cross slope.
  for (let x = 3; x <= 41; x += 0.5) {
    for (const offset of [-2, 0, 2]) {
      const z = -92 - x * 19 / 42 + offset
      const grade = Math.hypot(ground(x + 0.5, z) - ground(x - 0.5, z),
        ground(x, z + 0.5) - ground(x, z - 0.5))
      assert.ok(grade < 0.5, 'lookout grade ' + grade + ' at ' + [x, z])
    }
  }
  // Use the shipped geometry without decoding browser-only image textures.
  t.mock.method(GLTFLoader.prototype, 'loadAsync', async function (url) {
    const data = await readFile('public' + url)
    const json = JSON.parse(data.subarray(20, 20 + data.readUInt32LE(12)))
    for (const material of json.materials) {
      if (!url.startsWith('/vegetation/')) material.name = url
      delete material.pbrMetallicRoughness
      delete material.normalTexture
      delete material.occlusionTexture
      delete material.extensions
    }
    data.fill(32, 20, 20 + data.readUInt32LE(12))
    data.write(JSON.stringify(json), 20)
    return this.parseAsync(data.buffer.slice(data.byteOffset, data.byteOffset + data.length), '')
  })
  await t.test('side structures meet the ground around their downhill corners', async () => {
    const { bunkers } = await import('../src/inland-layout.js')
    const loader = new GLTFLoader()
    const shells = await Promise.all(['/bunkers/lookout.glb','/bunker.glb'].map(url => loader.loadAsync(url)))
    const point = new T.Vector3()
    for (const { i, x, z, angle } of bunkers) {
      if (!i) continue
      const { scene } = shells[Math.abs(i%2)]
      const floor = ground(x, z) - 1.7
      scene.position.set(x, floor, z)
      scene.rotation.y = angle
      scene.updateMatrixWorld(true)
      scene.traverse(mesh => {
        if (!mesh.isMesh) return
        const p = mesh.geometry.attributes.position
        for (let j = 0; j < p.count; j++) {
          point.fromBufferAttribute(p, j).applyMatrix4(mesh.matrixWorld)
          if (point.y - floor > .65) continue
          assert.ok(point.y <= ground(point.x, point.z), 'exposed foundation at ' + point.toArray())
        }
      })
    }
  })
  await t.test('trench walls follow the slope and leave the lookout lane clear', async () => {
    const { fortifications } = await server.ssrLoadModule('/src/fortifications.ts')
    const { trenchDepth } = await import('../src/inland-layout.js')
    const works = new T.Group()
    await fortifications(works, ground, { model: url => new GLTFLoader().loadAsync(url) })
    works.updateMatrixWorld(true)
    const walls = works.children.filter(o => o.position.z === -102)
    assert.ok(walls.length > 10)
    const canopies = walls.flatMap(wall => wall.children.filter(o => o.name === 'canopy'))
    assert.equal(canopies.length, 2)
    for (const mesh of [...walls, ...canopies]) {
      assert.ok(mesh.castShadow && mesh.receiveShadow, mesh.name+' must cast and receive daylight shadows')
    }
    const deck = new T.Vector3()
    for (const wall of walls) {
      assert.ok(['straight','bench','tin'].includes(wall.name))
      for (const offset of [-1.53, 0, 1.53]) {
        deck.set(0, .08, offset).applyMatrix4(wall.matrixWorld)
        const clearance = deck.y - ground(deck.x, deck.z)
        assert.ok(clearance > 0 && clearance < .13, 'deck clearance '+clearance+' at '+deck.x)
      }
    }
    assert.ok(works.children.filter(o => o.position.z < -98 && o.position.z !== -102).length >= 20,
      'trench banks need wire and sandbags')
    for (const wall of walls) {
      const { x, z } = wall.position
      const drop = (ground(x, z - 2) + ground(x, z + 2)) / 2 - ground(x, z)
      assert.ok(drop > 0.75, 'shallow trench at ' + x + ' depth ' + drop)
      for (const side of [-1, 1]) {
        const cut = ground(x, z + side * 2.4) - ground(x, z + side * 1.28)
        assert.ok(cut > 0.5, 'board buried at ' + x + ' cut ' + cut)
      }
      const p = wall.geometry.attributes.position
      let top = -Infinity
      for (let i = 0; i < p.count; i++) {
        const x = Math.abs(p.getX(i)), y = p.getY(i)
        if (y > 0.3 && y < 1.12 && x > 0.67) assert.ok(x >= 1.1, 'corrugation protrudes into floor')
        const v = new T.Vector3().fromBufferAttribute(p, i).applyMatrix4(wall.matrixWorld)
        // Measure exposed wall above the original bank, excluding the dug-out floor.
        const height = v.y - ground(v.x, v.z) - trenchDepth(v.x, v.z)
        top = Math.max(top, height)
        assert.ok(height < 1.25, 'exposed trench at ' + [v.x, v.z, height])
        assert.ok(v.x < 0 || Math.abs(19 * v.x + 42 * (v.z + 92)) / 46.1 > 2.5, 'blocked lookout lane at ' + [v.x, v.z])
      }
      assert.ok(top > 0.35, 'buried trench at ' + wall.position.x)
    }
  })
  const scene = new T.Scene()
  let seed = 556
  await scatterCoast(scene, ground, () => (seed = (seed * 16807) % 2147483647) / 2147483647, new T.Texture(), new T.Texture(), new T.Texture())
  // The four side roads need clearance for the full width of the climb.
  for (const [crest, slope] of [[-139,-.42],[-62,-.8],[68,.5],[158.28,.72]]) for (let d = 60; d <= 113; d++) {
    for (const offset of [-2, 0, 2]) {
      const x = crest + (d - 95) * slope + offset
      const y = ground(x, -d)
      assert.ok(Math.abs(ground(x + slope, -d - 1) - y) < .48, 'steep exit at ' + [x,d])
      const down = new T.Raycaster(new T.Vector3(x,y+15,-d),new T.Vector3(0,-1,0),0,14.9)
      assert.ok(!down.intersectObjects(scene.children).some(h => h.object.material?.name?.startsWith('/coast')), 'blocked exit at ' + [x,d])
    }
  }
  // The inland side of the scanned cliff used to sample a thin strip of atlas padding.
  const camera = new T.PerspectiveCamera(68, 16 / 9, 0.035, 1600)
  camera.position.set(-11, ground(-11, -95) + 1.7, -95)
  camera.rotation.set(-0.18, -3.1, 0, 'YXZ')
  camera.updateMatrixWorld(true)
  const ray = new T.Raycaster()
  for (const x of [0.65, 0.8, 0.91]) {
    ray.setFromCamera({ x, y: 0 }, camera)
    const hit = ray.intersectObjects(scene.children).find(h => !h.object.isInstancedMesh)
    assert.equal(hit?.object.material.name, '/coastal_cliff_02.glb')
    // The entire cliff uses world projection so the cap and face share their normals.
    const g = hit.object.geometry
    assert.equal(g.getAttribute('uv'), undefined)
    assert.equal(hit.object.material.isMeshStandardNodeMaterial, true)
    assert.ok(hit.object.material.colorNode && hit.object.material.normalNode)
  }
  const { avoidRocks } = await server.ssrLoadModule('/src/rocks.js')
  let probes = 0
  for (const mesh of scene.children) {
    if (!mesh.material.name.startsWith('/coast_')) continue
    assert.ok(!mesh.geometry.getAttribute('uv') && mesh.material.isMeshStandardNodeMaterial, mesh.material.name)
    const p = mesh.geometry.attributes.position
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), z = p.getZ(i)
      if (p.getY(i) - ground(x,z) < 0.48) continue
      const unit = { x, z }
      avoidRocks(unit)
      assert.ok(Math.hypot(x-unit.x,z-unit.z) > 0.32, 'soldier intersects rock at ' + [x,z])
      probes++
    }
  }
  assert.ok(probes > 50)
  const { Run } = await server.ssrLoadModule('/src/run.js')
  const run = new Run()
  for (let frame = 0; frame < 3600; frame++) {
    run.advance(1 / 60, 0, 0)
    if (frame % 6) continue
    for (const actor of run.battle.troops) {
      if (actor.down) continue
      const probe = { x: actor.x, z: actor.z }
      avoidRocks(probe)
      assert.ok(Math.hypot(probe.x - actor.x, probe.z - actor.z) < 0.01,
        'patrol forced into rock ' + JSON.stringify([frame, actor.x, actor.z]))
    }
  }
  const matrix = new T.Matrix4(),
    point = new T.Vector3()
  const gaps = {},
    end = new T.Vector3()
  let stems = 0
  for (const mesh of scene.children) {
    const name = mesh.material.name
    const geometry = mesh.isInstancedMesh
      ? mesh.geometry
      : mergeVertices(mesh.geometry.clone().deleteAttribute('normal').deleteAttribute('uv'), 1e-6)
    const p = geometry.attributes.position
    if (name.startsWith('/coast_')) {
      for (let j = 0; j < p.count; j++) {
        assert.ok(Math.abs(p.getX(j)) > 51 || Math.abs(p.getZ(j) + 66.5) > 2.5, name)
      }
    }
    const edges = new Set()
    const idx = geometry.index.array
    for (let i = 0; i < idx.length; i++) {
      const a = idx[i],
        b = idx[i % 3 === 2 ? i - 2 : i + 1]
      const key = Math.min(a, b) * p.count + Math.max(a, b)
      if (!edges.delete(key)) edges.add(key)
    }
    for (let i = 0; i < (mesh.count ?? 1); i++) {
      if (mesh.isInstancedMesh) mesh.getMatrixAt(i, matrix)
      else matrix.identity()
      if (name.includes('bush')) {
        if (p.count !== 172) continue
        let min = Infinity
        for (let j = 0; j < p.count; j++) {
          point.fromBufferAttribute(p, j).applyMatrix4(matrix)
          min = Math.min(min, point.y - ground(point.x, point.z))
        }
        if (min > 0) gaps[name] = (gaps[name] ?? 0) + 1
        stems++
        continue
      }
      gaps[name] ??= 0
      for (const key of edges) {
        point.fromBufferAttribute(p, Math.floor(key / p.count)).applyMatrix4(matrix)
        end.fromBufferAttribute(p, key % p.count).applyMatrix4(matrix)
        if (point.y > ground(point.x, point.z) || end.y > ground(end.x, end.z)) gaps[name]++
        point.lerp(end, 0.5)
        if (point.y > ground(point.x, point.z)) gaps[name]++
      }
    }
  }
  const meadow = new T.Scene()
  const updateFlora = await loadFlora(meadow, ground, { model: url => new GLTFLoader().loadAsync(url) })
  for (const field of meadow.children) {
    if (field.name === 'oak' || field.name === 'beech') {
      let samples = 0
      field.getHeight = (x, z) => { samples++; return ground(x, z) }
      field.buildBudgetMs = 0
      field.update(new T.Vector3(117, 22, -180))
      assert.ok(samples <= 1024 * field.stats.built, field.name + ' sampled ' + samples + ' heights')
    }
    if (['meadowgrass', 'drygrass', 'tussock'].includes(field.name)) {
      const { material } = field.parts[0]
      assert.ok(material.normalNode, field.name + ' must light both blade faces from the sky')
      assert.ok(material.vertexColors, field.name + ' lost its baked colour variation')
    }
    const out = { y: 35 }
    assert.equal(field.place({ x: 42, z: -104 }, out), false)
    assert.ok(field.place({ x: -65, z: -118 }, out))
    assert.ok(out.y < ground(-65, -118))
  }
  const grasses = meadow.children.filter(field => ['drygrass', 'meadowgrass', 'tussock'].includes(field.name))
  const updates = grasses.map(field => t.mock.method(field, 'update', () => {}))
  const eye = new T.PerspectiveCamera()
  eye.position.set(117, 22, -180)
  for (let frame = 1; frame <= 3; frame++) {
    updateFlora(eye)
    assert.equal(updates.reduce((n, fn) => n + fn.mock.callCount(), 0), frame)
  }
  assert.ok(updates.every(fn => fn.mock.callCount() === 1))
  assert.ok(stems > 150)
  assert.equal(Object.keys(gaps).length, 4, JSON.stringify(gaps))
  assert.ok(
    Object.values(gaps).every((n) => n === 0),
    JSON.stringify(gaps),
  )
})

test('both lookout window returns block movement, leaving a walkable entrance', async () => {
  const { lookout } = await import('../src/inland-layout.js')
  const solid = (x, z) => lookout.some(([a,b,w,d]) => Math.abs(a-x)<=w && Math.abs(b-z)<=d)
  for (const x of [39.55,45.15]) assert.ok(solid(x,-109.15), 'side wall at '+x)
  for (let x=38; x<=42; x+=.15) assert.ok(!solid(x,-111))
})

test('verge grass can extend toward the road without invading its centre', async () => {
  const { isLane } = await import('../src/inland-layout.js')
  // Midpoint on the straight section between the crossroads and village.
  assert.ok(isLane(104.5,-167,0))
  assert.ok(isLane(106.6,-165.2))
  assert.equal(isLane(106.6,-165.2,0),false)
})

test('the sea trims invisible rows and returns when the camera turns offshore', async (t) => {
  const server = await createServer({
    server: { middlewareMode: true, hmr: false, ws: false, watch: null },
    optimizeDeps: { noDiscovery: true },
  })
  t.after(() => server.close())
  const { channel } = await server.ssrLoadModule('/src/sea.ts')
  const scene = new T.Scene()
  const sea = channel(scene, new T.Texture(), new T.Texture(), () => 0)
  const mesh = scene.children.find(o => o.geometry?.type === 'PlaneGeometry')
  const full = mesh.geometry
  sea.setDistance(108)
  const far = mesh.geometry
  assert.equal(far.index.count, full.index.count / 4)
  for (let row = 0; row <= far.parameters.heightSegments; row += 7) {
    const a = row * (far.parameters.widthSegments + 1) + 16
    const b = row * 2 * (full.parameters.widthSegments + 1) + 32
    for (const axis of ['getX', 'getY', 'getZ'])
      assert.equal(far.attributes.position[axis](a), full.attributes.position[axis](b))
  }
  sea.setDistance(74)
  assert.equal(mesh.geometry, far)
  sea.setDistance(4)
  assert.equal(mesh.geometry, full)
  const land = new T.Mesh(new T.PlaneGeometry(300, 100, 1, 10).rotateX(-Math.PI / 2))
  const rocks = new T.Mesh(new T.BoxGeometry(400, 8, 4))
  rocks.position.z = -80
  const cull = coastVisibility([mesh, land], [rocks], new T.DirectionalLight())
  const camera = new T.PerspectiveCamera(70, 16 / 9, 0.1, 1200)
  camera.position.set(0, 18, -230)
  cull(camera)
  assert.equal(mesh.visible, false)
  assert.equal(land.visible, false)
  assert.equal(rocks.visible, false)
  camera.position.set(0, 1.5, 23)
  cull(camera)
  assert.equal(rocks.visible, true)
  assert.deepEqual(land.geometry.drawRange, { start: 0, count: 48 })
  assert.ok(mesh.visible && mesh.geometry.drawRange.count > 0)
  assert.ok(mesh.geometry.drawRange.count < mesh.geometry.index.count)
  camera.rotation.y = Math.PI
  cull(camera)
  assert.deepEqual(land.geometry.drawRange, { start: 42, count: 18 })
  assert.equal(rocks.visible, false)
  camera.position.z = -230
  cull(camera)
  assert.deepEqual(mesh.geometry.drawRange, { start: 0, count: mesh.geometry.index.count })
  assert.equal(rocks.visible, true)
})

test('farm map keeps parcel boundaries and paired wheel tracks through Colleville', async t => {
  const server = await createServer({
    server: { middlewareMode: true, hmr: false, ws: false, watch: null },
    optimizeDeps: { noDiscovery: true },
  })
  t.after(() => server.close())
  const { farmMap, gravelBanks, mudRidges } = await server.ssrLoadModule('/src/inland.ts')
  const map = farmMap()
  const { data, width } = map.image
  for (const x of [-18, -47]) {
    const cell = Math.round(13 / 0.3125) * width + Math.round((320 + x) / 0.3125)
    assert.equal(data[cell * 4 + 3], 166, 'compacted trench dirt without tyre tracks')
  }
  // Clamped samples beyond the survey must not stretch the last crop row into stripes.
  const last = data.length - width * 4
  for (let i = last; i < data.length; i += 4) {
    for (let c = 0; c < 3; c++) assert.equal(data[i + c], data[last + c])
  }
  // Aerial pixels span several metres. The bank must survive the texture downsample.
  for (const v of [-267, -289, -323]) {
    const u = 102 + 7 * Math.sin(v * 0.031)
    const x = (u - v * 0.16) / 1.016, z = (v + u * 0.1) / 1.016
    const cell = Math.round((-89 - z) / 0.3125) * width + Math.round((x + 320) / 0.3125)
    let green = 0
    for (let j = -3; j <= 3; j++) green += data[4 * (cell + j) + 1]
    assert.ok(green / 7 < 80, 'washed-out bank at ' + v)
  }
  // Some parcels span two rows. Their crops and bare margins must agree across the join.
  let joined = 0
  for (let col = -4; col <= 3; col++) {
    const u = 51 * (col + 0.5)
    for (let row = -9; row <= -8; row++) {
      const pixel = delta => {
        const v = 37 * row + delta + 4.4 * Math.sin(u * 0.038)
        const a = u + 7 * Math.sin(v * 0.031)
        const x = (a - v * 0.16) / 1.016, z = (v + a * 0.1) / 1.016
        const offset = 4 * (Math.round((-89 - z) / 0.3125) * width + Math.round((x + 320) / 0.3125))
        return data.slice(offset, offset + 3)
      }
      if (pixel(0)[1] < 80) continue
      joined++
      for (let c = 0; c < 3; c++) assert.ok(Math.abs(pixel(-3)[c] - pixel(3)[c]) < 25)
    }
  }
  assert.ok(joined >= 3 && joined <= 10, 'expected staggered farm boundaries, got ' + joined)
  const banks = gravelBanks(map)
  assert.equal(banks.length, 3)
  for (const points of banks) {
    assert.ok(points.length > 100 && points.length < 3500)
    const slope = (x, z) => 0.12 * x - 0.08 * z
    const ridge = mudRidges(points, slope)
    const vertices = ridge.getAttribute('position')
    assert.equal(ridge.getAttribute('uv').count, vertices.count)
    assert.ok(vertices.count > 100)
    assert.ok(ridge.index.count / 3 < 24000)
    for (let i = 0; i < vertices.count; i++) {
      const h = vertices.getY(i) - slope(vertices.getX(i), vertices.getZ(i))
      if (i % 16 < 4 || i % 16 >= 12 || i % 4 === 0 || i % 4 === 3) assert.ok(h < 0)
      else assert.ok(h > 0 && h < 0.11)
    }
    for (const [x, z] of points) {
      const cell = Math.floor((-89 - z) / 0.3125) * width + Math.floor((x + 320) / 0.3125)
      assert.ok(data[cell * 4 + 3] > 166 && data[cell * 4 + 3] < 212)
    }
  }
  // Follow the last six metres of the approach from the crossroads.
  const len = Math.hypot(29, 34)
  for (let d = 2; d <= 8; d += 0.25) {
    const alpha = side => {
      const x = 119 + (34 * side - 29 * d) / len
      const z = -184 + (29 * side + 34 * d) / len
      return data[(Math.round((-89 - z) / 0.3125) * width + Math.round((x + 320) / 0.3125)) * 4 + 3]
    }
    for (const sign of [-1, 1]) {
      const wear = [0.53, 0.72, 0.91, 1.1, 1.29].map(r => alpha(r * sign))
      assert.ok(Math.max(...wear) > alpha(0) + 30, 'missing tread at ' + [d, sign])
    }
  }
})

test('static batches outside the eye still cast into the light, but distant ones skip both passes', () => {
  const sun = new T.DirectionalLight()
  sun.position.set(0, 20, 0)
  const wall = new T.Mesh(new T.BoxGeometry(300, 1, 1))
  wall.castShadow = true
  wall.position.z = 3
  const camera = new T.PerspectiveCamera(70, 1, 0.1, 400)
  const cull = coastVisibility([], [wall], sun)
  cull(camera)
  assert.ok(wall.visible && wall.castShadow && wall.layers.test(sun.shadow.camera.layers))
  assert.ok(!wall.layers.test(camera.layers))
  sun.target.position.z = sun.position.z = 40
  cull(camera)
  assert.equal(wall.visible, false)
  camera.rotation.y = Math.PI
  cull(camera)
  assert.ok(wall.visible && wall.layers.test(camera.layers))
  assert.equal(wall.castShadow, false)
  sun.target.position.z = sun.position.z = 0
  cull(camera)
  assert.ok(wall.visible && wall.castShadow && wall.layers.test(camera.layers))
})

test('hidden village details skip culling work until the bluff clears', () => {
  const group = new T.Group()
  const mesh = new T.Mesh(new T.BoxGeometry())
  mesh.position.z = -4
  group.add(mesh)
  const camera = new T.PerspectiveCamera()
  const cull = coastVisibility([], [mesh], new T.DirectionalLight())
  group.visible = mesh.visible = false
  cull(camera)
  assert.equal(mesh.visible, false)
  group.visible = true
  cull(camera)
  assert.equal(mesh.visible, true)
})

test('roof flames and smoke follow streamed village visibility', async t => {
  const server = await createServer({
    server: { middlewareMode: true, hmr: false, ws: false, watch: null },
    optimizeDeps: { noDiscovery: true },
  })
  t.after(() => server.close())
  t.mock.method(T.TextureLoader.prototype, 'loadAsync', async () => new T.Texture())
  const { planVillage, roofFires } = await server.ssrLoadModule('/src/inland.ts')
  const { effects } = await server.ssrLoadModule('/src/effects.ts')
  const { Battle } = await server.ssrLoadModule('/src/battle.js')
  const { wrecks } = await import('../src/run.js')
  const battle = new Battle(wrecks)
  const scene = new T.Scene(), ground = () => 22
  planVillage(ground)
  const tank = tankStub()
  const render = await effects(scene, ground, tank, new T.PerspectiveCamera(), tank.clone(), new T.Mesh())
  const frame = visible => {
    render(3, () => {}, battle, () => {}, visible)
    for (const layer of scene.children.filter(o => o.geometry?.attributes.atlasFrame)) {
      for (const attr of [layer.instanceMatrix, layer.geometry.attributes.atlasFrame]) {
        assert.notEqual(attr.usage, T.DynamicDrawUsage, "do not resend unchanged buffers between ticks")
        assert.deepEqual(attr.updateRanges, layer.count ? [{ start: 0, count: layer.count * attr.itemSize }] : [], layer.name)
      }
    }
    return [1, 2].map(order => scene.children.find(o => o.isInstancedMesh && o.renderOrder === order).count)
  }
  const [smoke, flames] = frame(false)
  const [loadedSmoke, loadedFlames] = frame(true)
  assert.equal(loadedFlames, flames + roofFires.length)
  assert.ok(loadedSmoke > smoke)
  assert.deepEqual(frame(false), [smoke, flames])
})

test('offshore spray fans out when seen from either shore or sea', async (t) => {
  const server = await createServer({
    server: { middlewareMode: true, hmr: false, ws: false, watch: null },
    optimizeDeps: { noDiscovery: true },
  })
  t.after(() => server.close())
  t.mock.method(T.TextureLoader.prototype, 'loadAsync', async () => new T.Texture())
  const { effects } = await server.ssrLoadModule('/src/effects.ts')
  const { wrecks } = await import('../src/run.js')
  const scene = new T.Scene(), camera = new T.PerspectiveCamera()
  const tank = tankStub()
  const render = await effects(scene, () => 0, tank, camera, tank.clone(), new T.Mesh())
  const smoke = scene.children.find(o => o.isInstancedMesh && o.renderOrder === 1)
  const tanks = wrecks.map(() => ({ x: 0, z: 0, yaw: 0, hp: 1 }))
  for (const yaw of [0, Math.PI, Math.PI / 2]) {
    camera.rotation.y = yaw
    const heights = []
    const at = time => render(time, () => {}, { tanks, time, events: [{ time: 0, x: 0, z: 20 }], fresh: [], shells: [] },
      (x, y, z, width) => { if (width >= 0.04) heights.push(y) })
    at(0.6)
    let outward = 0
    for (let i = 0; i < smoke.count; i++) {
      const matrix = new T.Matrix4()
      smoke.getMatrixAt(i, matrix)
      const [x, y, z] = matrix.elements.slice(12)
      if (Math.abs(z - 20) > 4 || y < 0.6) continue
      if (x * matrix.elements[4] + (z - 20) * matrix.elements[6] > 0) outward++
    }
    assert.ok(outward >= 10, 'outward jets at yaw ' + yaw + ' = ' + outward)
    const crest = Math.max(...heights)
    assert.ok(crest > 3)
    heights.length = 0
    at(1.82)
    assert.ok(heights.length && Math.max(...heights) < crest)
    heights.length = 0
    at(2.05)
    assert.equal(heights.length, 0)
  }
  const { Battle } = await server.ssrLoadModule('/src/battle.js')
  const battle = new Battle(wrecks)
  battle.strike(0, 0, battle.tanks[0])
  battle.time = 0.6
  let drops = 0
  render(0.6, () => {}, battle, () => drops++, false)
  assert.equal(drops, 0, 'a vehicle hit in shallow water must not emit wave spray')
})

test('garden hedges shelter all three villages without growing into roads or eaves', async t => {
  const server = await createServer({
    server: { middlewareMode: true, hmr: false, ws: false, watch: null },
    optimizeDeps: { noDiscovery: true },
  })
  t.after(() => server.close())
  const { gardens, oakClearance } = await server.ssrLoadModule('/src/inland.ts')
  const { isLane, villages } = await import('../src/inland-layout.js')
  assert.ok(gardens?.length > 0)
  for (const [a, b] of villages) {
    const nearby = gardens.filter(({ x, z }) => Math.hypot(x - a, z - b) < 46)
    assert.ok(nearby.filter(p => p.tree).length >= 3, 'missing orchard near ' + a)
    assert.ok(nearby.filter(p => !p.tree).length >= 20, 'missing hedgerow near ' + a)
  }
  let triangles = 0
  for (const { x, z, scale, tree } of gardens) {
    assert.ok(!isLane(x, z, tree ? 2 : scale * 1.6))
    if (tree) assert.ok(scale <= oakClearance(x, z))
    triangles += tree ? 1946 : 288
  }
  assert.ok(triangles < 115000, 'garden triangles ' + triangles)
})

test('the bluff hides a whole batch only below its crest and clear of gaps', () => {
  const ridge = new T.PlaneGeometry(80, 8, 80, 2).rotateX(-Math.PI / 2).translate(0, 0, -90)
  const p = ridge.attributes.position
  for (let i = 0; i < p.count; i++) p.setY(i, Math.abs(p.getX(i) - 18) <= 3 ? 0 : 9)
  const tree = new T.Mesh(new T.BoxGeometry(1, 8, 1))
  tree.position.set(0, 4, -120)
  const gap = tree.clone()
  gap.position.x = 36
  const camera = new T.PerspectiveCamera(90, 2, 0.1, 200)
  camera.position.set(0, 2, -60)
  const cull = coastVisibility([], [tree, gap], new T.DirectionalLight(), ridge)
  cull(camera)
  assert.equal(tree.visible, false)
  assert.equal(gap.visible, true)
  camera.position.y = 16
  cull(camera)
  assert.equal(tree.visible, true)
})

test('inland views skip beach batches behind the bluff but retain low passes and tall silhouettes', () => {
  const ridge = new T.PlaneGeometry(100, 8, 100, 2).rotateX(-Math.PI / 2).translate(0, 0, -90)
  const p = ridge.attributes.position
  for (let i = 0; i < p.count; i++) p.setY(i, Math.abs(p.getX(i) - 18) < 5 ? 0 : 9)
  const details = [0, 36, -15].map((x, i) => {
    const mesh = new T.Mesh(new T.BoxGeometry(1, i === 2 ? 28 : 6, 1))
    mesh.position.set(x, 3, -60)
    return mesh
  })
  const camera = new T.PerspectiveCamera(90, 2, 0.1, 200)
  camera.rotation.y = Math.PI
  camera.position.set(0, 7, -120)
  const cull = coastVisibility([], details, new T.DirectionalLight(), ridge)
  cull(camera)
  assert.deepEqual(details.map(o => o.visible), [false, true, true])
  camera.position.y = 20
  cull(camera)
  assert.ok(details.every(o => o.visible))
})

test('all landing sectors have a fine wave grid and foam around hulls and obstacles', async t => {
  const server = await createServer({
    server: { middlewareMode: true, hmr: false, ws: false, watch: null },
    optimizeDeps: { noDiscovery: true },
  })
  t.after(() => server.close())
  const { channel, surfDistances, shipWakes } = await server.ssrLoadModule('/src/sea.ts')
  const { craft } = await import('../src/run.js')
  const { geometry } = channel(new T.Scene(), new T.Texture(), new T.Texture(), () => 0).mesh
  assert.ok(geometry.index.count <= 416 * 228 * 6)
  const p = geometry.attributes.position
  for (let i = 1; i <= geometry.parameters.widthSegments; i++) {
    if (p.getX(i) > -185 && p.getX(i-1) < 185)
      assert.ok(p.getX(i) - p.getX(i-1) < 0.71, 'coarse waves near x=' + p.getX(i))
  }
  const wakes = shipWakes()
  const hull = new T.Group()
  hull.position.set(0, 0, 80)
  wakes.stamp(hull, 6, 3, 10)
  hull.position.set(60, 0, 80)
  hull.rotation.y = Math.PI / 2
  wakes.stamp(hull, 6, 3, 10)
  const { data: foam, width: w, height: h } = wakes.map.image
  const value = (x,z) => foam[Math.floor(z*h/288)*w + Math.floor((x/640+.5)*w)]
  for (let v=-3; v<14; v+=.5) {
    const edge = 1.5 + Math.max(v-6,0)*.32
    assert.ok(value(edge,80+v)>0 && value(-edge,80+v)>0, 'broken wake at '+v)
    assert.ok(value(60+v,80-edge)>0, 'rotated wake at '+v)
  }
  assert.ok(value(1.5,80)>value(2.5,80) && value(2.5,80)>0, 'foam should taper')
  assert.equal(value(5,80),0)
  assert.equal(value(0,70),0)
  assert.equal(value(4.7,98),0)
  const legs = [[-126,1],[-124,1],[-125,2]]
  const { data, width, height } = surfDistances(legs).image
  const sample = (x,z,c) => data[2*(Math.floor(z*height/48 + height/8)*width + Math.floor((x/416+.5)*width)) + c]
  for (const [x,z,yaw] of craft) {
    assert.ok(sample(x,z,0) < 48)
    assert.ok(Math.abs(sample(x+1.62*Math.cos(yaw),z-1.62*Math.sin(yaw),0)-128) < 8)
  }
  assert.ok(sample(52,10,0) < 50, "submerged wreck must interrupt the wave field")
  assert.equal(sample(-1.4,1.05,0),255, "moving hull must not leave a stationary imprint")
  for (const [x,z] of legs) assert.ok(sample(x,z,1) < 12)
  assert.ok(sample(-125,1,1) > 70, 'clear water between steel supports')
  // Clamp sampling beyond the atlas must extend clear water in all directions.
  for (let j = 0; j < height; j++) for (const i of [0,width-1]) {
    const k = 2 * (j * width + i)
    assert.equal(data[k] + data[k+1], 510)
  }
  for (const j of [0,height-1]) assert.ok(data.subarray(j*width*2, (j+1)*width*2).every(v => v === 255))
})

test('the close-up sleeve keeps folds under 9 cm per edge within its triangle budget', async () => {
  const data = await readFile('public/arms.glb')
  const gltf = JSON.parse(data.subarray(20, 20 + data.readUInt32LE(12)))
  gltf.materials = gltf.materials.map(() => ({}))
  data.fill(32, 20, 20 + data.readUInt32LE(12))
  data.write(JSON.stringify(gltf), 20)
  const { scene } = await new GLTFLoader().parseAsync(data.buffer.slice(data.byteOffset, data.byteOffset + data.length), '')
  const g = scene.getObjectByName('Cuff').geometry
  assert.ok(g.index.count <= 4500 * 3)
  const a = new T.Vector3(), b = new T.Vector3()
  for (let i = 0; i < g.index.count; i++) {
    a.fromBufferAttribute(g.attributes.position, g.index.getX(i))
    b.fromBufferAttribute(g.attributes.position, g.index.getX(i % 3 === 2 ? i - 2 : i + 1))
    assert.ok(a.distanceTo(b) < 0.09, 'long sleeve facet ' + a.distanceTo(b))
  }
})

test('rocky headlands taper into open water beyond the landing beaches', async t => {
  const server = await createServer({
    server: { middlewareMode: true, hmr: false, ws: false, watch: null },
    optimizeDeps: { noDiscovery: true },
  })
  t.after(() => server.close())
  const { ground } = await server.ssrLoadModule('/src/coast.ts')
  for (const side of [-1,1]) {
    for (let x = 0; x <= 190; x += 5) assert.ok(ground(side*x, 10) < -0.3)
    assert.ok(ground(side*280, -20) > 10, 'missing headland')
    if (side < 0) assert.ok(ground(-365, -28) < 0, 'bay behind Charlie')
    for (let x = 205; x < 865; x += 5) {
      assert.ok(ground(side*x, 38) < -0.5, 'blocked boat approach')
      assert.ok(ground(side*x, 45) < -1, 'exposed grid edge')
    }
  }
})

test('PA16-26 keeps the glTF normal direction and reuses the hull textures', async t => {
  const server = await createServer({ server: { middlewareMode: true, ws: false, watch: null }, optimizeDeps: { noDiscovery: true } })
  t.after(() => server.close())
  const { hullMaterial } = await server.ssrLoadModule('/src/coast.ts')
  const paint = new T.MeshStandardMaterial({
    map: new T.Texture(), normalMap: new T.Texture(), roughnessMap: new T.Texture(),
    normalScale: new T.Vector2(1, -1),
  })
  const rust = new T.Texture()
  const hull = hullMaterial(paint, rust)
  assert.equal(hull.normalMap, paint.normalMap)
  assert.deepEqual(hull.normalScale, paint.normalScale)
  const maps = new Set()
  for (const node of [hull.colorNode, hull.roughnessNode])
    node.traverse(n => { if (n.isTextureNode) maps.add(n.value) })
  assert.deepEqual(maps, new Set([paint.map, paint.roughnessMap, rust]), 'keep the worn markings in the original paint')
})

test('the landing craft keeps a detailed open hull with a lighter fleet view', async () => {
  const bytes = await readFile('public/transport.glb')
  const doc = JSON.parse(bytes.subarray(20, 20 + bytes.readUInt32LE(12)))
  const parts = doc.meshes.flatMap(m => m.primitives)
  assert.equal(parts.length, 4, 'one batch per material')
  for (const name of ['LCVP', 'cable']) {
    const part = parts.find(p => doc.materials[p.material].name === name)
    const full = doc.accessors[part.indices].count / 3
    const chain = part.extensions.TN_discrete_lod
    assert.ok(full >= (name === 'LCVP' ? 17000 : 8000))
    assert.equal(chain.lod0Triangles, full)
    assert.ok(chain.counts[0] < full * .65, 'first level should save at least 35%')
  }
})

test('only deployed trench sections ship and repeated beach props have lighter distant levels', async () => {
  const load = async file => {
    const bytes = await readFile('public/' + file + '.glb')
    return JSON.parse(bytes.subarray(20,20+bytes.readUInt32LE(12)))
  }
  const props = await load('props')
  for (const [name, full] of [['0',7266],['0.001',1829],['1',2180],['2',4004]]) {
    const part = props.meshes.find(mesh=>mesh.name===name).primitives[0]
    assert.equal(props.accessors[part.indices].count,full*3)
    const levels = part.extensions?.TN_discrete_lod
    assert.ok(levels?.counts.at(-1) <= Math.max(1500, full * .7), 'distant triangle budget for ' + name)
  }
  const trench = await load('trench-line')
  assert.deepEqual(trench.nodes.map(node=>node.name).sort(), [
    'bench', 'canopy', 'duckboards', 'revetment', 'straight', 'tin'
  ])
})

test('terrain scans ship only the geometry used by stoneBatch', async () => {
  for (const name of ['sand_rocks_small_01', 'coast_rocks_05', 'coast_land_rocks_03', 'coastal_cliff_02']) {
    const data = await readFile('public/' + name + '.glb')
    const scan = JSON.parse(data.subarray(20, 20 + data.readUInt32LE(12)))
    assert.equal(scan.images?.length ?? 0, 0, name)
    const part = scan.meshes[0].primitives[0]
    assert.deepEqual(Object.keys(part.attributes), ['POSITION'])
    assert.equal(scan.materials[part.material].name, name)
    assert.ok(scan.accessors[part.indices].count > 0)
  }
})

test('the bunker kit has embedded textures and ships only the assembled sites', async () => {
  const shipping = (await readFile('tools/web-assets.txt','utf8')).split(/\r?\n/)
  const kit = [
    'aerial','angled-wall','bunk-room','corner','corridor','damaged-wall','dogleg',
    'door','door-latch','door-slit','entrance','exhaust','gallery','hatch','hedgehog',
    'ladder','lookout','observation-ring','rubble','sandbags','shutter','shutter-open',
    'stack','stairs','trench-channel','vent','wall','west-post','wire-coil','wire-fence',
  ]
  const indexCount = doc => doc.meshes.flatMap(m => m.primitives).reduce((n,p) => n + doc.accessors[p.indices].count, 0)
  let indices = 0, images = 0
  const assembled = ['bunker','bunkers/lookout','bunkers/entrance','bunkers/west-post']
  for (const name of ['bunker', ...kit.map(part => 'bunkers/' + part)]) {
    const bytes = await readFile('public/' + name + '.glb')
    const doc = JSON.parse(bytes.subarray(20,20 + bytes.readUInt32LE(12)))
    assert.match(doc.asset.generator, /Blender/)
    assert.ok(doc.images.length && doc.images.every(image => image.bufferView !== undefined), name)
    assert.ok(!shipping.includes(name + '.glb'))
    if (name === 'bunkers/entrance') {
      // A white COLOR_0 channel passes a presence check but leaves the room unshaded.
      const start = 28 + bytes.readUInt32LE(12)
      for (const part of doc.meshes[0].primitives) {
        const color = doc.accessors[part.attributes.COLOR_0]
        assert.equal(color.componentType, 5126)
        assert.equal(color.type, 'VEC3')
        const view = doc.bufferViews[color.bufferView]
        const values = new Float32Array(bytes.buffer, bytes.byteOffset + start + (view.byteOffset ?? 0) + (color.byteOffset ?? 0), color.count * 3)
        assert.ok(values.some(v => v < .8), doc.materials[part.material].name+' lacks shade')
      }
    }
    if (assembled.includes(name)) {
      indices += indexCount(doc)
      images += doc.images.length
    }
  }
  assert.ok(shipping.includes('bluff-posts.glb'))
  const b = await readFile('public/bluff-posts.glb')
  const pack = JSON.parse(b.subarray(20,20+b.readUInt32LE(12)))
  for (const node of pack.nodes) {
    const parts = pack.meshes[node.mesh].primitives
    for (const part of parts) {
      const color = pack.accessors[part.attributes.COLOR_0]
      assert.ok(color?.normalized && color.type === 'VEC4' && color.componentType === 5121, node.name+' needs four-byte shading')
    }
  }
  assert.equal(indexCount(pack), indices)
  assert.ok(pack.images.length < images)
  assert.deepEqual(pack.nodes.map(n => n.name), assembled.map(path => path.split('/').pop()))
})

test('bunker aprons stay clear of earth and wire', async t => {
  const { bunkers } = await import('../src/inland-layout.js')
  const { beltAt } = await import('../src/cover.js')
  const server = await createServer({server:{middlewareMode:true,hmr:false,ws:false,watch:null},optimizeDeps:{noDiscovery:true}})
  t.after(() => server.close())
  const { ground } = await server.ssrLoadModule('/src/coast.ts')
  for (const x of [-4,0,4]) for (const z of [-96,-99,-101])
    assert.ok(ground(x,z) <= ground(0,-98)+.05, "radio floor at "+[x,z])
  for (const b of bunkers.filter(b=>b.i)) {
    for (const u of [-2,0,2]) for (const v of [3,4,5]) {
      const x=b.x+u*Math.cos(b.angle)+v*Math.sin(b.angle), z=b.z-u*Math.sin(b.angle)+v*Math.cos(b.angle)
      assert.ok(!beltAt(x,z), 'wire at '+[x,z])
      assert.ok(ground(x,z)<=ground(b.x,b.z)+.09, 'earth at '+[x,z])
    }
  }
})

test('a tank tracer starts at the animated muzzle, spans the path and disappears on impact', async t => {
  const server = await createServer({
    server: { middlewareMode: true, hmr: false, ws: false, watch: null },
    optimizeDeps: { noDiscovery: true },
  })
  t.after(() => server.close())
  t.mock.method(T.TextureLoader.prototype, 'loadAsync', async () => new T.Texture())
  const { effects } = await server.ssrLoadModule('/src/effects.ts')
  const { Battle } = await server.ssrLoadModule('/src/battle.js')
  const { wrecks } = await import('../src/run.js')
  const battle = new Battle(wrecks)
  const scene = new T.Scene(), round = new T.Mesh(), tank = tankStub()
  round.name = 'Round'
  const render = await effects(scene, () => 0, tank, new T.PerspectiveCamera(), tank.clone(), round)
  const frame = time => {
    battle.time = time
    render(time, () => {}, battle, () => {}, false)
  }
  battle.fire(0, 0, 22, -38, .4, undefined, undefined, 0)
  frame(0)
  const shot = scene.getObjectByName('Round')
  const start = scene.getObjectByName('Gun').localToWorld(new T.Vector3(2, 0, 0))
  assert.ok(shot.visible && shot.position.distanceTo(start) < .001)
  battle.tanks[0].x += 2
  frame(.2)
  assert.ok(Math.abs(shot.position.x - (start.x + 22)/2) < .001)
  assert.ok(shot.children[0].scale.y > 1)
  frame(.4)
  assert.ok(shot.position.distanceTo(new T.Vector3(22, 0, -38)) < .001)
  battle.shells.length = 0
  frame(.41)
  assert.ok(!shot.visible)
})
