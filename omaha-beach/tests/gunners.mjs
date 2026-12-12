import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Run } from '../src/run.js'
import { bunkers } from '../src/inland-layout.js'

test('a casemate volley also drives one bounded standing burst, leaving the radio post quiet', () => {
  const r = new Run(), b = r.battle
  for (let i=0;i<210;i++) r.advance(1/60,0,0)
  const shots = b.fresh.filter(e=>e.post !== undefined)
  assert.equal(shots.length,9)
  const site = bunkers.find(p=>p.i===shots[0].post)
  assert.ok(site.i)
  assert.equal(shots.filter(e=>e.tracer).length,3)
  for(const [i,e] of shots.entries()){
    assert.equal(e.post,site.i)
    assert.ok(e.incoming && e.miss && b.events.includes(e.miss))
    assert.ok(Math.hypot(e.x-site.x,e.z-site.z)<2.3)
    if(i) assert.ok(e.time-shots[i-1].time>.09)
  }
  assert.equal(r.retry().battle.fresh.length,0)
})

test('outdoor automatic fire identifies only its own actor for flash alignment', () => {
  const b = new Run().battle
  const mark = b.troops[4]
  Object.assign(mark, { x: 2, z: -54 })
  b.time = 2
  for (const i of [29,28]) Object.assign(b.troops[i], { x: 2, z: -64, target: mark, yaw: Math.PI })
  b.rand = () => .99
  b.shoot(b.troops[29],mark,true)
  assert.equal(b.fresh[0].actor,29)
  b.shoot(b.troops[28],mark,false)
  assert.equal(b.fresh[1].actor,undefined)
})

test('standing rig keeps its boots planted and moves the flash socket with the burst', async t => {
  const { createServer } = await import('vite')
  const { GLTFLoader } = await import('three/addons/loaders/GLTFLoader.js')
  const { Scene, Vector3 } = await import('three')
  const { readFileSync } = await import('node:fs')
  const server = await createServer({server:{middlewareMode:true,hmr:false,ws:false,watch:null},optimizeDeps:{noDiscovery:true}})
  t.after(()=>server.close())
  const { standingPosts } = await server.ssrLoadModule('/src/gunners.ts')
  async function load(file) {
    const data = readFileSync(file), end = 20 + data.readUInt32LE(12)
    const json = JSON.parse(data.subarray(20,end))
    json.materials = json.materials.map(()=>({}))
    data.fill(32,20,end)
    data.write(JSON.stringify(json),20)
    return new GLTFLoader().parseAsync(data.buffer.slice(data.byteOffset,data.byteOffset+data.length),'')
  }
  const scene = new Scene(), b = new Run().battle
  const actor = await load('public/field.glb'), prop = await load('assets/mg42/mg42-display.glb')
  const update = standingPosts(scene,actor,prop.scene,()=>0,()=>{})
  assert.equal(scene.children.length,bunkers.length-1)
  const site = bunkers.find(p=>p.i===1)
  const rig = scene.getObjectByName('Casemate 1')
  assert.ok(rig.getObjectByName('Belt') && rig.getObjectByName('Support'))
  const tip = rig.getObjectByName('Flash origin')
  const boot = rig.getObjectByName('Shin1')
  const position = o => o.getWorldPosition(new Vector3())
  b.postBurst = {site,start:1,count:1}
  b.time = 1
  b.fresh.push({post:1})
  update(b,rig.position)
  const at = position(tip), foot = position(boot)
  assert.ok(at.y > 1.7 && at.y < 2.1)
  assert.ok(at.distanceTo(new Vector3().copy(b.fresh[0])) < 1e-6)
  b.time += .035
  b.fresh.length = 0
  update(b,rig.position)
  assert.ok(at.distanceTo(position(tip)) > .01)
  assert.ok(foot.distanceTo(position(boot)) < .01)
})
