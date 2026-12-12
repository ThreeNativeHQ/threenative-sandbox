import assert from 'node:assert/strict'
import { test } from 'node:test'
import * as T from 'three'
import { createAssetLoader } from '@threenative/core'
import { createServer } from 'vite'

test('hedgerows stream by camera cell and the map includes both edges', async t => {
  const server = await createServer({
    server: { middlewareMode: true, hmr: false, ws: false, watch: null },
    optimizeDeps: { noDiscovery: true },
  })
  t.after(() => server.close())
  const { hedgeCells, planVillage, roofFires } = await server.ssrLoadModule('/src/inland.ts')
  const { buildings } = planVillage(() => 22)
  assert.equal(roofFires.length, 3)
  assert.deepEqual(roofFires, buildings.filter(b => b.burning).map(({ house, y, h, rise, span }) =>
    [house[0] - 1.6, y + h + rise * (1 - 1.34 / span), house[1] + 1.34]))
  const camera = new T.PerspectiveCamera()
  const model = () => new T.Group().add(new T.Mesh(new T.BoxGeometry()))
  let slices = 0
  const cells = await hedgeCells({ camera, assets: createAssetLoader() }, model(), model(), () => 22, new T.MeshBasicMaterial(), async () => { slices++ })
  assert.ok(slices > 1, "hedge rows must allow work between frames")
  t.after(() => cells.dispose())
  async function visit(x, y, z) {
    camera.position.set(x, y, z)
    camera.updateMatrixWorld()
    for (let i = 0; i < 50; i++) {
      cells.update(undefined, camera)
      await new Promise(resolve => setImmediate(resolve))
      const stats = cells.stats()
      if (stats.loadedCells && stats.loadedCells === stats.residentCells) return stats
    }
    assert.fail('inland placements failed to load')
  }
  const west = await visit(-230, 24, -200)
  const east = await visit(230, 24, -200)
  const map = await visit(197, 152, 201)
  assert.deepEqual(map.pressure, { cells: 0, instances: 0, bytes: 0 })
  assert.ok(west.instances > 0 && east.instances > 0)
  assert.ok(map.instances > Math.max(west.instances, east.instances))
  assert.deepEqual(new Set(map.residentKeys), new Set([...west.residentKeys, ...east.residentKeys]))
})
