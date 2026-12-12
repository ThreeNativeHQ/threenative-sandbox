import { AnimationComposer } from '@threenative/core'
import { Group, Matrix4, Mesh, SkinnedMesh, Vector3, MathUtils, type Camera, type Scene } from 'three'
import type { GLTF } from 'three/addons/loaders/GLTFLoader.js'

export function createViewmodel(scene: Scene, arms: GLTF, prop: GLTF) {
  const rig = arms.scene
  const samples = ['Idle', 'Walk'].map(suffix => {
    const clip = arms.animations.find(a => a.name.endsWith(suffix))
    if (!clip) throw new Error('Missing first-person animation ' + suffix)
    return clip.name
  })
  const animation = new AnimationComposer({ root: rig, clips: arms.animations, samples })
  animation.setWeights([1, 0])
  animation.update(0)
  rig.updateMatrixWorld(true)
  const socket = rig.getObjectByName('Body_057')
  if (!socket) throw new Error('Missing first-person prop socket')
  socket.attach(prop.scene)
  // Constant channels restore the authored translations on each mixer update.
  const rightArm = ['Arm_R_08', 'IK_Hand_Cntrl_R_036'].map(name => {
    const joint = rig.getObjectByName(name)!
    return { joint, y: joint.position.y - .20 }
  })
  // Rotate the sleeve about the elbow so its open shoulder stays behind the camera.
  rig.traverse(o => {
    if (!(o instanceof Mesh)) return
    o.frustumCulled = false
    const material = o.material
    material.map.anisotropy = material.normalMap.anisotropy = 8
    if (o instanceof SkinnedMesh) {
      const { bones, boneInverses } = o.skeleton
      const index = bones.findIndex(b => b.name === 'UpArm_L_03')
      const elbow = bones[index].getObjectByName('Forearm_L_04')!.position
      const bend = new Matrix4()
      const axis = new Vector3(1, 0, 0).transformDirection(bones[index].matrixWorld.clone().invert())
      bend.makeRotationAxis(axis, -1.36)
      bend.setPosition(elbow.clone().sub(elbow.clone().applyMatrix4(bend)))
      boneInverses[index].premultiply(bend)
    } else {
      material.color.setRGB(1.42, 1.49, 1.55)
      material.metalness = .72
      material.envMap = scene.environment
      material.envMapIntensity = 1.45
    }
  })
  const view = new Group()
  scene.add(view)
  // Put the prop's authored origin in camera space while retaining the animated socket.
  const carry = new Group()
  view.add(carry)
  carry.add(rig)
  const mesh = prop.scene.children[0]
  rig.updateMatrixWorld(true)
  mesh.matrixWorld.decompose(rig.position, rig.quaternion, new Vector3())
  rig.quaternion.invert()
  rig.position.applyQuaternion(rig.quaternion).negate()
  let walk = 0, run = 0, surf = 0, phase = 0
  return (camera: Camera, dt: number, first: boolean, moving: boolean, sprinting: boolean, wading: boolean, focus: number) => {
    view.visible = first
    view.position.copy(camera.position)
    view.quaternion.copy(camera.quaternion)
    walk = MathUtils.damp(walk, moving ? 1 : 0, 9, dt)
    run = MathUtils.damp(run, sprinting && moving ? 1 : 0, 7, dt)
    surf = MathUtils.damp(surf, wading ? 1 : 0, 5, dt)
    const stride = walk * (1-focus)
    animation.setWeights([1 - stride, stride])
    animation.speed = 1 + walk * (.26 - .26 * surf + .48 * run)
    animation.update(dt)
    for (const { joint, y } of rightArm) joint.position.y = y
    phase += dt * (7 + run * 2.4 - surf * 1.6)
    const sway = Math.sin(phase) * walk
    const lift = Math.cos(2 * phase) * walk
    const blend = (a:number,b:number)=>MathUtils.lerp(a,b,focus)
    carry.rotation.set(
      blend(-.014 - surf * .005 - run * .108, 0),
      blend(.157 + run * .42 + sway * .015, 0),
      blend(-.04 - run * .24 + sway * .02, 0), 'YXZ')
    carry.position.set(
      blend(.133 + sway * .009, .007),
      blend(-.119 + lift * .005 + surf * .001 - run * .035, -.050),
      blend(-.418 + run * .032, -.415))
  }
}
