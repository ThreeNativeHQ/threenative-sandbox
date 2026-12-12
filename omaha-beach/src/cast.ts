import * as T from 'three'
import type { Battle } from './battle.js'

const strides = new WeakMap<T.AnimationClip, T.AnimationClip>()

// Smooth the abrupt knee extension across the loop seam once for the whole squad.
function stride(source: T.AnimationClip) {
  const cached = strides.get(source)
  if (cached) return cached
  const clip = source.clone()
  const q = new T.Quaternion(), other = new T.Quaternion()
  for (const track of clip.tracks) {
    if (!/^(Thigh|Shin).*\.quaternion$/.test(track.name)) continue
    const count = track.times.length - 1
    if (count < 4) continue
    const keys = track.values.slice()
    for (let i = 0; i <= count; i++) {
      q.fromArray(keys, 4 * ((i + count - 2) % count))
      for (let j = -1; j <= 2; j++)
        q.slerp(other.fromArray(keys, 4 * ((i + count + j) % count)), 1 / (j + 3))
      q.toArray(track.values, 4 * i)
    }
  }
  strides.set(source, clip)
  return clip
}

export function createCast(figure: T.Object3D, clips: T.AnimationClip[]) {
  const mixer = new T.AnimationMixer(figure)
  const byName = new Map(clips.map((clip) => [clip.name, clip]))
  const run = byName.get('Run')
  if (run) byName.set('Run', stride(run))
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
  // Field rig faces +Z. Keep both hands and Carry together about the shoulder line.
  const chest = figure.getObjectByName('Chest')
  const joints = ['Hips','Chest','Arm1','Arm-1','Carry','Thigh1','Thigh-1','Shin1','Shin-1'].map(name => {
    const bone = figure.getObjectByName(name)
    return { bone, q: new T.Quaternion(), p: new T.Vector3() }
  })
  const pitch = new T.Quaternion(), axis = new T.Vector3(1,0,0)
  const pivot = new T.Vector3(0,1.41,0)
  let adjusted = false
  const up = new T.Vector3(0, 1, 0)
  function flatten(weight: number, slope?: T.Vector3) {
    if (!chest || !weight) return
    adjusted = true
    for (const { bone, q, p } of joints) {
      if (!bone) continue
      q.copy(bone.quaternion)
      p.copy(bone.position)
      if (bone.name === 'Hips') {
        if (!slope) continue
        point.copy(slope).normalize()
        if (figure.parent) point.applyQuaternion(pitch.copy(figure.parent.quaternion).invert())
        point.applyQuaternion(pitch.copy(figure.quaternion).invert())
        point.lerp(up, 1-weight).normalize()
        bone.quaternion.premultiply(pitch.setFromUnitVectors(up,point))
      } else if (bone === chest) bone.rotateX(1.16 * weight)
      else if (bone.parent === chest) {
        pitch.setFromAxisAngle(axis,-1.16 * weight)
        bone.position.sub(pivot).applyQuaternion(pitch).add(pivot)
        bone.quaternion.premultiply(pitch)
      } else if (bone.name.startsWith('Thigh')) {
        bone.rotateX((4.57 - T.MathUtils.euclideanModulo(bone.rotation.x,2*Math.PI)) * weight)
        bone.rotateZ((bone.name.endsWith('-1') ? -.18 : .18) * weight)
      } else bone.quaternion.slerp(pitch.setFromAxisAngle(axis,2.45 - 2.2*Math.max(0,2*weight-1)),Math.min(1,weight*3))
    }
  }
  let current: T.AnimationAction | undefined
  let guide = 0, torso = 0
  return (soldier: Battle['troops'][number], dt: number, slope?: T.Vector3, depth = 0) => {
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
    if (adjusted) {
      for (const { bone, q, p } of joints) {
        bone?.quaternion.copy(q)
        bone?.position.copy(p)
      }
      adjusted = false
    }
    mixer.update(dt)
    flatten(soldier.prone, slope)
    // Shift the hips over the supporting leg, pivoting at ground level.
    figure.rotation.z = walking?.isScheduled() ? -0.032 * Math.sin(soldier.phase - 0.65) * walking.getEffectiveWeight() : 0
    figure.position.y = 0
    if (boots.length && (adjusted || slope || soldier.action === 'Run' || current.getEffectiveWeight() < 1)) {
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
        if (adjusted) floor = Math.min(floor, (slope ? feet[i].knee.dot(slope) : feet[i].knee.y) - .08)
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
      // Follow the hips, not the root correction which cancels the clip’s baked bounce.
      // Fade out before the boots emerge so dry footsteps still lock to the terrain.
      const height = feet[0].hip.y - floor
      const wading = soldier.action === 'Run' ? T.MathUtils.smoothstep(depth, .19, .52) : 0
      if (!wading || !torso || Math.abs(height - torso) > .2) guide = torso = height
      guide = T.MathUtils.damp(guide, height, 12, dt)
      torso = T.MathUtils.damp(torso, guide, 12, dt)
      floor += (height - torso) * wading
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
