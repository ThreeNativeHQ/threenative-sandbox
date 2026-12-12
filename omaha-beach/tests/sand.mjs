import { test } from 'node:test'
import assert from 'node:assert/strict'
import { PlaneGeometry, Float32BufferAttribute, Scene } from 'three'
import { beachHeight } from '../src/beach.js'
import { beachSand } from '../src/sand.js'

test('sand craters change walking height, eject sand, erase prints and reset on retry', () => {
  const grid = new PlaneGeometry(12, 12, 48, 48).rotateX(-Math.PI / 2).translate(0, 2, -20)
  grid.setAttribute('color', new Float32BufferAttribute(new Float32Array(49*49*3).fill(1), 3))
  const scene = new Scene()
  const sand = beachSand(scene, grid, (x,z) => beachHeight(grid,x,z))
  const height = () => beachHeight(grid,0,-20)
  const hit = kind => sand.update(0, [{x:0,z:-20,kind,time:0}])
  hit('vehicle')
  assert.equal(height(),2)
  hit('grenade')
  const small = height()
  assert.ok(small < 2)
  sand.reset()
  assert.equal(height(),2)
  const soldier = {x:0,z:-20,yaw:0,phase:0}
  sand.step(soldier)
  soldier.phase = Math.PI
  sand.step(soldier)
  sand.step(soldier)
  assert.equal(scene.getObjectByName('Boot prints').count,1)
  hit('impact')
  assert.ok(height() < small)
  assert.ok(beachHeight(grid,2.5,-20) > 2)
  const reference = grid.clone()
  reference.computeVertexNormals()
  assert.ok(grid.attributes.normal.array.every((n,i) => Math.abs(n-reference.attributes.normal.array[i]) < 1e-5))
  sand.update(.3, [])
  assert.ok(scene.getObjectByName('Airborne sand').count > 0)
  assert.equal(scene.getObjectByName('Boot prints').count,0)
  sand.reset()
  hit('explosion')
  assert.ok(height() < 1)
  for (let i=0;i<10;i++) hit('explosion')
  assert.ok(height() > 0)
  sand.reset()
  assert.equal(height(),2)
  assert.ok(grid.attributes.color.array.every(c => c === 1))
})

test('terrain queries reuse the stretched grid search while reading live elevations', () => {
  const grid = new PlaneGeometry(2, 2, 460, 155).rotateX(-Math.PI / 2)
  const p = grid.attributes.position
  for (let i = 0; i < p.count; i++) {
    const u = p.getX(i), v = (1 - p.getZ(i)) / 2
    const x = 152 * u + 713 * u ** 7, z = -66 - 148 * v - 606 * v ** 8
    p.setXYZ(i, x, x + z, z)
  }
  let reads = 0
  p.array = new Proxy(p.array, { get(a, key) { reads++; return a[key] } })
  beachHeight(grid, 0, -100)
  reads = 0
  for (let i = 0; i <= 100; i++) {
    const x = 17.3 * i - 865, z = -820 + 7.54 * i
    assert.ok(Math.abs(beachHeight(grid, x, z) - (x + z)) < .001)
  }
  assert.ok(reads < 1500, reads + ' packed coordinate reads')
  p.setY(0, 42)
  assert.equal(beachHeight(grid, -865, -820), 42)
})
