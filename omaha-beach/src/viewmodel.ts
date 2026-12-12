import { AnimationComposer, type ICtx } from '@threenative/core'
import {
  DataTexture,
  DirectionalLight,
  HemisphereLight,
  Group,
  LinearMipmapLinearFilter,
  LinearFilter,
  RepeatWrapping,
  MathUtils,
  Mesh,
  Quaternion,
  Vector3,
  type BufferGeometry,
  type MeshStandardMaterial,
} from 'three'
import type { GLTF } from 'three/addons/loaders/GLTFLoader.js'
import { MeshStandardNodeMaterial } from 'three/webgpu'
import { lights } from 'three/tsl'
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
      part.material.color.setRGB(0.34, 0.335, 0.4) // cool, grimy skin like the reference hand
      part.material.roughnessMap = null
      part.material.roughness = 0.5 // skin sheen catches the hand key
      part.material.normalScale.setScalar(1.6)
    } else {
      part.material.color.setRGB(3.6, 3.25, 2.8)
      part.material.normalMap = weave()
      part.material.normalScale.setScalar(0.56)
    }
  }
  mesh.frustumCulled = false
  // Shorten the rifle to 70% along the barrel; the hands ride on its surface but keep their size.
  mesh.scale.z *= 0.7
  for (const name of ['Palm', 'Cuff']) mesh.getObjectByName(name)!.scale.z /= 0.7
  const material = mesh.material
  material.map!.anisotropy = material.normalMap!.anisotropy = 8
  // Dark field rifle, value-matched to the reference: blued steel with sky sheen, dark worn wood.
  material.color.setScalar(0.95)
  material.metalness = 0.7
  material.roughness = 0.56
  material.envMap = scene.environment
  material.envMapIntensity = 2.2
  // Own light rig for the rifle and hands, outside the scene graph so it lights nothing else:
  // keys that follow the camera, so the receiver edges and the back of the hand always catch a reflection.
  const key = new DirectionalLight(0xf2eef0, 1.2)
  const handKey = new DirectionalLight(0xf2eef0, 1.6) // from behind the eye, so the back of the hand reflects toward the camera
  const fill = new HemisphereLight(0xcbd1ef, 0x9c9193, 0.75)
  fill.updateMatrixWorld()
  const rigLights = lights([key, fill])
  const handLights = lights([handKey, fill])
  const relight = (part: ViewMesh, rig: typeof rigLights) => {
    const lit = new MeshStandardNodeMaterial()
    for (const k in part.material) (lit as any)[k] = (part.material as any)[k] // same copy three's renderer uses
    lit.lightsNode = rig
    ;(part as Mesh).material = lit
    return lit
  }
  const gun = relight(mesh, rigLights)
  for (const name of ['Palm', 'Cuff']) relight(mesh.getObjectByName(name) as ViewMesh, handLights)
  const view = new Group()
  view.name = 'FirstPerson'
  // The engine interpolates the camera after simulation. Inherit that exact draw pose.
  if (!camera.parent) scene.add(camera)
  camera.add(view)
  // Put the prop's authored origin in camera space while retaining the animated socket.
  const carry = new Group()
  view.add(carry)
  // The walk clip swings the rifle 20 cm across the chest. Cancel that mean pose and keep its bob.
  const settle = new Group()
  carry.add(settle)
  settle.add(gait)
  const settleTurn = new Quaternion(0.158, -0.2145, 0.0777, 0.9606).normalize()
  const settleShift = new Vector3(-0.1991, -0.0235, 0.1295).applyQuaternion(settleTurn).negate()
  const still = new Quaternion()
  ctx.interpolate(gait)
  ctx.interpolate(settle)
  ctx.interpolate(carry)
  ctx.interpolate(socket)
  rig.updateMatrixWorld(true)
  mesh.matrixWorld.decompose(rig.position, rig.quaternion, new Vector3())
  rig.quaternion.invert()
  rig.position.applyQuaternion(rig.quaternion).negate()
  const origin = new Vector3()
  const facing = camera.quaternion.clone()
  const drift = new Vector3()
  const particle = new Vector3()
  let pattern = 0
  gun.emissive.setRGB(1, 0.29, 0.06)
  gun.emissiveIntensity = 0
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
    key.position.set(0.32, 0.76, -1).transformDirection(camera.matrixWorld) // above, ahead of the camera
    key.updateMatrixWorld()
    handKey.position.set(-0.45, 1, 0.35).transformDirection(camera.matrixWorld)
    handKey.updateMatrixWorld()
    const walking = moving && shotAge > 0.35
    const raise = shotAge < 0.1 ? 75 : 18
    walk = MathUtils.damp(walk, walking ? 1 : 0, walking ? 9 : raise, dt)
    run = MathUtils.damp(run, sprinting && walking ? 1 : 0, walking ? 7 : raise, dt)
    surf = MathUtils.damp(surf, wading ? 1 : 0, 5, dt)
    const stride = walk * (1 - focus)
    animation.setWeights([1 - stride, stride])
    settle.quaternion.slerpQuaternions(still, settleTurn, stride)
    settle.position.copy(settleShift).multiplyScalar(stride)
    animation.speed = 1 + walk * (0.26 - 0.26 * surf + 0.48 * run)
    animation.update(dt)
    phase += dt * (7 + run * 2.4 - surf * 1.6)
    const blend = (a: number, b: number) => MathUtils.lerp(a, b, focus)
    const kick = shotAge < 0.3 ? Math.exp(-16 * shotAge) * Math.cos(23 * shotAge) : 0
    // Hip fitted to the reference frame at the game's 68° lens, then hand-tuned; aim is solved so the rear aperture centre (-0.015, 0.0835, 0.352) and the front post tip sit on the bullet ray.
    carry.rotation.set(
      blend(0.0735 - surf * 0.005 - run * 0.03, -0.0049) + kick * blend(0.064, 0.034),
      blend(-0.0552 + run * 0.095, 0.0001),
      blend(0.0663 - run * 0.075, 0),
      'YXZ',
    )
    carry.position.set(
      blend(0.1345, 0.0074),
      blend(-0.0648 + surf * 0.001, -0.0419) - 0.53 * lean,
      blend(-0.263 + run * 0.012, -0.29) + kick * blend(0.045, 0.026),
    )
    const heat = Math.max(0, 1 - shotAge / 0.065) ** 2
    gun.emissiveIntensity = heat * 0.022
    if (!first || shotAge >= 0.48) return
    // Release the particles in world space so the smoke stays behind during recoil and turns.
    if (dt > 0 && shotAge === 0) {
      mesh.updateWorldMatrix(true, false) // this frame's pose, not the last render's
      mesh.localToWorld(origin.set(0, 0.029, -1.04))
      drift.set(0, 0, -1).transformDirection(mesh.matrixWorld)
      facing.copy(camera.quaternion)
      pattern += 1.73
    }
    return (smoke, sparks) => {
      const { x, y, z } = origin
      if (heat) {
        sparks.add(x, y, z, .28, .26, 0, .44, heat)
        sparks.add(x, y, z, .095, .081, 0, 7, heat)
      }
      if (shotAge < .115) for (let i = 0; i < 9; i++) {
        const noise = Math.sin(i * 17 + pattern * 4.1)
        const angle = i * 2.4 + pattern + .68 * noise
        const r = (.012 + .041 * noise ** 2) * (1 + shotAge * 21)
        particle.set(r * Math.cos(angle), r * Math.sin(angle), 0).applyQuaternion(facing)
        const trail = i % 3 === 0
        sparks.add(x + particle.x, y + particle.y, z + particle.z,
          trail ? .032 : r * 1.65, trail ? .004 : .042, 0, trail ? 2.7 : 1.13 + noise * .74,
          trail ? (1 - shotAge / .115) ** 2 : heat, angle)
      }
      for (let i = 0; i < 7; i++) {
        const age = shotAge - i * .008
        if (age <= 0) continue
        const angle = i * 2.4 + pattern
        const size = .052 + age * (.42 + .27 * Math.sin(angle) ** 2)
        particle.copy(origin).addScaledVector(drift, (.11 + i * .029) * (1 - Math.exp(-14 * age)))
        smoke.add(particle.x + age * (.19 + .33 * Math.cos(angle)),
          particle.y + age * (.43 + .27 * Math.sin(angle)), particle.z,
          size * 1.36, size, (i * 9 + age * 33) % 64, 1.16 + heat,
          .44 * (1 - shotAge / .48) ** 2, angle + age * 2)
      }
    }
  }
}
