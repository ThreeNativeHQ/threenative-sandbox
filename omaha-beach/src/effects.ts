import * as T from 'three'


// Soft billows share one radial mask, with separate wind and lift per plume.
export function effects(scene:T.Scene,ground:(x:number,z:number)=>number,steel:T.Material,grey:T.Material){
 const data=new Uint8Array(128*128*4)
 for(let i=0;i<128*128;i++){
 const x=(i%128-64)/64,y=((i>>7)-64)/64
 const r=Math.hypot(x,y)+.068*Math.sin(x*13+y*5)*Math.cos(y*11)+.033*Math.cos(x*27-y*14)+Math.sin(x*32+y*22)*Math.sin(y*45)*.022
 data.set([255,255,255,255*Math.max(0,1-r*r)**2],4*i)
 }
 const map=new T.DataTexture(data,128,128);map.needsUpdate=true;map.magFilter=T.LinearFilter
 function puff(color:number,glow=false){
 const o=new T.Sprite(new T.SpriteMaterial({map,color,depthWrite:false,blending:glow?T.AdditiveBlending:T.NormalBlending}))
 scene.add(o);return o
 }
 const columns=[[-27,-19],[25,-41],[-8,-71],[52,10],[-85,-4],[101,-38],[-38,63],[-101,-57],[134,44]].map(([x,z],idx)=>{
 const y=Math.max(0,ground(x,z))
 const fire=puff(0xff842d,true)
 fire.position.set(x,y+2.35,z)
 const wreck=new T.Mesh(new T.BoxGeometry(5,1.5,2.6),steel)
 const cab=new T.Mesh(new T.BoxGeometry(2.24,1.12,2.08),grey)
 cab.position.set(.7,.88,0);cab.rotation.y=.16;wreck.add(cab)
 const wheel=new T.CylinderGeometry(.48,.48,.32,12)
 for(const side of [-1,1]){
 const track=new T.Mesh(new T.BoxGeometry(5.4,.76,.54),grey)
 track.position.set(0,-.27,side*1.39);wreck.add(track)
 for(let j=-2;j<=2;j++){
 const rim=new T.Mesh(wheel,steel)
 rim.rotation.x=Math.PI/2;rim.position.set(j,-.27,side*1.59);wreck.add(rim)
 }
 }
 wreck.position.set(x,y+.22,z);wreck.rotation.set(.13,x,.09);wreck.castShadow=true;wreck.receiveShadow=true;scene.add(wreck)
 return {x,y,z,idx,fire,cloud:Array.from({length:19},()=>puff(idx%2?0x25232a:0x161a21))}
 })
 const blast=Array.from({length:7},(_,i)=>({flash:puff(0xffaf58,true),dust:Array.from({length:11},()=>puff(i<3?0xc7d1d6:0x4f4339))}))
 return (t:number,impact:(x:number,z:number)=>void)=>{
 for(const {x,y,z,idx,fire,cloud} of columns){
 fire.scale.set(9,7+Math.sin(24*t+idx),1)
 cloud.forEach((o,i)=>{
 const f=(t*.073+i/cloud.length)%1
 const d=5+f*22
 o.position.set(x+f*f*19+Math.sin(i*9+idx)*d*.135,y+1+f*(idx%2?22:35),z+Math.cos(i*7)*d*.13)
 o.scale.set(d,d,1);o.material.rotation=i+t*.12
 o.material.opacity=(1-f)**1.4*.74
 })
 }
 blast.forEach(({flash,dust},i)=>{
 const phase=(t+i*1.47)/5.3,cycle=Math.floor(phase),f=phase-cycle
 const x=42*Math.sin(7*cycle+i*62+1.5),z=i<3?12+8*Math.sin(cycle*57+i*9):-8-49*Math.abs(Math.cos(i*49+cycle))
 const y=Math.max(ground(x,z),0)
 if(f<flash.userData.last)impact(x,z)
 flash.userData.last=f
 flash.position.set(x,y+1,z);flash.scale.setScalar(13);flash.material.opacity=Math.max(0,1-f*19)*3
 dust.forEach((o,j)=>{
 const h=Math.min(f*4,1),spread=h*(1+j%4),d=(1.2+f*8)
 o.position.set(x+Math.sin(j*8)*spread,y+(1-(1-h)**3)*(2+j%7),z+Math.cos(j*8)*spread)
 o.scale.set(d,d*(1+2*(1-h)),1);o.material.opacity=Math.max(0,1-f*1.85)
 })
 })
 }
}
