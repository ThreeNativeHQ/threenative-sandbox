import * as T from 'three'
import { clone } from 'three/addons/utils/SkeletonUtils.js'
import type { GLTF } from 'three/addons/loaders/GLTFLoader.js'
import { bunkers } from './inland-layout.js'
import { BURST, type Battle } from './battle.js'

// The carried mesh in all three soldier variants is rigidly weighted to Carry.
// Use its bind transform so the replacement follows the baked wrists in every clip.
export function equip(figure: T.Object3D, source: T.Group) {
  const original = figure.getObjectByName('defaultMaterial') as T.SkinnedMesh
  const carry = original.skeleton.getBoneByName('Carry')!
  const socket = new T.Group()
  socket.applyMatrix4(original.skeleton.boneInverses[original.skeleton.bones.indexOf(carry)])
  original.removeFromParent()
  carry.add(socket)
  const prop = source.clone()
  // Let the existing fall/reset code hide the whole prop, not just one submesh.
  prop.name = original.name
  prop.rotation.y = Math.PI
  prop.scale.setScalar(2.32)
  prop.position.set(.01,-.04,-.09)
  socket.add(prop)
  const tip = new T.Object3D()
  tip.name = 'Flash origin'
  tip.position.set(.016,.056,1)
  prop.add(tip)
  return tip
}

// Burst contains a recoil pulse every six frames at 30 fps. Hold still between events.
export const recoilTime = (age: number) => Math.min(1, age / BURST) * .2

export function standingPosts(scene: T.Scene, actor: GLTF, prop: T.Group,
  ground: (x:number,z:number)=>number, uniform: (o: T.Object3D)=>void) {
  const posts = bunkers.filter(site=>site.i).map(({i,x,z,angle})=>{
    const figure = clone(actor.scene)
    figure.traverse(uniform)
    figure.name = 'Casemate ' + i
    figure.scale.setScalar(.252)
    figure.position.set(1.32,.4,.72).applyAxisAngle(new T.Vector3(0,1,0),angle)
    figure.position.add(new T.Vector3(x,ground(x,z),z))
    figure.rotation.y = angle - .205
    const tip = equip(figure,prop)
    scene.add(figure)
    const mixer = new T.AnimationMixer(figure)
    const action = (name:string)=>mixer.clipAction(T.AnimationClip.findByName(actor.animations,name)!).play()
    const aim = action('Aim'), fire = action('Burst')
    return {i,figure,tip,mixer,aim,fire}
  })
  return (battle: Battle, eye: T.Vector3) => {
    const burst = battle.postBurst
    for (const {i,figure,tip,mixer,aim,fire} of posts) {
      const active = burst && burst.site.i === i && burst.count > 0
      figure.visible = eye.distanceToSquared(figure.position) < 95**2
      if (!figure.visible && !active) continue
      const age = active ? battle.time - burst.start : Infinity
      fire.weight = 1 - T.MathUtils.smoothstep(age,.98,1.12)
      aim.weight = 1 - fire.weight
      aim.time = battle.time % aim.getClip().duration
      fire.time = active ? recoilTime(Math.max(0, age - (burst.count - 1) * BURST)) : 0
      mixer.update(0)
      for (const event of battle.fresh) if (event.post === i) alignFlash(event,tip)
    }
  }
}

export function alignFlash(event: { x:number, y?:number, z:number }, tip: T.Object3D) {
  const point = tip.getWorldPosition(new T.Vector3())
  event.x = point.x
  event.y = point.y
  event.z = point.z
}
