import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Run } from '../src/run.js'

const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a))

test('a tank traverses its turret onto the target before it fires, and the flash sits at the muzzle', () => {
  const r = new Run()
  const b = r.battle
  b.next = Infinity
  b.barrage = false
  const tank = b.tanks[0]
  assert.equal(tank.turret, tank.yaw)
  let fired, previous = tank.turret
  for (let tick = 0; tick < 60 * 40 && !fired; tick++) {
    r.advance(1 / 60, 0, 0)
    // Sherman hand traverse: about 24 degrees per second.
    assert.ok(Math.abs(wrap(tank.turret - previous)) <= 0.42 / 60 + 1e-9, 'turret snapped')
    previous = tank.turret
    fired = b.events.find((e) => e.kind === 'tank' && Math.abs(e.x - tank.x) < 6 && Math.abs(e.z - tank.z) < 6)
  }
  assert.ok(fired, 'the lead tank never fired')
  const shell = b.shells.find((s) => Math.abs(s.fromX - fired.x) < 1e-9)
  assert.ok(shell, 'no shell left the muzzle')
  assert.equal(shell.tank, fired.index)
  const bearing = Math.atan2(shell.x - tank.x, shell.z - tank.z)
  assert.ok(Math.abs(wrap(bearing - tank.turret)) < 0.04, 'fired off the barrel line')
  assert.equal(fired.yaw, tank.turret)
  // The muzzle is ahead of the hull centre on the barrel line.
  const ahead = (fired.x - tank.x) * Math.sin(tank.turret) + (fired.z - tank.z) * Math.cos(tank.turret)
  assert.ok(ahead > 3 && ahead < 4.5, 'muzzle at ' + ahead)
  assert.equal(tank.firedAt, fired.time)
})

test('gun reports reach the renderer with the blasts', () => {
  const r = new Run()
  for (let tick = 0; tick < 60 * 30; tick++) r.advance(1 / 60, 0, 0)
  const kinds = new Set(r.battle.fresh.map((e) => e.kind))
  assert.ok(kinds.has('tank') && kinds.has('bunker') && kinds.has('impact'), [...kinds].join())
})
