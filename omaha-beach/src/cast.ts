import * as T from 'three'
import type { Battle } from './battle.js'

export function createCast(figure: T.Object3D, clips: T.AnimationClip[]) {
  const mixer = new T.AnimationMixer(figure)
  const byName = new Map(clips.map((clip) => [clip.name, clip]))
  // Crossfading joint rotations bends the legs more than interpolating the baked hip heights.
  const boots: { shin: T.Bone; sole: T.Vector3[]; center: T.Vector3 }[] = []
  figure.traverse((mesh) => {
    if (!(mesh instanceof T.SkinnedMesh) || !mesh.name.startsWith('DrawCall_0')) return
    const { bones, boneInverses } = mesh.skeleton
    const { position, skinIndex } = mesh.geometry.attributes
    for (const shin of bones.filter((bone) => bone.name.startsWith('Shin'))) {
      const index = bones.indexOf(shin)
      const sole = []
      for (let i = 0; i < position.count; i++) {
        if (position.getY(i) < 0.09 && skinIndex.getX(i) === index)
          sole.push(new T.Vector3().fromBufferAttribute(position, i).applyMatrix4(boneInverses[index]))
      }
      if (sole.length) boots.push({ shin, sole, center: new T.Box3().setFromPoints(sole).getCenter(new T.Vector3()) })
    }
  })
  const feet = boots.map(() => new T.Vector3())
  const orientation = new T.Matrix4()
  const local = new T.Matrix4()
  const point = new T.Vector3()
  let current: T.AnimationAction | undefined
  return (soldier: Battle['troops'][number], dt: number, slope?: T.Vector3) => {
    const clip = byName.get(soldier.action) ?? clips[0]
    if (current?.getClip() !== clip) {
      const previous = current
      current = mixer.clipAction(clip).reset().play()
      current.paused = true
      if (previous) {
        if (soldier.elapsed < 0.16) current.crossFadeFrom(previous, 0.16, false)
        else previous.stop()
      }
    }
    // Recover the simulation pose immediately after frustum culling.
    current.time = soldier.action === 'Walk' || soldier.action === 'Run'
      ? (soldier.phase / (2 * Math.PI) % 1) * clip.duration
      : soldier.elapsed % clip.duration
    mixer.update(dt)
    figure.position.y = 0
    if (boots.length && (slope || current.getEffectiveWeight() < 1)) {
      figure.updateMatrix()
      orientation.copy(figure.matrix)
      if (slope && figure.parent)
        orientation.makeRotationFromQuaternion(figure.parent.quaternion).multiply(figure.matrix)
      let floor = Infinity
      for (let i = 0; i < boots.length; i++) {
        const { shin, sole, center } = boots[i]
        local.identity()
        for (let bone: T.Object3D | null = shin; bone && bone !== figure; bone = bone.parent) {
          bone.updateMatrix()
          local.premultiply(bone.matrix)
        }
        local.premultiply(orientation)
        const foot = feet[i].copy(center).applyMatrix4(local)
        foot.y = Infinity
        for (const vertex of sole) {
          point.copy(vertex).applyMatrix4(local)
          foot.y = Math.min(foot.y, slope ? point.dot(slope) : point.y)
        }
        floor = Math.min(floor, foot.y)
      }
      figure.position.y = -floor
      if (slope) {
        for (const foot of feet) foot.y -= floor
        return feet
      }
    }
  }
}
