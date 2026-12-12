import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Group, RepeatWrapping } from 'three'
import { createServer } from 'vite'

test('inland loads once after startup and the map can bypass unfinished prefetch', async t => {
  const server = await createServer({
    server: { middlewareMode: true, hmr: false, ws: false, watch: null },
    optimizeDeps: { noDiscovery: true },
  })
  t.after(() => server.close())
  const { streamInland, loadInlandAssets } = await server.ssrLoadModule('/src/stream.ts')
  const prefab = new Group()
  let resolve
  const promise = new Promise(done => { resolve = done })
  let paths
  const assets = {
    prefetch(list) { paths = list; return promise },
    texture(path, options) { return { path, options } },
    model(path, options) { return { path, options } },
  }
  let builds = 0
  const build = async () => { builds++; return prefab }
  const country = streamInland(assets, build)
  const loads = await loadInlandAssets(assets)
  assert.equal(paths, undefined)
  assert.equal(loads[2].options.data, true)
  assert.equal(loads[0].options.wrap, RepeatWrapping)
  assert.equal(loads[11].options.whole, true)
  assert.equal(builds, 0)
  country.update({ z: 15, y: 2 })
  assert.deepEqual(paths, loads.map(load => load.path))
  assert.equal(builds, 0)
  country.update({ z: 201, y: 152 })
  country.update({ z: -65, y: 4 })
  resolve()
  await new Promise(setImmediate)
  assert.equal(country.inland, prefab)
  assert.deepEqual(country.group.children, [prefab])
  country.update({ z: 15, y: 2 })
  assert.deepEqual(paths, loads.map(load => load.path))
  assert.equal(builds, 1)
  const warm = streamInland(assets, build)
  warm.update({ z: 24, y: 2 })
  warm.update({ z: 15, y: 2 })
  await new Promise(setImmediate)
  assert.equal(builds, 1)
  warm.update({ z: 15, y: 2 })
  assert.equal(builds, 2)

  let now = 0
  t.mock.method(performance, 'now', () => now)
  const errors = t.mock.method(console, 'error', () => {})
  const failing = streamInland(assets, async () => { throw new Error('offline') })
  const approach = { z: -30, y: 3 }
  failing.update(approach)
  await new Promise(setImmediate)
  failing.update(approach)
  now += 5000
  failing.update({ z: 15, y: 2 })
  await new Promise(setImmediate)
  assert.equal(errors.mock.callCount(), 1)
  failing.update(approach)
  await new Promise(setImmediate)
  now += 5000
  failing.update(approach)
  await new Promise(setImmediate)
  assert.equal(errors.mock.callCount(), 2)
})
