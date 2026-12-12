import { existsSync, readFileSync } from 'node:fs'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { Box3, Group, Vector3 } from 'three'
import { createServer } from 'vite'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Run, blocks } from '../src/run.js'
import { solids, villages } from '../src/inland-layout.js'

test('permanent wreck fires stay on the beach or in the landing shallows', () => {
  for (const { x, z, hp } of new Run().battle.tanks)
    if (!hp) assert.ok(z < 15, 'fire without a vehicle at ' + [x, z])
})

test('vehicles advance, take damage and explode once, retry restores the fleet', () => {
  const r = new Run(),
    b = r.battle
  const live = b.tanks.filter((t) => t.hp > 0)
  assert.ok(live.some((t) => t.enemy) && live.some((t) => !t.enemy))
  const starts = live.map((t) => [t.x, t.z])
  const seen = new Set()
  const damaged = new Set()
  for (let tick = 0; tick < 3800; tick++) {
    r.advance(1 / 60, 0, 0)
    for (const t of live) if (t.hp > 0 && t.hp < 3) damaged.add(t)
    for (const e of b.events) if (e.kind === 'explosion') seen.add(e)
  }
  live.forEach((t, i) => {
    assert.notDeepEqual([t.x, t.z], starts[i])
    assert.ok(damaged.has(t))
    assert.equal(t.hp, 0)
    assert.ok([...seen].some((e) => e.x === t.x && e.z === t.z && e.time === t.destroyedAt))
  })
  assert.equal(seen.size, live.length)
  assert.deepEqual(
    new Run().battle.tanks.filter((t) => t.hp).map((t) => [t.x, t.z]),
    starts,
  )
})

test('bunkers fire intermittently and nearby troops on both sides react', () => {
  const r = new Run(),
    b = r.battle,
    shots = new Set(),
    sides = new Set()
  for (let tick = 0; tick < 3000; tick++) {
    r.advance(1 / 60, 0, 0)
    for (const e of b.events) if (e.kind === 'bunker') shots.add(e)
    for (const t of b.troops) if (t.mode === 'evade') sides.add(t.enemy)
  }
  assert.ok(shots.size >= 6 && shots.size < 30)
  assert.deepEqual(sides, new Set([true, false]))
})

test('time out freezes combat', () => {
  const r = new Run()
  r.advance(100, 0, 0)
  const frozen = structuredClone({ ...r.battle })
  r.advance(1, 0, 0)
  assert.deepEqual({ ...r.battle }, frozen)
})

test('moving vehicles block at current position, vacating their original spot', () => {
  const r = new Run(),
    vehicle = r.battle.tanks[1]
  for (let tick = 0; tick < 400; tick++) r.advance(1 / 60, 0, 0)
  r.x = 25
  r.z = -41
  r.advance(1 / 60, 0, 0)
  assert.equal(r.z, -41)
  for (let tick = 0; tick < 100; tick++) r.advance(1 / 60, 0, -1)
  assert.equal(r.z, vehicle.z + 3.61)
})

test('regrouping troops spread across the beach and stay clear of the player', () => {
  const r = new Run()
  r.x = -1.06
  r.z = 21.65
  r.advance(1 / 60, 0, 0)
  const lead = r.battle.troops[0]
  assert.ok(Math.hypot(r.x - lead.x, r.z - lead.z) > 0.8)
  for (let tick = 0; tick < 2400; tick++) r.advance(1 / 60, 0, 0)
  const line = r.battle.troops.filter((t) => t.mode === 'regroup').map((t) => t.z)
  assert.ok(Math.max(...line) - Math.min(...line) > 5)
})

