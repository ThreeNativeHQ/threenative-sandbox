import type { AudioBus } from '@threenative/core'
import { AudioLoader, MathUtils, type PositionalAudio, Vector3 } from 'three'
import type { Run } from './run.js'
import { isRoad, rooms, trenchDepth, villages } from './inland-layout.js'
import { roofFires } from './inland.js'

export async function soundscape(bus:AudioBus) {
  const loader = new AudioLoader()
  const load = (name:string) => loader.loadAsync('/'+name+'.ogg').catch(error=>{
    console.warn('Skipping unavailable audio',name,error)
    return undefined
  })
  const pair = (name:string) => Promise.all(['a','b'].map(side=>load('audio/'+name+'-'+side)))
  const [waves,impact,wind,fire,paper,gravel,wood,grass,sand,water,local] = await Promise.all([
    load('surf'),load('boom'),load('audio/wind'),load('audio/fire'),load('audio/paper'),
    pair('gravel'),pair('wood'),pair('grass'),pair('sand'),pair('water'),
    import.meta.env.HAS_AMBIENCE ? Promise.all(['distant','steps','wade','wireless'].map(name=>load('local/'+name))) : []
  ])
  const [distant,steps,wade,radio] = local
  if(steps) sand[1]=steps
  if(wade) water[1]=wade
  for(const clips of [gravel,wood,grass,sand,water]){
    clips[0]??=clips[1]
    clips[1]??=clips[0]
  }
  const beds:{voice:PositionalAudio,volume:number}[]=[]
  function bed(buffer:AudioBuffer|undefined, point:Vector3, volume:number, refDistance:number, detune=0){
    if(!buffer) return
    const voice=bus.playAt(buffer,point,{loop:true,volume,refDistance,detune})
    beds.push({voice,volume})
  }
  let sequence=0, outdoor=1
  // Metal strikes are synthesised: a few inharmonic partials with fast decays.
  // at: start times of repeated strikes in one buffer, such as a clip seating and the bolt closing.
  function ring(seconds:number, partials:[number,number,number][], at=[0]) {
    const rate=44100, buffer=new AudioBuffer({length:Math.floor(seconds*rate),sampleRate:rate,numberOfChannels:1}), data=buffer.getChannelData(0)
    for (let i=0;i<data.length;i++) {
      for (const start of at) {
        const t=i/rate-start
        if (t<0) continue
        let v=0
        for (const [hz,gain,decay] of partials) v+=gain*Math.sin(2*Math.PI*hz*t)*Math.exp(-t*decay)
        data[i]+=v*Math.min(1,t*4000)
      }
    }
    return buffer
  }
  // The en-bloc clip's ring, and brass on the ground.
  // Built on first use: AudioBuffer exists only in the browser.
  let clipPing:AudioBuffer|undefined, brassTink:AudioBuffer|undefined, ricochet:AudioBuffer|undefined, loading:AudioBuffer|undefined, dryClick:AudioBuffer|undefined, lastTink=0, lastCrack=0, kit:AudioBuffer|undefined, morse:AudioBuffer|undefined
  return {
    get outdoor(){ return outdoor },
    reset(){
      bus.stop()
      beds.length=0
      outdoor=1
    },
    start(){
      if(beds.length) return
      for(const x of [-144,-72,0,72,144]) bed(waves,new Vector3(x,0,10),.28,24,x*.42)
      if(distant) bed(distant,new Vector3(-22,12,-65),.8,74)
      for(const [x,z] of villages) bed(wind,new Vector3(x,27,z),.28,32,x*.56)
      for(const [x,y,z] of roofFires) bed(fire,new Vector3(x,y,z),.42,9,x*.83)
    },
    resume(){
      bus.resume()
      // Resuming inside a cottage keeps the walls between the runner and the beach.
      for(const {voice,volume} of beds) voice.setVolume(volume*outdoor)
    },
    move(gait:number, run:Run, previous:number, copied=false, aided=false){
      const {x,z}=run
      const inside=([a,b,w,d]:number[])=>Math.abs(x-a)<w && Math.abs(z-b)<d
      const room=rooms.find(r=>inside(r.home))
      const level=room ? 1-.72*MathUtils.smoothstep(room.home[1]+room.home[3]-z,0,1.3) : 1
      if(level!==outdoor){
        outdoor=level
        for(const {voice,volume} of beds) voice.setVolume(volume*outdoor)
      }
      if((copied || aided) && paper) bus.play(paper,{volume:.38,detune:-45})
      if(run.step!==previous){
        // The kit's buckles at the aid post; papers elsewhere; the wireless, or a keyed tone when the build has none.
        if(previous===11) bus.play(kit??=ring(.5,[[1800,.3,30],[2700,.2,40],[420,.25,18]],[0,.18]),{volume:.4})
        else if([0,1,2,8,10].includes(previous)){
          if(paper) bus.play(paper,{volume:.4,detune:previous*23-90})
        }
        else bus.play(radio??(morse??=ring(1.05,[[780,.35,26],[1560,.08,40]],[0,.14,.28,.5,.64,.86])),{volume:.37,detune:previous*19-60})
      }
      const footfall=Math.floor(run.gait)
      if(Math.floor(gait)===footfall) return
      const rug=room && inside(room.rugBounds)
      const clips=room || trenchDepth(x,z)>0 ? wood : run.depth>0.05 ? water : z>-60 ? sand :
        z>-67 || isRoad(x,z) ? gravel : grass
      const volume=rug?.11:clips===gravel?.33:clips===water?.37:.23
      const step=clips[footfall%2]
      if(step) bus.play(step,{volume,detune:Math.sin(run.gait*19)*148-(rug?280:0)})
    },
    ping(){
      bus.play(clipPing??=ring(.9,[[2540,.5,7],[3820,.3,11],[6110,.14,18],[1270,.1,9]]),{volume:.42,detune:40*Math.sin(++sequence*7)})
    },
    // Where a bullet struck: a ricochet ring off steel, a slap of water. Earth and timber stay quiet at range.
    hit(surface:string,x:number,y:number,z:number){
      const point=new Vector3(x,y,z)
      const splash=water[sequence%2]
      if(surface==='metal') bus.playAt(ricochet??=ring(.35,[[1900,.4,9],[2870,.25,14],[4400,.12,22]]),point,{volume:.5*outdoor,refDistance:6,detune:600*Math.sin(++sequence*23)})
      else if(surface==='water' && splash) bus.playAt(splash,point,{volume:.4*outdoor,refDistance:5,detune:500+Math.sin(++sequence*11)*120})
    },
    // Clip pressed home at 0.55 s, bolt slams forward at 1.05 s of the 1.25 s reload.
    reload(){
      bus.play(loading??=ring(1.25,[[1300,.32,38],[2650,.2,52],[540,.18,30]],[.12,.55,1.05]),{volume:.36,detune:30*Math.sin(++sequence*5)})
    },
    // The firing pin on an empty chamber.
    dry(){
      bus.play(dryClick??=ring(.09,[[3300,.28,95],[950,.2,70]]),{volume:.3,detune:60*Math.sin(++sequence*9)})
    },
    tink(count:number){
      const now=performance.now()
      if (now-lastTink<45) return
      lastTink=now
      bus.play(brassTink??=ring(.16,[[4300,.35,38],[6900,.22,55],[9100,.1,70]]),{volume:Math.min(.2,.08*count),detune:300*Math.sin(++sequence*19)})
    },
    shot(){
      if(impact) bus.play(impact,{volume:.6,detune:1250 + 65*Math.sin(++sequence*13)})
      if(wood[0]) bus.play(wood[0],{volume:.34,detune:740})
    },
    // Gun reports crack sharper than the shell bursts they send downrange.
    boom(x:number,y:number,z:number,kind='impact'){
      if(!impact) return
      // Small-arms fire along the line: a short crack, at most one every 40 ms.
      if(kind==='rifle'){
        const now=performance.now()
        if(now-lastCrack<40) return
        lastCrack=now
        bus.playAt(impact,new Vector3(x,y+.4,z),{volume:.24*outdoor,refDistance:5,detune:1500+Math.sin(++sequence*31)*160})
        return
      }
      const gun=kind==='tank'||kind==='bunker'
      bus.playAt(impact,new Vector3(x,y,z),{volume:(gun?.5:.64)*outdoor,refDistance:gun?18:14,detune:(gun?380:-85)+Math.sin(++sequence*43)*144})
    }
  }
}
