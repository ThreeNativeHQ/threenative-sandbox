import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Run, blastKick, cameraPitch } from '../src/run.js'
import { Battle } from '../src/battle.js'
import { bunkers } from '../src/inland-layout.js'

const quiet = (b) => { b.next = Infinity; for (const t of b.tanks) t.next = Infinity; b.barrage = false }

test('a shell kills soldiers in the surf as well as on the sand', () => {
  const b = new Run().battle
  const wading = b.troops[1]
  assert.ok(wading.z > 1)
  b.strike(wading.x + 1, wading.z)
  assert.ok(wading.down, 'soldier at z ' + wading.z + ' survived a shell 1 m away')
})

test('a blast throws the dead away from the shell, harder and higher close in', () => {
  const b = new Run().battle
  const far = b.troops[10]
  Object.assign(far, { x: 41.7, z: -20 })
  b.strike(40, -20, undefined, 'explosion')
  assert.ok(far.down, 'soldier 1.7 m from the blast lived')
  const [vx, vy, vz] = far.hit
  assert.ok(vx > 0 && vy > 0, 'throw points away and up: ' + far.hit)
  assert.ok(Math.abs(vz) < 1e-9)
  const c = new Run().battle
  const close = c.troops[9]
  Object.assign(close, { x: 40.6, z: -20 })
  c.strike(40, -20, undefined, 'explosion')
  assert.ok(Math.hypot(...close.hit) > Math.hypot(...far.hit), 'closer body is thrown harder')
  assert.ok(Math.hypot(close.hit[0], close.hit[2]) <= 7.5 + 1e-9 && close.hit[1] <= 5 + 1e-9, 'explosive throw is clamped')
})

test('survivors inside the blast radius flinch down, then evade', () => {
  const b = new Run().battle
  quiet(b)
  const t = b.troops[9]
  Object.assign(t, { x: 43.5, z: -20, mode: 'advance' })
  b.strike(40, -20)
  assert.ok(!t.down)
  b.advance(1 / 60, { x: 0, z: 30 })
  assert.equal(t.mode, 'dive')
  assert.equal(t.action, 'Crouch')
  for (let i = 0; i < 120; i++) b.advance(1 / 60, { x: 0, z: 30 })
  assert.notEqual(t.mode, 'dive')
})

test('a tank hull between the shell and a soldier shields him', () => {
  const b = new Run().battle
  const tank = b.tanks[1]
  const [hidden, open] = [b.troops[9], b.troops[10]]
  // The hull is 2.7 m wide: a burning wreck's 5 m kill radius reaches past it.
  Object.assign(hidden, { x: tank.x + 1.6, z: tank.z })
  Object.assign(open, { x: tank.x - 1.6, z: tank.z + 3.2 })
  b.strike(tank.x - 1.6, tank.z, undefined, 'explosion')
  assert.ok(!hidden.down, 'hull did not shield the soldier')
  assert.ok(open.down, 'open ground shielded the soldier')
})

test('only German casemates fire, they aim at the living, and the shell lands after its flight', () => {
  const r = new Run()
  const b = r.battle
  const muzzles = new Map(), radio = bunkers.find((p) => p.i === 0)
  for (const t of b.troops.slice(0, 27)) if (b.troops.indexOf(t) % 3) { t.down = true; t.mode = 'fallen' }
  for (let tick = 0; tick < 60 * 60; tick++) {
    r.advance(1 / 60, 0, 0)
    for (const s of b.shells) {
      if (s.aim) assert.ok(!s.aim.down || s.fired < s.aim.downAt, 'shell aimed at a corpse')
    }
    for (const e of b.events) if (e.kind === 'bunker' && !muzzles.has(e)) muzzles.set(e, e)
  }
  assert.ok(muzzles.size >= 6)
  for (const e of muzzles.keys())
    assert.ok(Math.hypot(e.x - radio.x, e.z - radio.z) > 6, 'the radio post fired a shell')
  const c = new Run()
  quiet(c.battle)
  c.battle.next = 0
  c.advance(1 / 60, 0, 0)
  const [shell] = c.battle.shells
  assert.ok(shell && shell.land - shell.fired >= 0.8 && shell.land - shell.fired <= 2.6, 'flight ' + (shell?.land - shell?.fired))
  const before = c.battle.events.filter((e) => e.kind === 'impact').length
  while (c.battle.time + 1 / 60 < shell.land - 1e-6) c.advance(1 / 60, 0, 0)
  assert.equal(c.battle.events.filter((e) => e.kind === 'impact').length, before)
  c.advance(1 / 60, 0, 0)
  assert.ok(c.battle.events.some((e) => e.kind === 'impact' && e.x === shell.x && e.z === shell.z))
})

