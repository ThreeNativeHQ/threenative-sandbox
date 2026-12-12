import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Run, blocks } from '../src/run.js'
import { Ray, Vector3 } from 'three'

function range() {
  const r = new Run(),
    b = r.battle
  b.tanks = []
  b.barrage = false
  b.next = Infinity
  b.player = r
  const t = b.troops[27]
  b.troops = [t]
  Object.assign(t, { x: 0, z: -40, offset: 7.95, automatic: true })
  Object.assign(r, { x: 0, z: -30, ground: () => 0 })
  return { r, b, t }
}

test('live burst waits, loses sight at a ridge and forgets the last visible point', () => {
  const { r, b, t } = range()
  const tick = (n) => {
    while (n--) b.advance(1 / 60, r)
  }
  tick(18)
  assert.equal(b.fresh.length, 0)
  tick(22)
  assert.ok(b.fresh.some((e) => e.kind === 'rifle'))
  const shots = b.fresh.length
  r.ground = (_, z) => (Math.abs(z + 35) < 1 ? 3 : 0)
  r.x = 2
  tick(8)
  assert.equal(t.target, undefined)
  assert.equal(t.memory.x, 0)
  assert.equal(b.fresh.length, shots)
  r.ground = () => 0
  tick(15)
  assert.equal(b.fresh.length, shots)
  tick(28)
  assert.ok(b.fresh.length > shots)
  r.ground = (_, z) => (Math.abs(z + 35) < 1 ? 3 : 0)
  tick(130)
  assert.equal(t.memory, undefined)
})

test('rear targets and targets across the seawall stay hidden', () => {
  const { r, b, t } = range()
  r.z = -45
  for (const x of [0, 30]) {
    if (x) (Object.assign(t, { x, z: -65 }), Object.assign(r, { x, z: -56, stance: 'prone' }))
    b.acquire(t)
    b.time++
    assert.equal(b.acquire(t), undefined)
    assert.equal(t.target, undefined)
  }
})

test('concussion lowers the actual hit volume, pause freezes it and retry starts clean', () => {
  const { r, b, t } = range()
  b.strike(3, -40)
  for (let i = 0; i < 34; i++) b.advance(1 / 60, r)
  assert.ok(t.prone > 0.9)
  r.status = 'Paused'
  const before = t.prone
  r.advance(0.2, 0, 0)
  assert.equal(t.prone, before)
  assert.equal(new Run().battle.troops[27].prone, 0)
  const shot = (y) => r.shoot(new Ray(new Vector3(0, y, -38), new Vector3(0, 0, -1)), r.ground)
  shot(0.95)
  assert.ok(!t.down)
  shot(0.27)
  assert.ok(t.down)
})

test('a reachable hedgehog masks a low pose and allows a standing peek', () => {
  const { r, b, t } = range()
  const [x, z] = blocks.find(([x, z]) => Math.abs(x) < 20 && z < -20)
  Object.assign(t, { x: x + 3, z: z - 2, offset: 3 })
  Object.assign(r, { x, z: z + 7 })
  for (let i = 0; i < 15; i++) b.advance(1 / 60, r)
  assert.ok(t.cover)
  const goal = t.cover
  for (let i = 0; i < 115; i++) b.advance(1 / 60, r)
  assert.ok(Math.hypot(t.x - goal.x, t.z - goal.z) < 0.35)
  assert.equal(b.clear(t, r, 1), false)
  assert.equal(b.clear(t, r, 1.4), true)
})

test('nearby incoming player impact provokes one bounded dive', () => {
  const { r, t, b } = range()
  r.shoot(new Ray(new Vector3(0.65, 1, -38), new Vector3(0, -0.5, -1).normalize()), r.ground)
  for (let i = 0; i < 48; i++) b.advance(1 / 60, r)
  assert.ok(t.prone > 0.8)
  for (let i = 0; i < 100; i++) b.advance(1 / 60, r)
  assert.equal(t.prone, 0)
})

test('defenders leave their original patrol for a protected seawall firing position', () => {
  const r = new Run()
  r.ground = (_, z) => Math.max(0, -z - 62) * 0.35
  const defenders = r.battle.troops.slice(27, 33)
  for (let tick = 0; tick < 450; tick++) {
    r.advance(1 / 30, 0, 0)
    if (
      defenders.some((t) => t.cover && t.action === 'Crouch' && Math.hypot(t.x - t.cover.x, t.z - t.cover.z) < 0.25)
    )
      return
  }
  assert.fail('no defender reached and used cover')
})

test('direct fire cannot bypass acquisition or fire on a stale sighting', () => {
  const { r, b, t } = range()
  let hits = 0
  b.rand = () => 0
  r.blast = () => hits++
  function fireAt(time, expected) {
    b.time = time
    b.shoot(t, r, true)
    assert.equal(b.events.filter((e) => e.kind === 'rifle').length, expected, 'rifle reports at ' + time)
    assert.equal(b.fresh.length, expected, 'fresh reports at ' + time)
    assert.equal(hits, expected, 'player hits at ' + time)
  }

  b.acquire(t)
  fireAt(0, 0)
  fireAt(0.6, 1)
  r.ground = (_, z) => (Math.abs(z + 35) < 1 ? 3 : 0)
  fireAt(1, 1)
  r.ground = () => 0
  fireAt(2, 1) // Direct call before any fresh acquisition.
  assert.equal(t.target, undefined)
  assert.equal(b.acquire(t), undefined)
  assert.equal(t.sighted, 2)
  fireAt(2.499, 1)
  fireAt(2.501, 2)
})

test('the front group clears the boats at a rush and stays low between bounds', () => {
  const r = new Run(), b = r.battle
  b.next = Infinity
  b.barrage = false
  for (const tank of b.tanks) tank.next = Infinity
  b.rand = () => .999
  const lead = b.troops.slice(0, 4)
  const states = new Set()
  let fastest = 0
  for (let i = 0; i < 60 * 32; i++) {
    const before = lead[0].z
    r.advance(1/60, 0, 0)
    fastest = Math.max(fastest, (before - lead[0].z)*60)
    if (i === 299) assert.ok(lead.every(t => t.z < 7), JSON.stringify(lead.map(t => t.z)))
    for (const t of b.troops.slice(0,27)) states.add(t.action)
  }
  assert.ok(fastest > 4)
  assert.ok(!states.has('Walk') && !states.has('Idle'))
  for (const action of ['Run','Crouch','Aim','Rifle','Burst']) assert.ok(states.has(action), action)
})

test('near misses send the landing group diagonally up the beach', () => {
  const r = new Run(), b = r.battle, t = b.troops[0]
  b.strike(t.x + 8, t.z)
  const {x,z} = t
  for (let i = 0; i < 60; i++) b.advance(1/60,r)
  assert.equal(t.mode,'evade')
  assert.ok(t.x < x-1 && t.z < z-1)
})
