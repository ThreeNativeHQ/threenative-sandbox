import { craft, wrecks } from './run.js'
import * as T from 'three'
import { MeshBasicNodeMaterial } from 'three/webgpu'
import {
  uniform,
  float,
  positionGeometry,
  positionWorld,
  texture,
  vec3,
  mix,
  color,
  cameraPosition,
  vec2,
  equirectUV,
  reflect,
} from 'three/tsl'
import { WaveField } from '@threenative/core'

// Store signed hull distance and obstacle radius once. Animation only distorts the foam edge.
const surfWidth = 416, surfDepth = 48, shoreZ = -6
export function surfDistances(waterline: [number, number][]) {
  const scale = 8, width = surfWidth * scale, height = surfDepth * scale
  const data = new Uint8Array(width * height * 2).fill(255)
  function stamp(x: number, z: number, yaw: number, hull: boolean, halfWidth = 1.62, halfLength = 5.9) {
    const cx = (x + surfWidth / 2) * scale, cz = (z - shoreZ) * scale
    const cos = Math.cos(yaw), sin = Math.sin(yaw), radius = (hull ? 9 : 3) * scale
    for (let j = Math.max(0, Math.floor(cz - radius)); j < height && j <= cz + radius; j++)
      for (let i = Math.max(0, Math.floor(cx - radius)); i < width && i <= cx + radius; i++) {
        const dx = (i + 0.5 - cx) / scale, dz = (j + 0.5 - cz) / scale
        const d = hull
          ? Math.max(Math.abs(dx * cos - dz * sin) - halfWidth, Math.abs(dx * sin + dz * cos) - halfLength) + 2
          : Math.hypot(dx, dz)
        const k = 2 * (j * width + i) + (hull ? 0 : 1)
        data[k] = Math.min(data[k], Math.round(d * (hull ? 255 / 4 : 255 / 3)))
      }
  }
  for (const [x, z, yaw] of craft) stamp(x, z, yaw, true)
  // The offshore wreck uses its x coordinate for the same seeded yaw as Battle.
  const [wx, wz] = wrecks[3]
  stamp(wx, wz, wx, true, 1.34, 2.85)
  for (const [x, z] of waterline) stamp(x, z, 0, false)
  const map = new T.DataTexture(data, width, height, T.RGFormat)
  map.magFilter = map.minFilter = T.LinearFilter
  map.needsUpdate = true
  return map
}

// Bake the fixed offshore fleet once. The water shader carries the foam across wave crests.
const fleetWidth = 640, fleetDepth = 288
export function shipWakes() {
  const scale = 2, width = fleetWidth * scale, height = fleetDepth * scale
  const data = new Uint8Array(width * height)
  const map = new T.DataTexture(data, width, height, T.RedFormat)
  map.magFilter = map.minFilter = T.LinearFilter
  map.needsUpdate = true
  function stamp(hull: T.Object3D, halfLength: number, beam: number, trail: number) {
    const { x, z } = hull.position
    const c = Math.cos(hull.rotation.y), s = Math.sin(hull.rotation.y)
    const cx = (x + fleetWidth / 2) * scale, cz = z * scale
    const radius = (halfLength + trail + beam) * scale
    for (let j = Math.max(0, Math.floor(cz-radius)); j < height && j <= cz+radius; j++)
      for (let i = Math.max(0, Math.floor(cx-radius)); i < width && i <= cx+radius; i++) {
        const dx = (i + .5 - cx) / scale, dz = (j + .5 - cz) / scale
        const v = dx*s + dz*c, behind = Math.max(0, v-halfLength)
        const fade = T.MathUtils.smoothstep(v/halfLength, -1, -.52) *
          (1 - T.MathUtils.smoothstep(v, halfLength*.65, halfLength+trail))
        if (!fade) continue
        const offset = Math.abs(dx*c - dz*s) - beam*.5 - behind*.32
        const edge = 1 - T.MathUtils.smoothstep(Math.abs(offset), 0, beam*.47 + behind*.13)
        const k = j*width+i
        data[k] = Math.max(data[k], Math.round(255 * fade * edge))
      }
  }
  return { map, stamp }
}

