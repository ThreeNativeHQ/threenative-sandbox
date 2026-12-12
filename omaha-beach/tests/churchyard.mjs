import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Run } from '../src/run.js'
import { church, churchyard, graves, homes, rooms, houses, lookout, market, solids } from '../src/inland-layout.js'
import { villageSolids } from '../src/village-sites.js'

test('village buildings, street props and churchyard plots have separate collision footprints', () => {
  const closed = houses.filter((house) => !homes.includes(house))
  for (const site of [church, market, ...villageSolids, ...closed, ...rooms.flatMap((r) => r.solids), ...churchyard, ...graves])
    assert.ok(solids.includes(site), 'Missing collision at ' + site)
  const sites = solids.filter((site) => !lookout.includes(site))
  for (const [i, first] of sites.entries()) {
    const [x, z, w, d] = first
    for (const second of sites.slice(i + 1)) {
      const [a, b, u, v] = second
      const gap = Math.max(Math.abs(x - a) - w - u, Math.abs(z - b) - d - v)
      assert.ok(gap >= -1e-6, 'Overlapping sites ' + first + ' and ' + second)
    }
  }
})

test('Saint-Laurent and Colleville doorways admit the player while the walls and furniture block movement', () => {
  for (const x of [-10.7, 108]) {
    const [, z, w, d] = houses.find(([a]) => a === x)
    const run = new Run()
    const walk = (dx, dz, ticks) => {
      for (let i = 0; i < ticks; i++) run.advance(1 / 60, dx, dz)
    }
    run.x = x
    run.z = z + d + 2
    walk(0, -1, 160)
    assert.ok(run.z < z - 0.5 && run.z > z - d, 'Blocked door or missing back wall at ' + x)
    walk(0, 1, 160)
    assert.ok(run.z > z + d + 0.5, 'Blocked exit at ' + x)
    run.x = x + 1.6
    walk(0, -1, 130)
    assert.ok(run.z >= z + d + 0.3, 'Walked through front wall')
    run.x = x
    run.z = z
    walk(-1, 0, 120)
    assert.ok(run.x < x - 0.5 && run.x > x - w + 1, 'Walked through table')
  }
})

test('the Saint-Laurent cart entrance clears both gateposts', () => {
  const [x, , w] = houses.find(([x,z]) => x === -8 && z === -213)
  const center = x - w * 0.36
  for (const [a,z,u] of solids) {
    if (z === -217.6 || z === -219)
      assert.ok(Math.abs(a - center) - u >= 1.6, 'cart entrance blocked at ' + a)
  }
})
