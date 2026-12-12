import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Ray, Vector3 } from 'three'
import { Run } from '../src/run.js'
import { seawall } from '../src/inland-layout.js'
import { registerRock, clearRocks } from '../src/rocks.js'
import { benches } from '../src/village-sites.js'

const flat = () => 0
// A lone enemy at (x, z) with every other soldier out of the way.
function range(x, z) {
  const r = new Run()
  for (const t of r.battle.troops) { t.x = 1000; t.z = 1000 }
  const enemy = r.battle.troops[27]
  Object.assign(enemy, { x, z, action: 'Walk' })
  return { r, enemy }
}
const shot = (r, from, to, ground = flat) =>
  r.shoot(new Ray(new Vector3(...from), new Vector3(...to).sub(new Vector3(...from)).normalize()), ground)

test('a shot clears a low bench and drops the soldier behind it', () => {
  const [x, z] = benches[0]
  const { r, enemy } = range(x + 4, z)
  const result = shot(r, [x - 4, 1.7, z], [x + 4, 1.2, z])
  assert.ok(enemy.down, 'an invisible wall stopped the shot over a 0.48 m bench')
  assert.equal(result.surface, 'flesh')
})

test('a landing craft hull stops a shot', () => {
  const { r, enemy } = range(4, 32)
  const result = shot(r, [-6, 1, 32], [4, 1, 32])
  assert.ok(!enemy.down, 'the bullet passed through the craft')
  assert.equal(result.surface, 'metal')
})

test('tank hulls are oriented: the bow stops a shot, the air beside the tracks does not', () => {
  const { r, enemy } = range(0, 0)
  const tank = r.battle.tanks[0]
  // The crossing vehicle points along +x. Its bow reaches 3.3 m ahead of the centre.
  Object.assign(enemy, { x: tank.x + 3, z: tank.z - 5 })
  shot(r, [tank.x + 3, 1, tank.z + 5], [tank.x + 3, 1, tank.z - 5])
  assert.ok(!enemy.down, 'the bullet passed through the bow')
  Object.assign(enemy, { x: tank.x - 5, z: tank.z + 1.8 })
  shot(r, [tank.x + 5, 1, tank.z + 1.8], [tank.x - 5, 1, tank.z + 1.8])
  assert.ok(enemy.down, 'empty air beside the hull stopped the bullet')
})

test('the timber sea wall stops a shot at chest height and a boulder stops one too', () => {
  const [x, z] = seawall[10]
  const { r, enemy } = range(x, z - 4)
  const result = shot(r, [x, 1, z + 4], [x, 1, z - 4])
  assert.ok(!enemy.down, 'the bullet passed through the sea wall')
  assert.equal(result.surface, 'wood')
  clearRocks()
  registerRock([40, 0, -30, 42, 0, -30, 41, 0, -29], [1, 1, 1])
  const { r: s, enemy: behind } = range(41, -36)
  assert.equal(shot(s, [41, 1, -24], [41, 1, -36]).surface, 'stone')
  assert.ok(!behind.down)
  clearRocks()
})

test('a shot into the surf reports water, and an empty sky reports nothing', () => {
  const { r } = range(1000, 1000)
  const sea = (x, z) => -1
  assert.equal(shot(r, [0, 1.7, 20], [0.3, 0, 20.5], sea).surface, 'water')
  assert.equal(shot(r, [0, 1.7, 20], [0, 50, -30]), undefined)
})
