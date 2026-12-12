import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Group, RepeatWrapping, Texture } from 'three'
import { pmremTexture } from 'three/tsl'
import { createServer } from 'vite'

test('the installed Three build supports ThreeNative environment warm-up', () => {
  assert.equal(typeof pmremTexture(new Texture()).constructor.prepareTextureAsync, 'function')
})

async function loadStream(t) {
  const server = await createServer({
    server: { middlewareMode: true, hmr: false, ws: false, watch: null },
    optimizeDeps: { noDiscovery: true },
  })
  t.after(() => server.close())
  return server.ssrLoadModule('/src/stream.ts')
}

test('inland loads once after startup and the map can bypass unfinished prefetch', async t => {
  const { streamInland, loadInlandAssets } = await loadStream(t)
  const prefab = new Group()
  let resolve
  const promise = new Promise(done => { resolve = done })
  let paths
  const assets = {
    prefetch(list) { paths = list; return promise },
    texture(path, options) { return { path, options } },
    model(path, options) { return { path, options, scene: new Group() } },
  }
  let builds = 0
  const build = async () => { builds++; return prefab }
  const country = streamInland(assets, build)
  const loads = await loadInlandAssets(assets)
  const deferred = loads.map(load => load.path).filter(path => path !== '/village/houses.glb')
  assert.equal(paths, undefined)
  assert.equal(loads[2].options.data, true)
  assert.equal(loads[0].options.wrap, RepeatWrapping)
  for (const path of ['/props.glb', '/village/houses.glb'])
    assert.equal(loads.find(asset => asset.path === path).options.whole, true)
  assert.equal(builds, 0)
  country.update({ z: 15, y: 2 })
  assert.deepEqual(paths, deferred)
  assert.equal(builds, 0)
  country.update({ z: 201, y: 152 })
  country.update({ z: -65, y: 4 })
  resolve()
  await new Promise(setImmediate)
  assert.equal(country.inland, prefab)
  assert.deepEqual(country.group.children, [prefab])
  country.update({ z: 15, y: 2 })
  assert.deepEqual(paths, deferred)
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

test('late prefetch settlement cannot bypass the approach and retry gates', async t => {
  const { streamInland } = await loadStream(t)
  let now = 0, settle
  t.mock.method(performance, 'now', () => now)
  t.mock.method(console, 'error', () => {})
  const prefetch = t.mock.fn(() => new Promise(resolve => { settle = resolve }))
  const build = t.mock.fn(async () => new Group())
  build.mock.mockImplementationOnce(async () => { throw new Error('offline') })
  const country = streamInland({ prefetch }, build)
  const far = { z: 16, y: 7 }, near = { z: -20, y: 7 }
  country.update(far)
  assert.equal(build.mock.callCount(), 0)
  country.update(near)
  await new Promise(setImmediate)
  settle()
  await new Promise(setImmediate)
  now = 2999
  country.update(near)
  assert.equal(build.mock.callCount(), 1)
  now = 3000
  country.update(far)
  assert.equal(build.mock.callCount(), 1)
  country.update(near)
  await new Promise(setImmediate)
  assert.equal(build.mock.callCount(), 2)
  assert.equal(prefetch.mock.callCount(), 1)
  assert.deepEqual(country.group.children, [country.inland])
})

test('startup prepares the village once and leaves a failed load eligible for streaming', async t => {
  const { streamInland } = await loadStream(t)
  const prefetch = t.mock.fn(async () => {})
  const build = t.mock.fn(async () => new Group())
  const country = streamInland({ prefetch }, build)
  await country.prime()
  country.update({ z: -72, y: 12 })
  assert.deepEqual(country.group.children, [country.inland])
  assert.equal(build.mock.callCount(), 1)
  assert.equal(prefetch.mock.callCount(), 0)

  t.mock.method(console, 'warn', () => {})
  build.mock.mockImplementationOnce(async () => { throw new Error('offline') })
  const retry = streamInland({ prefetch }, build)
  await retry.prime()
  assert.equal(retry.inland, undefined)
  retry.update({ z: -72, y: 12 })
  await new Promise(setImmediate)
  assert.ok(retry.inland)
  assert.equal(prefetch.mock.callCount(), 1)
})

test('paper requests ignore the warm-up camera and start once on approach', async t => {
  const { cottagePapers } = await loadStream(t)
  const texture = t.mock.fn(async () => new Texture())
  const camera = { position: { y: 0, z: 0 } }
  const startup = { phase: 'observing' }
  let frame
  const papers = cottagePapers({
    assets: { texture }, camera, startup,
    beforeRender(fn) { frame = fn; return () => { frame = undefined } },
  })
  frame()
  assert.equal(texture.mock.callCount(), 0)
  startup.phase = 'ready'
  camera.position.z = 24
  frame()
  assert.equal(texture.mock.callCount(), 0)
  camera.position.z = 16
  frame()
  await new Promise(setImmediate)
  assert.equal(frame, undefined)
  assert.equal(texture.mock.callCount(), 2)
  assert.ok(papers.pages.map && papers.letters.map)
})
