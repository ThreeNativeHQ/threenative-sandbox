import test from 'node:test'
import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'

test('each library prop is one textured, batchable mesh with a sand-level origin', () => {
  const files = readdirSync('assets/debris').filter(name => name.endsWith('.glb'))
  assert.equal(files.length, 32)
  for (const file of files) {
    const bytes = readFileSync('assets/debris/' + file)
    const gltf = JSON.parse(bytes.subarray(20, 20 + bytes.readUInt32LE(12)))
    assert.equal(gltf.meshes.length, 1, file)
    const [mesh] = gltf.meshes
    assert.equal(mesh.primitives.length, 1, file)
    assert.equal(gltf.images.length, 1, file)
    const { POSITION, COLOR_0 } = mesh.primitives[0].attributes
    assert.ok(Number.isInteger(COLOR_0), file)
    assert.ok(Math.abs(gltf.accessors[POSITION].min[1]) < 0.001, file)
  }
})
