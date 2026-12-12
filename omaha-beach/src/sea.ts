import { blocks, craft } from './run.js'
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

export function channel(
  scene: T.Scene,
  ripples: T.Texture,
  sky: T.Texture,
  ground: (x: number, z: number) => number,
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
  // Keep the shore grid fine enough for breaking waves, stretching only offshore.
  const geo = new T.PlaneGeometry(2, 2, 416, 228).rotateX(-Math.PI / 2)
  const p = geo.attributes.position
  for (let i = 0; i < p.count; i++) {
    const u = p.getX(i),
      v = (p.getZ(i) + 1) * 0.5
    const x = 54 * u + 882 * u ** 7,
      z = -8 + 58 * v + 861 * v ** 7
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
  const storm = clouds.mul(vec3(1.38, 1.47, 1.62))
  dome.colorNode = mix(color(0x939da9), storm, raySky.y.smoothstep(0.012, 0.18))
  const skyMesh = new T.Mesh(new T.SphereGeometry(1250, 40, 24), dome)
  skyMesh.renderOrder = -10
  scene.add(skyMesh)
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
  water.positionNode = vec3(x, mix(swash, h, z.smoothstep(2, 10)), z)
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
  const bubbles = grain.x.add(small.x).add(chop.y.mul(0.65)).add(wash.y.mul(0.53)).smoothstep(-0.063, 0.112)
  // Break the wave where it meets each nearby hull.
  let contact = crest
  for (const [x, z, yaw] of craft.slice(0, 3)) {
    const offset = pt.sub(vec2(x, z))
    const across = offset.dot(vec2(Math.cos(yaw), -Math.sin(yaw))).abs()
    const along = offset.dot(vec2(Math.sin(yaw), Math.cos(yaw))).abs()
    const edge = across.sub(1.62).max(along.sub(5.9)).add(chop.x.mul(0.64)).add(wash.y.mul(0.57))
    contact = contact.add(edge.abs().smoothstep(0.04, 0.64).oneMinus().mul(0.93))
  }
  for (const [bx, bz] of blocks) {
    if (bz < 0 || Math.abs(bx) > 16) continue
    const edge = pt.sub(vec2(bx, bz)).length().add(chop.x.mul(0.66)).add(wash.y.mul(0.5))
    contact = contact.add(edge.smoothstep(0.5, 1.53).oneMinus().mul(1.35))
  }
  for (const wake of wakes) {
    const trail = pt.sub(wake).sub(vec2(0, 0.38))
    const dist = trail.mul(vec2(1, 0.62)).length().add(grain.x.mul(0.44)).add(chop.y.mul(0.66))
    contact = contact.add(dist.smoothstep(0.27, 0.99).oneMinus().mul(1.38))
  }
  const foam = contact.add(rim.mul(0.74)).add(froth.mul(0.44)).mul(bubbles.mul(1.09).add(0.05)).clamp(0, 0.89)
  const body = mix(color(0x29424a), color(0x486563), shore)
  const ray = reflect(eye.normalize().negate(), n)
  const reflection = texture(sky, equirectUV(vec3(ray.x, ray.y.abs(), ray.z))).rgb.mul(0.89)
  const surface = mix(body, mix(color(0x8e9eac), reflection, near.mul(0.76)), fresnel)
  const shallows = mix(color(0x524a40), surface, shoal.mul(0.68).add(0.32))
  water.colorNode = mix(shallows, color(0xf0f5f5), foam)
  const mesh = new T.Mesh(geo, water)
  scene.add(mesh)
  return {
    mesh,
    setDistance(inland: number) {
      if (inland > 80) mesh.geometry = far
      else if (inland < 68) mesh.geometry = geo
    },
    setTime(t: number, troops: { x: number; z: number }[]) {
      sea.setTime(t)
      wakes.forEach((wake, i) => wake.value.set(troops[i].x, troops[i].z))
    },
    heightAt(x: number, z: number, t: number) {
      const h = sea.heightAt(x, z, t)
      if (z >= 10) return h
      const reach =
        2.24 +
        1.45 * Math.sin(0.26 * x + 1.32 * t) +
        0.42 * Math.sin(1.22 * x - 0.93 * t) +
        0.18 * Math.sin(3.24 * x + 0.76 * t)
      return T.MathUtils.lerp(ground(x, z) + (z + reach) * 0.033, h, T.MathUtils.smoothstep(z, 2, 10))
    },
  }
}
