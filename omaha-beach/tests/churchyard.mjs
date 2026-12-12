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

test('All three village doorways admit the player while the walls and furniture block movement', () => {
  for (const x of [-95, -10.7, 108]) {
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

test('the back road crosses the farmland behind all three villages without a boundary or wall stopping the runner', async () => {
  const { backRoad, roads } = await import('../src/inland-layout.js')
  const run = new Run()
  run.time = 160
  run.x = -153
  run.z = -194
  assert.ok(roads.includes(backRoad))
  assert.ok(backRoad.some(([,z]) => z < -270))
  for (const [x,z] of backRoad) {
    for (let tick = 0; tick < 1800; tick++) {
      const d = Math.hypot(x-run.x,z-run.z)
      if (d < 0.3) break
      run.advance(1/60,(x-run.x)/d,(z-run.z)/d)
    }
    assert.ok(Math.hypot(x-run.x,z-run.z) < .3, 'blocked at ' + [run.x,run.z])
  }
  assert.ok(run.x > 185)
})

test('all four side roads stay clear from the shingle to the crest', async () => {
  const { beachExits } = await import('../src/inland-layout.js')
  assert.equal(beachExits.length, 4)
  for (const [x,z,slope] of beachExits) {
    const run = new Run()
    run.z = -51
    run.x = x + slope * (z - run.z)
    // Static cover only: soldiers in the draw share a shove with the runner.
    for (const t of run.battle.troops) t.down = true
    for (let tick = 0; tick < 1300 && run.z > -103; tick++) {
      run.advance(1/60, slope, -1)
      assert.ok(Math.abs(run.x - x - slope * (z - run.z)) < .3, 'collision at ' + [run.x,run.z])
    }
    assert.ok(run.z <= -103)
  }
})

test('the field hospital is level, clear of hedgerows and on the back road', async () => {
  const {aidPost, inlandHeight, isLane, isRoad} = await import('../src/inland-layout.js')
  assert.ok(solids.includes(aidPost))
  const [x,z,w,d] = aidPost
  for (const a of [x-w, x, x+w]) for (const b of [z-d, z, z+d]) {
    assert.equal(inlandHeight(a,b,0),22.5)
    assert.ok(isLane(a,b))
  }
  for (let i=-222; i>=-272; i--) assert.ok(isRoad(44,i))
})