test('village patrols cross the squares without entering buildings or the player', () => {
  const r = new Run()
  const patrols = r.battle.troops.slice(33)
  assert.equal(patrols.length, villages.length * 4)
  r.x = patrols[0].x
  r.z = patrols[0].z
  const paths = patrols.map(() => new Set())
  for (let tick = 0; tick < 1200; tick++) {
    r.advance(1 / 30, 0, 0)
    patrols.forEach(({ x, z, enemy }, i) => {
      const [a, b] = villages[Math.floor(i / 4)]
      assert.equal(enemy, i % 4 !== 0)
      assert.ok(Math.hypot(x - a, z - b) < 10)
      assert.ok(Math.hypot(x - r.x, z - r.z) > 1.14)
      assert.ok(!solids.some(([u, v, w, d]) => Math.abs(x - u) < w + 0.3 && Math.abs(z - v) < d + 0.3))
      paths[i].add(Math.floor(x))
    })
  }
  assert.ok(paths.every((path) => path.size > 4))
})

test('patrols turn gradually and match their travel to the walking clip', () => {
  const b = new Run().battle
  const t = b.troops[34]
  Object.assign(t, { offset: 2, phase: 0, side: 1, yaw: -Math.PI / 2, x: t.home + 4 })
  let distance = 0
  for (let tick = 0; tick < 100; tick++) {
    const { x, z, yaw } = t
    b.advance(1 / 60, { x: 0, z: 0 })
    assert.equal(t.action, 'Walk')
    assert.ok(Math.abs(t.yaw - yaw) < 0.15, 'patrol snapped around')
    distance += Math.hypot(t.x - x, t.z - z)
  }
  assert.ok(Math.sin(t.yaw) > 0.9)
  const step = distance * Math.PI / t.phase
  assert.ok(step > 0.45 && step < 0.61, 'step length ' + step)
})

test('both sides vary their movement and plant their feet for each gesture', () => {
  const b = new Run().battle
  // Exercise the complete animation cycles without losing the actors mid-test.
  b.strike = () => {}
  b.rand = () => 0.999
  const states = b.troops.map(() => new Set())
  for (let tick = 0; tick < 80 * 30; tick++) {
    const before = b.troops.map(({ x, z }) => [x, z])
    b.advance(1 / 30, { x: 0, z: 0 })
    b.troops.forEach(({ x, z, action }, i) => {
      states[i].add(action)
      assert.equal(x !== before[i][0] || z !== before[i][1], action === 'Walk' || action === 'Run')
    })
  }
  for (const enemy of [false, true]) {
    const side = states.filter((_, i) => b.troops[i].enemy === enemy)
    assert.deepEqual(new Set(side.flatMap((s) => [...s])), new Set(['Walk', 'Run', 'Crouch', 'Idle', 'Throw', 'Aim', 'Rifle', 'Burst']))
    for (const [i, actions] of states.entries()) {
      const t = b.troops[i]
      if (t.enemy !== enemy) continue
      if (t.rushing) {
        assert.ok(actions.has('Run') && actions.has('Crouch'))
        assert.ok(!actions.has('Idle') && !actions.has('Walk'))
      } else assert.ok(actions.size >= 5)
    }
  }
})

