import * as T from 'three'
import type { Battle } from './battle.js'

export function createCast(figure: T.Object3D, clips: T.AnimationClip[]) {
  const mixer = new T.AnimationMixer(figure)
  const byName = new Map(clips.map((clip) => [clip.name, clip]))
  const walk = byName.get('Walk')
  const walking = walk && mixer.clipAction(walk)
  // Crossfading joint rotations bends the legs more than interpolating the baked hip heights.
  const boots: { shin: T.Bone; sole: T.Vector3[]; heights: Float32Array }[] = []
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
      if (sole.length) boots.push({ shin, sole, heights: new Float32Array(sole.length) })
    }
  })
  const feet = boots.map(() => Object.assign(new T.Vector3(), { knee: new T.Vector3(), hip: new T.Vector3() }))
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
    // Shift the hips over the supporting leg, pivoting at ground level.
    figure.rotation.z = walking?.isScheduled() ? -0.032 * Math.sin(soldier.phase - 0.65) * walking.getEffectiveWeight() : 0
    figure.position.y = 0
    if (boots.length && (slope || current.getEffectiveWeight() < 1)) {
      figure.updateMatrix()
      orientation.copy(figure.matrix)
      if (slope && figure.parent)
        orientation.makeRotationFromQuaternion(figure.parent.quaternion).multiply(figure.matrix)
      let floor = Infinity
      for (let i = 0; i < boots.length; i++) {
        const { shin, sole, heights } = boots[i]
        local.identity()
        for (let bone = shin.parent; bone && bone !== figure; bone = bone.parent) {
          bone.updateMatrix()
          local.premultiply(bone.matrix)
        }
        local.premultiply(orientation)
        feet[i].hip.setFromMatrixPosition(local)
        shin.updateMatrix()
        local.multiply(shin.matrix)
        feet[i].knee.setFromMatrixPosition(local)
        let low = Infinity
        for (let j = 0; j < sole.length; j++) {
          point.copy(sole[j]).applyMatrix4(local)
          heights[j] = slope ? point.dot(slope) : point.y
          low = Math.min(low, heights[j])
        }
        floor = Math.min(floor, low)
        if (!slope) continue
        // Follow the heel-to-toe roll without snapping between individual tread vertices.
        const foot = feet[i].set(0, 0, 0)
        let weight = 0
        for (let j = 0; j < sole.length; j++) {
          const w = 0.012 - (heights[j] - low)
          if (w <= 0) continue
          foot.addScaledVector(sole[j], w)
          weight += w
        }
        foot.divideScalar(weight).applyMatrix4(local)
        foot.y = low
      }
      figure.position.y = -floor
      if (slope) {
        for (const foot of feet) {
          foot.y -= floor
          foot.knee.y -= floor
          foot.hip.y -= floor
        }
        return feet
      }
    }
  }
}
