import { AnimationComposer } from '@threenative/core'
import { Group, MathUtils, type Camera, type Scene } from 'three'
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
  prop.scene.position.y -= .024
  rig.traverse(o => { o.frustumCulled = false })
  const view = new Group()
  scene.add(view)
  view.add(rig)
  let walk = 0, run = 0, surf = 0, phase = 0
  return (camera: Camera, dt: number, first: boolean, moving: boolean, sprinting: boolean, wading: boolean) => {
    view.visible = first
    view.position.copy(camera.position)
    view.quaternion.copy(camera.quaternion)
    walk = MathUtils.damp(walk, moving ? 1 : 0, 9, dt)
    run = MathUtils.damp(run, sprinting && moving ? 1 : 0, 7, dt)
    surf = MathUtils.damp(surf, wading ? 1 : 0, 5, dt)
    animation.setWeights([1 - walk, walk])
    animation.speed = 1 + walk * (.26 - .26 * surf + .48 * run)
    animation.update(dt)
    phase += dt * (7 + run * 2.4 - surf * 1.6)
    const sway = Math.sin(phase) * walk
    const lift = Math.cos(2 * phase) * walk
    rig.rotation.set(-.04 - run * .14 + surf * .032, Math.PI + .165 + run * .28 + sway * .018, -.06 - run * .41 + sway * .025, 'YXZ')
    rig.position.set(.14 + sway * .012, -.298 + lift * .009 + surf * .015 - run * .024, -.119)
  }
}
