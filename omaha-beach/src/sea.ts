import * as T from 'three'
import {MeshBasicNodeMaterial} from 'three/webgpu'
import {positionGeometry,positionWorld,texture,vec3,mix,color,cameraPosition,vec2,equirectUV,reflect} from 'three/tsl'
import {WaveField} from '@threenative/core'

export function channel(scene:T.Scene,ripples:T.Texture,sky:T.Texture){
 const sea=new WaveField({
 domainWarp:[
 {direction:[.94,.3],wavelength:27,displacement:[.32,1.17],speed:.48},
 {direction:[-.58,.7],wavelength:11,displacement:[.21,.41],speed:.68}],
 waves:[
 {direction:[.17,-1],wavelength:9.7,amplitude:.125,speed:1.71},
 {direction:[-.28,-1],wavelength:6.25,amplitude:.09,speed:1.92,phase:.47},
 {direction:[.49,-1],wavelength:4.5,amplitude:.045,speed:2.27},
 {direction:[.87,-.28],wavelength:2.83,amplitude:.034,speed:2.64,detail:true},
 {direction:[-.53,-.78],wavelength:1.43,amplitude:.019,speed:3.3,detail:true}]})
 // Keep the shore grid fine enough for breaking waves, stretching only offshore.
 const geo=new T.PlaneGeometry(2,2,600,306).rotateX(-Math.PI/2)
 const p=geo.attributes.position
 for(let i=0;i<p.count;i++){
 const u=p.getX(i),v=(p.getZ(i)+1)*.5
 p.setXYZ(i,86*u+850*u**7,0,-14+85*v+840*v**7)
 }
 // Fade the horizon into the same haze as the distant ships.
 const dome=new MeshBasicNodeMaterial({side:T.BackSide,depthWrite:false,fog:false})
 const raySky=positionWorld.sub(cameraPosition).normalize()
 dome.colorNode=mix(color(0x939da9),texture(sky,equirectUV(raySky)).rgb.mul(1.25),raySky.y.smoothstep(-.018,.16))
 const skyMesh=new T.Mesh(new T.SphereGeometry(1250,40,24),dome)
 skyMesh.renderOrder=-10
 scene.add(skyMesh)
 const water=new MeshBasicNodeMaterial()
 const h=sea.heightNode({point:positionGeometry.xz})
 water.positionNode=vec3(positionGeometry.x,h,positionGeometry.z)
 const pt=positionWorld.xz
 const eye=cameraPosition.sub(positionWorld)
 const near=eye.length().smoothstep(28,163).oneMinus()
 const drift=vec2(sea.time.mul(.007),sea.time.mul(.032))
 const small=texture(ripples,pt.mul(.46).add(drift)).xy.sub(.5)
 const chop=texture(ripples,pt.mul(.113).sub(drift.mul(.51))).xy.sub(.5)
 const wash=texture(ripples,pt.mul(.023).add(drift.mul(.17))).xy.sub(.5)
 const slope=small.mul(.36).add(chop.mul(.6)).mul(near.mul(.75).add(.25))
 const n=sea.normalNode({point:pt,fade:near}).add(vec3(slope.x,0,slope.y)).normalize()
 const fresnel=eye.normalize().dot(n).abs().oneMinus().pow(3)
 const shore=pt.y.smoothstep(6,40).oneMinus()
 const breaker=positionWorld.y.add(small.x.mul(.23)).add(chop.y.mul(.27)).add(wash.x.mul(.25))
 const crest=breaker.smoothstep(.165,.355).mul(shore.mul(.94).add(.06))
 const depth=positionWorld.y.add(pt.y.mul(.041))
 const lace=depth.add(small.y.mul(.21)).add(chop.x.mul(.29)).smoothstep(.018,.28).oneMinus()
 const bubbles=texture(ripples,pt.mul(.91).add(drift)).x.add(small.x).add(chop.y).smoothstep(.25,.75)
 const foam=crest.add(lace.mul(bubbles.mul(.63).add(.15))).clamp(0,1)
 const body=mix(color(0x243b46),color(0x36494f),shore)
 const ray=reflect(eye.normalize().negate(),n)
 const reflection=texture(sky,equirectUV(vec3(ray.x,ray.y.abs(),ray.z))).rgb.mul(.69)
 const surface=mix(body,mix(color(0x8e9eac),reflection,near.mul(.76)),fresnel)
 water.colorNode=mix(surface,color(0xe0e5e3),foam)
 scene.add(new T.Mesh(geo,water))
 return sea
}
