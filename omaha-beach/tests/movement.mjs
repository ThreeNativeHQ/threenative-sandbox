import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Run, stanceFor } from '../src/run.js'
import { drag, beltAt, registerPlant, clearPlants, avoidTrunks } from '../src/cover.js'
import { seawall } from '../src/inland-layout.js'

const still = (r) => { r.battle.next = Infinity; r.battle.barrage = false; for (const t of r.battle.tanks) t.next = Infinity }

test('the sea wall, wire, hedges and rubble slow the runner; the gaps and draws do not', () => {
  const [x, z] = seawall[12]
  assert.equal(drag(x, z), 0.35)
  assert.equal(drag(0, -63), 1, 'the central gap is open')
  let belt
  for (let bx = 20; bx < 190 && !belt; bx += 0.5) for (let bz = -66; bz > -94; bz -= 0.25) if (beltAt(bx, bz)) { belt = [bx, bz]; break }
  assert.ok(belt, 'no wire belt found')
  assert.equal(drag(...belt), 0.3)
  assert.ok(!beltAt(0, -74) && !beltAt(0, -91), 'the central climb is wired')
  clearPlants()
  registerPlant(50, -200, 1.2, false)
  registerPlant(60, -200, 0.4, true)
  assert.equal(drag(50.5, -200), 0.45)
  const unit = { x: 60.1, z: -200 }
  avoidTrunks(unit)
  assert.ok(Math.hypot(unit.x - 60, unit.z + 200) >= 0.7 - 1e-9)
  clearPlants()
})

test('the runner climbs the sea wall slowly, wades at depth-scaled speed and cannot lie down in deep water', () => {
  const r = new Run()
  still(r)
  const [x, z] = seawall[12]
  r.x = x; r.z = z + 0.5
  for (let i = 0; i < 30; i++) r.advance(1 / 60, 0, -1)
  assert.ok(Math.hypot(r.vx, r.vz) < 3.8 * 0.4, 'crossed the wall at ' + Math.hypot(r.vx, r.vz))
  const sea = new Run()
  still(sea)
  sea.ground = () => -1.2
  sea.x = 0; sea.z = 20
  for (let i = 0; i < 40; i++) sea.advance(1 / 60, 0, -1)
  assert.ok(Math.abs(Math.hypot(sea.vx, sea.vz) - 1.9) < 0.05, 'wading speed ' + Math.hypot(sea.vx, sea.vz))
  assert.ok(sea.depth > 1.1)
  sea.stance = 'prone'
  sea.advance(1 / 60, 0, 0)
  assert.equal(sea.stance, 'crouch')
})

test('a hill slows a sprint up the bluff', () => {
  const run = (ground) => {
    const r = new Run()
    still(r)
    r.ground = ground
    r.x = 60; r.z = -40
    for (let i = 0; i < 40; i++) r.advance(1 / 60, 0, -1, true)
    return Math.hypot(r.vx, r.vz)
  }
  assert.ok(run((x, z) => -0.8 * z) < run(() => 2) * 0.7)
})

test('holding duck keeps a prone runner down', () => {
  assert.equal(stanceFor('prone', true), 'prone')
  assert.equal(stanceFor('stand', true), 'crouch')
  assert.equal(stanceFor('crouch', false), 'crouch')
})

test('corpses do not shove the living, and the runner and a soldier share a shove', () => {
  const r = new Run()
  still(r)
  const [dead, live] = [r.battle.troops[4], r.battle.troops[5]]
  Object.assign(dead, { x: 50, z: -30, down: true, mode: 'fallen' })
  Object.assign(live, { x: 50.2, z: -30, mode: 'advance' })
  r.x = 100; r.z = -30
  r.advance(1 / 60, 0, 0)
  assert.ok(Math.abs(live.x - 50.2) < 0.1, 'a corpse pushed a soldier')
  const s = new Run()
  still(s)
  const t = s.battle.troops[5]
  Object.assign(t, { x: 40, z: -30, mode: 'regroup', line: -30, home: 40 })
  s.x = 40.5; s.z = -30
  s.advance(1 / 60, 0, 0)
  assert.ok(s.x > 40.5 + 0.1, 'the runner bowled the soldier aside without a push back')
})

