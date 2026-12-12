import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Run } from '../src/run.js'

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
  assert.equal(r.z, vehicle.z + 2.45)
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
