import { test } from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import { createServer } from 'vite'

test('brass sinks quietly in the surf, ignores a teleport and clears for a retry', async (t) => {
  const server = await createServer({ server: { middlewareMode: true, hmr: false, ws: false, watch: null }, optimizeDeps: { noDiscovery: true } })
  t.after(() => server.close())
  const { casings } = await server.ssrLoadModule('/src/casings.ts')
  const camera = new T.PerspectiveCamera()
  camera.updateMatrixWorld()
  const scene = new T.Scene()
  const sea = casings(scene, () => -0.9)
  sea.eject(new T.Vector3(0, 1.6, 20), camera, new T.Vector3(), true)
  let landed = 0
  for (let i = 0; i < 180; i++) landed += sea.update(1 / 60)
  assert.equal(landed, 0, 'brass rang on water')
  const brass = scene.children[0], m = new T.Matrix4()
  brass.getMatrixAt(0, m)
  assert.ok(m.elements[13] < 0, 'brass floats at ' + m.elements[13])

  const sand = casings(new T.Scene(), () => 0)
  // Closing the map moves the eye 150 m in one frame: that is not the runner's speed.
  sand.eject(new T.Vector3(0, 1.6, 0), camera, new T.Vector3(9000, 0, 0), false)
  const p = sand.pieces[0][0]
  assert.ok(p.v.length() < 15, 'casing launched at ' + p.v.length())
  sand.clear()
  assert.ok(sand.pieces.flat().every((piece) => !piece.live && piece.p.y < -50))
})
