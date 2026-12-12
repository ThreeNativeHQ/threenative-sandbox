import { AnimationComposer, type ICtx } from '@threenative/core'
import {
  DataTexture,
  Group,
  LinearMipmapLinearFilter,
  LinearFilter,
  RepeatWrapping,
  MathUtils,
  Mesh,
  Vector3,
  type BufferGeometry,
  type MeshStandardMaterial,
} from 'three'
import type { GLTF } from 'three/addons/loaders/GLTFLoader.js'
import type { effects } from './effects.js'

type ViewMesh = Mesh<BufferGeometry, MeshStandardMaterial>
type DrawView = Parameters<Awaited<ReturnType<typeof effects>>>[5]

// A small tile of alternating warp and weft. Mipmaps soften distant threads.
function weave() {
  const size = 64
  const data = new Uint8Array(size * size * 4)
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const i = (y * size + x) * 4
      const warp = ((x >> 1) + (y >> 1)) % 2
      const fiber = 48 + (((x * 97) ^ (y * 61)) % 49)
      data[i] = 128 + (warp ? (x % 2 ? fiber : -fiber) : 0)
      data[i + 1] = 128 + (warp ? 0 : y % 2 ? fiber : -fiber)
      data[i + 2] = 232
      data[i + 3] = 255
    }
  }
  const cloth = new DataTexture(data, size, size)
  cloth.wrapS = cloth.wrapT = RepeatWrapping
  cloth.repeat.set(10, 10)
  cloth.generateMipmaps = true
  cloth.minFilter = LinearMipmapLinearFilter
  cloth.magFilter = LinearFilter
  cloth.needsUpdate = true
  return cloth
}

export function createViewmodel(ctx: Pick<ICtx, 'scene' | 'camera' | 'interpolate'>, arms: GLTF, prop: GLTF) {
  const { scene, camera } = ctx
  const rig = arms.scene
  const gait = rig.getObjectByName('WalkCarry')
  if (!gait) throw new Error('Missing first-person walk pose')
  gait.removeFromParent()
  gait.add(rig)
  const samples = ['Idle', 'Walk'].map((suffix) => {
    const clip = arms.animations.find((a) => a.name.endsWith(suffix))
    if (!clip) throw new Error('Missing first-person animation ' + suffix)
    return clip.name
  })
  const animation = new AnimationComposer({ root: gait, clips: arms.animations, samples })
  animation.setWeights([1, 0])
  animation.update(0)
  rig.updateMatrixWorld(true)
  const socket = rig.getObjectByName('Body_057')
  if (!socket) throw new Error('Missing first-person prop socket')
  socket.attach(prop.scene)
  const mesh = prop.scene.children[0] as ViewMesh
  // Both parts are posed in prop space. Inherit the same animated socket to keep contact.
  for (const name of ['Palm', 'Cuff']) {
    const part = rig.getObjectByName(name) as ViewMesh
    mesh.add(part)
    part.frustumCulled = false
    part.material.map!.anisotropy = 8
    part.material.metalness = 0
    if (name === 'Palm') {
      part.material.color.setRGB(0.43, 0.36, 0.34)
      part.material.roughnessMap = null
      part.material.roughness = 0.78
      part.material.normalScale.setScalar(1.6)
    } else {
      part.material.color.setRGB(3.6, 3.25, 2.8)
      part.material.normalMap = weave()
      part.material.normalScale.setScalar(0.56)
    }
  }
  mesh.frustumCulled = false
  const material = mesh.material
  material.map!.anisotropy = material.normalMap!.anisotropy = 8
  material.color.setRGB(1.42, 1.49, 1.55)
  material.metalness = 0.72
  material.envMap = scene.environment
  material.envMapIntensity = 1.45
  const view = new Group()
  view.name = 'FirstPerson'
  // The engine interpolates the camera after simulation. Inherit that exact draw pose.
  if (!camera.parent) scene.add(camera)
  camera.add(view)
  // Put the prop's authored origin in camera space while retaining the animated socket.
  const carry = new Group()
  view.add(carry)
  carry.add(gait)
  ctx.interpolate(gait)
  ctx.interpolate(carry)
  ctx.interpolate(socket)
  rig.updateMatrixWorld(true)
  mesh.matrixWorld.decompose(rig.position, rig.quaternion, new Vector3())
  rig.quaternion.invert()
  rig.position.applyQuaternion(rig.quaternion).negate()
  const origin = new Vector3()
  material.emissive.setRGB(1, 0.29, 0.06)
  material.emissiveIntensity = 0
  let walk = 0,
    run = 0,
    surf = 0,
    phase = 0
  return (
    dt: number,
    first: boolean,
    moving: boolean,
    sprinting: boolean,
    wading: boolean,
    focus: number,
    lean: number,
    shotAge: number,
  ): DrawView => {
    view.visible = first
    const walking = moving && shotAge > 0.35
    const raise = shotAge < 0.1 ? 75 : 18
    walk = MathUtils.damp(walk, walking ? 1 : 0, walking ? 9 : raise, dt)
    run = MathUtils.damp(run, sprinting && walking ? 1 : 0, walking ? 7 : raise, dt)
    surf = MathUtils.damp(surf, wading ? 1 : 0, 5, dt)
    const stride = walk * (1 - focus)
    animation.setWeights([1 - stride, stride])
    animation.speed = 1 + walk * (0.26 - 0.26 * surf + 0.48 * run)
    animation.update(dt)
    phase += dt * (7 + run * 2.4 - surf * 1.6)
    const blend = (a: number, b: number) => MathUtils.lerp(a, b, focus)
    const kick = shotAge < 0.3 ? Math.exp(-16 * shotAge) * Math.cos(23 * shotAge) : 0
    carry.rotation.set(
      blend(-0.014 - surf * 0.005 - run * 0.03, 0) + kick * blend(0.064, 0.034),
      blend(0.157 + run * 0.095, 0),
      blend(-0.04 - run * 0.075, 0),
      'YXZ',
    )
    carry.position.set(
      blend(0.133, 0.007),
      blend(-0.119 + surf * 0.001, -0.05) - 0.53 * lean,
      blend(-0.418 + run * 0.012, -0.415) + kick * blend(0.045, 0.026),
    )
    const heat = Math.max(0, 1 - shotAge / 0.075)
    material.emissiveIntensity = heat * 0.064
    if (!first || shotAge >= 0.55) return
    mesh.localToWorld(origin.set(0, 0.029, -1.04))
    return (smoke, blast) => {
      const { x, y, z } = origin
      if (heat) {
        blast.add(x, y, z, 0.23, 0.17, 2 + shotAge * 65, 5, heat, phase)
        blast.add(x, y, z, 0.12, 0.13, 1, 14, heat, -phase)
      }
      const size = 0.19 + shotAge * 0.72
      smoke.add(x + shotAge * 0.12, y + shotAge * 0.28, z, size, size,
        5 + shotAge * 39, 1.85, 0.92 * (1 - shotAge / 0.55), shotAge * 2)
      smoke.add(x - shotAge * 0.18, y + shotAge * 0.52, z - shotAge, size*1.3, size,
        15 + shotAge * 35, 1.54, 0.65 * (1 - shotAge / 0.55), -shotAge * 3)
    }
  }
}
