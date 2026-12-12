import * as T from 'three'
import { prepareUniform } from './trauma.js'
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

// Quaternius UAL1 Sprint_Loop (CC0), sampled at 30 Hz. Average opposite
// half-strides so the same thigh and calf pitch curves serve both legs.
const thighPitch = [-0.52, -0.825, -0.892, -0.594, 0.098, 0.658, 0.648, 0.531, 0.442, 0.296, 0.106, -0.133, -0.474, -0.868, -1.12, -1.179, -1.129, -1.002, -0.738, -0.574]
const calfPitch = [-0.361, -0.071, 0.286, 0.742, 0.814, 0.663, 0.926, 1.246, 1.349, 1.465, 1.585, 1.682, 1.591, 1.239, 0.807, 0.378, -0.001, -0.284, -0.469, -0.438]
const sprints = new WeakMap<T.AnimationClip, T.AnimationClip>()
function sprint(run: T.AnimationClip, rig: T.Object3D) {
  const cached = sprints.get(run)
  if (cached) return cached
  const clip = run.clone()
  const axis = new T.Vector3(1,0,0), q = new T.Quaternion()
  clip.tracks = clip.tracks.map(track => {
    if (!/^(Thigh|Shin).*\.quaternion$/.test(track.name)) return track
    const name = track.name.split('.')[0]
    const rest = rig.getObjectByName(name)!.quaternion
    const times = [], keys: number[] = []
    for (let frame = 0; frame <= 20; frame++) {
      const i = (frame + (name.endsWith('-1') ? 10 : 0)) % 20
      const angle = name.startsWith('Thigh') ? thighPitch[i] : calfPitch[i] - thighPitch[i]
      times.push(frame * clip.duration / 20)
      q.setFromAxisAngle(axis, .88 * angle).multiply(rest).toArray(keys, frame * 4)
    }
    return new T.QuaternionKeyframeTrack(track.name, times, keys)
  })
  sprints.set(run, clip)
  return clip
}

// The three field uniforms share bind coordinates and rigidly attach the head
// to Chest. Split the collar once per geometry, keeping the original GLB intact.
const collars = new WeakMap<T.BufferGeometry, T.BufferGeometry>()
function addNeck(figure: T.Object3D, chest: T.Bone) {
  const neck = new T.Bone()
  neck.name = 'Neck'
  neck.position.set(0, 1.75, .1)
  chest.add(neck)
  neck.updateMatrix()
  figure.traverse(mesh => {
    if (!(mesh instanceof T.SkinnedMesh)) return
    const { bones, boneInverses } = mesh.skeleton
    const parent = bones.indexOf(chest)
    if (parent < 0) return
    const source: T.BufferGeometry = mesh.geometry
    let geometry = collars.get(source)
    if (!geometry) {
      geometry = source
      const { position, skinIndex, skinWeight } = source.attributes
      // Separate jackets and packs end below the eyes on both local rigs.
      if (!source.boundingBox) source.computeBoundingBox()
      const hasHead = source.boundingBox!.max.y > 6.5
      const gear = mesh.name === 'defaultMaterial003'
      for (let i = 0; hasHead && i < position.count; i++) {
        if (skinIndex.getX(i) !== parent || skinWeight.getX(i) !== 1) continue
        const y = position.getY(i)
        // The defender's helmet mesh also contains the shoulder straps.
        if (y <= 5.75 || (gear && y < 6.25 && (position.getZ(i) < 0 || Math.abs(position.getX(i)) > .34))) continue
        if (geometry === source) geometry = source.clone()
        const blend = T.MathUtils.smoothstep(y, 5.75, 6.1)
        geometry.attributes.skinIndex.setY(i, bones.length)
        geometry.attributes.skinWeight.setXY(i, 1 - blend, blend)
      }
      collars.set(source, geometry)
    }
    if (geometry === source) return
    const inverse = neck.matrix.clone().invert().multiply(boneInverses[parent])
    mesh.geometry = geometry
    mesh.skeleton = new T.Skeleton([...bones, neck], [...boneInverses, inverse])
  })
  return neck
}