for (const file of ['public/field.glb', 'public/ranger.glb', 'public/local/defender.glb'])
test(file + ' clips keep the planted boot grounded while blending', { skip: file !== 'public/field.glb' && !existsSync(file) }, async (t) => {
  const server = await createServer({
    server: { middlewareMode: true, hmr: false, ws: false, watch: null },
    optimizeDeps: { noDiscovery: true },
  })
  t.after(() => server.close())
  const { createCast } = await server.ssrLoadModule('/src/cast.ts')
  const data = readFileSync(file)
  const end = 20 + data.readUInt32LE(12)
  const json = JSON.parse(data.subarray(20, end))
  json.materials = json.materials.map(() => ({}))
  data.fill(32, 20, end)
  data.write(JSON.stringify(json), 20)
  const { scene, animations } = await new GLTFLoader().parseAsync(data.buffer.slice(data.byteOffset, data.byteOffset + data.length), '')
  const pose = createCast(scene, animations)
  const body = scene.getObjectsByProperty('isSkinnedMesh', true).find((mesh) => mesh.name.startsWith('DrawCall_0'))
  if (file === 'public/field.glb') {
    assert.ok(body.geometry.attributes.uv, 'missing canvas texture coordinates')
    assert.ok(body.geometry.attributes.color, 'missing field cloth colors')
    assert.ok(body.geometry.index.count <= 30000, 'uniform exceeds 10k triangles')
  }
  const vertex = new Vector3()
  for (const action of ['Run', 'Walk', 'Crouch', 'Aim', 'Rifle', 'Burst', 'Idle', 'Throw']) {
    assert.ok(animations.some((clip) => clip.name === action), action)
    for (let tick = 0; tick <= 12; tick++) {
      pose({ action, phase: tick * 0.1, elapsed: tick / 60 }, 1 / 60)
      scene.updateMatrixWorld(true)
      let floor = Infinity
      for (let i = 0; i < body.geometry.attributes.position.count; i++) {
        body.getVertexPosition(i, vertex).applyMatrix4(body.matrixWorld)
        floor = Math.min(floor, vertex.y * 0.252)
      }
      assert.ok(Math.abs(floor) < 0.025, action + ' floor ' + floor)
    }
  }
  const root = new Group().add(scene)
  scene.rotation.y = Math.PI
  scene.scale.setScalar(0.252)
  const hips = scene.getObjectByName('Hips')
  for (const prone of [0, .25, .5, .75, 1, .75, .5, .25, 0]) {
    const skin = t.mock.method(body, 'getVertexPosition')
    pose({ action: 'Crouch', phase: 0, elapsed: .3, prone }, 1 / 60, new Vector3(0,1,0))
    if (file === 'public/field.glb') assert.equal(skin.mock.callCount(), 0, 'rigid knees share the shin and thigh transforms')
    skin.mock.restore()
    scene.updateMatrixWorld(true)
    // The local ranger's head and helmet are separate from the body mesh.
    const box = new Box3()
    for (const part of scene.getObjectsByProperty('isSkinnedMesh', true)) {
      if (!part.name.startsWith('DrawCall_')) continue
      part.computeBoundingBox()
      box.union(part.boundingBox.clone().applyMatrix4(part.matrixWorld))
    }
    assert.ok(Math.abs(box.min.y) < .03, 'dive contact ' + box.min.y)
    if (prone === 1) {
      const head = scene.getObjectByName('Neck') ?? scene.getObjectByName('Chest')
      const look = new Vector3(0,0,1).transformDirection(head.matrixWorld)
      assert.ok(look.z < -.94, 'prone gaze should face forward, vertical component ' + look.y)
      let crown = 0
      for (const part of scene.getObjectsByProperty('isSkinnedMesh', true)) {
        const {position, skinIndex, skinWeight} = part.geometry.attributes
        for (let i = 0; i < position.count; i++) {
          if (position.getY(i) < 6.5 || Math.abs(position.getX(i)) > .36) continue
          if (part.skeleton.bones[skinIndex.getY(i)] !== head || skinWeight.getY(i) !== 1) continue
          crown = Math.max(crown, part.getVertexPosition(i, vertex).applyMatrix4(part.matrixWorld).y)
        }
      }
      assert.ok(crown > .45, 'helmet clears ground ' + crown)
      assert.ok(box.max.y < .72 && box.max.z-box.min.z > 1.6)
    } else if (!prone) {
      assert.ok(box.max.y > 1.2)
      assert.equal(scene.getObjectByName('Neck')?.rotation.x || 0, 0)
    }
  }
  const chest = scene.getObjectByName('Chest')
  pose({ action: 'Run', phase: 0, elapsed: 1, rushing: true }, 1/60)
  assert.ok(chest.rotation.x > .44, 'exposed sprint leans into the bound')
  // Sprint has one support and one flight phase per step.
  const clearance = []
  for (let frame = 0; frame < 24; frame++) {
    const feet = pose({ action: 'Run', phase: frame*Math.PI/12, elapsed: 1, rushing: true }, 1/45, new Vector3(0,1,0))
    clearance.push(Math.min(...feet.map(f => f.y)))
  }
  assert.ok(Math.min(...clearance) < .001 && Math.max(...clearance) > .04)
  // A contact can interrupt the previous crossfade before it finishes.
  const previousPose = chest.quaternion.clone()
  for (const action of ['Crouch','Run','Crouch','Run','Crouch']) {
    pose({ action, phase: 23*Math.PI/12, elapsed: 0, rushing: true }, 1/60, new Vector3(0,1,0))
    const jump = previousPose.angleTo(chest.quaternion)
    assert.ok(jump < .12, 'interrupted blend snapped by ' + jump)
    previousPose.copy(chest.quaternion)
  }
  const bank = new Vector3(0, 1, .6)
  pose({ action: 'Crouch', phase: 0, elapsed: .3, prone: 1 }, 1 / 60, bank)
  scene.updateMatrixWorld(true)
  const shoulder = scene.getObjectByName('Arm1').getWorldPosition(vertex).dot(bank)
  assert.ok(shoulder < .48 && shoulder > .15, 'shoulder clearance on bank ' + shoulder)
  for (const action of ['Run', 'Walk']) {
    const flat = new Vector3(0, 1, 0)
    const cyclesPerSecond = action === 'Run' ? 2.45 / 1.9 : 1.25 / 1.1
    let last
    for (let tick = 0; tick <= 120; tick++) {
      pose({ action, phase: tick * cyclesPerSecond * Math.PI / 30, elapsed: 1 }, 1 / 60, flat)
      const y = hips.getWorldPosition(vertex).y
      if (last !== undefined) assert.ok(Math.abs(y - last) < 0.03, action + ' hip jump ' + Math.abs(y - last))
      last = y
    }
  }
  // The two closest allies start waist-deep. Measure reversals as well as peak travel.
  const seabed = new Vector3(0, 1, .041)
  let previous, velocity
  for (let tick = 0; tick < 120; tick++) {
    const phase = tick * 2.45 / 1.9 * Math.PI / 30
    const feet = pose({ action: 'Run', phase, elapsed: 1 }, 1 / 60, seabed, .8)
    const y = hips.getWorldPosition(vertex).y
    const dy = y - (previous ?? y)
    if (tick > 2) {
      assert.ok(Math.abs(dy) < .008, 'wading hip jump ' + dy)
      assert.ok(Math.abs(dy - velocity) < .003, 'wading reversal ' + (dy - velocity))
    }
    assert.ok(Math.abs(feet[0].hip.y - y) < .01, 'wake follows the wading hip')
    previous = y
    velocity = dy
  }
  const slope = new Vector3(-0.13, 1, 0.09)
  for (const phase of [2.2, 2.2 + Math.PI]) {
    const feet = pose({ action: 'Walk', phase, elapsed: 1 }, 1 / 60, new Vector3(0, 1, 0))
    const center = (feet[0].hip.x + feet[1].hip.x) / 2
    const planted = feet.find(foot => foot.y < 0.001)
    assert.ok(center * Math.sign(planted.x) > 0.015, 'weight shifts toward planted foot')
  }
  for (const action of ['Run', 'Walk', 'Crouch', 'Aim', 'Rifle', 'Burst', 'Idle', 'Throw']) {
    for (let tick = 0; tick < 48; tick++) {
      const phase = tick * Math.PI / 24
      root.rotation.y = phase
      const feet = pose({ action, phase, elapsed: tick / 60 }, 1 / 60, slope)
      root.updateMatrixWorld(true)
      let clearance = Infinity
      let contact = Infinity
      const p = body.geometry.attributes.position
      for (let i = 0; i < p.count; i++) {
        if (p.getY(i) > 0.3) continue
        body.getVertexPosition(i, vertex).applyMatrix4(body.matrixWorld)
        const gap = vertex.dot(slope)
        clearance = Math.min(clearance, gap)
        if (gap < 0.012) for (const foot of feet)
          if (foot.y < 0.001) contact = Math.min(contact, Math.hypot(foot.x - vertex.x, foot.z - vertex.z))
      }
      assert.ok(Math.abs(clearance) < 0.006, action + ' slope clearance ' + clearance)
      // Even on a flat sole with only perimeter vertices, the planted tread must
      // reach the inner 8.5 cm of the contact shadow.
      assert.ok(contact < 0.085, action + ' shadow misses the planted sole by ' + contact)
      assert.equal(feet.length, 2)
      const knees = body.skeleton.bones.filter(bone => bone.name.startsWith('Shin'))
      for (const [i, foot] of feet.entries()) {
        assert.ok(foot.knee?.distanceTo(knees[i].getWorldPosition(vertex)) < 1e-5, 'spray knee follows pose')
        assert.ok(foot.hip?.distanceTo(knees[i].parent.getWorldPosition(vertex)) < 1e-5, 'spray hip follows pose')
      }
      assert.ok(Math.abs(Math.min(...feet.map(f => f.y))) < 1e-5)
    }
  }
})

