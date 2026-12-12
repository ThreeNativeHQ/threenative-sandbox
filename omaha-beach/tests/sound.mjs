import { test } from 'node:test'
import assert from 'node:assert/strict'
import { AudioLoader } from 'three'
import { createServer } from 'vite'

test('footsteps follow the floor and shelter fades outdoor loops independently of gait', async t => {
  const server = await createServer({server:{middlewareMode:true, hmr:false,ws:false,watch:null},optimizeDeps:{noDiscovery:true}})
  t.after(()=>server.close())
  t.mock.method(AudioLoader.prototype,'loadAsync',async path=>path)
  const {soundscape}=await server.ssrLoadModule('/src/sound.ts')
  const {roofFires}=await server.ssrLoadModule('/src/inland.ts')
  roofFires.push([20,28,-242])
  const beds=[], played=[]
  const sound=await soundscape({
    playAt(buffer,point,options){
      const voice={buffer,point,...options,setVolume(v){this.volume=v}}
      beds.push(voice)
      return voice
    },
    play(buffer,options){played.push({buffer,...options})}
  })
  sound.start()
  const fire=beds.find(v=>v.buffer==='/audio/fire.ogg')
  assert.deepEqual(fire?.point.toArray(),roofFires[0])
  const outside=fire.volume
  const run={x:0,z:12,gait:2,step:0}
  function step(x,z){
    // The runner reports water depth from the terrain.
    Object.assign(run,{x,z,depth:z>2?.4:0})
    sound.move(1,run,0)
    return played.at(-1)
  }
  assert.match(step(0,12).buffer,/water/)
  assert.match(step(0,-19).buffer,/sand/)
  assert.match(step(5,-230).buffer,/gravel/)
  assert.match(step(50,-195).buffer,/grass/)
  const floor=step(-10.7,-230.6)
  assert.match(floor.buffer,/wood/)
  assert.ok(step(-10.7,-232.7).volume<floor.volume)
  assert.ok(fire.volume<outside*.5)
  run.z=-220
  sound.move(2,run,0)
  assert.equal(fire.volume,outside)
  run.step++
  sound.move(2,run,0)
  assert.equal(played.at(-1).buffer,'/audio/paper.ogg')
  assert.equal(played.length,7)
  run.step = 7
  sound.move(2,run,7,true)
  sound.move(2,run,7,false)
  assert.equal(played.length,8)
  assert.equal(played.at(-1).buffer,'/audio/paper.ogg')
})

async function mix(t, missing=[]) {
  const server=await createServer({server:{middlewareMode:true,hmr:false,ws:false,watch:null},optimizeDeps:{noDiscovery:true}})
  t.after(()=>server.close())
  t.mock.method(AudioLoader.prototype,'loadAsync',async path=>{
    if(missing.includes(path)) throw new Error(path)
    return path
  })
  const {soundscape}=await server.ssrLoadModule('/src/sound.ts')
  const voices=[]
  const sound=await soundscape({
    play(buffer){assert.ok(buffer); voices.push(buffer)},
    playAt(buffer){assert.ok(buffer); voices.push(buffer); return {setVolume(){}}},
    stop(){voices.length=0},
    resume(){}
  })
  return {sound,voices}
}

test('failed clips leave other beds, the alternate footfall and shot layer playable',async t=>{
  const {sound,voices}=await mix(t,['/surf.ogg','/audio/water-a.ogg','/boom.ogg'])
  sound.start()
  assert.ok(voices.includes('/audio/wind.ogg'))
  sound.move(1,{gait:2,x:0,z:12,depth:.4,step:0},0)
  assert.match(voices.at(-1),/water-b|wade/)
  sound.shot()
  sound.boom(0,0,0)
  assert.equal(voices.at(-1),'/audio/wood-a.ogg')
})

test('resume keeps one set of beds and a fresh run drops held one-shots',async t=>{
  const {sound,voices}=await mix(t)
  sound.start()
  const beds=voices.slice()
  sound.shot()
  sound.start()
  sound.resume()
  assert.equal(voices.length,beds.length+2)
  sound.reset()
  sound.start()
  assert.deepEqual(voices,beds)
})

test('completed aid gives feedback once without a change of objective',async t=>{
  const {sound,voices}=await mix(t)
  const run={x:0,z:0,gait:0,step:2}
  sound.move(0,run,2,false,true)
  sound.move(0,run,2)
  assert.deepEqual(voices,['/audio/paper.ogg'])
})

test('objectives without the wireless file key a tone, the kit has its own cue, and resuming indoors stays muffled', async t => {
  // The public build ships without the local ambience files.
  const server = await createServer({server:{middlewareMode:true, hmr:false,ws:false,watch:null},optimizeDeps:{noDiscovery:true},define:{'import.meta.env.HAS_AMBIENCE':'false'}})
  t.after(()=>server.close())
  t.mock.method(AudioLoader.prototype,'loadAsync',async path=>path)
  const made=[]
  globalThis.AudioBuffer ??= class { constructor(o){ this.o=o; made.push(this) } getChannelData(){ return new Float32Array(this.o.length) } }
  t.after(()=>{ if (made.length) delete globalThis.AudioBuffer })
  const {soundscape}=await server.ssrLoadModule('/src/sound.ts')
  const beds=[], played=[]
  const sound=await soundscape({
    playAt(buffer,point,options){ const voice={buffer,point,...options,setVolume(v){this.volume=v}}; beds.push(voice); return voice },
    play(buffer,options){played.push({buffer,...options})},
    resume(){},
  })
  sound.start()
  const run={x:0,z:-19,gait:0,step:4,depth:0}
  sound.move(0,run,3)
  assert.ok(played.at(-1)?.buffer, 'objective 3 completed in silence: ' + JSON.stringify(played))
  run.step=12
  sound.move(0,run,11)
  assert.notEqual(played.at(-1).buffer,'/audio/paper.ogg')
  // Inside the ledger cottage, then pause and resume.
  Object.assign(run,{x:-10.7,z:-232.7})
  sound.move(0,run,12)
  const bed=beds[0], indoor=bed.volume
  sound.resume()
  assert.equal(bed.volume,indoor)
})
