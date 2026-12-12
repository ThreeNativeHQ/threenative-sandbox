import { existsSync, readFileSync } from 'node:fs'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Group, Vector3, PerspectiveCamera, DirectionalLight } from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { coastVisibility } from '../src/beach.js'
import { createServer } from 'vite'

test('falling rigs settle on inclined terrain, preserve limbs and reset for replay', async (t) => {
  const server = await createServer({
    server: { middlewareMode: true, ws: false, hmr: false, watch: null },
    optimizeDeps: { noDiscovery: true },
  })
  t.after(() => server.close())
  const { createRagdoll } = await server.ssrLoadModule('/src/ragdoll.ts')
  const { createCast } = await server.ssrLoadModule('/src/cast.ts')
  const data = readFileSync('public/blast.glb')
  const end = 20 + data.readUInt32LE(12)
  const json = JSON.parse(data.subarray(20, end))
  for (const name of ['Waist', 'Stump']) {
    const primitive = json.meshes.find(m => m.name === name).primitives[0]
    const material = json.materials[primitive.material]
    assert.ok(primitive.attributes.TEXCOORD_0 != null && material.normalTexture)
    assert.ok(material.pbrMetallicRoughness.baseColorTexture && material.pbrMetallicRoughness.metallicRoughnessTexture)
  }
  // Node has no ImageBitmap decoder. Exercise the real geometry without the textures.
  json.materials = json.materials.map(() => ({}))
  data.fill(32, 20, end)
  data.write(JSON.stringify(json), 20)
  const trauma = (await new GLTFLoader().parseAsync(data.buffer.slice(data.byteOffset, data.byteOffset + data.length), '')).scene
  assert.ok(trauma.getObjectByName('Round').geometry.attributes.color)
  const ground = (x, z) => 4 + 0.13 * x - 0.09 * z
  assert.equal(createRagdoll(new Group(), ground), null)
  for (const path of ['public/field.glb', 'public/ranger.glb', 'public/local/defender.glb']) {
    await t.test(path, { skip: !existsSync(path) }, async () => {
      const data = readFileSync(path)
      const end = 20 + data.readUInt32LE(12)
      const json = JSON.parse(data.subarray(20, end))
      json.materials = json.materials.map(() => ({}))
      data.fill(32, 20, end)
      data.write(JSON.stringify(json), 20)
      const { scene, animations } = await new GLTFLoader().parseAsync(
        data.buffer.slice(data.byteOffset, data.byteOffset + data.length),
        '',
      )
      if (path !== 'public/local/defender.glb') {
        const { fallen } = await server.ssrLoadModule('/src/fallen.ts')
        const beach = new Group()
        const { meshes: batches, update } = fallen(beach, ground, { scene }, trauma)
        assert.equal(batches?.length, beach.children.length)
        const helmets = beach.getObjectByName('Loose helmets')
        assert.ok(helmets, 'missing helmets along the crossing')
        const shell = helmets.geometry.attributes.position
        if (path === 'public/ranger.glb')
          assert.equal(shell.count, 13 * scene.getObjectByName('DrawCall_1_DrawCall_1022_Material_#5967_0').geometry.attributes.position.count)
        const gaps = new Map()
        for (let i = 0; i < shell.count; i++) {
          const x = shell.getX(i), z = shell.getZ(i)
          const key = Math.floor(i * 13 / shell.count)
          gaps.set(key, Math.min(gaps.get(key) ?? Infinity, shell.getY(i) - ground(x, z)))
        }
        assert.equal(gaps.size, 13)
        assert.ok([...gaps.values()].every(gap => gap < 0 && gap > -0.06), 'helmet floats or sinks')
        const eye = new PerspectiveCamera(68, 16 / 9, .05, 500)
        const cull = coastVisibility([], batches, new DirectionalLight())
        const groups = batches.filter(mesh => mesh.isInstancedMesh)
        const { position, color } = batches.find(mesh => !mesh.isInstancedMesh).geometry.attributes
        const centers = groups.flatMap(mesh => Array.from({ length: mesh.count }, (_, i) =>
          new Vector3().fromArray(mesh.instanceMatrix.array, i * 16 + 12)))
        assert.ok(centers.every(c => c.z <= -3), 'loose figure inside the swash')
        let trail = false
        for (let j = 0; j < color.count; j++) {
          if (color.getX(j) - color.getY(j) < 0.25) continue
          const x = position.getX(j), z = position.getZ(j)
          assert.ok(Math.abs(position.getY(j) - ground(x, z) - 0.023) < 0.0001)
          if (Math.abs(x) < 8 && z > -12 && centers.every(c => Math.hypot(c.x - x, c.z - z) > 1.5)) trail = true
        }
        assert.ok(trail, 'landing lacks a visible stain beyond the figure footprint')
        const count = () => groups.reduce((n,mesh) => n + (mesh.visible ? mesh.count : 0), 0)
        const all = groups.reduce((n,mesh) => n + mesh.count, 0)
        const initial = groups.map(mesh => mesh.instanceMatrix.array.slice())
        if (path === 'public/field.glb') assert.equal(groups.length, 6)
        eye.position.set(0, 22, -86)
        update(cull(eye))
        assert.equal(count(), groups.filter((_, i) => initial[i].some((z, k) => k % 16 === 14 && z < -100)).length, 'only the two trench figures should remain beyond the radio post')
        eye.position.set(0, 22, -108)
        update(cull(eye))
        assert.ok(batches.every(mesh => !mesh.visible), 'beach submitted beyond the trenches')
        eye.position.set(0, 1.7, 24)
        update(cull(eye))
        assert.ok(count() > 0 && count() < all, 'landing should skip off-screen flank figures')
        eye.position.set(0, 180, 100)
        eye.lookAt(0, 4, -30)
        update(cull(eye))
        assert.equal(count(), all, 'overview should restore both flanks')
        groups.forEach((mesh,i) => assert.deepEqual(mesh.instanceMatrix.array, initial[i]))
        const versions = groups.map(mesh => mesh.instanceMatrix.version)
        update(cull(eye))
        assert.deepEqual(groups.map(mesh => mesh.instanceMatrix.version), versions)
        const lowest = [Infinity, Infinity, Infinity, Infinity]
        for (const mesh of beach.children) {
          if (!mesh.isInstancedMesh) continue
          const p = mesh.geometry.attributes.position
          const indices = mesh.geometry.index
          for (let k = 0; k < indices.count; k += 3) {
            const ids = [indices.getX(k), indices.getX(k+1), indices.getX(k+2)]
            if (ids.every(i => p.getZ(i) < -0.25))
              assert.ok(ids.every(i => p.getX(i) * p.getX(ids[0]) >= 0), 'triangle bridges lower legs')
          }
          for (let j = 0; j < p.count; j++) {
            assert.ok(Math.hypot(p.getX(j), p.getY(j), p.getZ(j)) <= 1.5, "fallen figure exceeds its visibility radius")
            const limb = p.getZ(j) < -0.7 ? 0 : Math.abs(p.getX(j)) > 0.48 ? 2 : -1
            if (limb < 0) continue
            const index = limb + Number(p.getX(j) > 0)
            lowest[index] = Math.min(lowest[index], p.getY(j))
          }
        }
        for (const y of lowest) assert.ok(y >= -0.07 && y <= 0.01, 'boot or hand clearance ' + y)
      }
      const root = new Group().add(scene)
      scene.scale.setScalar(0.252)
      scene.rotation.y = Math.PI
      root.position.set(4, ground(4, 7), 7)
      const pose = createCast(scene, animations)
      const hips = scene.getObjectByName('Hips')
      const knee = scene.getObjectByName('Shin1')
      const thigh = scene.getObjectByName('Thigh1')
      const at = (bone) => bone.getWorldPosition(new Vector3())
      const world = new Group().add(root)
      const body = scene.getObjectsByProperty('isSkinnedMesh', true).find(o => o.name.startsWith('DrawCall_0'))
      const original = body.geometry
      for (const wound of ['leg', 'waist', 'burst']) {
        pose({ action: 'Run', phase: .4, elapsed: .43 }, 1/60)
        const read = t.mock.method(original.index, 'getX')
        const sample = t.mock.method(body, 'getVertexPosition')
        const fall = createRagdoll(root, ground, 3, 0, 3, undefined, trauma, wound, 1)
        assert.equal(read.mock.callCount(), 0, 'do not scan the triangle index during a fall')
        const ids = sample.mock.calls.map(call => call.arguments[0])
        assert.equal(ids.length, new Set(ids).size, 'skin each shared vertex once')
        read.mock.restore()
        sample.mock.restore()
        const parts = world.children.filter(o => o.name === 'Detached uniform')
        assert.equal(parts.length, wound === 'burst' ? 2 : 1)
        for (const part of parts) assert.ok(part.position.distanceTo(at(hips)) < 1, "fragment separated away from its rig")
        assert.equal(parts.reduce((n, m) => n + m.geometry.attributes.position.count,
          body.geometry.index.count), original.index.count)
        assert.ok(hips.getObjectByName(wound === 'leg' ? 'Stump' : 'Waist'))
        for (let i = 0; i < 361 && !fall(1/60); i++);
        for (const part of parts) {
          assert.ok(part.position.distanceTo(fall.center) > .5)
          const v = new Vector3(), p = part.geometry.attributes.position
          let gap = Infinity
          for (let j=0; j<p.count; j++) {
            part.localToWorld(v.fromBufferAttribute(p, j))
            gap = Math.min(gap, v.y-ground(v.x,v.z))
          }
          assert.ok(Math.abs(gap + .02) < .001)
        }
        const pool = world.getObjectByName('Blast stain')
        assert.ok(pool)
        const surface = pool.geometry.attributes.position
        for (let j = 0; j < surface.count; j++)
          assert.ok(Math.abs(surface.getY(j) - ground(surface.getX(j), surface.getZ(j)) - .018) < .001)
        fall.reset()
        assert.equal(body.geometry, original)
        assert.deepEqual(world.children, [root])
      }
      for (const [angle, action] of [
        [-0.4, 'Run'],
        [1.7, 'Crouch'],
        [3, 'Walk'],
      ]) {
        root.rotation.y = angle
        pose({ action, phase: 0.4, elapsed: 0.43 }, 1 / 60)
        const start = at(hips)
        const length = at(knee).distanceTo(at(thigh))
        const fall = createRagdoll(root, ground, 0.48, 0.3)
        for (let i = 0; i < 15; i++) assert.equal(fall(1 / 60), false)
        assert.ok(at(hips).distanceTo(start) > 0.02)
        let ticks = 15
        while (!fall(1 / 60) && ticks < 240) ticks++
        assert.ok(ticks < 240)
        const rest = at(hips)
        assert.ok(Math.abs(at(knee).distanceTo(at(thigh)) - length) < 0.001)
        assert.ok(rest.y - ground(rest.x, rest.z) < 0.35)
        assert.ok(fall(1 / 60))
        assert.deepEqual(rest, at(hips))
        const vertex = new Vector3()
        let floor = Infinity,
          top = -Infinity
        for (const mesh of scene.getObjectsByProperty('isSkinnedMesh', true)) {
          if (!mesh.visible) continue
          mesh.updateWorldMatrix(true, false)
          for (let i = 0; i < mesh.geometry.attributes.position.count; i++) {
            mesh.getVertexPosition(i, vertex).applyMatrix4(mesh.matrixWorld)
            const height = vertex.y - ground(vertex.x, vertex.z)
            floor = Math.min(floor, height)
            top = Math.max(top, height)
          }
        }
        assert.ok(floor > -0.1 && floor < 0.06 && top < 0.8, action + ' ' + JSON.stringify({ floor, top }))
        fall.reset()
        assert.ok(at(hips).distanceTo(start) < 1e-6)
      }
    })
  }
})

