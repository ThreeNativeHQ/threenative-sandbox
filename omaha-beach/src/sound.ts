import type { AudioBus } from '@threenative/core'
import { AudioLoader, Vector3 } from 'three'
import type { Run } from './run.js'

export async function soundscape(bus:AudioBus) {
  const loader = new AudioLoader()
  const [waves,impact,distant,steps,wade,radio] = await Promise.all([
    'surf','boom',...(import.meta.env.HAS_AMBIENCE?['local/distant','local/steps','local/wade','local/wireless']:[])
  ].map(name=>loader.loadAsync('/'+name+'.ogg')))
  let nextFoot=0, stride=0, sequence=0
  return {
    start(){
      // Keep the breakers at the shoreline as the player crosses the ridge.
      for(const x of [-72,0,72]) bus.playAt(waves,new Vector3(x,0,10),{loop:true,volume:.32,refDistance:24,detune:x*.42})
      if(distant) bus.playAt(distant,new Vector3(-22,12,-65),{loop:true,refDistance:74,volume:.8})
    },
    move(dt:number, distance:number, run:Run, previous:number){
      if(!steps)return
      if(run.step!==previous)bus.play(radio,{volume:.37,detune:previous*19-60})
      if(distance<.001){nextFoot=0;return}
      stride+=distance
      nextFoot-=dt
      if(nextFoot>0)return
      const water=run.z>2
      bus.play(water?wade:steps,{volume:water?.37:.23,detune:Math.sin(stride*19)*148})
      nextFoot=Math.min(.48,Math.max(.26,1.52*dt/distance))
    },
    boom(x:number,y:number,z:number){
      bus.playAt(impact,new Vector3(x,y,z),{volume:.64,refDistance:14,detune:-85+Math.sin(++sequence*43)*144})
    }
  }
}