test('casemates near the runner do the firing on an outer sector', () => {
  const r = new Run(-4)
  const sources = new Set()
  for (let tick = 0; tick < 60 * 60; tick++) {
    r.advance(1 / 60, 0, 0)
    for (const e of r.battle.events) if (e.kind === 'bunker') sources.add(Math.round(e.x))
  }
  assert.ok([...sources].every((x) => x < -60), 'Charlie heard fire from ' + [...sources])
})

test('the barrage is simulated: every distant shell reaches troops and the runner', () => {
  const b = new Battle([])
  b.next = Infinity
  const strikes = []
  const strike = b.strike.bind(b)
  b.strike = (x, z, target, kind) => { strikes.push([x, z]); strike(x, z, target, kind) }
  for (let tick = 0; tick < 60 * 23; tick++) b.advance(1 / 60, { x: 0, z: 30 })
  assert.ok(strikes.length >= 6, 'barrage strikes ' + strikes.length)
  assert.ok(strikes.some(([x, z]) => z > 1), 'no barrage shell in the surf')
})

test('fresh blasts are handed out once, and a retry hands out its own from the start', () => {
  const r = new Run()
  for (let tick = 0; tick < 60 * 30; tick++) r.advance(1 / 60, 0, 0)
  assert.ok(r.battle.fresh.splice(0).length > 0)
  assert.equal(r.battle.fresh.length, 0)
  const again = r.retry()
  again.battle.strike(0, 10)
  assert.equal(again.battle.fresh.length, 1)
})

test('a nearby blast shoves the runner, takes ground control briefly and shakes him', () => {
  const r = new Run()
  quiet(r.battle)
  r.x = 30; r.z = -20
  r.advance(1 / 60, 0, 0)
  r.battle.strike(28, -20)
  assert.ok(r.vx > 3, 'shove ' + r.vx)
  assert.ok(r.knock >= 0.05 && r.knock <= 0.2, 'lockout ' + r.knock)
  assert.ok(r.shock > 0.5 && r.energy < 1)
  const x = r.x
  r.advance(1 / 60, -1, 0)
  assert.ok(r.x > x, 'input overrode the shove during the lockout')
  for (let tick = 0; tick < 60; tick++) r.advance(1 / 60, 0, 0)
  assert.ok(Math.abs(r.vx) < 0.01 && r.knock === 0)
  const far = new Run()
  quiet(far.battle)
  far.x = 30; far.z = -20
  far.advance(1 / 60, 0, 0)
  far.battle.strike(10, -20)
  assert.equal(far.vx, 0)
  assert.ok(far.shock > 0 && far.shock < 0.4)
})

test('a vehicle between the blast and the runner absorbs most of it', () => {
  const r = new Run()
  quiet(r.battle)
  const tank = r.battle.tanks[1]
  r.x = tank.x + 2.6; r.z = tank.z
  r.advance(1 / 60, 0, 0)
  r.vx = 0
  r.battle.strike(tank.x - 1.2, tank.z)
  assert.ok(Math.abs(r.vx) < 1, 'shove through the hull ' + r.vx)
})

test('blast view kick follows the blast side, decays to rest and stays clamped', () => {
  // Facing north (-z). A blast to the right rolls the view away; one ahead pitches it up.
  const right = blastKick(1, 0, 0, 1, 0.05)
  assert.ok(right.roll > 0.01 && Math.abs(right.yaw) > 0)
  const ahead = blastKick(0, -1, 0, 1, 0.05)
  assert.ok(ahead.pitch > 0.01)
  const end = blastKick(0, -1, 0, 1, 0.9)
  assert.ok(Math.abs(end.pitch) < 1e-9 && Math.abs(end.roll) < 1e-9)
  const huge = blastKick(0, -1, 0, 50, 0)
  assert.ok(Math.abs(huge.pitch) <= 0.3)
})

test('bluff slope tilt never turns the camera past vertical', () => {
  for (const pitch of [-1.2, 1.2]) for (const grade of [-1, 1])
    assert.ok(Math.abs(cameraPitch(pitch, 1, grade)) <= 1.48)
  assert.equal(cameraPitch(0.2, 0, 0), 0.2)
})

test('blast casualties vary with distance, ordinary falls stay intact', () => {
  const b = new Run().battle
  const units = b.troops.slice(0, 4)
  ;[0, .7, 1.3, 2].forEach((d, i) => Object.assign(units[i], { x: 40 + d, z: -20 }))
  b.strike(40, -20)
  assert.deepEqual(units.map(t => t.wound), ['burst', 'waist', 'leg', ''])
  assert.ok(units.every(t => t.down))
  b.fell(b.troops[5], [1, .3, 0])
  assert.equal(b.troops[5].wound, '')
})