test('falls stop at cover, drag in the surf, drop the rifle on the ground and expose the pelvis', async (t) => {
  const server = await createServer({ server: { middlewareMode: true, ws: false, hmr: false, watch: null }, optimizeDeps: { noDiscovery: true } })
  t.after(() => server.close())
  const { createRagdoll } = await server.ssrLoadModule('/src/ragdoll.ts')
  const { createCast } = await server.ssrLoadModule('/src/cast.ts')
  const data = readFileSync('public/field.glb')
  const end = 20 + data.readUInt32LE(12)
  const json = JSON.parse(data.subarray(20, end))
  json.materials = json.materials.map(() => ({}))
  data.fill(32, 20, end)
  data.write(JSON.stringify(json), 20)
  const buffer = data.buffer.slice(data.byteOffset, data.byteOffset + data.length)
  async function soldier(ground, phase = 0.4) {
    const { scene, animations } = await new GLTFLoader().parseAsync(buffer.slice(0), '')
    const world = new Group()
    const root = new Group().add(scene)
    world.add(root)
    scene.scale.setScalar(0.252)
    scene.rotation.y = Math.PI
    root.position.set(0, ground(0, 0), 0)
    createCast(scene, animations)({ action: 'Run', phase, elapsed: 0.43 }, 1 / 60)
    return { world, root, hips: scene.getObjectByName('Hips') }
  }
  const runner = await soldier(() => 0)
  const hand = runner.root.getObjectByName('Hand1')
  const start = hand.getWorldPosition(new Vector3())
  const collapse = createRagdoll(runner.root, () => 0, 0, -1.2, 0.3)
  collapse(1 / 60)
  const jump = hand.getWorldPosition(new Vector3()).distanceTo(start)
  assert.ok(jump < 0.075, 'wrist snapped on release by ' + jump)
  for (let i = 1; i < 30; i++) collapse(1 / 60)
  assert.ok(collapse.center.z < 0, 'fall reversed direction')
  const settle = (fall) => { for (let i = 0; i < 600 && !fall(1 / 60); i++); }
  // A wall 0.8 m to the side of a blast throw.
  const land = () => 0
  const tucked = await soldier(land, 0.8)
  const backward = createRagdoll(tucked.root, land, 0, 1.2, 0.3)
  settle(backward)
  assert.ok(backward.center.y < 0.35, 'folded legs held hips off the ground')
  const walled = await soldier(land)
  const fall = createRagdoll(walled.root, land, 6, 0, 2, (p) => { if (p.x > 0.8) p.x = 0.8 })
  settle(fall)
  assert.ok(walled.hips.getWorldPosition(new Vector3()).x <= 0.8 + 1e-6, 'the body passed through the wall')
  assert.ok(fall.center.distanceTo(walled.hips.getWorldPosition(new Vector3())) < 1e-6)
  // The same throw carries less far through water than over sand.
  const dry = await soldier(land)
  settle(createRagdoll(dry.root, land, 3, 0, 2))
  const seabed = () => -1.2
  const wet = await soldier(seabed)
  settle(createRagdoll(wet.root, seabed, 3, 0, 2))
  const travel = (s) => s.hips.getWorldPosition(new Vector3()).x
  assert.ok(travel(wet) < travel(dry) - 0.3, 'water did not drag: ' + [travel(wet), travel(dry)])
  // The rifle lands next to the body and goes away on reset.
  const armed = await soldier(land)
  const drop = createRagdoll(armed.root, land, 1, 0.5, 1)
  const rifle = armed.world.children.find((o) => o !== armed.root)
  assert.ok(rifle, 'no dropped rifle')
  settle(drop)
  assert.ok(rifle.position.y < 0.1 && rifle.position.y > 0, 'rifle rests at ' + rifle.position.y)
  drop.reset()
  assert.ok(!rifle.parent)
})
