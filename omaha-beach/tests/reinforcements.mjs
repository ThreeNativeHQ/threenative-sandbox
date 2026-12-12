import { test } from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import { createServer } from 'vite'
import { blocks, craft, wrecks } from '../src/run.js'

test('landing groups cross the beach between obstacles', async (t) => {
  const server = await createServer({
    server: { middlewareMode: true, ws: false, hmr: false, watch: null },
    optimizeDeps: { noDiscovery: true },
  })
  t.after(() => server.close())
  const { routes, advance, reinforcements } = await server.ssrLoadModule('/src/reinforcements.ts')
  assert.ok(routes.some(route => route[0] >= 146))
  const obstacles = [...blocks.map(([x,z]) => [x,z,2]), ...wrecks.map(([x,z]) => [x,z,4])]
  for (const [x,z,a] of craft)
    for (let i=0; i<=9; i++) obstacles.push([x-i*Math.sin(a), z-i*Math.cos(a), 2.7])
  for (const route of routes) {
    for (let d=0; d<70; d+=0.25) {
      const { x,z } = advance(route,d)
      assert.equal(z,5-d)
      for (const [a,b,r] of obstacles)
        assert.ok(Math.hypot(x-a,z-b)>r+1.1, `route ${route} at ${x},${z}`)
    }
  }

  const scene = new T.Scene()
  const camera = new T.PerspectiveCamera(65, 1.7, 0.1, 250)
  const frustum = new T.Frustum()
  const ground = (x,z) => x * 0.01 - z * 0.04
  const update = reinforcements(scene, ground, (figure) => {
    const body = new T.Mesh(new T.SphereGeometry(0.5, 10, 8), new T.MeshStandardMaterial())
    const pack = body.clone()
    pack.position.y = 3
    figure.add(body, pack)
    return ({ phase }) => { body.position.y = 1 + Math.sin(phase) }
  }, new T.CircleGeometry(), new T.MeshBasicMaterial())
  const group = scene.children[0]
  const batch = group.children[0]
  assert.equal(batch.geometry.parameters.radius, 0.5)
  assert.equal(batch.geometry.index.count, 90)
  const checkCapacity = () => {
    for (const mesh of group.children) {
      assert.equal(mesh.count, mesh.instanceMatrix.count)
      if (mesh.instanceColor) assert.equal(mesh.instanceColor.count, mesh.count)
    }
  }
  checkCapacity()
  update(42, camera, frustum)
  assert.equal(group.visible, false)
  camera.position.set(42, 19, -110)
  camera.lookAt(48, 0, 0)
  camera.updateMatrixWorld()
  frustum.setFromProjectionMatrix(new T.Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse))
  const matrix = new T.Matrix4()
  let firstZ
  for (let t = 40; t <= 73; t += 0.25) {
    update(t, camera, frustum)
    assert.equal(group.visible, true)
    checkCapacity()
    assert.equal(batch.count, 2 * 80)
    for (let i = 0; i < 80; i++) {
      batch.getMatrixAt(i, matrix)
      const { x, y, z } = new T.Vector3().setFromMatrixPosition(matrix)
      if (i === 0 && t === 44) firstZ = z
      if (i === 0 && t === 45) assert.ok(firstZ - z > 3 && firstZ - z < 3.6, "reinforcements match the landing pace")
      // They grow in over 0.8 s from the moment the bluff-top view opens, then stand full size.
      if (t >= 42) assert.ok(Math.abs(y - 0.5 - ground(x,z)) < 0.02)
      else if (t === 40) assert.ok(y - ground(x,z) < 0.2, 'popped in at full size')
    }
  }
})
