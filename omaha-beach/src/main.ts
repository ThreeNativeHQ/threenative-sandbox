import './style.css'
import {defineGame,Scene,AudioBus,type ICtx} from '@threenative/core'
import * as T from 'three'
import {Run,route} from './run.js'
import {coast,ground} from './coast.js'

const get=(s:string)=>document.querySelector<HTMLElement>(s)!
const button=document.querySelector('button')!,brief=get('#brief'),mark=get('#mark')
type State={step:number}
class Landing extends Scene<State,undefined>{
 static override readonly initialState={step:0}
 tick?:Awaited<ReturnType<typeof coast>>
 run=new Run()
 clock=0
 yaw=0
 pitch=-.04
 playing=false
 map=false
 boom!:AudioBuffer
 bus!:AudioBus
 enter(ctx:ICtx<State,undefined>){void this.load(ctx).catch(e=>{console.error(e);button.textContent="Landing failed — refresh"})}
 async load(ctx:ICtx<State,undefined>){
 const {shadowMap}=ctx.renderer.raw as T.WebGLRenderer;shadowMap.enabled=true;shadowMap.type=T.PCFShadowMap
 const bus=this.bus=new AudioBus({camera:ctx.camera})
 const [tick,sound,boom]=await Promise.all([coast(ctx.scene,ctx.camera),new T.AudioLoader().loadAsync('/surf.ogg'),new T.AudioLoader().loadAsync('/boom.ogg')])
 this.boom=boom;this.tick=tick
 let started=false
 button.disabled=false;button.textContent='Begin landing  ›'
 button.onclick=()=>{
 if(!started){void bus.unlock();bus.play(sound,{loop:true,volume:.5});started=true}
 if(this.run.status!=='Running'){this.run=new Run();this.yaw=0;this.pitch=-.04;this.clock=0}
 this.playing=true;this.map=false;brief.hidden=true;button.blur();bus.resume()
 ctx.input.captureMouse()
 }
 }
 exit(){this.bus.dispose()}
 update(ctx:ICtx<State,undefined>,dt:number){
 if(!this.tick)return
 const {input,camera}=ctx,{keys,pointer}=input.raw
 const held=(key:string)=>Number(keys.has(key))
 if(input.justPressed('Enter')&&!this.playing)button.click()
 const r=this.run
 if(this.playing&&input.justPressed('KeyM'))this.map=!this.map
 if(this.playing&&input.justPressed('KeyP'))this.playing=false
 const active=this.playing
 let moving=false
 if(active){
 this.clock+=dt
 if(pointer.down&&!pointer.captured)input.captureMouse()
 this.yaw+=(held('ArrowRight')-held('ArrowLeft'))*dt*1.8+(pointer.captured?pointer.relative.x*.002:0)
 this.pitch=T.MathUtils.clamp(this.pitch+(held('ArrowUp')-held('ArrowDown'))*dt-(pointer.captured?pointer.relative.y*.002:0),-1.2,1.2)
 const dx=held('KeyD')-held('KeyA'),dz=held('KeyS')-held('KeyW'),c=Math.cos(this.yaw),s=Math.sin(this.yaw)
 moving=!!(dx||dz)
 r.advance(dt,dx*c-dz*s,dx*s+dz*c,keys.has('ShiftLeft'))
 if(r.status!=='Running'){this.playing=false;this.map=false}
 }
 if(!this.playing&&brief.hidden){
 input.releaseMouse();brief.hidden=false;this.bus.pause()
 get('h1').textContent=r.status==='Running'?'Paused':r.status
 button.textContent=r.status==='Running'?'Resume':'Retry landing'
 get('p').textContent=Math.min(3,r.step)+' of 3 dispatches recovered'
 }
 const [x,z,label]=route[Math.min(3,r.step)]
 const height=ground(r.x,r.z)
 const climb=T.MathUtils.smoothstep(-r.z,57,72)*(1-T.MathUtils.smoothstep(-r.z,82,90))
 if(r.status==='Delivered'){
 camera.position.set(-2.85,ground(0,-98)+1.69,-95.35);camera.lookAt(14,-3,7)
 }else if(this.map){
 camera.position.set(93,96,37);camera.lookAt(0,0,-34)
 }else{
 camera.position.set(r.x,height+1.7+(moving?.049*Math.sin(this.clock*14):0),r.z)
 camera.rotation.set(this.pitch+.45*climb*Math.cos(this.yaw),-this.yaw,.017*r.shock*Math.sin(this.clock*46),'YXZ')
 }
 camera.updateMatrixWorld()
 const player=get('#player')
 player.hidden=!this.map
 if(this.map){
 const pos=new T.Vector3(r.x,height+1,r.z).project(camera)
 player.style.left=(50+50*pos.x)+'%'
 player.style.top=(50-50*pos.y)+'%'
 player.style.transform='translate(-50%,-50%) rotate('+(this.yaw-.65)+'rad)'
 }
 const point=new T.Vector3(+x,ground(+x,+z)+(r.step===3?2.15:2.65),+z).project(camera)
 const clamp=(a:number)=>T.MathUtils.clamp(a,7,93)
 mark.style.left=(point.z>1?(point.x>0?6:94):clamp(50+50*point.x))+'%'
 mark.style.top=T.MathUtils.clamp(point.z>1?50:50-50*point.y,17,81)+'%'
 get('strong').textContent=(point.z>1?'TURN · ':'')+Math.ceil(Math.hypot(+x-r.x,+z-r.z))+' M'
 get('h2').textContent=String(label)
 get('section small').textContent='0'+(r.step+1)+'  /  FIELD RUNNER'
 get('#timer').textContent=this.playing?Math.ceil(r.time)+' s':''
 document.querySelector('progress')!.value=r.energy;
 (ctx.scene.fog as T.FogExp2).density=this.map?.00485:r.status==="Delivered"?.0047:.0078;
 this.tick(this.clock,active?dt:0,!this.map&&r.status!=='Delivered',moving,keys.has('ShiftLeft')&&r.energy>0,r.z>4,r.step,(x,z)=>{const d=Math.hypot(r.x-x,r.z-z);this.bus.play(this.boom,{volume:Math.min(.8,12/d)});r.shock=Math.max(0,1-d/28)})
 }
}
const game=defineGame<State>({
 camera:{projection:'perspective',fov:68,near:.035,far:1600},scenes:{landing:Landing},start:'landing',autoBatch:false,step:1/60,
 renderer:{projection:false,alphaAntialiasing:true},
 input:{KeyM:{keys:['KeyM']},KeyP:{keys:['KeyP']},Enter:{keys:['Enter']},aim:{pointerRelative:true,captureOnClick:false}}
})
void game.start()
