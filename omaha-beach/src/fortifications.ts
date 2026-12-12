import * as T from 'three'
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js'

export async function fortifications(group:T.Group,ground:(x:number,z:number)=>number){
 const gltf=new GLTFLoader()
 const [kit,props]=await Promise.all(['trench','props'].map(name=>gltf.loadAsync('/'+name+'.glb')))
 // Preserve each mesh's authored proportions but discard the sample layout.
 function part(scene:T.Group,id:string){
 scene.updateMatrixWorld(true)
 let source:T.Mesh|undefined
 scene.traverse(o=>{if(o instanceof T.Mesh && o.name===id)source=o})
 if(!source)throw Error('Missing kit piece '+id)
 const g=source.geometry.clone().applyMatrix4(source.matrixWorld)
 g.computeBoundingBox()
 const box=g.boundingBox!,center=box.getCenter(new T.Vector3())
 g.translate(-center.x,-box.min.y,-center.z)
 const mat=(source.material as T.MeshStandardMaterial).clone()
 mat.color.multiplyScalar(.69)
 return (x:number,y:number,z:number,rotation:number,scale=1)=>{
 const obj=new T.Mesh(g,mat);obj.position.set(x,y,z);obj.rotation.y=rotation;obj.scale.setScalar(scale);group.add(obj)
 }
 }
 const wood=part(kit.scene,'Box088_Right_section_0')
 const floor=part(kit.scene,'Box092_Floor_section_0')
 const wall=part(kit.scene,'Box019_Straight_section_0')
 const bags=part(props.scene,'2'),drum=part(props.scene,'1'),crate=part(props.scene,'3')
 const fence=part(props.scene,'0'),wire=part(props.scene,'0001')
 for(const side of [-1,1]){
 for(let i=0;i<43;i++){
 const x=side*(5.15+i*3.1),z=-63+Math.sin(i*.5)*.66
 wood(x,ground(x,z)-1.18,z,side*Math.PI/2)
 if(i%4===0)bags(x,ground(x,z+1)-.11,z+1,.06*Math.cos(i))
 if(i%6===1){
 for(const place of [wire,fence])place(x,ground(x,z+2.9)-.04,z+2.9,.1*i)
 drum(x+1.1,ground(x+1.1,z+2),z+2,1.3*i)
 }
 }
 for(let i=0;i<20;i++){
 const x=side*(8+i*3.14),z=-102
 wall(x,ground(x,z)-1.53,z,Math.PI/2)
 }
 bags(side*3.25,16.91,-93,0,.89)
 wood(side*4.12,15.97,-91.3,side>0?0:Math.PI)
 crate(side*3.1,16.97,-90.7,.2*side)
 drum(side*2.2,16.95,-90.6,side*1.2)
 }
 for(const [x,z,a] of [[-12,-2,.55],[9,-14,-.42],[26,-24,.22],[-18,-38,1.1],[33,-54,-.5],[-42,-17,-.7]]){
 for(const place of [wire,fence])place(x,ground(x,z)-.08,z,a)
 }
 floor(0,16.99,-91,0)
 bags(-1.6,17.78,-94.91,0,.72)
 bags(2.1,17.78,-94.91,.07,.72)
}
