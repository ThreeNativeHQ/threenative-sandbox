import { beachExits } from './inland-layout.js'
import { overcast } from './sea.js'
import { farmland } from './inland.js'
import { RepeatWrapping, SRGBColorSpace, TextureLoader, type Texture, type DataTexture } from 'three'
import { MeshStandardNodeMaterial } from 'three/webgpu'
import {
  cameraPosition,
  bumpMap,
  color,
  float,
  mix,
  normalMap,
  normalWorldGeometry,
  positionWorld,
  reflect,
  texture,
  vec2,
  vec3,
} from 'three/tsl'

export async function terrainMaterial(
  sand: Texture,
  grass: Texture,
  stone: Texture,
  shingle: Texture,
  sky: Texture,
  parcels: DataTexture,
) {
  const loader = new TextureLoader()
  const [beachN, grassN, rockN, shingleN, beach, tracks, road, roadN] = await Promise.all([
    ...['coast_sand_01', 'aerial_grass_rock', 'coast_sand_rocks_02', 'dry_river_pebbles'].map((id) =>
      loader.loadAsync('/' + id + '_nor_gl_1k.jpg'),
    ),
    import.meta.env.HAS_SAND ? loader.loadAsync('/coast_sand_01.jpg') : sand,
    loader.loadAsync('/tide-tracks.png'),
    loader.loadAsync('/village/gravel_road.jpg'),
    loader.loadAsync('/village/gravel_road_nor_gl.jpg'),
  ])
  for (const map of [beachN, grassN, rockN, shingleN, beach, tracks, road, roadN]) {
    map.wrapS = map.wrapT = RepeatWrapping
    map.anisotropy = 4
  }
  road.colorSpace = beach.colorSpace = SRGBColorSpace
  const p = vec2(positionWorld.x, positionWorld.z.negate())
  const coarse = p.mul(0.24),
    rock = p.mul(0.16),
    turf = p.mul(0.09)
  // The scan’s scattered bright gravel breaks up the tide marks without another noise sampler.
  const grit = texture(beach, coarse).rgb
  const pockets = texture(grass, p.mul(0.034)).b.smoothstep(0.004, 0.097)
  const band = p.y.add(pockets.mul(4)).add(grit.r.mul(5))
  const gravel = band.smoothstep(57, 66)
  const bluff = band.smoothstep(66, 74)
  const lowland = positionWorld.y.smoothstep(2, 4).oneMinus()
  const wet = band.smoothstep(9, 24).oneMinus().mul(lowland)
  const dune = mix(texture(sand, p.mul(0.121)).rgb, grit, pockets.mul(0.52).add(0.34))
  const beachColor = dune.mul(color(0xb6bdca)).mul(pockets.mul(0.36).add(0.81))
  const bank = vec2(p.x.mul(0.57).sub(p.y.mul(0.31)), p.y.mul(0.57).add(p.x.mul(0.31)))
  const cover = gravel.max(band.smoothstep(4,13).mul(.66)).mul(pockets.mul(0.48).add(grit.r.mul(2.3)).smoothstep(0.14, 0.79))
  const pebbles = texture(shingle, bank).rgb.mul(color(0xb6bcca))
  const outcrop = texture(stone, rock).rgb.mul(color(0xc7bcae))
  const hill = mix(texture(grass, turf).rgb.mul(color(0xa8ba92)), outcrop, pockets.mul(0.57).add(0.06))
  // Packed tile in metres. RG holds tread and footprint relief, B compaction, A pooled water.
  const marks = texture(tracks, p.add(vec2(23, -41.5)).div(24))
  const drift = texture(tracks, vec2(p.x.mul(0.61).sub(p.y.mul(0.27)), p.y.mul(1.31)).div(19))
  const grain = texture(beach, p.mul(0.81)).rgb
  const sandTone = beachColor.mul(grain.mul(4.08).add(0.4)).mul(color(0xaacdfb))
  // Split at the existing grid seam to stay within 16 WebGPU samplers.
  const slopeMix = bluff.max(p.y.smoothstep(62, 66)).max(positionWorld.y.smoothstep(3, 6))
  const shore = mix(mix(sandTone, pebbles, cover), hill, slopeMix)
  function surfaceMaterial(inland: boolean) {
    const mat = new MeshStandardNodeMaterial({ vertexColors: true })
    const { tint, lane, wheel } = inland ? farmland(hill, road, parcels)
      : { tint: shore, lane: float(0), wheel: float(0) }
    // Keep the shingle track on the same centreline as the graded terrain.
    const across = beachExits.map(([x, z, slope]) => p.x.sub(p.y.add(z).mul(slope).add(x)).abs())
      .reduce((a, b) => a.min(b))
    const exit = across.add(pockets.mul(1.2)).smoothstep(3.4, 5.5).oneMinus()
      .mul(p.y.smoothstep(48, 61)).mul(p.y.smoothstep(95, 102).oneMinus())
    const worn = mix(tint, sandTone.mul(1.18), exit)
    const flat = band.smoothstep(59, 66).oneMinus().mul(lowland).max(lane)
    const track = wheel.add(grain.r.sub(0.18).mul(1.05)).smoothstep(0.17, 0.81).mul(lane)
    const impressions = inland ? lane.mul(p.y.smoothstep(104, 109)) : flat
    const rut = marks.b.mul(impressions).max(track.mul(0.82))
    const water = marks.a.max(drift.a.mul(0.89)).sub(0.5).mul(2)
      .add(grit.r.sub(0.22).mul(1.7)).add(pockets.mul(0.12)).add(rut.mul(0.37)).add(lane.mul(0.11))
      .add(track.mul(0.21)).sub(grain.r.sub(0.17).mul(lane).mul(1.35))
    const damp = water.smoothstep(0.12, 0.62).mul(flat)
    // A graded lane can stay damp, but standing water drains off the incline.
    const retention = normalWorldGeometry.y.smoothstep(0.981, 0.999)
    // Sand stays saturated up to the high-water mark between successive waves.
    const film = inland ? float(0) : p.y.add(pockets.mul(1.8)).add(grit.r.mul(3.2))
      .smoothstep(4.1, 9.3).oneMinus().mul(cover.mul(-0.67).add(1))
      .mul(grain.r.smoothstep(0.09, 0.32).mul(-0.35).add(0.96))
    const pool = water.smoothstep(0.48, 0.94).mul(flat).mul(wet.max(lane).mul(0.36).add(0.64))
      .max(film).mul(retention)
    // Leave a broken gravel ridge on each side of the compressed mud.
    const edge = wheel.add(grain.r.sub(0.18).mul(0.48))
    const lip = edge.smoothstep(0.025, 0.2).mul(edge.smoothstep(0.2, 0.46).oneMinus()).mul(lane)
    const surface = worn.mul(rut.mul(-0.64).add(1)).mul(damp.mul(-0.39).add(1))
      .mul(lip.mul(grain.r.sub(0.19).mul(6).clamp(-0.59, 0.52)).add(1))
    // Draw actual five-metre contours only from the overview camera.
    const aerial = cameraPosition.y.greaterThan(100)
    const elevation = positionWorld.y.div(5)
    const interval = elevation.fract().sub(0.5).abs().negate().add(0.5)
    const width = elevation.fwidth().clamp(0.002, 0.22)
    const line = interval.div(width).smoothstep(0.17, 1.15).oneMinus()
      .mul(elevation.fwidth().smoothstep(0.005, 0.03))
      .mul(p.y.smoothstep(231, 270).oneMinus()).mul(p.x.abs().smoothstep(180, 220).oneMinus())
    const paper = mix(color(0xe9cf99), color(0xb4b679), elevation.smoothstep(1, 4))
    const chart = mix(worn.mul(1.75), paper, p.y.smoothstep(75, 138).mul(-0.12).add(0.19))
      .mul(line.mul(-0.35).add(1))
    // The parcel map already marks trampled ground, including both trench runs.
    mat.colorNode = aerial.select(chart, surface)
    const ray = positionWorld.sub(cameraPosition).normalize()
    const reflected = reflect(ray, vec3(grit.r.sub(0.22).mul(0.36), 1, grit.g.sub(0.17).mul(0.4)).normalize())
    const skyLight = overcast(sky, vec3(reflected.x, reflected.y.abs(), reflected.z), 3)
    const reflectedLight = skyLight.mul(pool).mul(ray.y.abs().oneMinus().pow(3).mul(0.49).add(0.038))
    mat.emissiveNode = reflectedLight
    const hillNormal = mix(texture(grassN, turf).rgb, texture(rockN, rock).rgb, pockets)
    const stones = texture(shingleN, bank).rgb
    // Rotate tangent-space relief back into the beach grid.
    const slope = stones.xy.sub(0.5)
    const bankNormal = vec3(slope.x.mul(0.8785).add(slope.y.mul(0.4778)).add(0.5),
      slope.y.mul(0.8785).sub(slope.x.mul(0.4778)).add(0.5), stones.z)
    const detail = inland ? mix(hillNormal, texture(roadN, p.mul(0.34)).rgb, lane)
      : mix(mix(texture(beachN, coarse).rgb, bankNormal, cover), hillNormal, slopeMix)
    const relief = detail.add(vec3(marks.rg.sub(0.502).mul(impressions).mul(1.27), 0))
    const base = normalMap(relief, vec2(wet.mul(-0.48).add(1.72).mul(pool.mul(-0.9).add(1))))
    mat.normalNode = inland ? bumpMap(wheel.smoothstep(0.025, 0.24).mul(0.60).sub(wheel.mul(1.6)), pool.oneMinus().mul(3.8), base) : base
    mat.roughnessNode = mix(wet.max(lane.mul(retention.mul(0.42).add(0.22))).mul(-0.32).add(0.71).sub(damp.mul(0.23)), grit.r.mul(0.28).add(0.17), pool)
    return mat
  }
  return { shoreMaterial: surfaceMaterial(false), groundMaterial: surfaceMaterial(true) }
}
