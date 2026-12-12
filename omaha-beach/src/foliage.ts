import * as T from 'three'
import {InstancedModel} from '@threenative/core'
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js'

export async function scatterCoast(scene:T.Scene,ground:(x:number,z:number)=>number,random:()=>number){
 const loader=new GLTFLoader()
 const ids=['sand_rocks_small_01','coast_rocks_05','coast_land_rocks_03','coastal_cliff_02','wild_rooibos_bush']
 const models=await Promise.all(ids.map(id=>loader.loadAsync('/'+id+'.glb')))
 models.forEach(({scene:source},i)=>{
 const bounds=new T.Box3().setFromObject(source)
 const center=bounds.getCenter(new T.Vector3())
 source.position.set(-center.x,-bounds.min.y,-center.z)
 source.traverse(o=>{
 if(o instanceof T.Mesh){
 o.material.color.multiplyScalar(i===4?.41:.59)
 if(o.material.transparent){o.material.transparent=false;o.material.alphaTest=.42}
 }
 })
 const batch=new InstancedModel({source,cellSize:36})
 const count=[215,115,62,22,1150][i]
 for(let j=0;j<count;j++){
 let x=(random()-.5)*[180,200,240,540,314][i],z=0,scale=1,turn=random()*6.28
 switch(i){
 case 0:z=-random()*62;scale=.14+.64*random();break
 case 1:z=-55-random()*24;scale=.45+random();break
 case 2:z=-64-random()*30;scale=.59+random();break
 case 3:x=(j-11)*23+random()*18;z=-78-random()*14;scale=.6+random()*.65;turn=(random()-.5)*.75;break
 case 4:z=-63-random()*94;scale=1+random()*4.4
 if(z>-98&&Math.sin(x*.28+z*.22)+Math.cos(z*.51)<0)continue
 }
 if(i>0&&Math.abs(x)<[0,4,8,24,4][i])continue
 const slope=i===3?0:Math.atan2(ground(x,z-.4)-ground(x,z+.4),.8)
 batch.place({position:[x,ground(x,z)-[.075,.28,.36,2.4,.04][i]*scale,z],rotation:[slope,turn,0],scale})
 }
 for(const mesh of batch.build()){mesh.castShadow=i!==0;mesh.receiveShadow=true;scene.add(mesh)}
 })
}
