import { wrecks } from './run.js'
import { roofFires } from './inland.js'
import type { Battle } from './battle.js'
import * as T from 'three'
import { MeshBasicNodeMaterial } from 'three/webgpu'
import { attribute, texture, uv, vec2, vec3, vec4 } from 'three/tsl'

// A catch-up tick replaces the previous prefix before the renderer consumes it.
export function uploadParticles(mesh: T.InstancedMesh, frames?: T.InstancedBufferAttribute) {
  mesh.visible = mesh.count > 0
  const matrices = mesh.instanceMatrix
  matrices.clearUpdateRanges()
  frames?.clearUpdateRanges()
  if (!mesh.visible) return
  matrices.addUpdateRange(0, mesh.count * matrices.itemSize)
  matrices.needsUpdate = true
  if (frames) {
    frames.addUpdateRange(0, mesh.count * frames.itemSize)
    frames.needsUpdate = true
  }
}

export async function effects(
  scene: T.Scene,
  ground: (x: number, z: number) => number,
  model: T.Group,
  camera: T.Camera,
  armor: T.Group,
  round: T.Mesh,
) {
  const loader = new T.TextureLoader()
  const pose = new T.Object3D()
  const right = new T.Vector3()
  // A fine turbulent edge breaks up the very soft stock cloud atlas.
  const grains = new Uint8Array(128 * 128 * 4)
  let seed = 1944
  for (let i = 0; i < grains.length; i++) {
    seed = (seed * 16807) % 2147483647
    grains[i] = seed % 256
  }
  const grain = new T.DataTexture(grains, 128, 128, T.RGBAFormat)
  grain.wrapS = grain.wrapT = T.RepeatWrapping
  grain.magFilter = grain.minFilter = T.LinearFilter
  grain.needsUpdate = true
  // A single draw per Unity Labs atlas. Each instance carries its own frame and fade.
  async function atlas(file: string, cols: number, rows: number, capacity: number, order: number) {
    const spark = file.endsWith('particles')
    const map = spark ? grain : await loader.loadAsync('/vfx/' + file + '.webp')
    if (!spark) map.colorSpace = T.SRGBColorSpace
    const plane = new T.PlaneGeometry()
    // Versioned uploads keep extra renders between ticks from resending the entire pool.
    const frames = new T.InstancedBufferAttribute(new Float32Array(capacity * 4), 4)
    plane.setAttribute('atlasFrame', frames)
    const frame = attribute('atlasFrame', 'vec4')
    // Warp the cloud silhouette inside its atlas cell. The turbulence follows each puff.
    const cellUV = file === 'cloud02'
      ? uv().add(texture(grain, uv().mul(0.061)).rg.sub(0.5).mul(0.17)).clamp(0.012, 0.988)
      : uv().mul(0.98).add(0.01)
    const pixel = texture(map, cellUV.add(frame.xy).div(vec2(cols, rows)))
    const material = new MeshBasicNodeMaterial({ transparent: true, depthWrite: false })
    if (spark) {
      material.blending = T.AdditiveBlending
      const radius = uv().sub(0.5).length().mul(2)
      const falloff = radius.oneMinus().max(0).pow(2)
      const color = vec3(1, 0.32, 0.055).add(vec3(0, 0.46, 0.32).mul(falloff))
      material.colorNode = vec4(color.mul(frame.z), falloff.mul(frame.w))
    } else if (file === 'cloud02') {
      const grit = texture(grain, uv().mul(0.36)).r.sub(0.5)
      const density = pixel.a.mul(1.14).add(grit.mul(0.29)).sub(0.21).clamp(0, 1)
      const tint = frame.z.lessThan(0).select(vec3(1, 0.78, 0.57), vec3(1, 0.99, 0.98))
      const lit = pixel.rgb.mul(frame.z.abs()).mul(grit.mul(0.48).add(1)).mul(tint)
      material.colorNode = vec4(lit, density.mul(frame.w))
    } else material.colorNode = vec4(pixel.rgb.mul(frame.z), pixel.a.mul(frame.w))
    const mesh = new T.InstancedMesh(plane, material, capacity)
    mesh.name = file
    mesh.frustumCulled = false
    mesh.renderOrder = order
    scene.add(mesh)
    return {
      reset() {
        mesh.count = 0
      },
      add(
        x: number,
        y: number,
        z: number,
        w: number,
        h: number,
        f: number,
        light: number,
        alpha: number,
        rotation = 0,
      ) {
        if (alpha < 0.01 || mesh.count === capacity) return
        const i = mesh.count++,
          cell = Math.floor(f)
        pose.position.set(x, y, z)
        pose.quaternion.copy(camera.quaternion)
        if (rotation) pose.rotateZ(rotation)
        pose.scale.set(w, h, 1)
        pose.updateMatrix()
        mesh.setMatrixAt(i, pose.matrix)
        frames.setXYZW(i, cell % cols, rows - 1 - Math.floor(cell / cols), light, alpha)
      },
      upload() {
        uploadParticles(mesh, frames)
      },
    }
  }
  const layers = await Promise.all([
    atlas('cloud02', 8, 8, 640, 1),
    atlas('flame02', 16, 4, 24, 2),
    atlas('Fire particles', 1, 1, 1200, 3),
    atlas('Flash particles', 1, 1, 20, 4),
  ])
  const [smoke, fire, blast, sparks] = layers
  const box = new T.Box3().setFromObject(model)
  const size = box.getSize(new T.Vector3())
  const center = box.getCenter(new T.Vector3())
  model.position.set(-center.x, -box.min.y, -center.z)
  const models = wrecks.map((_, i) => {
    const body = new T.Group()
    if (i === 2) {
      body.add(armor)
      armor.rotation.y = -Math.PI / 2
      body.scale.setScalar(0.91)
    } else {
      body.add(model.clone())
      body.scale.setScalar(6.6 / Math.max(size.x, size.z))
    }
    const paint: T.MeshStandardMaterial[] = []
    body.traverse((o) => {
      if (o instanceof T.Mesh) {
        o.castShadow = true
        o.receiveShadow = true
        o.material = o.material.clone()
        paint.push(o.material)
        if (o.material.map) o.material.map.anisotropy = 4
      }
    })
    scene.add(body)
    // Hull > Turret > Gun from tools/tank-split.py. The turret turns about the world vertical as seen from
    // its parent at rest, and the gun recoils along its longest axis toward the breech.
    const turret = body.getObjectByName('Turret')!, gun = body.getObjectByName('Gun') as T.Mesh
    body.updateMatrixWorld(true)
    const axis = new T.Vector3(0, 1, 0).applyQuaternion(turret.parent!.getWorldQuaternion(new T.Quaternion()).invert()).normalize()
    gun.geometry.computeBoundingBox()
    const { min, max } = gun.geometry.boundingBox!, extent = max.clone().sub(min)
    const along = extent.x >= extent.y && extent.x >= extent.z ? 'x' : extent.y >= extent.z ? 'y' : 'z'
    const reach = Math.abs(max[along]) > Math.abs(min[along]) ? max[along] : min[along]
    const bore = new T.Vector3().setComponent(['x', 'y', 'z'].indexOf(along), Math.sign(reach))
    return {
      body, paint, turret, gun, axis, bore,
      rest: turret.quaternion.clone(), seat: gun.position.clone(),
      tip: bore.clone().multiplyScalar(Math.abs(reach)), recoil: 0.18 * Math.abs(reach),
      muzzle: new T.Vector3(),
    }
  })
  const traverse = new T.Quaternion()
  const up = new T.Vector3(0, 1, 0),
    normal = new T.Vector3(),
    corner = new T.Vector3()
  // Soft track contact survives the low resolution of the beach-wide shadow map.
  const footprint = new T.PlaneGeometry(7.9, 4.6, 14, 10).rotateX(-Math.PI / 2)
  const colors = [],
    p = footprint.attributes.position
  for (let j = 0; j < p.count; j++) {
    const r = (p.getX(j) / 3.95) ** 4 + (p.getZ(j) / 2.3) ** 4
    const shade = 0.26 + 0.74 * T.MathUtils.smoothstep(r, 0.01, 1)
    colors.push(shade, shade, shade)
  }
  footprint.setAttribute('color', new T.Float32BufferAttribute(colors, 3))
  const contacts = new T.InstancedMesh(
    footprint,
    new T.MeshBasicMaterial({
      vertexColors: true,
      transparent: true,
      depthWrite: false,
      blending: T.MultiplyBlending,
      premultipliedAlpha: true,
      fog: false,
    }),
    models.length,
  )
  contacts.frustumCulled = false
  scene.add(contacts)
  // Face the camera along the path so the hot core falls off smoothly at both edges.
  const glow = new MeshBasicNodeMaterial({ transparent: true, depthWrite: false, side: T.DoubleSide })
  glow.blending = T.AdditiveBlending
  const across = uv().x.sub(.5).abs().mul(2)
  const core = across.oneMinus().pow(16)
  const halo = across.oneMinus().pow(3)
  const heat = vec3(1, .25, .045).mul(halo).add(vec3(4, 2.7, 1.35).mul(core))
  glow.colorNode = vec4(heat, uv().y.pow(1.5).mul(uv().y.oneMinus().mul(35).min(1)))
  const trace = new T.Mesh(new T.PlaneGeometry(.36, 1).translate(0, -.5, 0), glow)
  const eye = new T.Vector3()
  const shots = models.map(() => {
    const body = round.clone(), trail = trace.clone()
    trail.position.y = -.146
    body.add(trail)
    scene.add(body)
    return { body, trail, start: new T.Vector3(), last: undefined as object | undefined }
  })
  const direction = new T.Vector3()
  const order = models.map((_, i) => i)
  const ridge = [[-69, -77], [-38, -88], [19, -89], [56, -81]]
    .map(([x, z]) => [x, ground(x, z), z, 1])
  // Keep the rooftop flames in the existing atlas draw, below the ridge fires in scale.
  const fires = ridge.concat(roofFires.map(([x, y, z], i) => [x, y, z, i ? 0.63 : 0.81]))
  return (
    t: number, impact: (x: number, z: number, kind: string) => void, battle: Battle,
    drop: (x: number, y: number, z: number, width: number, height: number) => void,
    villageVisible: boolean,
    drawView?: (fog: typeof smoke, flash: typeof blast) => void,
  ) => {
    for (const layer of layers) layer.reset()
    drawView?.(smoke, sparks)
    // At the bluff several overlapping plumes used to blot out the entire fleet.
    const haze = camera.position.y > 100 ? 1 : 1 - 0.52 * T.MathUtils.smoothstep(camera.position.y, 18, 29)
    const distance = (i: number) => {
      const { x, z } = battle.tanks[i]
      return (x - camera.position.x) ** 2 + (z - camera.position.z) ** 2
    }
    order.sort((a, b) => distance(b) - distance(a))
    contacts.count = 0
    for (const i of order) {
      const { x, z, yaw, hp, destroyedAt } = battle.tanks[i],
        y = ground(x, z),
        { body, paint } = models[i]
      const char = hp ? 0 : T.MathUtils.smoothstep(t - destroyedAt, 0, 1.2)
      const tint = (i === 2 ? 0.7 : 0.88) * (1 - 0.75 * char)
      const glow = hp ? 0 : Math.max(0, 1 - 2 * (battle.time - destroyedAt))
      for (const mat of paint) {
        mat.color.setRGB(tint + 1.2 * glow, tint * (1 - char * 0.09) + 0.26 * glow, tint * (1 - char * 0.14))
        mat.emissive.setRGB(0.024 * glow, 0.008 * glow, 0.002 * glow)
      }
      normal
        .set(ground(x - 1.65, z) - ground(x + 1.65, z), 3.3, ground(x, z - 1.65) - ground(x, z + 1.65))
        .normalize()
      body.quaternion.setFromUnitVectors(up, normal)
      body.rotateY(yaw - Math.PI / 2)
      pose.quaternion.copy(body.quaternion)
      pose.position.set(x, y + 0.07, z)
      pose.scale.setScalar(1 + char * 0.36)
      pose.updateMatrix()
      contacts.setMatrixAt(contacts.count++, pose.matrix)
      body.rotateX(0.094 * char)
      const tank = battle.tanks[i], model = models[i], since = battle.time - tank.firedAt
      model.turret.quaternion.copy(model.rest).multiply(traverse.setFromAxisAngle(model.axis, tank.turret - yaw))
      // The barrel runs back 18 % of its length and returns over half a second; the hull rocks back.
      const kick = since >= 0 && since < 0.6 ? Math.exp(-9 * since) : 0
      model.gun.position.copy(model.seat).addScaledVector(model.bore, -model.recoil * kick * Math.min(1, since * 40))
      // Rock the nose up, about the horizontal axis across the line of fire.
      body.rotateOnAxis(right.set(Math.sin(tank.turret - yaw), 0, Math.cos(tank.turret - yaw)), 0.025 * kick)
      // Fit both track ends to the triangulated shore, including the wreck's roll.
      let seat = y
      for (const dx of i === 2 ? [-1.8, 1.8] : [-1.5, 2.4]) {
        for (const side of [-1, 1]) {
          corner.set(dx, 0, side * (i === 2 ? 1.65 : 1.27)).applyQuaternion(body.quaternion)
          seat = Math.min(seat, ground(x + corner.x, z + corner.z) - corner.y)
        }
      }
      body.position.set(x, seat - 0.09 - char * 0.07, z)
      body.updateMatrixWorld(true)
      models[i].gun.localToWorld(models[i].muzzle.copy(models[i].tip))
      if (hp > 1) continue
      const base = Math.max(0, y) + 1.42
      if (!hp) {
        fire.add(x, base + 1.55, z, 2.55, 5.1, (t * 25 + i * 17) % 64, 1.55, 1)
        fire.add(x + 0.74, base + 0.72, z + 0.54, 1.7, 3.4, (t * 21 + i * 7 + 23) % 64, 1.2, 0.9, -0.17)
      }
      // The same offshore gust bends the thin trails sooner than the hot columns.
      const heat = hp ? 0.24 : 0.52 + 0.48 * Math.sin(i * 3.87 + 0.7) ** 2
      plume(x, base + 0.86, z, heat, hp ? 0.36 : 1, 14, hp ? Infinity : t - destroyedAt)
    }
    for (const [x, y, z, scale] of villageVisible ? fires : ridge) {
      fire.add(x, y + 1.1 * scale, z, 3.9 * scale, 5.8 * scale, (t * 22 + Math.abs(x)) % 64, 1.8, 0.92)
      const heat = 0.36 + 0.64 * Math.sin(x * 0.72) ** 2
      plume(x, y + 0.6, z, heat, scale * 0.82, 18, Infinity)
    }
    function plume(x: number, y: number, z: number, heat: number, scale: number, count: number, age: number) {
      const duration = 7 + heat * 6
      for (let j = 0; j < count; j++) {
        const f = (t / duration + j / count + Math.abs(z) * 0.31) % 1
        if (f * duration > age) continue
        const gust = Math.sin(0.73 * (t - f * duration) + z * 0.063)
        const eddy = j * 4.73 + x + t * 0.32
        const width = scale * (3.4 + f * (7 + 6 * heat)) * (1 + 0.22 * Math.cos(eddy))
        const rise = scale * f * (0.60 + 0.4 * f) * (9 + heat * 29 + 3 * gust)
        const drift = scale * f * (4 + f * (26 - heat * 12) + gust * 3)
        smoke.add(
          x + drift + width * Math.sin(eddy) * (0.09 + f * 0.28),
          y + rise,
          z + width * Math.cos(eddy * 1.3) * 0.22,
          width, width * (1.33 + 0.22 * gust),
          (t * (7 + heat * 3) + j * 19 + Math.abs(x)) % 64,
          0.04 + (1 - heat) * 0.33 + f * 0.21,
          (1 - f) * (0.37 + 0.38 * heat + 0.11 * gust) * haze,
          j + Math.sin(eddy) * 0.64,
        )
      }
    }
    // Wind sweeps grit and scattered cinders through the distant earthworks.
    for (let j = 0; j < 12; j++) {
      const x = (j % 2 ? 1 : -1) * (22 + 8 * j),
        z = -73 - 11 * Math.sin(j * 9)
      const y = ground(x, z)
      const phase = (t * 0.24 + j * 0.43) % 1
      smoke.add(
        x + phase * 11,
        y + 1 + phase,
        z,
        6 + phase * 4,
        2 + phase * 2,
        (t * 10 + j) % 64,
        -1.06,
        0.17 * Math.sin(phase * Math.PI),
      )
      if (phase > 0.57) continue
      const h = Math.sin(phase * 5.5)
      for (let k = -2; k <= 2; k++) {
        const height = h * (4 + 2 * Math.cos(k * 7 + j))
        smoke.add(
          x + phase * k * 2.6,
          y + height * 0.48,
          z,
          1.2 + phase * 1.8,
          height + 1,
          (phase * 52 + j + k + 4) % 64,
          -0.33,
          0.72 * h,
          -k * 0.31,
        )
        smoke.add(x + phase * k * 4, y + height * 1.18, z + 0.7, 0.14, 0.18, 7, -0.07, h, k)
      }
      const drift = phase * 13
      blast.add(x + drift, y + 2 + drift * 0.34, z + 1, 4.3, 0.16, 1, 1.92, h, 0.35)
      blast.add(x + drift, y + 2 + drift * 0.34, z + 1, 5, 0.77, 1, 1, 0.21 * h, 0.35)
    }
    contacts.instanceMatrix.needsUpdate = true
    // Hot particles thrown from one point along a direction: a white core, then streaks that slow, swell,
    // cool from white to red and fade.
    const lift = new T.Vector3()
    function flare(
      x: number, y: number, z: number, age: number, life: number, count: number, size: number,
      reach: number, dx: number, dy: number, dz: number, spread: number, rise: number, seed: number, streak = 1,
    ) {
      const flash = age / (life * 0.35)
      if (flash >= 0 && flash < 1) blast.add(x, y, z, size * 2.4, size * 2.4, 0, 3, (1 - flash) ** 2)
      right.set(1, 0, 0).applyQuaternion(camera.quaternion)
      lift.set(0, 1, 0).applyQuaternion(camera.quaternion)
      for (let j = 0; j < count; j++) {
        const k = j * 7.13 + seed * 31.7
        const a = age / (life * (0.55 + 0.45 * Math.sin(k) ** 2))
        if (a < 0 || a >= 1) continue
        const c = Math.cos(k * 3.7), s = Math.sqrt(1 - c * c), h = k * 2.39
        const vx = dx + spread * s * Math.cos(h), vy = dy + spread * c, vz = dz + spread * s * Math.sin(h)
        const go = reach * (0.3 + 0.7 * Math.sin(k * 5.3) ** 2) * (1 - (1 - a) ** 3)
        const d = size * (0.25 + 0.75 * Math.cos(k * 1.9) ** 4) * (0.6 + a)
        // Stretch each particle along its motion on screen while it is fast.
        const turn = Math.atan2(-(vx * right.x + vy * right.y + vz * right.z), vx * lift.x + vy * lift.y + vz * lift.z)
        blast.add(
          x + vx * go, y + vy * go + rise * a * a, z + vz * go,
          d, d * (1 + streak * (1 - a) ** 2), 0, 2.6 * (1 - a) + 0.3, (1 - a) ** 1.4, turn,
        )
      }
    }
    function burst(x: number, z: number, age: number, large: boolean) {
      const y = Math.max(0, ground(x, z)),
        water = z > 1 && !large
      if (water) {
        const f = age / 2
        if (f >= 1) return
        // Project radial motion onto the billboard so the fan opens from either shore.
        right.set(1, 0, 0).applyQuaternion(camera.quaternion)
        const close = (x - camera.position.x) ** 2 + (z - camera.position.z) ** 2 < 32 ** 2
        const seed = x * 0.37 + z * 1.42
        for (let j = 0; j < 22; j++) {
          const angle = seed + j * 2.4
          const speed = 0.5 + 0.5 * Math.sin(seed + j * 17)
          const life = age / (1.14 + speed * 0.79)
          if (life >= 1) continue
          const h = 4 * life * (1 - life) * (0.8 + 2.5 * speed)
          const r = life * (1.3 + 3.1 * Math.cos(j * 23 + seed) ** 2)
          const dx = r * Math.cos(angle), dz = r * Math.sin(angle)
          if (close) {
            // Scatter the crest into the same droplet batch as hull and foot wakes.
            for (let k = 0; k < 14; k++) {
              const a = j * 73 + k * 17
              const size = 0.026 + 0.032 * Math.sin(a * 3) ** 2
              const spread = 0.86 + 0.56 * Math.cos(a)
              drop(x + dx * spread + life * Math.sin(a), h * (1.09 + 0.38 * Math.sin(a * 5)),
                z + dz * spread + life * Math.cos(a * 7), size, size * (1 + 2.4 * Math.abs(1 - life * 2)))
            }
          }
          const tilt = Math.atan2(dx * right.x + dz * right.z, h + 0.6)
          const width = 0.36 + (j % 4) * 0.17 + life * 1.05
          smoke.add(
            x + dx, h * 0.64, z + dz, width, width + h * (1.07 - life * 0.65),
            (age * 18 + j * 11) % 64, 1.96, 0.82 * (1 - life) ** 1.5,
            -tilt,
          )
        }
        smoke.add(x, 0.25, z, 2 + f * 9, 1.5 + f, age * 18, 1.74, 0.75 * (1 - f))
      } else {
        const scale = large ? 1 : 0.72
        const lift = large ? 2.1 : 0.4
        // A shallow sand skirt spreads from the impact, loses height and settles.
        if (z < 0 && z > -62) for (let i = 0; i < 5; i++) {
          const f = Math.min(1, age / 3)
          const angle = i * 2.4 + x
          const radius = Math.sqrt(f) * scale * 6
          const px = x + radius * Math.cos(angle) + age * 1.25
          const pz = z + radius * Math.sin(angle)
          const height = (.55 + .8 * Math.sin(f * Math.PI)) * scale
          smoke.add(px, ground(px, pz) + height * .35, pz, 2 + radius * 1.65, height * 1.65,
            (i * 12 + age * 10) % 64, -.64, .46 * Math.sin(Math.PI * Math.sqrt(f)) * (1 - f))
        }
        // The fireball: a hemisphere of hot particles that rises as it cools.
        flare(x, y + lift * 0.5, z, age, large ? 0.9 : 0.5, large ? 64 : 32, 1.5 * scale, (large ? 5 : 3.5) * scale,
          0, 0.75, 0, 0.8, 2.5 * scale, x + z)
        // Dark combustion smoke across the near edge.
        if (large && age < 0.8) {
          for (let j = 0; j < 5; j++) {
            const side = j - 2
            smoke.add(
              x + side * (1.05 + age), y + 1.6 + Math.sin(j * 4) * 0.51 + age * (2 + j * 0.6),
              z + 2.3 + Math.cos(j) * 0.5, 3.2 + age * 4, 2.6 + age * 5,
              (age * 18 + j * 11) % 64, -0.12, 0.46 * (1 - age / 0.8), j * 2.1,
            )
          }
        }
        const spread = Math.sqrt(age) * scale
        right.set(1, 0, 0).applyQuaternion(camera.quaternion)
        const dissolve = T.MathUtils.smoothstep(age, 0.54, 1.7)
        for (let j = 0; j < 12; j++) {
          const r = spread * (4 + 1.5 * Math.cos(j * 9))
          smoke.add(
            x + r * Math.sin(j * 7), y + 0.3 + age * 0.55, z + r * Math.cos(j * 7),
            scale * 3 + r, scale * 2 + age, (age * 18 + j * 9) % 64,
            -0.41, 0.48 * (1 - age / 3) ** 2, Math.sin(j) * 0.22,
          )
          // Narrow fans of earth open into the lingering dust cloud.
          const h = spread * (11 + 5 * Math.sin(j * 21 + x)) * (1 - dissolve * 0.79)
          const tilt = (j - 5.5) * 0.074 + 0.087 * Math.sin(j * 7 + z)
          const offset = h * tilt * 0.5 + dissolve * r * Math.cos(j * 3)
          const d = scale * (1.1 + 0.78 * Math.cos(j) ** 2 + age * (0.6 + dissolve * 3))
          smoke.add(
            x + right.x * offset + age, y + lift * 0.32 + h * 0.44, z + right.z * offset,
            d, d + h, (age * 12 + j * 17) % 64,
            -0.071 - 0.16 * dissolve * age, 0.6 * (1 - age / 3), -tilt,
          )
        }
        // Stagger clods along the rising column to break up the straight atlas edges.
        if (age < 1.2) for (let k=0;k<18;k++) {
          const u = k/18
          const scatter = spread * (1.3 + 3.2*u)
          const size = scale * (3.7 - 2.5*u)
          smoke.add(x+Math.sin(k*13)*scatter, y+lift+spread*(1+10*u), z+Math.cos(k*13)*scatter,
            size, size*(1.1+u), (k*7+age*18)%64, -.081, .64*(1-age/1.2), k*.8)
        }
        if (age < 1.6) {
          for (let j = 0; j < (large ? 64 : 42); j++) {
            const r = scale * age * (4 + 7 * Math.sin(j * 37))
            const h = lift + scale * age * (13 + 14 * Math.cos(j * 21) - 14 * age)
            if (h < 0) continue
            const d = scale * (0.07 + 0.053 * (j % 5))
            const ember = j % 8 === 0
            const layer = ember ? blast : smoke
            layer.add(
              x + r * Math.sin(j * 17), y + h, z + r * Math.cos(j * 17),
              d, d * 2.2, ember ? 1 : 8, ember ? 1.25 : 0.025, Math.min(1, 3 * ((ember ? 0.65 : 1.6) - age)), j + age * 9,
            )
          }
        }
      }
    }
    // Brief offshore spray, with the far impacts staggered between the near ones.
    burst(-38, 63, (t + 2.3) % 10.4, false)
    burst(134, 44, (t + 6.1) % 13.7, false)
    // Each blast is heard once. A retry brings a new battle with its own list.
    for (const e of battle.fresh.splice(0)) if (!e.incoming) impact(e.x, e.z, e.kind)
    for (const shot of shots) shot.body.visible = false
    for (const s of battle.shells) {
      if (s.kind === 'grenade') {
        // A dark tumbling stick on a high lob, then lying where it rolled until the fuse ends.
        const f = Math.min(1, (battle.time - s.fired) / s.flight!)
        if (f < 0) continue
        const d = Math.hypot(s.x - s.fromX, s.z - s.fromZ)
        const y0 = ground(s.fromX, s.fromZ) + 1.7, y1 = Math.max(0, ground(s.x, s.z)) + 0.08
        smoke.add(s.fromX + (s.x - s.fromX) * f, y0 + (y1 - y0) * f + d * f * (1 - f), s.fromZ + (s.z - s.fromZ) * f,
          0.16, 0.16, 4, 0.04, 1)
        continue
      }
      const span = s.land - s.fired
      const shot = shots[s.tank]
      if (shot) {
        const { body, start, trail } = shot
        if (shot.last !== s) {
          shot.last = s
          start.copy(models[s.tank].muzzle)
        }
        const f = T.MathUtils.clamp((battle.time - s.fired) / span, 0, 1)
        const target = s.target?.hp ? s.target : s
        const end = Math.max(0, ground(target.x, target.z)) + (target === s ? 0 : 2.15)
        direction.set(target.x, end, target.z).sub(start)
        const distance = direction.length(), rise = distance * .012
        body.visible = true
        body.position.copy(start).addScaledVector(direction, f)
        body.position.y += 4 * rise * f * (1 - f)
        direction.y += 4 * rise * (1 - 2 * f)
        body.quaternion.setFromUnitVectors(up, direction.normalize())
        eye.subVectors(camera.position, body.position).applyQuaternion(body.quaternion.clone().invert())
        trail.rotation.y = Math.atan2(eye.x, eye.z)
        trail.scale.y = Math.min(distance * f, distance / span * .014, 4.2)
        continue
      }
      for (let k = 0; k < 3; k++) {
        const f = (battle.time - s.fired - k * 0.03) / span
        if (f < 0 || f > 1) continue
        const distant = s.fromZ < -300
        // Distant batteries drop from high; casemate rounds fly a shallow arc.
        if (distant && f < 0.55) continue
        const y0 = distant ? 160 : ground(s.fromX, s.fromZ) + 3, y1 = Math.max(0, ground(s.x, s.z))
        const apex = distant ? 0 : Math.hypot(s.x - s.fromX, s.z - s.fromZ) * 0.06
        // A hot glow particle, as the clods' sparks use.
        blast.add(
          s.fromX + (s.x - s.fromX) * f, y0 + (y1 - y0) * f + 4 * apex * f * (1 - f), s.fromZ + (s.z - s.fromZ) * f,
          0.9 - k * 0.2, 0.9 - k * 0.2, 1, 2.4 - k * 0.6, 1 - k * 0.3,
        )
      }
    }
    for (const e of battle.events) {
      const age = battle.time - e.time
      if (e.kind === 'rifle') {
        // A rifle's flash at the muzzle, and a machine gun's tracer racing to the mark at 750 m/s.
        const r = e as typeof e & { yaw: number, tracer: boolean, tx: number, ty?: number, tz: number }
        const y = e.y ?? ground(e.x, e.z) + 1.4
        if (age < 0.06) blast.add(e.x, y, e.z, 0.5, 0.4, 5, 1.35, 1 - age / 0.06)
        const d = Math.hypot(r.tx - e.x, r.tz - e.z), f = (age * 750) / Math.max(1, d)
        if (r.tracer && f < 1) {
          const ty = r.ty ?? ground(r.tx, r.tz) + 1.1
          for (let k = 0; k < 3; k++) {
            const g = Math.max(0, f - k * 0.02)
            blast.add(e.x + (r.tx - e.x) * g, y + (ty - y) * g, e.z + (r.tz - e.z) * g, 0.22 - k * 0.05, 0.22 - k * 0.05, 1, 2.4, 1 - k * 0.3)
          }
        }
      } else if (e.kind === 'dust') {
        // Shots that the battle reports carry no height or surface: read them from the terrain.
        const y = e.y ?? ground(e.x, e.z) + 0.05
        const surface = (e as { surface?: string }).surface ?? (ground(e.x, e.z) < 0 ? 'water' : 'earth')
        if (surface === 'water') {
          // A thin white column of spray that falls back.
          if (age < .7) for (let j = 0; j < 3; j++)
            smoke.add(e.x + .12 * Math.sin(j * 2.1), y + age * (1.6 - age) * (1.4 + j * .4), e.z + .12 * Math.cos(j * 2.1),
              .14 + age * .5, .3 + age * 1.1, (age * 20 + j * 7) % 64, 1.96, .8 * (1 - age / .7))
        } else if (surface === 'metal') {
          // Sparks off steel, then a faint grey puff.
          if (age < .12) blast.add(e.x, y, e.z, .35, .35, 1, 2, 1 - age / .12)
          if (age < .35) smoke.add(e.x, y + age * .5, e.z, .12 + age * .8, .14 + age * .8, 4 + age * 34, .6, .45 - age * 1.2)
        } else if (surface === 'flesh') {
          if (age < .3) smoke.add(e.x, y + age * .3, e.z, .16 + age * .6, .18 + age * .6, 4 + age * 34, -.34, .55 - age * 1.8)
        } else if (age < .4) smoke.add(e.x, y + age*.7, e.z, .2+age, .24+age, 4+age*34, surface === 'stone' ? .7 : .86, .7-age*1.75)
      } else if (e.kind === 'tank' || e.kind === 'bunker') {
        // A tank's flash sits on its barrel tip; casemates fire from the embrasure.
        const gun = e.kind === 'tank' ? models[(e as { index?: number }).index ?? -1]?.muzzle : undefined
        const x = gun ? gun.x : e.x, z = gun ? gun.z : e.z
        const y = gun ? gun.y : ground(e.x, e.z) + (e.x === 0 ? 1.4 : 3)
        const yaw = (e as { yaw?: number }).yaw ?? 0, fx = gun ? Math.sin(yaw) : 0, fz = gun ? Math.cos(yaw) : 0
        // A jet of hot gas along the bore and a short ring out of the muzzle; an embrasure flashes all round.
        if (gun) {
          flare(x + fx * 0.3, y, z + fz * 0.3, age, 0.18, 40, 0.5, 3.4, fx, 0.04, fz, 0.2, 0.2, 1, 4)
          flare(x + fx * 0.3, y, z + fz * 0.3, age, 0.12, 16, 0.35, 1.2, 0, 0, 0, 1, 0, 2, 2)
        } else flare(x, y, z, age, 0.24, 30, 1.1, 2.6, 0, 0, 0, 1, 0.4, 3)
        // Muzzle smoke is thrown forward along the bore, then drifts.
        smoke.add(x + fx * (1 + 3 * Math.sqrt(age)) + age, y + age, z + fz * (1 + 3 * Math.sqrt(age)), 2 + age, 1.6 + age, age * 17, 0.94, 0.64 - age * 0.4)
      } else {
        if (e.kind === 'vehicle') {
          // Metal contact stays above the wash even when the crossing lies in the surf.
          const y = ground(e.x, e.z) + 2.15
          flare(e.x, y, e.z, age, 0.22, 22, 0.7, 3, 0, 0.3, 0, 1, 0, 4)
          for (let j = 0; j < 5; j++) {
            const size = 0.84 + age * 1.17
            smoke.add(e.x + age + 0.53 * Math.sin(j * 8), y + age * (1.1 + j * 0.24),
              e.z + 0.63 * Math.cos(j * 8), size, size * 1.25, age * 17 + j * 9,
              0.04, 0.69 * Math.max(0, 1 - age / 2.1) ** 2, j)
          }
        } else burst(e.x, e.z, age, e.kind === 'explosion')
      }
    }
    for (const layer of layers) layer.upload()
  }
}
