import { test } from 'node:test'
import assert from 'node:assert/strict'
import { church, churchyard, graves, houses, lookout, market, solids } from '../src/inland-layout.js'
import { villageSolids } from '../src/village-sites.js'

test('village buildings, street props and churchyard plots have separate collision footprints', () => {
  for (const site of [church, market, ...villageSolids, ...houses, ...churchyard, ...graves])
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
