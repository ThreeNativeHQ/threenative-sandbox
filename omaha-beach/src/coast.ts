import * as T from 'three'
import {MeshBasicNodeMaterial} from 'three/webgpu'
import {positionGeometry,positionWorld,texture,vec3,mix,color,cameraPosition} from 'three/tsl'
import {WaveField} from '@threenative/core'
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js'
import {blocks,route} from './run.js'

const {sin,cos,max,min}=Math
const clamp=(x:number)=>max(0,min(1,x))
export function ground(x:number,z:number){
 const slope=clamp((-z-61)/36)
 return -z*.041+slope*slope*(3-2*slope)*(14+3*sin(.084*x)+1.2*cos(.32*x))+
 (.24*sin(x*.38+z*.21)+.15*sin(x*.88)*sin(z*.75))*clamp((-z+4)/24)
}
export async function coast(scene:T.Scene,camera:T.Camera){
 const gltf=new GLTFLoader(),loader=new T.TextureLoader()
 const [hedge,arms,prop,sky,ripples,sand,grass,rust,wall,stone]=await Promise.all([
 ...(['hedge','arms','prop'] as const).map(n=>gltf.loadAsync('/'+n+'.glb')) as [Promise<import('three/addons/loaders/GLTFLoader.js').GLTF>,Promise<import('three/addons/loaders/GLTFLoader.js').GLTF>,Promise<import('three/addons/loaders/GLTFLoader.js').GLTF>],
 ...['sky','ripples','coast_sand_01','aerial_grass_rock','rusty_metal_02','cracked_concrete_wall','coast_sand_rocks_02'].map(n=>loader.loadAsync('/'+n+'.jpg'))
 ])
 let seed=556
 function rand(){seed=seed*16807%2147483647;return seed/2147483647}
 for(const t of [sky,sand,grass,rust,wall,stone,ripples]){
 t.wrapS=t.wrapT=T.RepeatWrapping;t.anisotropy=4
 if(t!==ripples)t.colorSpace=T.SRGBColorSpace
 }
 sky.mapping=T.EquirectangularReflectionMapping
 scene.background=sky;scene.backgroundIntensity=.76
 scene.fog=new T.FogExp2(0xa7b2ba,.0067)
 scene.add(new T.HemisphereLight(0xd6e5fa,0xada193,1.64))
 const sun=new T.DirectionalLight(0xffedd5,1.75)
 sun.position.set(35,37,-47);scene.add(sun)
 const surface=(map:T.Texture|null,c:number)=>new T.MeshStandardMaterial({map,color:c,roughness:.87})
 const concrete=surface(wall,0x918b80),steel=surface(rust,0x514f49),grey=surface(null,0x434c50),dark=surface(null,0x20272c),khaki=surface(null,0x565742),rock=surface(stone,0x706961)
 const cube=new T.BoxGeometry(),ball=new T.SphereGeometry(1,10,8)
 function piece(parent:T.Object3D,m:T.Material,x:number,y:number,z:number,w:number,h:number,d:number,geo:T.BufferGeometry=cube){
 const obj=new T.Mesh(geo,m);obj.position.set(x,y,z);obj.scale.set(w,h,d);parent.add(obj);return obj
 }
 for(const [lo,hi,map,tint,size] of [[-62,45,sand,0xaca399,6],[-66,-62,stone,0xa99f92,4],[-160,-66,grass,0x958c76,13]] as const){
 const g=new T.PlaneGeometry(600,hi-lo,500,hi-lo).rotateX(-Math.PI/2).translate(0,0,(hi+lo)/2)
 const p=g.attributes.position,colors=[]
 for(let i=0;i<p.count;i++){
 const x=p.getX(i),z=p.getZ(i)
 p.setY(i,ground(x,z))
 const shade=(.68+.32*clamp(-z/16))*(.93+.07*sin(x*.15+z*.57)*cos(z*.18)+rand()*.04)
 colors.push(shade,shade,shade)
 g.attributes.uv.setXY(i,x/size,z/size)
 }
 g.setAttribute('color',new T.Float32BufferAttribute(colors,3));g.computeVertexNormals()
 const mat=surface(map,tint);mat.vertexColors=true
 scene.add(new T.Mesh(g,mat))
 }
 const sea=new WaveField({waves:[{direction:[.12,1],wavelength:8,amplitude:.19,speed:2},{direction:[-.37,1],wavelength:3.4,amplitude:.085,speed:1.5},{direction:[.7,.5],wavelength:1.8,amplitude:.04,speed:1}]})
 const water=new MeshBasicNodeMaterial()
 const h=sea.heightNode({point:positionGeometry.xz})
 water.positionNode=vec3(positionGeometry.x,h,positionGeometry.z)
 const pt=positionWorld.xz
 const noise=texture(ripples,pt.mul(.12).add(sea.time.mul(.018))).xyz.add(texture(ripples,pt.mul(.28).sub(sea.time.mul(.028))).xyz).sub(1)
 const n=sea.normalNode({point:pt}).add(vec3(noise.x,0,noise.y).mul(.52)).normalize()
 const fresnel=cameraPosition.sub(positionWorld).normalize().dot(n).abs().oneMinus().pow(3)
 const foam=positionWorld.y.add(noise.x.mul(.18)).add(positionWorld.z.mul(.04).abs().oneMinus().max(0).mul(.09)).smoothstep(.19,.32)
 water.colorNode=mix(mix(color(0x293f46),color(0xb1bec6),fresnel),color(0xdce1df),foam)
 scene.add(new T.Mesh(new T.PlaneGeometry(700,500,500,400).rotateX(-Math.PI/2).translate(0,0,239),water))
 // Combine static details by material so a whole row of landing craft shares draw calls.
 const batches=new T.Group()
 const shadowMat=new T.MeshBasicMaterial({color:0x16151a,transparent:true,opacity:.36,depthWrite:false})
 const disc=new T.CircleGeometry(1,16).rotateX(-Math.PI/2)
 function shadow(x:number,z:number,r:number){
 const s=piece(batches,shadowMat,x,ground(x,z)+.062,z,r,1,r*.6,disc)
 s.rotation.x=.045
 }
 hedge.scene.updateMatrixWorld(true)
 hedge.scene.traverse(o=>{
 if(!(o instanceof T.Mesh))return
 const g=o.geometry.clone().applyMatrix4(o.matrixWorld).center()
 for(const [x,z] of blocks){
 const a=piece(batches,steel,x,ground(x,z)+.85,z,2,2,2,g)
 a.rotation.set(rand()*.3,rand()*6,rand()*.35)
 shadow(x,z,1.6)
 }
 })
 for(let i=0;i<1250;i++){
 const x=rand()*360-180,z=-rand()*95,r=.06+rand()**5*(z<-60?1.6:.32)
 piece(batches,rock,x,ground(x,z),z,r,r*.65,r*.77,ball).rotation.y=x
 }
 for(let i=-4;i<=4;i++){
 const x=i*42,z=-98,y=ground(x,z)
 piece(batches,concrete,x,y-.4,z,12,2.4,7)
 piece(batches,dark,x,y+1.45,z,10,1.5,5)
 piece(batches,concrete,x,y+2.6,z,12.5,1.2,7.5)
 for(const side of [-5,5])piece(batches,concrete,x+side,y+1,z,1.6,3,7)
 for(let j=0;j<22;j++){
 const a=x-20+j*1.8,b=-62+sin(j)
 if(Math.abs(a)>3)piece(batches,concrete,a,ground(a,b)+.38,b,1.77,.8,.76).rotation.z=rand()*.18
 }
 }
 function boat(x:number,z:number,angle:number,large=false){
 const b=new T.Group();b.position.set(x,0,z);b.rotation.y=angle;batches.add(b)
 if(large){
 piece(b,grey,0,.5,0,40,3,7)
 piece(b,dark,0,3,0,17,3,5)
 piece(b,grey,2,6,0,5,4,4)
 piece(b,dark,2,10,0,.35,12,.35)
 piece(b,dark,-5,6,0,2,6,2)
 return
 }
 piece(b,dark,0,0,0,3.9,.68,11)
 for(const s of [-1,1]){
 piece(b,grey,1.86*s,1,0,.22,1.95,11)
 for(let j=-5;j<6;j++)piece(b,dark,1.99*s,1,j,.11,1.8,.095)
 piece(b,dark,s*1.85,2,0,.28,.09,11)
 }
 piece(b,grey,0,1,4,3.8,2,3)
 piece(b,grey,1,2,4,1.4,1.6,2)
 piece(b,dark,1.3,3,4,.07,3,.07)
 piece(b,steel,0,.13,-6.8,3.7,.16,2.8).rotation.x=-.12
 }
 for(let i=-9;i<=9;i++){
 boat(i*21+10,14+rand()*6,rand()*.7-.35)
 boat(i*27+8,54+rand()*43,rand()-.5)
 boat(i*46,135+rand()*120,rand()-.5,true)
 }
 batches.updateMatrixWorld(true)
 const groups=new Map<string,T.Mesh[]>()
 batches.traverse(o=>{if(o instanceof T.Mesh){
 const key=o.material.uuid+o.geometry.uuid
 if(!groups.has(key))groups.set(key,[])
 groups.get(key)!.push(o)
 }})
 for(const list of groups.values()){
 const inst=new T.InstancedMesh(list[0].geometry,list[0].material,list.length)
 list.forEach((m,i)=>inst.setMatrixAt(i,m.matrixWorld));scene.add(inst)
 }
 const squad=Array.from({length:46},(_,i)=>{
 const b=new T.Group();scene.add(b)
 piece(b,khaki,0,1.14,0,.47,.65,.31).rotation.x=-.17
 piece(b,dark,0,1.26,.2,.4,.43,.21)
 piece(b,khaki,0,1.26,.28,.36,.3,.11)
 piece(b,steel,0,1.54,-.09,.13,.17,.13,ball)
 piece(b,khaki,0,1.68,-.09,.19,.136,.21,ball)
 piece(b,dark,0,1.62,-.09,.199,.034,.22,ball)
 const legs=[-1,1].map(s=>{
 piece(b,khaki,.27*s,1.21,-.13,.15,.47,.16).rotation.x=.51
 const leg=new T.Group();leg.position.set(.125*s,.9,0);b.add(leg)
 piece(leg,khaki,0,-.34,0,.19,.73,.2)
 piece(leg,dark,0,-.78,-.04,.18,.21,.31)
 return leg})
 return {b,legs,x:i<4?[-3,3.8,-6,6][i]:rand()*190-95,z:i<4?18-i*2:rand()*76-55}
 })
 const markers=route.map(([x,z])=>{
 const bag=piece(scene,khaki,+x,ground(+x,+z)+.27,+z,.86,.54,.58)
 for(const s of [-.3,.3])piece(bag,steel,s,0,0,.09,1.05,1.04)
 return bag
 })
 const mixer=new T.AnimationMixer(arms.scene)
 const action=(name:string)=>mixer.clipAction(arms.animations.find(a=>a.name.endsWith(name))!).play()
 const idle=action('Idle'),walk=action('Walk')
 walk.weight=0;mixer.update(.01);arms.scene.updateMatrixWorld(true)
 arms.scene.getObjectByName('Body_057')!.attach(prop.scene)
 const view=new T.Group();view.add(arms.scene);scene.add(view)
 arms.scene.rotation.y=Math.PI+.14;arms.scene.position.set(.12,-.29,-.25)
 arms.scene.traverse(o=>{o.frustumCulled=false})
 return (t:number,dt:number,first:boolean,moving:boolean,step:number)=>{
 sea.setTime(t)
 markers.forEach((o,i)=>o.visible=i>=step)
 view.visible=first;view.position.copy(camera.position);view.quaternion.copy(camera.quaternion)
 walk.weight=T.MathUtils.damp(walk.weight,moving?1:0,10,dt);idle.weight=1-walk.weight;mixer.update(dt)
 for(const {b,legs,x,z} of squad){
 const a=sin(t*9+x),p=25-((25-z+t*2.6)%84)
 b.position.set(x+sin(t+x)*.55,ground(x,p)+.05*Math.abs(a),p)
 legs[0].rotation.x=.55*a;legs[1].rotation.x=-.55*a
 }
 }
}
