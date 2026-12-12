import { Bone, Object3D, Quaternion, Vector3 } from 'three'

type Ground = (x: number, z: number) => number

// A particle at each moving endpoint of the local rig. The skinned links
// preserve bone lengths directly. The pelvis and trunk tumble as a single body.
// dx, lift, dz: the launch velocity in m/s, from a blast or a bullet.
export function createRagdoll(root: Object3D, ground: Ground, dx = 0, dz = 0, lift = 0.15) {
  const hips = root.getObjectByName('Hips')!
  if (!(hips instanceof Bone)) return null
  root.updateWorldMatrix(true, true)
  const step = 1 / 60
  const initial = hips.position.clone()
  const origin = hips.getWorldPosition(new Vector3())
  const back = new Vector3(0, 0, -1).applyQuaternion(hips.getWorldQuaternion(new Quaternion()))
  const particle = (p: Vector3, radius: number, kick: number) => {
    const speed = new Vector3(dx, lift, dz).addScaledVector(back, kick)
    return { p, last: p.clone().addScaledVector(speed, -step), radius }
  }
  const pelvis = particle(origin.clone(), root.getObjectByName('DrawCall_0_Defender') ? 0.225 : 0.31, 1.1)
  const head = particle(root.getObjectByName('Chest')!.localToWorld(new Vector3(0, 2.48, 0)), 0.235, 4.4)
  const points = [pelvis, head]
  // Limit the bend at each knee and hip by preventing the two outer ends
  // of the joint from collapsing together.
  const links: [Vector3, Vector3, number, boolean][] = []
  const bones: { bone: Bone; to: Vector3; axis: Vector3; rest: Quaternion; rotation: Quaternion }[] = []
  function segment(name: string, from: Vector3, to: Vector3) {
    const bone = root.getObjectByName(name) as Bone
    const axis = to.clone().sub(bone.getWorldPosition(new Vector3())).normalize()
    bones.push({
      bone,
      to,
      axis,
      rest: bone.quaternion.clone(),
      rotation: bone.getWorldQuaternion(new Quaternion()),
    })
    links.push([from, to, from.distanceTo(to), false])
  }
  segment('Hips', pelvis.p, head.p)
  const elbows = []
  for (const side of [-1, 1]) {
    const shin = root.getObjectByName('Shin' + side)!
    const arm = root.getObjectByName('Arm' + side)!
    const knee = particle(shin.getWorldPosition(new Vector3()), 0.125, 0.25)
    const foot = particle(shin.localToWorld(new Vector3(0, 1.5, 0)), 0.158, -0.45)
    const fore = root.getObjectByName('Fore' + side)
    const wrist = root.getObjectByName('Hand' + side)
    const hand = particle(wrist ? wrist.getWorldPosition(new Vector3()) :
      arm.localToWorld(new Vector3(0, 2.14, 0)), wrist ? 0.155 : 0.09, 3.8 + 0.35 * side)
    points.push(knee, foot, hand)
    segment('Thigh' + side, pelvis.p, knee.p)
    segment('Shin' + side, knee.p, foot.p)
    if (fore && wrist) {
      const elbow = particle(fore.getWorldPosition(new Vector3()), 0.125, 3)
      elbows.push(elbow)
      segment('Arm' + side, head.p, elbow.p)
      segment('Fore' + side, elbow.p, hand.p)
      links.push([pelvis.p, elbow.p, 0.36, true])
    } else segment('Arm' + side, head.p, hand.p)
    links.push([head.p, knee.p, 0.89, true], [pelvis.p, foot.p, 0.53, true])
    links.push([pelvis.p, hand.p, pelvis.p.distanceTo(hand.p), true])
  }
  links.push([points[2].p, points[5].p, 0.23, true], [points[4].p, points[7].p, 0.42, true])

  points.push(...elbows)
  const prop = root.getObjectByName('defaultMaterial')
  const visible = prop?.visible
  if (prop) prop.visible = false
  const delta = new Vector3(),
    q = new Quaternion(),
    parent = new Quaternion()
  let elapsed = 0,
    quiet = 0,
    debt = 0
  function simulate() {
    for (const { p, last } of points) {
      delta.subVectors(p, last).multiplyScalar(0.982)
      last.copy(p)
      p.add(delta)
      p.y -= 9.81 * step * step
    }
    for (let pass = 0; pass < 5; pass++) {
      for (const [a, b, length, min] of links) {
        delta.subVectors(b, a)
        const d = delta.length()
        if (d < 1e-6 || (min && d >= length)) continue
        delta.multiplyScalar(0.5 * (1 - length / d))
        a.add(delta)
        b.sub(delta)
      }
      for (const { p, last, radius } of points) {
        const floor = ground(p.x, p.z) + radius
        if (p.y < floor) {
          p.y = floor
          last.lerp(p, 0.38)
        }
      }
    }
    elapsed += step
    quiet = points.every(({ p, last }) => p.distanceToSquared(last) < 0.000004) ? quiet + 1 : 0
  }
  function fall(dt: number) {
    if (quiet >= 10 || elapsed >= 3) return true
    debt += dt
    while (debt >= step && elapsed < 3 && quiet < 10) {
      simulate()
      debt -= step
    }
    hips.position.copy(pelvis.p)
    hips.parent!.worldToLocal(hips.position)
    for (const { bone, to, axis, rotation } of bones) {
      bone.getWorldPosition(delta)
      q.setFromUnitVectors(axis, delta.subVectors(to, delta).normalize()).multiply(rotation)
      bone.parent!.getWorldQuaternion(parent)
      bone.quaternion.copy(parent.invert()).multiply(q)
    }
    root.updateMatrixWorld(true)
    return quiet >= 10 || elapsed >= 3
  }
  fall.reset = () => {
    hips.position.copy(initial)
    for (const { bone, rest } of bones) bone.quaternion.copy(rest)
    if (prop) prop.visible = visible!
  }
  return fall
}
