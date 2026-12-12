import { separate } from './trauma.js'
import { Bone, type BufferGeometry, Group, Matrix4, Mesh, Object3D, Quaternion, Vector3 } from 'three'

type Ground = (x: number, z: number) => number

// A particle at each moving endpoint of the local rig. The skinned links
// preserve bone lengths directly. The pelvis and trunk tumble as a single body.
// dx, lift, dz: the launch velocity in m/s, from a blast or a bullet.
// push moves a point out of solid cover (hulls, walls, boulders) in place.
export function createRagdoll(root: Object3D, ground: Ground, dx = 0, dz = 0, lift = 0.15, push?: (p: Vector3) => void,
  assets?: Group, wound = '', sideSign = 1) {
  const hips = root.getObjectByName('Hips')!
  if (!(hips instanceof Bone)) return null
  root.updateWorldMatrix(true, true)
  const damage = assets && wound && root.parent
    ? separate(root, assets, wound, sideSign, new Vector3(dx, lift, dz)) : null
  const step = 1 / 60
  const initial = hips.position.clone()
  const origin = hips.getWorldPosition(new Vector3())
  // Tilt into the incoming motion. A fixed backward kick reversed forward falls.
  const lean = new Vector3(dx, 0, dz)
  if (lean.lengthSq() < 0.01) lean.set(0, 0, -1).applyQuaternion(hips.getWorldQuaternion(new Quaternion()))
  lean.normalize()
  const particle = (p: Vector3, radius: number, kick: number) => {
    const speed = new Vector3(dx, lift, dz).addScaledVector(lean, kick)
    return { p, last: p.clone().addScaledVector(speed, -step), radius }
  }
  const pelvis = particle(origin.clone(), root.getObjectByName('DrawCall_0_Defender') ? 0.225 : 0.31, 0.1)
  const head = particle(root.getObjectByName('Chest')!.localToWorld(new Vector3(0, 2.48, 0)), 0.235, 2.1)
  const points = [pelvis, head]
  // Limit the bend at each knee and hip by preventing the two outer ends
  // of the joint from collapsing together.
  const links: [Vector3, Vector3, number, boolean, Vector3?][] = []
  const bones: { bone: Bone; to: Vector3; axis: Vector3; rest: Quaternion; rotation: Quaternion }[] = []
  function segment(name: string, from: Vector3, to: Vector3, socket = false) {
    const bone = root.getObjectByName(name) as Bone
    const pivot = bone.getWorldPosition(new Vector3())
    const axis = to.clone().sub(pivot).normalize()
    bones.push({
      bone,
      to,
      axis,
      rest: bone.quaternion.clone(),
      rotation: bone.getWorldQuaternion(new Quaternion()),
    })
    links.push([from, to, pivot.distanceTo(to), false, socket ? pivot.sub(from) : undefined])
  }
  segment('Hips', pelvis.p, head.p)
  const elbows = []
  const legs: [Vector3, number][] = []
  for (const side of [-1, 1]) {
    const shin = root.getObjectByName('Shin' + side)!
    const arm = root.getObjectByName('Arm' + side)!
    const knee = particle(shin.getWorldPosition(new Vector3()), 0.125, -0.3)
    const foot = particle(shin.localToWorld(new Vector3(0, 1.5, 0)), 0.158, -0.45)
    const fore = root.getObjectByName('Fore' + side)
    const wrist = root.getObjectByName('Hand' + side)
    const hand = particle(wrist ? wrist.getWorldPosition(new Vector3()) :
      arm.localToWorld(new Vector3(0, 2.14, 0)), wrist ? 0.155 : 0.09, 0.45 + 0.25 * side)
    points.push(knee, foot, hand)
    segment('Thigh' + side, pelvis.p, knee.p, true)
    segment('Shin' + side, knee.p, foot.p)
    // Let the grip open gradually along each shoulder's outward direction.
    hand.last.addScaledVector(arm.getWorldPosition(new Vector3()).sub(head.p).normalize(), -step * 0.85)
    if (fore && wrist) {
      const elbow = particle(fore.getWorldPosition(new Vector3()), 0.125, 0.8)
      elbows.push(elbow)
      segment('Arm' + side, head.p, elbow.p, true)
      segment('Fore' + side, elbow.p, hand.p)
      links.push([pelvis.p, elbow.p, 0.36, true])
    } else segment('Arm' + side, head.p, hand.p, true)
    links.push([head.p, knee.p, 0.89, true])
    legs.push([foot.p, Math.min(0.6, pelvis.p.distanceTo(foot.p))])
    links.push([pelvis.p, hand.p, 0.29, true])
  }
  links.push([points[2].p, points[5].p, 0.23, true], [points[4].p, points[7].p, 0.16, true])

  points.push(...elbows)
  // The skinned rifle hides. A plain copy of its mesh leaves the hands, falls and lies flat where it lands.
  const prop = root.getObjectByName('defaultMaterial')
  const visible = prop?.visible
  if (prop) prop.visible = false
  let rifle: { lay: Group; v: Vector3; rest: number; resting: boolean } | undefined
  if (prop instanceof Mesh && root.parent) {
    const geometry = prop.geometry as BufferGeometry
    geometry.computeBoundingBox()
    const box = geometry.boundingBox!, size = box.getSize(new Vector3())
    // Long axis along x, thinnest axis up.
    const order = [0, 1, 2].sort((a, b) => size.getComponent(b) - size.getComponent(a))
    // Ranked axes go to x (long), z (middle) and y (thin). Flip one to keep a rotation, not a mirror.
    const column = (i: number) => new Vector3().setComponent([0, 2, 1][order.indexOf(i)], 1)
    const turn = new Matrix4().makeBasis(column(0), column(1), column(2))
    if (turn.determinant() < 0) turn.makeBasis(column(0), column(1), column(2).negate())
    const gun = new Mesh(geometry, prop.material)
    gun.castShadow = true
    gun.quaternion.setFromRotationMatrix(turn)
    gun.position.copy(box.getCenter(new Vector3())).applyQuaternion(gun.quaternion).negate()
    const lay = new Group().add(gun)
    lay.scale.setScalar(prop.getWorldScale(new Vector3()).x)
    root.parent.add(lay)
    const hand = points[4] ?? pelvis
    lay.position.copy(hand.p)
    lay.rotation.y = Math.atan2(dx, dz) + 1.2
    rifle = { lay, v: new Vector3(dx, lift + 1, dz), rest: (size.getComponent(order[2]) / 2) * lay.scale.x, resting: false }
  }
  const delta = new Vector3(),
    side = new Vector3(),
    q = new Quaternion(),
    parent = new Quaternion()
  let elapsed = 0,
    quiet = 0,
    debt = 0
  function simulate() {
    for (const { p, last } of points) {
      // Under the surf the water drags the limbs and carries most of the weight.
      const wet = p.y < 0 && ground(p.x, p.z) < 0
      delta.subVectors(p, last).multiplyScalar(wet ? 0.9 : 0.982)
      last.copy(p)
      p.add(delta)
      p.y -= (wet ? 0.35 : 1) * 9.81 * step * step
    }
    // Ease bent running legs open without injecting a first-frame impulse.
    for (const [foot, start] of legs) {
      delta.subVectors(foot, pelvis.p)
      const d = delta.length(), reach = Math.min(0.6, start + elapsed * 0.45)
      if (d > 0 && d < reach) foot.addScaledVector(delta, (reach - d) / d)
    }
    for (let pass = 0; pass < 5; pass++) {
      q.setFromUnitVectors(bones[0].axis, delta.subVectors(head.p, pelvis.p).normalize())
      for (const [a, b, length, min, offset] of links) {
        delta.subVectors(b, a)
        // Rotate hip and shoulder offsets with the trunk so limbs pull at their sockets.
        if (offset) delta.sub(side.copy(offset).applyQuaternion(q))
        const d = delta.length()
        if (d < 1e-6 || (min && d >= length)) continue
        delta.multiplyScalar(0.5 * (1 - length / d))
        a.add(delta)
        b.sub(delta)
      }
      for (const { p, last, radius } of points) {
        if (push) {
          const x = p.x, z = p.z
          push(p)
          // Sliding along cover loses speed like the ground does.
          if (x !== p.x || z !== p.z) last.lerp(p, 0.38)
        }
        const floor = ground(p.x, p.z) + radius
        if (p.y < floor) {
          p.y = floor
          last.lerp(p, 0.38)
        }
      }
    }
    elapsed += step
    const landed = damage?.step(step, ground, push) ?? true
    quiet = landed && points.every(({ p, last }) => p.distanceToSquared(last) < 0.000004) ? quiet + 1 : 0
  }
  // Rest when still. The cap only ends a body that never stops, such as one rolling down the bluff.
  const cap = 6
  function fall(dt: number) {
    if (quiet >= 10 || elapsed >= cap) return true
    debt += dt
    while (debt >= step && elapsed < cap && quiet < 10) {
      simulate()
      if (rifle && !rifle.resting) {
        const { lay, v } = rifle
        v.y -= 9.81 * step
        lay.position.addScaledVector(v, step)
        // Rifles sink to the seabed.
        const floor = ground(lay.position.x, lay.position.z) + rifle.rest
        if (lay.position.y <= floor) {
          lay.position.y = floor
          rifle.resting = true
        }
      }
      debt -= step
    }
    hips.position.copy(pelvis.p)
    hips.parent!.worldToLocal(hips.position)
    for (const { bone, to, axis, rotation } of bones) {
      bone.getWorldPosition(delta)
      delta.subVectors(to, delta).normalize()
      // setFromUnitVectors picks an arbitrary axis for opposite vectors: turn about a fixed perpendicular.
      if (axis.dot(delta) < -0.9999) q.setFromAxisAngle(side.set(axis.y, -axis.x, 0).lengthSq() > 1e-6 ? side.normalize() : side.set(1, 0, 0), Math.PI)
      else q.setFromUnitVectors(axis, delta)
      q.multiply(rotation)
      bone.parent!.getWorldQuaternion(parent)
      bone.quaternion.copy(parent.invert()).multiply(q)
    }
    root.updateMatrixWorld(true)
    const settled = quiet >= 10 || elapsed >= cap
    if (settled) damage?.settle(pelvis.p, ground)
    return settled
  }
  /** The pelvis in world space, for culling and the contact shadow. */
  fall.center = pelvis.p
  fall.reset = () => {
    damage?.reset()
    hips.position.copy(initial)
    for (const { bone, rest } of bones) bone.quaternion.copy(rest)
    if (prop) prop.visible = visible!
    rifle?.lay.removeFromParent()
  }
  return fall
}
