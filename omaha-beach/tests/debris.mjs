import test from 'node:test'
import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import { BoxGeometry, DirectionalLight, Mesh, PerspectiveCamera } from 'three'
import { coastVisibility } from '../src/beach.js'

import { sectors, route, blocks, wrecks } from '../src/run.js'
import { exitDistance } from '../src/inland-layout.js'
import { debrisSites } from '../src/debris.js'

test('each library prop is one textured, batchable mesh with a sand-level origin', () => {
  const files = readdirSync('assets/debris').filter(name => name.endsWith('.glb'))
  assert.equal(files.length, 32)
  for (const file of files) {
    const bytes = readFileSync('assets/debris/' + file)
    const gltf = JSON.parse(bytes.subarray(20, 20 + bytes.readUInt32LE(12)))
    assert.equal(gltf.nodes[0].name + '.glb', file)
    assert.equal(gltf.meshes.length, 1, file)
    const [mesh] = gltf.meshes
    assert.equal(mesh.primitives.length, 1, file)
    assert.equal(gltf.images.length, 1, file)
    const { POSITION, COLOR_0 } = mesh.primitives[0].attributes
    assert.ok(Number.isInteger(COLOR_0), file)
    assert.ok(Math.abs(gltf.accessors[POSITION].min[1]) < 0.001, file)
  }
})

test('the landing omits the loose ramp and jeep and keeps objectives, obstacles and exits clear', () => {
  const ground = (x,z) => -.041*z + .03*Math.sin(x)
  const sites = debrisSites(ground)
  assert.deepEqual(sites, debrisSites(ground))
  assert.deepEqual([...new Set(sites.map(s => s.name+'.glb'))].sort(), readdirSync('assets/debris')
    .filter(file => !['landing-ramp.glb', 'overturned-jeep.glb'].includes(file)).sort())
  for (const {name,x,y,z,r} of sites) {
    if (name === 'stretcher' || name === 'spent-brass') assert.ok(ground(x,z)-y < .01, name)
    for (const [a,b] of [...route,...blocks]) assert.ok(Math.hypot(x-a,z-b) > r+1, name)
    if (z < -45) assert.ok(exitDistance(x,z) > 4+r, name)
    if (['dinghy','split-hull','propeller','life-rings'].includes(name)) assert.ok(z > -12)
    if (name === 'track') assert.ok(wrecks.some(([a,b]) => Math.hypot(a-x,b-z) < 11))
  }
  for (const sector of sectors) {
    assert.ok(sites.filter(s => Math.abs(s.x-sector.x) < 20).length >= 8, sector.name)
    const sign = sites.find(s => s.name === sector.name.toLowerCase().replace(' ','-'))
    if (sign) assert.ok(Math.abs(sign.x-sector.x) < 12 && sign.z < -42)
  }
})

test('a rise inside the footprint cannot poke through a stretcher', () => {
  const flat = () => 1
  const first = debrisSites(flat).find(s => s.name === 'stretcher')
  const peak = first.x + first.r / 2
  const bumped = (x,z) => 1 + .18 * Math.max(0, 1 - Math.hypot(x-peak,z-first.z) / .24)
  assert.ok(!debrisSites(bumped).some(s => s.x === first.x && s.z === first.z))
})

test('small debris leaves the distant view and returns on approach', () => {
  const prop = new Mesh(new BoxGeometry())
  prop.userData.drawDistance = 36
  const cull = coastVisibility([], [prop], new DirectionalLight())
  const camera = new PerspectiveCamera(60, 1, .1, 200)
  camera.position.z = 45
  cull(camera)
  assert.equal(prop.visible, false)
  camera.position.z = 20
  cull(camera)
  assert.equal(prop.visible, true)
})