export function createCast(figure: T.Object3D, clips: T.AnimationClip[]) {
  const mixer = new T.AnimationMixer(figure)
  const byName = new Map(clips.map((clip) => [clip.name, clip]))
  const run = byName.get('Run')
  if (run) byName.set('Run', stride(run))
  const dash = run && mixer.clipAction(sprint(run, figure))
  const walk = byName.get('Walk')
  const walking = walk && mixer.clipAction(walk)
  // Crossfading joint rotations bends the legs more than interpolating the baked hip heights.
  const boots: { shin: T.Bone; sole: T.Vector3[]; heights: Float32Array }[] = []
  const knees: { mesh: T.SkinnedMesh; indices: number[]; rigid: Map<T.Bone, T.Vector3[]> }[] = []
  figure.traverse((mesh) => {
    if (!(mesh instanceof T.SkinnedMesh) || !mesh.name.startsWith('DrawCall_0')) return
    const { bones, boneInverses } = mesh.skeleton
    const { position, skinIndex, skinWeight } = mesh.geometry.attributes
    // The three uniforms have different padding around the bent knee.
    const indices = []
    const rigid = new Map<T.Bone, T.Vector3[]>()
    for (let i = 0; i < position.count; i++) {
      if (Math.abs(position.getY(i) - 1.86) >= .45) continue
      if (skinWeight.getX(i) !== 1) {
        indices.push(i)
        continue
      }
      // As for the boots, store rigid contacts in bone space once per rig.
      const index = skinIndex.getX(i), bone = bones[index]
      if (!rigid.has(bone)) rigid.set(bone, [])
      rigid.get(bone)!.push(new T.Vector3().fromBufferAttribute(position, i)
        .applyMatrix4(mesh.bindMatrix).applyMatrix4(boneInverses[index]))
    }
    knees.push({ mesh, indices, rigid })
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
  const neck = chest instanceof T.Bone ? addNeck(figure, chest) : undefined
  for (const { mesh } of knees) prepareUniform(mesh)
  const joints = ['Hips','Chest','Arm1','Arm-1','Carry','Thigh1','Thigh-1','Shin1','Shin-1'].map(name => {
    const bone = figure.getObjectByName(name)
    return { bone, q: new T.Quaternion(), p: new T.Vector3() }
  })
  const pitch = new T.Quaternion(), axis = new T.Vector3(1,0,0)
  const pivot = new T.Vector3(0,1.41,0)
  let adjusted = false
  const up = new T.Vector3(0, 1, 0)
  function posture(weight: number, rush: number, slope?: T.Vector3) {
    if (neck) neck.rotation.x = -1.46 * weight
    if (!chest || (!weight && !rush)) return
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
      } else if (bone === chest) bone.rotateX(1.16 * weight + .24 * rush)
      else if (bone.parent === chest) {
        pitch.setFromAxisAngle(axis,-1.16 * weight - .58 * rush)
        bone.position.sub(pivot).applyQuaternion(pitch).add(pivot)
        bone.quaternion.premultiply(pitch)
      } else if (!weight) continue
      else if (bone.name.startsWith('Thigh')) {
        bone.rotateX((4.57 - T.MathUtils.euclideanModulo(bone.rotation.x,2*Math.PI)) * weight)
        bone.rotateZ((bone.name.endsWith('-1') ? -.18 : .18) * weight)
      } else bone.quaternion.slerp(pitch.setFromAxisAngle(axis,2.45 - 2.2*Math.max(0,2*weight-1)),Math.min(1,weight*3))
    }
  }
  // Interrupted fades start from the weights actually on screen. Restarting
  // a fading clip at zero can flash the bind pose on a one-tick collision.
  const playing = new Set<T.AnimationAction>()
  let blendLeft = 0
  let current: T.AnimationAction | undefined
  let guide = 0, torso = 0
  return (soldier: Battle['troops'][number], dt: number, slope?: T.Vector3, depth = 0) => {
    const clip = soldier.rushing && soldier.action === 'Run' && dash
      ? dash.getClip() : byName.get(soldier.action) ?? clips[0]
    if (current?.getClip() !== clip) {
      blendLeft = current && soldier.elapsed < .16 ? .16 : 0
      current = mixer.clipAction(clip)
      if (!playing.has(current)) {
        current.reset().setEffectiveWeight(0).play()
        current.paused = true
        playing.add(current)
      }
    }
    if (playing.size > 1 || current.weight < 1) {
      const retain = blendLeft > dt ? 1 - dt / blendLeft : 0
      blendLeft = Math.max(0, blendLeft - dt)
      let rest = 0
      for (const action of playing) {
        if (action === current) continue
        const weight = action.weight * retain
        action.setEffectiveWeight(weight)
        rest += weight
        if (!weight) {
          action.stop()
          playing.delete(action)
        }
      }
      current.setEffectiveWeight(1 - rest)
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
    posture(soldier.prone || 0, dash?.isScheduled() ? dash.getEffectiveWeight() : 0, slope)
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
      if (soldier.prone > 0) {
        figure.updateMatrixWorld(true)
        for (const { mesh, indices, rigid } of knees) {
          for (const [bone, contacts] of rigid) {
            local.multiplyMatrices(orientation, mesh.bindMatrixInverse).multiply(bone.matrixWorld)
            for (const contact of contacts) {
              point.copy(contact).applyMatrix4(local)
              floor = Math.min(floor, slope ? point.dot(slope) : point.y)
            }
          }
          for (const index of indices) {
            mesh.getVertexPosition(index, point).applyMatrix4(orientation)
            floor = Math.min(floor, slope ? point.dot(slope) : point.y)
          }
        }
      }
      // Follow the hips, not the root correction which cancels the clip’s baked bounce.
      // Fade out before the boots emerge so dry footsteps still lock to the terrain.
      const height = feet[0].hip.y - floor
      const wading = soldier.action === 'Run' ? T.MathUtils.smoothstep(depth, .19, .52) : 0
      if (!wading || !torso || Math.abs(height - torso) > .2) guide = torso = height
      guide = T.MathUtils.damp(guide, height, 12, dt)
      torso = T.MathUtils.damp(torso, guide, 12, dt)
      floor += (height - torso) * wading
      // Between toe-off and contact, let both feet leave the sand. Pinning
      // the swinging boot through this interval adds a second dip per step.
      if (soldier.rushing && soldier.action === 'Run' && !wading) {
        const flight = ((soldier.phase % Math.PI) / Math.PI - .42) / .58
        if (flight > 0) {
          const arc = 4 * flight * (1-flight)
          floor -= Math.max(0, .86 + .035*arc - height) * arc * current.getEffectiveWeight()
        }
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
