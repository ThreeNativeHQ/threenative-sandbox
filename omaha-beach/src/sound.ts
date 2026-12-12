import type { AudioBus } from '@threenative/core'
import { AudioLoader, MathUtils, type PositionalAudio, Vector3 } from 'three'
import type { Run } from './run.js'
import { isRoad, rooms, trenchDepth, villages } from './inland-layout.js'
import { roofFires } from './inland.js'

export async function soundscape(bus:AudioBus) {
  const loader = new AudioLoader()
  const load = (name:string) => loader.loadAsync('/'+name+'.ogg')
  const pair = (name:string) => Promise.all(['a','b'].map(side=>load('audio/'+name+'-'+side)))
  const [waves,impact,wind,fire,paper,gravel,wood,grass,sand,water,local] = await Promise.all([
    load('surf'),load('boom'),load('audio/wind'),load('audio/fire'),load('audio/paper'),
    pair('gravel'),pair('wood'),pair('grass'),pair('sand'),pair('water'),
    import.meta.env.HAS_AMBIENCE ? Promise.all(['distant','steps','wade','wireless'].map(name=>load('local/'+name))) : []
  ])
  const [distant,steps,wade,radio] = local
  if(steps) sand[1]=steps
  if(wade) water[1]=wade
  const beds:{voice:PositionalAudio,volume:number}[]=[]
  function bed(buffer:AudioBuffer, point:Vector3, volume:number, refDistance:number, detune=0){
    const voice=bus.playAt(buffer,point,{loop:true,volume,refDistance,detune})
    beds.push({voice,volume})
  }
  let sequence=0, outdoor=1
  // Metal strikes are synthesised: a few inharmonic partials with fast decays.
  function ring(seconds:number, partials:[number,number,number][]) {
    const rate=44100, buffer=new AudioBuffer({length:Math.floor(seconds*rate),sampleRate:rate,numberOfChannels:1}), data=buffer.getChannelData(0)
    for (let i=0;i<data.length;i++) {
      const t=i/rate
      for (const [hz,gain,decay] of partials) data[i]+=gain*Math.sin(2*Math.PI*hz*t)*Math.exp(-t*decay)
      data[i]*=Math.min(1,t*4000)
    }
    return buffer
  }
  // The en-bloc clip's ring, and brass on the ground.
  // Built on first use: AudioBuffer exists only in the browser.
  let clipPing:AudioBuffer|undefined, brassTink:AudioBuffer|undefined, lastTink=0
  return {
    start(){
      for(const x of [-144,-72,0,72,144]) bed(waves,new Vector3(x,0,10),.28,24,x*.42)
      if(distant) bed(distant,new Vector3(-22,12,-65),.8,74)
      for(const [x,z] of villages) bed(wind,new Vector3(x,27,z),.28,32,x*.56)
      for(const [x,y,z] of roofFires) bed(fire,new Vector3(x,y,z),.42,9,x*.83)
    },
    resume(){
      bus.resume()
      outdoor=1
      for(const {voice,volume} of beds) voice.setVolume(volume)
    },
    move(gait:number, run:Run, previous:number, copied=false){
      const {x,z}=run
      const inside=([a,b,w,d]:number[])=>Math.abs(x-a)<w && Math.abs(z-b)<d
      const room=rooms.find(r=>inside(r.home))
      const level=room ? 1-.72*MathUtils.smoothstep(room.home[1]+room.home[3]-z,0,1.3) : 1
      if(level!==outdoor){
        outdoor=level
        for(const {voice,volume} of beds) voice.setVolume(volume*outdoor)
      }
      if(copied) bus.play(paper,{volume:.38,detune:-45})
      if(run.step!==previous){
        if([0,1,2,8,10,11].includes(previous)) bus.play(paper,{volume:.4,detune:previous*23-90})
        else if(radio) bus.play(radio,{volume:.37,detune:previous*19-60})
      }
      const footfall=Math.floor(run.gait)
      if(Math.floor(gait)===footfall) return
      const rug=room && inside(room.rugBounds)
      const clips=room || trenchDepth(x,z)>0 ? wood : z>2 ? water : z>-60 ? sand :
        z>-67 || isRoad(x,z) ? gravel : grass
      const volume=rug?.11:clips===gravel?.33:clips===water?.37:.23
      bus.play(clips[footfall%2],{volume,detune:Math.sin(run.gait*19)*148-(rug?280:0)})
    },
    ping(){
      bus.play(clipPing??=ring(.9,[[2540,.5,7],[3820,.3,11],[6110,.14,18],[1270,.1,9]]),{volume:.42,detune:40*Math.sin(++sequence*7)})
    },
    tink(count:number){
      const now=performance.now()
      if (now-lastTink<45) return
      lastTink=now
      bus.play(brassTink??=ring(.16,[[4300,.35,38],[6900,.22,55],[9100,.1,70]]),{volume:Math.min(.2,.08*count),detune:300*Math.sin(++sequence*19)})
    },
    shot(){
      bus.play(impact,{volume:.6,detune:1250 + 65*Math.sin(++sequence*13)})
      bus.play(wood[0],{volume:.34,detune:740})
    },
    boom(x:number,y:number,z:number){
      bus.playAt(impact,new Vector3(x,y,z),{volume:.64*outdoor,refDistance:14,detune:-85+Math.sin(++sequence*43)*144})
    }
  }
}