export function channel(
  scene: T.Scene,
  ripples: T.Texture,
  sky: T.Texture,
  ground: (x: number, z: number) => number,
  waterline: [number, number][] = [],
) {
  const sea = new WaveField({
    domainWarp: [
      { direction: [0.94, 0.3], wavelength: 27, displacement: [0.32, 1.17], speed: 0.48 },
      { direction: [-0.58, 0.7], wavelength: 11, displacement: [0.21, 0.41], speed: 0.68 },
    ],
    waves: [
      { direction: [0.17, -1], wavelength: 9.7, amplitude: 0.147, speed: 1.71 },
      { direction: [-0.28, -1], wavelength: 6.25, amplitude: 0.102, speed: 1.92, phase: 0.47 },
      { direction: [0.49, -1], wavelength: 4.5, amplitude: 0.045, speed: 2.27 },
      { direction: [0.87, -0.28], wavelength: 2.83, amplitude: 0.034, speed: 2.64, detail: true },
      { direction: [-0.53, -0.78], wavelength: 1.43, amplitude: 0.019, speed: 3.3, detail: true },
    ],
  })
  // Keep two-thirds of a metre between samples out to ±192 m. Stretch beyond the playable coast.
  const halfWidth = 640 / 3
  const geo = new T.PlaneGeometry(2, 2, 640, 138).rotateX(-Math.PI / 2)
  const p = geo.attributes.position
  for (let i = 0; i < p.count; i++) {
    const u = p.getX(i),
      v = (Math.floor(i / (geo.parameters.widthSegments + 1)) - 10) / 128
    const edge = Math.max(0, Math.abs(u) - 0.9) * 10
    const x = halfWidth * u + Math.sign(u) * (936 - halfWidth) * edge ** 3,
      // Ten coarse rows fill the inlet beyond the western headland.
      z = shoreZ + (v < 0 ? v * 1024 : 54 * v + 863 * v ** 11)
    p.setXYZ(i, x, ground(x, z), z)
  }
  // From the bluff, sample every second vertex of the same wave field.
  const far = new T.PlaneGeometry(2, 2, geo.parameters.widthSegments / 2, geo.parameters.heightSegments / 2)
  const stride = far.parameters.widthSegments + 1
  for (let i = 0; i < far.attributes.position.count; i++) {
    const source = 2 * (Math.floor(i / stride) * (geo.parameters.widthSegments + 1) + i % stride)
    far.attributes.position.setXYZ(i, p.getX(source), p.getY(source), p.getZ(source))
  }
  // Fade the horizon into the same haze as the distant ships.
  const dome = new MeshBasicNodeMaterial({ side: T.BackSide, depthWrite: false, fog: false })
  const raySky = positionWorld.sub(cameraPosition).normalize()
  // The longitude wrap jumps a full texture at due west. Implicit mip selection draws a bright seam.
  const clouds = texture(
    sky,
    equirectUV(vec3(raySky.x, raySky.y.mul(1.38).add(0.065), raySky.z).normalize()),
  ).level(float(0)).rgb
  const storm = clouds.mul(vec3(.46, .52, .61))
  const horizon = mix(color(0x676973),color(0x99877d),raySky.y.smoothstep(.015,.09))
  dome.colorNode = mix(horizon, storm, raySky.y.smoothstep(0.012, 0.18))
  const skyMesh = new T.Mesh(new T.SphereGeometry(1250, 40, 24), dome)
  // Depth-test the sky after the opaque landscape.
  skyMesh.renderOrder = 10
  scene.add(skyMesh)
  const crossing = uniform(new T.Vector2())
  const wakes = Array.from({ length: 4 }, () => uniform(new T.Vector2()))
  const water = new MeshBasicNodeMaterial()
  const h = sea.heightNode({ point: positionGeometry.xz })
  // A single swash front on the slope prevents detached wave peaks inland.
  const { x, y: bed, z } = positionGeometry
  const reach = x
    .mul(0.26)
    .add(sea.time.mul(1.32))
    .sin()
    .mul(1.45)
    .add(x.mul(1.22).sub(sea.time.mul(0.93)).sin().mul(0.42))
    .add(x.mul(3.24).add(sea.time.mul(0.76)).sin().mul(0.18))
    .add(2.24)
  const swash = bed.add(z.add(reach).mul(0.033))
  water.positionNode = vec3(x, mix(swash, h, z.smoothstep(2, 10).max(x.abs().smoothstep(192, 195))), z)
  const pt = positionWorld.xz
  const eye = cameraPosition.sub(positionWorld)
  const near = eye.length().smoothstep(28, 163).oneMinus()
  const drift = vec2(sea.time.mul(0.007), sea.time.mul(0.032))
  const small = texture(ripples, pt.mul(0.46).add(drift)).xy.sub(0.5)
  const chop = texture(ripples, pt.mul(0.113).sub(drift.mul(0.51))).xy.sub(0.5)
  const wash = texture(ripples, pt.mul(0.023).add(drift.mul(0.17))).xy.sub(0.5)
  const slope = small.mul(0.36).add(chop.mul(0.6)).mul(near.mul(0.75).add(0.25))
  const depth = positionWorld.y.sub(positionGeometry.y)
  const shoal = depth.smoothstep(0.01, 0.28)
  const swell = sea.normalNode({ point: pt, fade: near })
  // At the bluff, filter the regular wave train into broader patches of reflected cloud.
  const offshore = vec3(wash.x.mul(0.21), 1, wash.y.mul(0.21).add(0.035))
  const n = mix(vec3(0, 1, 0.035), mix(offshore, swell, near), shoal)
    .add(vec3(slope.x, 0, slope.y))
    .normalize()
  const fresnel = eye.normalize().dot(n).abs().oneMinus().pow(3)
  const shore = pt.y.smoothstep(6, 40).oneMinus()
  const breaker = positionWorld.y.add(small.x.mul(0.23)).add(chop.y.mul(0.27)).add(wash.x.mul(0.25))
  const crest = breaker.smoothstep(0.12, 0.298).mul(shore.mul(0.91).add(0.14)).mul(shoal)
  const grain = texture(ripples, pt.mul(1.26).add(drift)).xy.sub(0.5)
  const lace = depth.add(small.y.mul(0.12)).add(chop.x.mul(0.2)).add(grain.y.mul(0.07))
  const rim = lace.sub(0.021).abs().smoothstep(0.003, 0.025).oneMinus()
  const froth = lace.smoothstep(0.014, 0.115).oneMinus()
  const bubbles = grain.x.add(small.x).add(chop.y.mul(0.65)).add(wash.y.mul(0.53)).smoothstep(-0.09, 0.154)
  const uv = pt.sub(vec2(-surfWidth / 2, shoreZ)).div(vec2(surfWidth, surfDepth))
  const distances = texture(surfDistances(waterline), uv).rg
  const hull = distances.x.mul(4).sub(2).add(chop.x.mul(0.64)).add(wash.y.mul(0.57))
  const obstacle = distances.y.mul(3).add(chop.x.mul(0.46)).add(wash.y.mul(0.31))
  // The moving tracks interrupt both the sky reflection and the shore wash.
  const local = pt.sub(crossing)
  const tracks = local.x.sub(0.48).abs().sub(2.19).max(local.y.abs().sub(1.34))
    .add(chop.x.mul(0.43)).add(grain.y.mul(0.23))
  const edgeDistance = hull.min(tracks)
  const shade = edgeDistance.smoothstep(-0.21, 1.04).mul(0.7).add(0.3)
  let contact = crest.add(edgeDistance.abs().smoothstep(0.04, 0.64).oneMinus().mul(0.93))
    .add(obstacle.smoothstep(0.16, 0.67).oneMinus().mul(1.24))
  for (const wake of wakes) {
    // Two diverging ripples leave a darker channel directly behind the runner.
    const trail = pt.sub(wake)
    const along = trail.y.clamp(0, 2)
    const spread = along.mul(0.32).add(0.19)
    const edge = trail.x.add(chop.y.mul(0.37)).abs().sub(spread).abs().add(grain.y.mul(0.36))
    const fade = trail.y.smoothstep(-0.5, 0.08).mul(along.smoothstep(0.24, 2).oneMinus())
    contact = contact.add(edge.smoothstep(0.01, 0.37).oneMinus().mul(fade).mul(1.55))
  }
  const fleet = shipWakes()
  const fleetUV = pt.add(chop.mul(1.2)).add(vec2(fleetWidth/2, 0)).div(vec2(fleetWidth, fleetDepth))
  const spray = texture(fleet.map, fleetUV).r.mul(bubbles.mul(.51).add(.31))
  const foam = contact.add(rim.mul(0.74)).add(froth.mul(0.44)).mul(bubbles.mul(0.97).add(0.07)).add(spray).clamp(0, 0.89)
  const body = mix(color(0x293940), color(0x3d4b4e), shore)
  const ray = reflect(eye.normalize().negate(), n)
  const reflection = texture(sky, equirectUV(vec3(ray.x, ray.y.abs(), ray.z))).rgb.mul(0.39)
  const surface = mix(body, mix(color(0x656675), reflection, near.mul(0.76)), fresnel)
  const shallows = mix(color(0x524a40), surface, shoal.mul(0.68).add(0.32))
  water.colorNode = mix(shallows.mul(shade), color(0xabaeb5).mul(grain.y.mul(0.72).add(0.92)), foam)
  const mesh = new T.Mesh(geo, water)
  scene.add(mesh)
  // Compare skinned cloth to the same wave phase as the surface. Keep the foam on the wet edge.
  const clothUV = pt.add(positionWorld.y.mul(vec2(0.42, 1.3)))
  const fleck = texture(ripples, clothUV.mul(3.7).add(drift.mul(4))).x
  const gap = positionWorld.y.sub(sea.heightNode({ point: pt })).sub(grain.x.mul(0.048))
  const lip = gap.smoothstep(-0.008, 0.044).oneMinus().mul(pt.y.smoothstep(5, 10))
    .mul(fleck.smoothstep(0.26, 0.64)).mul(vec3(0.58, 0.68, 0.72))
  return {
    lip,
    wake: fleet.stamp,
    mesh,
    setDistance(inland: number) {
      if (inland > 80) mesh.geometry = far
      else if (inland < 68) mesh.geometry = geo
    },
    setTime(t: number, troops: { x: number; z: number }[], lead: { x: number; z: number }) {
      sea.setTime(t)
      crossing.value.set(lead.x, lead.z)
      wakes.forEach((wake, i) => wake.value.set(troops[i].x, troops[i].z))
    },
    heightAt(x: number, z: number, t: number) {
      const h = sea.heightAt(x, z, t)
      if (z >= 10 || Math.abs(x) >= 195) return h
      const reach =
        2.24 +
        1.45 * Math.sin(0.26 * x + 1.32 * t) +
        0.42 * Math.sin(1.22 * x - 0.93 * t) +
        0.18 * Math.sin(3.24 * x + 0.76 * t)
      return T.MathUtils.lerp(ground(x, z) + (z + reach) * 0.033, h, Math.max(T.MathUtils.smoothstep(z, 2, 10), T.MathUtils.smoothstep(Math.abs(x), 192, 195)))
    },
  }
}
