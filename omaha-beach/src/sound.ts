import type { AudioBus } from '@threenative/core'
import { AudioLoader, Vector3 } from 'three'
import type { Run } from './run.js'
import { isLane, villages } from './inland-layout.js'

export async function soundscape(bus:AudioBus) {
  const loader = new AudioLoader()
  const [waves,impact,wind,left,right,distant,steps,wade,radio] = await Promise.all([
    'surf','boom','audio/wind','audio/gravel-a','audio/gravel-b',
    ...(import.meta.env.HAS_AMBIENCE?['local/distant','local/steps','local/wade','local/wireless']:[])
  ].map(name=>loader.loadAsync('/'+name+'.ogg')))
  let sequence=0
  return {
    start(){
      // Keep the breakers at the shoreline as the player crosses the ridge.
      for(const x of [-72,0,72]) bus.playAt(waves,new Vector3(x,0,10),{loop:true,volume:.32,refDistance:24,detune:x*.42})
      if(distant) bus.playAt(distant,new Vector3(-22,12,-65),{loop:true,refDistance:74,volume:.8})
      for(const [x,z] of villages) bus.playAt(wind,new Vector3(x,27,z),{loop:true,volume:.28,refDistance:32,detune:x*.56})
    },
    move(gait:number, run:Run, previous:number){
      if(radio && run.step!==previous)bus.play(radio,{volume:.37,detune:previous*19-60})
      const footfall=Math.floor(run.gait)
      if (Math.floor(gait) === footfall) return
      const water=run.z>2
      const gravel=run.z < -95 && isLane(run.x,run.z)
      const clip=gravel ? (footfall % 2 ? left : right) : water ? wade : steps
      if(clip) bus.play(clip,{volume:gravel?.33:water?.37:.23,detune:Math.sin(run.gait*19)*148})
    },
    boom(x:number,y:number,z:number){
      bus.playAt(impact,new Vector3(x,y,z),{volume:.64,refDistance:14,detune:-85+Math.sin(++sequence*43)*144})
    }
  }
}
