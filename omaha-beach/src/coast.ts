import {fortifications} from './fortifications.js'
import {createViewmodel} from './viewmodel.js'
import {scatterCoast} from './foliage.js'
import {clone} from 'three/addons/utils/SkeletonUtils.js'
import {effects} from './effects.js'
import * as T from 'three'
import {channel} from './sea.js'
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js'
import {blocks,route,craft} from './run.js'

const {sin,cos,max,min}=Math
const clamp=(x:number)=>max(0,min(1,x))
const craters=[[-13,-17,4],[3,-33,3.8],[21,-9,4.4],[-31,-46,4.8],[8,-49,3],[-42,-7,3.2],[34,-38,3.9],[50,-19,4],[-61,-29,3.7]]
function burnt(x:number,z:number){
 if(z>0||z< -58||Math.abs(x)>68)return 0
 let depth=0
 for(const [a,b,r] of craters){
 const d=((x-a)**2+(z-b)**2)/(r*r)
 if(d<1.75)depth+=.78*max(0,1-d)**2-.18*max(0,1-3.2*Math.abs(d-.88))
 }
 return depth
}
export function ground(x:number,z:number){
 const slope=clamp((-z-61)/36)
 const height=-z*.041-burnt(x,z)+slope*slope*(3-2*slope)*(14+3*sin(.084*x+.035*z)+1.2*cos(.32*x+.057*z))+
 (.24*sin(x*.38+z*.21)+.15*sin(x*.88)*sin(z*.75))*clamp((-z+4)/24)
 // The post and bunker share a level earthwork, blended back into the bluff.
 const terrace=clamp((15-Math.abs(x))/8)*clamp((-z-77)/14)*clamp((z+119)/12)
 return height+(17-height)*terrace*terrace*(3-2*terrace)
}
export async function coast(scene:T.Scene,camera:T.Camera){
 const gltf=new GLTFLoader(),loader=new T.TextureLoader()
 const ranger=import.meta.env.HAS_RANGERS?await gltf.loadAsync('/ranger.glb'):null
 const [hedge,arms,prop,wreck,bunker,escort,radio,landing]=await Promise.all(['hedge','arms','prop','wreck','bunker','escort','radio','landing'].map(n=>gltf.loadAsync('/'+n+'.glb')))
 const [sky,ripples,sand,grass,rust,wall,stone,shingle]=await Promise.all([
 ...['sky','ripples',import.meta.env.HAS_SAND?'local/sand':'coast_sand_01','aerial_grass_rock','rusty_metal_02',import.meta.env.HAS_SAND?'local/german-concrete-bunker':'cracked_concrete_wall','coast_sand_rocks_02',import.meta.env.HAS_SAND?'local/stones':'coast_sand_rocks_02'].map(n=>loader.loadAsync('/'+n+'.jpg'))
 ])
 let seed=556
 function rand(){seed=seed*16807%2147483647;return seed/2147483647}
 for(const t of [sky,sand,grass,rust,wall,stone,shingle,ripples]){
 t.wrapS=t.wrapT=T.RepeatWrapping;t.anisotropy=4
 if(t!==ripples)t.colorSpace=T.SRGBColorSpace
 }
 sky.mapping=T.EquirectangularReflectionMapping
 scene.background=sky;scene.backgroundIntensity=1.15
 scene.fog=new T.FogExp2(0x939da9,.008)
 scene.add(new T.HemisphereLight(0xd6e5fa,0xada193,1.95))
 const sun=new T.DirectionalLight(0xffedd5,1.75)
 sun.position.set(46,89,-78);sun.target.position.set(0,0,-40);scene.add(sun,sun.target)
 sun.castShadow=true
 sun.shadow.mapSize.set(2048,2048)
 Object.assign(sun.shadow.camera,{left:-80,right:80,top:80,bottom:-80,near:1,far:210})
 sun.shadow.normalBias=.05;sun.shadow.bias=-.00018;sun.shadow.radius=3
 const scans=scatterCoast(scene,ground,rand)
 const surface=(map:T.Texture|null,c:number)=>new T.MeshStandardMaterial({map,color:c,roughness:.87})
 const concrete=surface(wall,0x787878),steel=surface(rust,0x514f49),grey=surface(null,0x434c50),dark=surface(null,0x20272c),khaki=surface(null,0x565742),rock=surface(stone,0x706961)

 const cube=new T.BoxGeometry(),ball=new T.SphereGeometry(1,10,8)
 function piece(parent:T.Object3D,m:T.Material,x:number,y:number,z:number,w:number,h:number,d:number,geo:T.BufferGeometry=cube){
 const obj=new T.Mesh(geo,m);obj.position.set(x,y,z);obj.scale.set(w,h,d);parent.add(obj);return obj
 }
 for(const [lo,hi,map,tint,size] of [[-62,45,sand,0xaca399,6],[-66,-62,shingle,0x897e70,2.6],[-820,-66,grass,0x706d54,13]] as const){
 const g=new T.PlaneGeometry(2,2,660,hi-lo>200?188:hi-lo)
 const p=g.attributes.position,colors=[]
 for(let i=0;i<p.count;i++){
 const u=p.getX(i),v=(1+p.getY(i))*.5
 const x=265*u+600*u**7,z=hi-lo>200?hi-148*v-606*v**8:hi-(hi-lo)*v
 p.setXYZ(i,x,ground(x,z),z)
 const field=z<-105?.77+.16*sin(Math.floor((x+.17*z)/49)*13+Math.floor((z-.12*x)/28)*36):1
 const damage=1-.75*Math.abs(burnt(x,z))
 const mottling=1+.11*sin(.21*x+sin(z*.54))*cos(.59*z)+.09*cos(.77*x+z*.72)*sin(z*.45)
 const shade=mottling*damage*field*(.55+.45*clamp((-z+1+sin(x*.65+z*.5)*2)/14))*(.93+.07*sin(x*.15+z*.57)*cos(z*.18)+rand()*.04)
 colors.push(shade,shade,shade)
 g.attributes.uv.setXY(i,x/size,z/size)
 }
 g.setAttribute('color',new T.Float32BufferAttribute(colors,3));g.computeVertexNormals()
 const mat=surface(map,tint);mat.vertexColors=true
 const terrain=new T.Mesh(g,mat);terrain.receiveShadow=true;scene.add(terrain)
 }
 const sea=channel(scene,ripples,sky)
 // Combine static details by material so a whole row of landing craft shares draw calls.
 const batches=new T.Group()
 const works=fortifications(batches,ground)
 const falloff=new Uint8Array(64*64*4)
 for(let i=0;i<4096;i++)falloff.set([255,255,255,255*max(0,1-((i%64-32)**2+((i>>6)-32)**2)/1024)**2],i*4)
 const soft=new T.DataTexture(falloff,64,64);soft.needsUpdate=true
 const shadowMat=new T.MeshBasicMaterial({map:soft,color:0x16151a,transparent:true,opacity:.5,depthWrite:false})
 const disc=new T.CircleGeometry(1,16).rotateX(-Math.PI/2)
 function shadow(x:number,z:number,r:number){
 const s=piece(batches,shadowMat,x,ground(x,z)+.052,z,r,1,r*.61,disc)
 s.rotation.x=.045
 }
 hedge.scene.updateMatrixWorld(true)
 hedge.scene.traverse(o=>{
 if(!(o instanceof T.Mesh))return
 const g=o.geometry.clone().applyMatrix4(o.matrixWorld).center()
 for(const [x,z] of blocks){
 const a=piece(batches,steel,x,ground(x,z)+.71,z,2,2,2,g)
 a.rotation.set(rand()*.3,rand()*6,rand()*.35)
 shadow(x,z,1.6)
 }
 })
 for(let i=0;i<1250;i++){
 const x=rand()*260-130,z=-rand()*95,r=.035+rand()**5*.16
 piece(batches,rock,x,ground(x,z),z,r,r*.65,r*.77,ball).rotation.y=x
 if(i%17===0)piece(batches,steel,x,ground(x,z),z,r*2,.11,r*17).rotation.set(.14,x,.12)
 }
 // Splintered driftwood and shingle accumulate around the impact rims.
 for(const [cx,cz,r] of craters){
 for(let j=0;j<72;j++){
 const a=rand()*Math.PI*2,d=r*(.8+rand()**2*.85),x=cx+d*sin(a),z=cz+d*cos(a)
 const s=.04+rand()**3*.28
 piece(batches,rock,x,ground(x,z),z,s*1.2,s*.52,s,ball).rotation.set(rand()*.8,a,rand()*.4)
 }
 }
 const grassTuft=new T.BufferGeometry()
 const blades=[]
 for(let j=0;j<42;j++){
 const x=rand()*1.7-.85,z=rand()*1.3-.65,h=.29+rand()*.65
 blades.push(x-.055,-.36,z,x+.055,-.36,z,x+rand()*.42,h,z+.15)
 }
 grassTuft.setAttribute('position',new T.Float32BufferAttribute(blades,3))
 grassTuft.computeVertexNormals()
 const straw=[0x504d34,0x625e42,0x49472c].map(color=>new T.MeshLambertMaterial({color,side:T.DoubleSide}))
 for(let i=0;i<4100;i++){
 const x=rand()*260-130,z=-66-rand()*42,r=.24+rand()*.66
 if(Math.abs(x)>3.5 && sin(x*.63+z*.3)+cos(z*.83)>-.45)
 piece(batches,straw[i%3],x,ground(x,z),z,r,r,r,grassTuft).rotation.y=x
 }
 for(let i=-4;i<=4;i++){
 const x=i*42+sin(i*23)*9,z=-98-5*sin(i*42),y=ground(x,z)
 if(i!==0){
 const casemate=bunker.scene.clone()
 casemate.position.set(x,y-1.7,z)
 casemate.rotation.y=Math.sin(i*8)*.56
 casemate.traverse(o=>{if(o instanceof T.Mesh){o.castShadow=true;o.receiveShadow=true}})
 batches.add(casemate)
 }else{
 piece(batches,concrete,x,y-1.8,z,12,5.2,7)
 piece(batches,dark,x,y+1.45,z-2.5,10,1.5,.3)
 for(let k=-4;k<=4;k++)piece(batches,steel,x+k,y+1.96,z,.18,.22,7.3)
 piece(batches,concrete,x,y+2.6,z,12.5,1.2,7.5)
 for(const side of [-5,5])piece(batches,concrete,x+side,y+1,z,1.6,3,7)
 }
 }
 const boats:T.Group[]=[]
 function boat(x:number,z:number,angle:number){
 const b=new T.Group()
 const hull=landing.scene.clone()
 hull.position.z=-1.29
 if(z<34){
 const ramp=hull.getObjectByName('door')!
 ramp.rotation.x=-1.76
 hull.getObjectByName('cable')!.visible=false
 }
 hull.traverse(o=>{if(o instanceof T.Mesh){o.castShadow=true;o.receiveShadow=true}})
 b.add(hull);b.position.set(x,0,z);b.rotation.y=angle
 if(Math.abs(x)<22&&z<34){scene.add(b);boats.push(b)}
 else batches.add(b)
 }
 for(const [x,z,angle] of craft)boat(x,z,angle)
 for(let i=-9;i<=9;i++){
 boat(i*27+rand()*20,38+rand()*59,rand()-.5)
 if(i%2!==0)continue
 const ship=escort.scene.clone()
 ship.rotation.y=1.18+sin(i*5)*.46
 ship.scale.setScalar(.42+.13*sin(i*1.2))
 ship.position.set(i*50+sin(i)*26,-.61,125+rand()*85)
 batches.add(ship)
 }
 const foliage=surface(grass,0x524e35)
 for(let k=0;k<8;k++)for(let j=-80;j<80;j++){
 const x=j*2.8,z=-121-28*k+x*.12+sin(x*.25)
 if(sin(x*.075+k)>.2)continue
 const size=1.85+rand()
 piece(batches,foliage,x,ground(x,z),z,size,size*(.7+rand()),size,ball)
 }
 await works
 batches.updateMatrixWorld(true)
 const groups=new Map<string,T.Mesh[]>()
 batches.traverse(o=>{if(o instanceof T.Mesh && o.visible){
 const key=o.material.uuid+o.geometry.uuid
 if(!groups.has(key))groups.set(key,[])
 groups.get(key)!.push(o)
 }})
 for(const list of groups.values()){
 const inst=new T.InstancedMesh(list[0].geometry,list[0].material,list.length)
 list.forEach((m,i)=>inst.setMatrixAt(i,m.matrixWorld));inst.castShadow=list[0].material!==shadowMat&&list.length<1200&&list[0].geometry.attributes.position.count<10000;inst.receiveShadow=true;scene.add(inst)
 }
 await scans
 const animateEffects=effects(scene,ground,wreck.scene)
 const fabric=surface(wall,0x747158),canvas=surface(stone,0x797254),leather=surface(rust,0x3a3329)
 function standIn(b:T.Group,i:number){
 const torso=new T.Group();torso.position.y=.85;b.add(torso)
 const cloth=i%2?fabric:khaki
 piece(torso,cloth,0,.32,0,.275,.435,.18,ball)
 piece(torso,leather,0,.08,0,.26,.073,.19,ball)
 piece(torso,steel,0,.71,-.056,.132,.173,.134,ball)
 piece(torso,khaki,0,.826,-.05,.18,.143,.195,ball)
 piece(torso,leather,0,.771,-.05,.191,.034,.202,ball)
 piece(torso,canvas,0,.42,.2,.38,.43,.21)
 piece(torso,fabric,0,.55,.293,.37,.15,.063)
 piece(torso,canvas,0,.17,.24,.265,.086,.11,ball)
 for(const s of [-1,1]){
 piece(torso,leather,s*.122,.425,.322,.032,.448,.028)
 piece(torso,cloth,s*.258,.453,-.01,.105,.207,.119,ball).rotation.x=-.5
 piece(torso,cloth,s*.255,.315,-.16,.09,.21,.088,ball).rotation.x=1.1
 piece(torso,canvas,s*.234,.044,.129,.087,.12,.09,ball)
 }
 const legs=[-1,1].map(s=>{
 const leg=new T.Group();leg.position.set(.121*s,.89,0);b.add(leg)
 piece(leg,cloth,0,-.217,0,.12,.284,.137,ball)
 const knee=new T.Group();leg.add(knee);knee.position.y=-.416
 piece(knee,cloth,0,-.166,0,.095,.235,.106,ball)
 piece(knee,leather,0,-.33,0,.091,.14,.093,ball)
 piece(knee,dark,0,-.426,-.049,.087,.074,.152,ball)
 return {leg,knee}})
 return (a:number,phase:number)=>{
 torso.rotation.set(-.32+.06*a,.15*a,0)
 legs.forEach(({leg,knee},i)=>{
 leg.rotation.x=.21+(i?1:-1)*.65*a
 knee.rotation.x=-.31-.71*max(0,(i?1:-1)*cos(phase))
 })
 }
 }
 const squad=Array.from({length:27},(_,i)=>{
 const b=new T.Group();scene.add(b)
 const shade=piece(scene,shadowMat,0,0,0,.58,1,.62,disc)
 const wake=new T.Sprite(new T.SpriteMaterial({map:soft,color:0xe3ecef,opacity:.45,depthWrite:false}))
 
 let run
 if(ranger){
 const figure=clone(ranger.scene)
 figure.rotation.y=Math.PI;figure.scale.setScalar(.252)
 b.add(figure)
 figure.traverse(o=>{if(o instanceof T.Mesh){o.castShadow=i<8;o.receiveShadow=true}})
 const mixer=new T.AnimationMixer(figure)
 mixer.clipAction(ranger.animations[0]).play()
 run=(_:number,phase:number)=>mixer.setTime((phase+200)*.8/(2*Math.PI))
 }else run=standIn(b,i)
 const spray=Array.from({length:7},()=>{
 const drop=new T.Sprite(new T.SpriteMaterial({map:soft,color:0xe8f1f3,depthWrite:false}))
 return drop
 })
 return {b,run,shade,wake,spray,x:i<4?[-1.06,1.7,-4.4,5][i]:rand()*190-95,z:i<4?[21.65,21,16,13][i]:rand()*76-55}
 })
 function shadeGround(x:number,z:number){
 piece(scene,shadowMat,x,ground(x,z)+.04,z,.76,1,.46,disc).rotation.x=.05
 }
 const crate=import.meta.env.HAS_CRATE?(await gltf.loadAsync('/local/crate.glb')).scene:null
 function setDown(model:T.Group,x:number,y:number,z:number,width:number){
 const box=new T.Box3().setFromObject(model),dim=box.getSize(new T.Vector3()),center=box.getCenter(new T.Vector3())
 const scale=width/Math.max(dim.x,dim.z)
 model.position.set(x-center.x*scale,y-box.min.y*scale,z-center.z*scale)
 model.scale.setScalar(scale)
 model.traverse(o=>{if(o instanceof T.Mesh){o.castShadow=true;o.receiveShadow=true}})
 scene.add(model)
 return dim.y*scale
 }
 const post=ground(0,-92)
 const tableHeight=crate?setDown(crate.clone(),0,post-.1,-92,1.25)-.1:.8
 if(!crate)piece(scene,canvas,0,post+.38,-92,1.15,.84,.8)
 radio.scene.rotation.y=0
 setDown(radio.scene,0,post+tableHeight,-92,.68)
 const lamp=new T.PointLight(0xffd69b,12,5)
 lamp.position.set(-1.15,post+2.28,-90.9)
 scene.add(lamp)
 const brass=new T.MeshStandardMaterial({color:0x7e653c,roughness:.5})
 const light=new T.MeshBasicMaterial({color:0xffebc2})
 piece(scene,brass,-.72,post+2.3,-92,.06,.08,1)
 piece(scene,light,-.72,post+2.12,-91.58,.095,.16,.095,ball)
 piece(scene,steel,-.72,post+2.27,-91.58,.135,.04,.135,ball)
 if(crate){
 setDown(crate.clone(),-1.8,post-.08,-93.28,1.48)
 setDown(crate.clone(),-3,post-.12,-92.8,1.12)
 }
 piece(scene,steel,-.72,post+1.65,-92.5,.045,3.9,.045)
 piece(scene,khaki,-.72,post+3.25,-92.5,.6,.37,.02)
 const markers=route.slice(0,3).map(([x,z])=>{
 const bag=piece(scene,canvas,+x,ground(+x,+z)+.246,+z,.86,.54,.58);bag.castShadow=true;bag.receiveShadow=true
 for(const s of [-.3,.3]){
 piece(bag,leather,s,0,0,.09,1.05,1.04)
 piece(bag,grey,s,.13,.53,.13,.12,.03)
 }
 piece(bag,canvas,0,.34,.51,1,.29,.07)
 piece(bag,leather,0,.59,0,.28,.055,.06)
 for(const s of [-1,1])piece(bag,leather,s*.13,.55,0,.047,.13,.06)
 shadeGround(bag.position.x,bag.position.z)
 return bag
 })
 const waterSprites=squad.flatMap(({wake,spray})=>[wake,...spray])
 const mist=new T.InstancedMesh(new T.PlaneGeometry(),new T.MeshBasicMaterial({map:soft,color:0xe1eff5,transparent:true,depthWrite:false,opacity:.35}),waterSprites.length)
 mist.frustumCulled=false
 scene.add(mist)
 const view=createViewmodel(scene,arms,prop)
 return (t:number,dt:number,first:boolean,moving:boolean,sprinting:boolean,wading:boolean,step:number,impact:(x:number,z:number)=>void)=>{
 animateEffects(t,impact)
 sea.setTime(t)
 for(const b of boats){
 const {x,z}=b.position
 const front=sea.heightAt(x,z-4,t),back=sea.heightAt(x,z+4,t)
 b.position.y=.045+(front+back)*.29
 b.rotation.x=Math.atan((front-back)/8)
 b.rotation.z=.025*sin(t*2+x)
 }
 markers.forEach((o,i)=>o.visible=i>=step)
 view(camera,dt,first,moving,sprinting,wading)
 for(const {b,run,shade,wake,spray,x,z} of squad){
 const phase=t*8+x,a=sin(phase),p=25-((25-z+t*2.45)%84)
 b.position.set(x+sin(t+x)*.42,ground(x,p)-.014,p)
 b.visible=Math.abs(camera.position.x-b.position.x)<63||!first
 if(b.visible)run(a,phase)
 shade.visible=b.visible
 wake.visible=p>0&&b.visible
 for(let j=0;j<spray.length;j++){
 const drop=spray[j]
 drop.visible=wake.visible
 if(!drop.visible)continue
 const q=(t*2.36+j/7)%1
 const dx=(j%2?1:-1)*(.18+.28*q)
 drop.position.set(b.position.x+dx,sea.heightAt(b.position.x,p,t)+.29*4*q*(1-q),p+.55*q)
 drop.scale.set(.045+.055*q,.128,.1);drop.material.opacity=.88*(1-q)
 }
 if(wake.visible){
 wake.position.set(b.position.x+a*.19,sea.heightAt(b.position.x,p+.24,t)+.03,p+.24)
 wake.scale.set(1.16+.25*Math.abs(a),.23+.4*Math.abs(a),1)
 }
 shade.position.copy(b.position);shade.position.y=ground(b.position.x,p)+.05
 shade.rotation.x=Math.atan((ground(b.position.x,p-.25)-ground(b.position.x,p+.25))*2)
 shade.rotation.z=Math.atan((ground(b.position.x+.25,p)-ground(b.position.x-.25,p))*2)
 }
 let visible=0
 for(const s of waterSprites)if(s.visible){
 s.quaternion.copy(camera.quaternion)
 s.updateMatrix();mist.setMatrixAt(visible++,s.matrix)
 }
 mist.count=visible;mist.instanceMatrix.needsUpdate=true
 }
}