test('a direct impact stops the actor for the fall and retry restores movement', () => {
  const run = new Run()
  for (const t of [run.battle.troops[9], run.battle.troops[27]]) {
    const {x,z} = t
    run.battle.strike(x,z)
    assert.ok(t.down)
    for(let i=0;i<90;i++) run.advance(1/60,0,0)
    assert.deepEqual([t.x,t.z],[x,z])
  }
  assert.ok(run.retry().battle.troops.every(t => !t.down))
})

test('the crossing vehicle faces its travel and clears the surf obstacles', () => {
  const r = new Run()
  const [lead, second] = r.battle.tanks
  const start = lead.x
  for (let tick = 0; tick < 750; tick++) {
    r.advance(1/60, 0, 0)
    for (const [x,z] of blocks)
      assert.ok(Math.abs(lead.x-x) > 4.8 || Math.abs(lead.z-z) > 3, 'steel inside vehicle path at ' + [x,z])
  }
  assert.ok(lead.x > start && Math.sin(lead.yaw) > .99)
  assert.ok(Math.cos(second.yaw) < -.99)
})

test('the runner clears the ends of the vehicle but can walk beside its tracks', () => {
  const r = new Run()
  const lead = r.battle.tanks[0]
  r.x = lead.x + 2.8
  r.z = lead.z
  r.advance(1/60, 0, 0)
  assert.ok(r.x - lead.x >= 3.5)
  r.x = lead.x
  r.z = lead.z + 1.9
  r.advance(1/60, 0, 0)
  assert.ok(Math.abs(r.z - lead.z - 1.9) < .01)
})