test('a soldier blocked by a vehicle does not run in place', () => {
  const r = new Run()
  still(r)
  const wreck = r.battle.tanks[1]
  wreck.hp = 0
  const t = r.battle.troops[5]
  r.x = 150; r.z = 0
  Object.assign(t, { x: wreck.x, z: wreck.z + 4.2, home: wreck.x, line: -57, mode: 'advance', offset: 0, yaw: 0 })
  let travel = 0, x = t.x, z = t.z
  const phase = t.phase
  for (let i = 0; i < 60; i++) {
    r.advance(1 / 60, 0, 0)
    travel += Math.hypot(t.x - x, t.z - z)
    x = t.x; z = t.z
  }
  const stride = t.phase - phase
  assert.ok(stride <= travel * 2 * Math.PI / 1.9 + 0.05, 'stride ' + stride + ' for ' + travel + ' m of travel')
})

test('an outer sector gets the whole beach fight, inside the frontage', async () => {
  const { sectors, center } = await import('../src/run.js')
  for (const flank of [-4, 3]) {
    const r = new Run(flank)
    const beach = r.battle.troops.filter((t) => !t.inland)
    const near = beach.filter((t) => Math.abs(t.x - sectors[center + flank].x) < 90)
    assert.ok(near.length >= beach.length * 0.6, near.length + ' of ' + beach.length + ' near the sector')
    assert.ok(beach.filter((t) => t.enemy).every((t) => Math.abs(t.x - r.x) < 60), 'German line left at the centre')
    assert.ok(beach.every((t) => Math.abs(t.x) <= 180))
  }
})

test('the landing craft is open at the lowered ramp and closed at its sides and stern', async () => {
  const { craft } = await import('../src/run.js')
  const [x, z, yaw] = craft[1]
  const s = Math.sin(yaw), c = Math.cos(yaw)
  // Hull axes: along the keel toward the stern, and across it.
  const world = (along, side) => [x + along * s + side * c, z + along * c - side * s]
  const local = (r) => [(r.x - x) * s + (r.z - z) * c, (r.x - x) * c - (r.z - z) * s]
  const walk = (along, side, da, ds, ticks = 150) => {
    const r = new Run()
    still(r)
    for (const t of r.battle.troops) t.down = true
    ;[r.x, r.z] = world(along, side)
    const [dx, dz] = [da * s + ds * c, da * c - ds * s]
    for (let i = 0; i < ticks; i++) r.advance(1 / 60, dx, dz)
    return local(r)
  }
  assert.ok(z < 25)
  // From the middle of the deck out over the bow ramp toward the beach.
  assert.ok(walk(1, 0, -1, 0, 300)[0] < -6.5, 'the ramp is blocked')
  // From beside the hull into its side.
  assert.ok(walk(0, 3.2, 0, -1)[1] >= 2.06 - 1e-6, 'walked in through the side')
  // From the deck toward the stern.
  assert.ok(walk(4, 0, 1, 0)[0] <= 6.27 + 1e-6, 'walked out through the stern')
  // From the deck sideways into the wall.
  assert.ok(walk(0, 0, 0, 1)[1] <= 1.19 + 1e-6, 'walked out through the side')
})

test('a moving tank knocks the runner clear; a still hull only blocks', () => {
  const r = new Run()
  still(r)
  for (const t of r.battle.troops) t.down = true
  const tank = r.battle.tanks[0]
  r.battle.advance(1 / 60, r)
  // Just ahead of the bow, on its line of travel (+x).
  r.x = tank.x + 3.6
  r.z = tank.z
  for (let i = 0; i < 6; i++) r.advance(1 / 60, 0, 0)
  assert.ok(r.vx > 1.5, 'the hull slid past without a shove: ' + r.vx)
  assert.ok(r.knock > 0)
  const still2 = new Run()
  still(still2)
  for (const t of still2.battle.troops) t.down = true
  const wreck = still2.battle.tanks[3]
  still2.x = wreck.x + 3.5
  still2.z = wreck.z
  still2.advance(1 / 60, 0, 0)
  assert.equal(still2.knock, 0)
})

test('sprint runs forward only, not backwards, sideways or aimed', async () => {
  const { sprinting } = await import('../src/run.js')
  assert.equal(sprinting(true, -1, 0), true)
  assert.equal(sprinting(true, 1, 0), false, 'backwards')
  assert.equal(sprinting(true, 0, 0), false, 'strafing')
  assert.equal(sprinting(true, -1, 0.8), false, 'aimed')
  assert.equal(sprinting(false, -1, 0), false)
})