test('nearby allies react to one impact on staggered ticks', () => {
  const r = new Run()
  const b = r.battle
  // Between 6 and 12 m from all four: outside the blast reach, inside hearing.
  b.strike(-1, 10)
  const start = new Map()
  for (let tick = 0; tick < 24; tick++) {
    b.advance(1 / 60, r)
    for (const ally of b.troops.slice(0, 4))
      if (ally.mode === 'evade' && !start.has(ally)) start.set(ally, tick)
  }
  assert.equal(start.size, 4)
  assert.ok(new Set(start.values()).size >= 3)
})

test('soldiers shoot the nearest opponent after a reaction delay, hit or kick up dirt, and lob grenades', async () => {
  const { reaction } = await import('../src/battle.js')
  const quiet = () => {
    const b = new Run().battle
    b.barrage = false
    b.next = Infinity
    for (const tank of b.tanks) tank.next = Infinity
    for (const t of b.troops) t.down = true
    return b
  }
  const runner = { x: 0, z: 40, stance: 'stand', shoves: [], blast(x, z, f) { this.shoves.push([x, z, f]) } }
  // A German and American 10 m apart in the seawall gap. At x=30 the wall blocks the muzzle.
  let b = quiet()
  const [us, them] = [b.troops[4], b.troops[28]]
  Object.assign(us, { down: false, x: 2, z: -54, mode: 'regroup', action: 'Idle' })
  Object.assign(them, { down: false, x: 2, z: -64, mode: 'patrol', action: 'Idle' })
  b.player = runner
  assert.equal(b.acquire(them), undefined, 'fired before reacting')
  b.time += reaction(10) + 1e-6
  assert.equal(b.acquire(them), us)
  b.rand = () => 0.999
  b.shoot(them, us, false)
  const report = b.fresh.at(-1)
  assert.equal(report.kind, 'rifle')
  assert.ok(Math.abs(report.yaw - 0) < 1e-9, 'flash does not face the mark')
  assert.equal(b.events.at(-1).kind, 'dust')
  assert.ok(!us.down)
  b.shoot(them, us, false)
  assert.equal(b.fresh.filter((e) => e.kind === 'rifle').length, 1, 'rifle cadence ignored')
  b.time += 1.2
  b.rand = () => 0
  b.shoot(them, us, false)
  assert.ok(us.down && us.hit[2] > 0, 'the hit does not drop the soldier along the shot')
  // The runner is a target for Germans only, and a hit shoves him.
  b = quiet()
  const german = b.troops[28]
  Object.assign(german, { down: false, x: 0, z: -40 })
  b.player = { ...runner, z: -30, shoves: [] }
  b.acquire(german)
  b.time += 1
  b.rand = () => 0
  b.shoot(german, b.acquire(german), true)
  assert.deepEqual(b.player.shoves, [[0, -40, 0.12]])
  // A hull between them blocks the line.
  b = quiet()
  const [left, right] = [b.troops[4], b.troops[28]]
  const hull = b.tanks[1]
  Object.assign(left, { down: false, x: hull.x - 6, z: hull.z })
  Object.assign(right, { down: false, x: hull.x + 6, z: hull.z })
  b.player = undefined
  assert.equal((b.acquire(right), b.time += 1, b.acquire(right)), undefined)
  // A grenade flies, lies, then bursts on the fuse at the mark.
  b = quiet()
  const [thrower, mark] = [b.troops[28], b.troops[4]]
  Object.assign(thrower, { down: false, x: 0, z: -64, target: mark })
  Object.assign(mark, { down: false, x: 0, z: -49, mode: 'regroup' })
  b.lob(thrower)
  assert.equal(b.shells.at(-1)?.kind, 'grenade')
  const land = b.shells.at(-1).land
  while (b.time + 1 / 60 < land - 1e-6) b.advance(1 / 60, { x: 200, z: 0 })
  assert.ok(!b.events.some((e) => e.kind === 'grenade'))
  b.advance(1 / 30, { x: 200, z: 0 })
  const burst = b.events.find((e) => e.kind === 'grenade')
  assert.ok(burst && Math.hypot(burst.x, burst.z + 49) < 1.6)
  // Village pairs trade fire without killing each other.
  b = quiet()
  const pair = b.troops.filter((t) => t.inland).slice(0, 2)
  for (const t of pair) t.down = false
  b.rand = () => 0
  b.time += 1
  b.acquire(pair[0])
  b.time += 1
  b.shoot(pair[0], b.acquire(pair[0]), false)
  assert.ok(!pair[1].down && b.fresh.some((e) => e.kind === 'rifle'))
})

test('the battle line trades fire: rifle reports from both sides within one action cycle', () => {
  const b = new Run().battle
  b.barrage = false
  b.next = Infinity
  b.rand = () => 0.999
  for (let i = 0; i < 14 * 30; i++) b.advance(1 / 30, { x: 0, z: 30 })
  const shooters = new Set(b.events.filter((e) => e.kind === 'rifle').map((e) => e.z < -60))
  assert.deepEqual(shooters, new Set([true, false]))
})
