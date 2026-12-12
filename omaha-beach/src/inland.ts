import { benches, villageSolids } from './village-sites.js'
import { registerPlant } from './cover.js'
import { plantVillage } from './fern.js'
import { dressVillage } from './village-props.js'
import * as T from 'three'
import { MeshBasicNodeMaterial, MeshLambertNodeMaterial, MeshStandardNodeMaterial, type Node } from 'three/webgpu'
import {
  cameraPosition,
  cameraViewMatrix,
  equirectUV,
  reflect,
  uv,
  mix,
  normalMap,
  normalWorldGeometry,
  positionWorld,
  texture,
  uniform,
  vec2,
  vec3,
} from 'three/tsl'
import type { ICtx } from '@threenative/core'
import { WorldCells } from '@threenative/core/world'
import { loadInlandAssets } from './stream.js'
import { yardOrigin, trenchYard, westPost, rooms, ledgerRoom, ledger, familyNotes, houses, church, churchyard, graves, market, aidPost, lookout, roads, villages, trenchDepth, isLane } from './inland-layout.js'

// Two reversible bends keep the hedgerows on the same field edges as the baked soil.
const bendEast = (v: number) => Math.sin(v * 0.031) * 7
const bendSouth = (u: number) => Math.sin(u * 0.038) * 4.4

// Join adjoining strips into larger farms. Soil and planted rows share the same survey.
const plot = (column: number, row: number) => (row + 14) * 20 + column + 10
const farms = Uint16Array.from({ length: 320 }, (_, i) => i)
for (let row = -13; row < 0; row++) {
  for (let column = -9; column <= 7; column++) {
    const i = plot(column, row)
    if (farms[i] !== i) continue
    const choice = Math.sin(i * 74.3)
    if (choice > 0.25) farms[i + 20] = i
    else if (choice < -0.18 && farms[i + 1] === i + 1) farms[i + 1] = i
  }
}

// Bake parcel boundaries and worn lanes into the ground itself so no decal floats on a slope.
export function farmMap() {
  const width = 2048,
    height = 1024,
    size = 0.3125
  const data = new Uint8Array(width * height * 4)
  const crops = [
    [100, 140, 86],
    [245, 197, 110],
    [91, 122, 83],
    [199, 199, 93],
    [113, 99, 74],
    [230, 216, 127],
  ]
  for (let j = 0; j < height; j++)
    for (let i = 0; i < width; i++) {
      const x = i * size - 320,
        z = -89 - j * size,
        offset = (j * width + i) * 4
      if (z > -104 && z < -100) data[offset + 3] = 166 * T.MathUtils.smoothstep(trenchDepth(x, z), 0.1, 1.05)
      const v = z - 0.1 * x,
        a = (x + 0.16 * z - bendEast(v)) / 51,
        b = (v - bendSouth(a * 51)) / 37
      const iPlot = plot(Math.floor(a), Math.floor(b))
      const k = farms[iPlot]
      const da = a - Math.round(a), db = b - Math.round(b)
      const margin = Math.min(
        farms[iPlot + (da < 0 ? 1 : -1)] === k ? Infinity : 51 * Math.abs(da),
        farms[iPlot + (db < 0 ? 20 : -20)] === k ? Infinity : 37 * Math.abs(db),
      )
      const breadth = 1 + 0.23 * Math.sin(v * 1.49 + x * 1.07) + 0.17 * Math.cos(x * 0.43 - v * 0.69)
      const bank = T.MathUtils.smoothstep(margin, 0.58 * breadth, 2.3 * breadth)
      const edge = T.MathUtils.smoothstep(Math.min(319 - Math.abs(x), z + 408), 0, 46)
      const tint = crops[(k * 17 + (k >> 2)) % crops.length]
      const furrow = k % 3 ? 0.94 + 0.06 * Math.cos((k & 1 ? a : b) * 148) : 1
      for (let n = 0; n < 3; n++) {
        const bed = T.MathUtils.lerp(crops[2][n] * 0.38, tint[n] * furrow, bank)
        data[offset + n] = T.MathUtils.lerp(crops[0][n], bed, edge)
      }
    }
  // Leave a worn yard between each building and the first planted rows.
  const yard = [138, 128, 82]
  for (const [x, z, w, d] of [...houses, church]) {
    const cx = (x + 320) / size, cy = (-89 - z) / size
    for (let j = Math.floor(cy - (d + 6) / size); j < cy + (d + 6) / size; j++)
      for (let i = Math.floor(cx - (w + 6) / size); i < cx + (w + 6) / size; i++) {
        const distance = Math.max(Math.abs(i - cx) * size - w, Math.abs(j - cy) * size - d)
        const amount = T.MathUtils.smoothstep(distance + 0.45 * Math.sin(i + j), 1.8, 5.5)
        const offset = (j * width + i) * 4
        for (let n = 0; n < 3; n++) data[offset + n] = T.MathUtils.lerp(yard[n], data[offset + n], amount)
      }
  }
  // Bake contact shade where the building footprints meet the ground.
  for (const [x, z, w, d] of [...houses, church, market, aidPost, ...villageSolids, ...churchyard]) {
    const cx = (x + 320) / size,
      cy = (-89 - z) / size
    for (let j = Math.floor(cy - (d + 2) / size); j < cy + (d + 2) / size; j++)
      for (let i = Math.floor(cx - (w + 2) / size); i < cx + (w + 2) / size; i++) {
        const edge = Math.max(Math.abs(i - cx) * size - w, Math.abs(j - cy) * size - d)
        const ao = 0.32 + 0.68 * T.MathUtils.smoothstep(edge, -0.25, 1.4)
        for (let n = 0; n < 3; n++) data[(j * width + i) * 4 + n] *= ao
      }
  }
  // Alpha 0–166 records road coverage. The remaining values store compressed wheel paths.
  function track(x: number, z: number, r: number, tx = 0, tz = 0, drift = 0) {
    const cx = (x + 320) / size,
      cy = (-89 - z) / size
    const range = Math.ceil((r + 1) / size)
    for (let j = Math.round(cy) - range; j <= Math.round(cy) + range; j++)
      for (let i = Math.round(cx) - range; i <= Math.round(cx) + range; i++) {
        if (i < 0 || i >= width || j < 0 || j >= height) continue
        const d = Math.hypot(i - cx, j - cy) * size
        const offset = (j * width + i) * 4 + 3
        const coverage = 166 * (1 - T.MathUtils.smoothstep(d, r - 1.7, r + 0.79))
        let value = coverage
        if ((tx || tz) && d < 1.6 && Math.abs((i - cx) * tx - (j - cy) * tz) * size < 0.35) {
          const across = ((i - cx) * tz + (j - cy) * tx) * size
          const distance = Math.abs(Math.abs(across - drift) - 0.87)
          value = Math.max(value, 255 - 89 * distance / 0.45)
        }
        data[offset] = Math.max(data[offset], value)
      }
  }
  for (const [x, z] of villages) track(x, z, 10.5)
  track(5, -237.5, 2.3)
  // Reuse the ground map for trampled dirt under the timber, between rooms and at the steps.
  for (const [,x,z] of trenchYard) track(yardOrigin.x+Number(x), yardOrigin.z+Number(z), 2.95)
  for (let x = yardOrigin.x+3; x <= westPost.x+5; x++)
    track(x, westPost.z+1.5*Math.sin(x*.35), 2.3)
  for (let z = 0; z <= 8; z++) track(westPost.x, westPost.z+z, 2.4)
  for (const road of roads)
    for (let i = 1; i < road.length; i++) {
      const [x, z] = road[i - 1],
        dx = road[i][0] - x,
        dz = road[i][1] - z
      const length = Math.hypot(dx, dz), steps = Math.ceil(length * 1.6)
      for (let n = 0; n <= steps; n++)
        track(x + (dx * n) / steps, z + (dz * n) / steps, 2.12 + 0.19 * Math.sin(n * 0.23),
          dx / length, dz / length, 0.23 * Math.sin(n * 0.13) + 0.075 * Math.sin(n * 0.42))
    }
  const map = new T.DataTexture(data, width, height)
  map.magFilter = T.LinearFilter
  map.minFilter = T.LinearMipMapLinearFilter
  map.generateMipmaps = true
  map.needsUpdate = true
  return map
}

// Read only the compressed margins of the wheel paths, leaving the wet centres clear.
type RoadChip = [x: number, z: number, angle?: number]

export function gravelBanks(map: T.DataTexture) {
  const { data, width } = map.image
  if (!data) throw new Error('Missing field map pixels')
  const size = 640 / width
  return villages.map(([x, z]) => {
    const points: RoadChip[] = []
    const cx = Math.round((x + 320) / size), cy = Math.round((-89 - z) / size)
    for (let j = cy - 96; j <= cy + 96; j++)
      for (let i = cx - 96; i <= cx + 96; i++) {
        const k = j * width + i
        const depth = data[4*k + 3]
        if (depth <= 166 || depth >= 212 || Math.sin(k * 42.37) < -0.35) continue
        // The bank runs perpendicular to the local depth gradient.
        const angle = Math.atan2(data[4*(k-width)+3] - data[4*(k+width)+3],
          data[4*(k+1)+3] - data[4*(k-1)+3])
        const count = 1 + Math.floor(6 * Math.sin(k * 0.11) ** 4)
        for (let n = 0; n < count; n++) {
          const h = k + n * 17
          points.push([(i + 0.5 + 0.48 * Math.sin(h * 27.1)) * size - 320,
            -89 - (j + 0.5 + 0.48 * Math.sin(h * 13.9)) * size, n === 0 ? angle : undefined])
        }
      }
    return points
  })
}

// Each short ridge follows the actual terrain, with its entire skirt below the road.
export function mudRidges(points: RoadChip[], ground: (x: number, z: number) => number) {
  const positions: number[] = [], uvs: number[] = [], colors: number[] = [], indices: number[] = []
  for (const [x, z, angle] of points) {
    if (angle === undefined) continue
    const c = Math.cos(angle), s = Math.sin(angle)
    const length = 0.15 + 0.24 * Math.sin(x * 13 + z * 7) ** 2
    const width = 0.10 + 0.10 * Math.cos(x * 7 - z * 9) ** 2
    const high = 0.029 + 0.048 * Math.sin(x * 1.77 - z * 2.4) ** 2
    for (let j = 0; j < 4; j++) for (let i = 0; i < 4; i++) {
      const k = positions.length / 3
      const rim = i === 0 || j === 0 || i === 3 || j === 3
      const u = (i * 2 / 3 - 1 + 0.21 * Math.sin(k * 7.41)) * width
      const v = (j * 2 / 3 - 1 + 0.19 * Math.cos(k * 9.22)) * length
      const a = x + u * c - v * s, b = z + u * s + v * c
      const height = rim ? -0.026 : high * (0.72 + 0.28 * Math.sin(k * 21))
      positions.push(a, ground(a,b) + height, b)
      uvs.push(a, -b)
      const shade = rim ? 0.29 : 0.73 + 0.16 * Math.cos(k * 3)
      colors.push(shade, shade * 0.91, shade * 0.78)
      if (i && j) indices.push(k-5,k-1,k-4, k-4,k-1,k)
    }
  }
  const g = new T.BufferGeometry()
  g.setAttribute('position', new T.Float32BufferAttribute(positions, 3))
  g.setAttribute('uv', new T.Float32BufferAttribute(uvs, 2))
  g.setAttribute('color', new T.Float32BufferAttribute(colors, 3))
  g.setIndex(indices)
  g.computeVertexNormals()
  return g
}

export function farmland(land: Node<'vec3'>, gravel: T.Texture, map: T.DataTexture) {
  const p = vec2(positionWorld.x, positionWorld.z.negate())
  const parcel = texture(map, p.add(vec2(320, -89)).div(vec2(640, 320)))
  const stones = texture(gravel, p.mul(0.34)).rgb
  const turf = land.mul(parcel.rgb.mul(vec3(1.68, 2.45, 1.67)))
  const shoulder = mix(stones, turf, 0.58)
  const coverage = parcel.a.mul(255 / 166).min(1)
  const wheel = parcel.a.sub(166 / 255).mul(255 / 89).max(0)
  const churn = texture(gravel, p.mul(0.078)).r
  const contact = parcel.g.mul(3).clamp(0.35, 1)
  const dirt = stones.mul(contact).mul(vec3(0.84, 1.04, 1.19)).mul(0.82)
    .mul(churn.mul(2.9).add(0.52))
  const verge = mix(turf, shoulder, coverage.smoothstep(0.05, 0.8))
  const road = coverage
    .mul(1.3)
    .mul(p.x.abs().smoothstep(250, 317).oneMinus())
    .add(stones.r.sub(0.18).mul(1.8))
    .smoothstep(0.18, 1)
  const inland = p.y.smoothstep(94, 102)
  return { tint: mix(land, mix(verge, dirt, road), inland), lane: road.mul(inland), wheel }
}

// The oak crown reaches 9.29 m at source scale. Reserve another half metre for eaves.
const facades = [...houses, church]
export function oakClearance(x: number, z: number) {
  let distance = 10
  for (const [a, b, w, d] of facades) {
    const dx = Math.max(0, Math.abs(x - a) - w), dz = Math.max(0, Math.abs(z - b) - d)
    if (dx < distance && dz < distance) distance = Math.min(distance, Math.hypot(dx, dz))
  }
  return (distance - 0.5) / 9.3
}

// Short returns behind the farmhouses and along the approach lanes, clear of each square.
export const gardens: { x: number, z: number, tree: boolean, scale: number }[] = []
for (const [a, b, c, d] of [
  [-147,-182,-145,-206], [-145,-206,-133,-204], [-135,-224,-105,-228],
  [-101,-216,-87,-216], [-133,-164,-121,-168], [-101,-170,-89,-166],
  [-30,-237,-30,-257], [-30,-257,-6,-263], [8,-263,32,-259], [40,-249,40,-221],
  [-30,-201,-16,-197], [4,-197,22,-203], [22,-203,36,-205], [36,-205,40,-221],
  [-37,-211,-17,-221], [35,-217,57,-207],
  [84,-211,108,-217], [84,-211,84,-173], [120,-211,142,-217],
  [148,-203,142,-173], [84,-155,104,-157], [126,-161,138,-157],
]) {
  const steps = Math.ceil(Math.hypot(c - a, d - b) / 1.85)
  for (let j = 0; j < steps; j++) {
    const x = a + (c - a) * j / steps + 0.31 * Math.sin(j * 31.8)
    const z = b + (d - b) * j / steps + 0.36 * Math.sin(j * 42.3)
    const tree = j === 0 && oakClearance(x, z) > 0.37 && !isLane(x, z, 2)
    const scale = tree ? Math.min(oakClearance(x, z), 0.53) : 0.93 + 0.2 * Math.sin(x * 13 + z)
    if (tree || !isLane(x, z, scale * 1.6)) gardens.push({ x, z, tree, scale })
  }
}

// The oak has bent canopy normals. Keep the same diffuse light on both sides of each twig.
export function oakLeaves(source: T.MeshStandardMaterial) {
  const leaves = new MeshLambertNodeMaterial({
    name: 'foliage', map: source.map, vertexColors: true, side: T.DoubleSide,
    color: 0xe1acd9, alphaTest: 0.39,
    emissive: 0x694f66, emissiveMap: source.map,
  })
  const crown = normalWorldGeometry.mul(vec3(0.75, 0.47, 0.75)).add(vec3(0, 0.65, 0))
  leaves.normalNode = crown.transformDirection(cameraViewMatrix)
  return leaves
}

export const roofFires: number[][] = []

const damaged = houses.filter(([x,z]) => (x === -123 && z === -207) || (x === 22 && z === -244) || (x === 137 && z === -200))

// Effects and audio need the same seeded roof heights before the village models arrive.
export function planVillage(ground: (x: number, z: number) => number) {
  let seed = 1782866001
  const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647
  roofFires.length = 0
  const buildings = [...houses, church].map(house => {
    const [x, z, width, depth] = house
    const y = ground(x, z), nave = house === church
    const low = !nave && rand() < 0.37
    const h = nave ? 8 : low || damaged.includes(house) || rooms.some(r => r.home === house) ? 3.6 : 6.25
    const style = Math.floor(rand() * 4)
    const grey = nave || rand() < 0.67
    const span = nave ? width : Math.min(width, depth)
    const rise = nave ? 0.95 * span : 2.8
    const burning = damaged.includes(house)
    if (burning) roofFires.push([x - 1.6, y + h + rise * (1 - 1.34 / span), z + 1.34])
    return { house, y, nave, h, style, grey, span, rise, burning }
  })
  return { buildings, rand }
}

export async function hedgeCells(
  { camera, assets }: Pick<ICtx, 'camera' | 'assets'>,
  bush: T.Group,
  oak: T.Group,
  ground: (x: number, z: number) => number,
  surface: T.Material,
  pace: () => Promise<void>,
) {
  let seed = 1944
  const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647
  const cells = new Map<number, { x: number, z: number, oak: number[], bush: number[] }>()
  function place(tree: boolean, x: number, y: number, z: number, yaw: number, scale: number) {
    const col = Math.floor((x + 256) / 64), row = Math.floor((z + 384) / 64)
    const key = row * 8 + col
    const cell = cells.get(key) ?? { x: col, z: row, oak: [], bush: [] }
    cells.set(key, cell)
    cell[tree ? 'oak' : 'bush'].push(x, y, z, 0, Math.sin(yaw / 2), 0, Math.cos(yaw / 2), scale)
  }
  // Same oblique axes as the fields, with gaps at gates and road crossings.
  function hedge(u: number, v: number, across = false) {
    const i = plot(Math.floor(u / 51), Math.floor(v / 37))
    const joined = farms[i] === farms[i - (across ? 20 : 1)]
    v += bendSouth(u)
    u += bendEast(v)
    let x = (u - v * 0.16) / 1.016 + rand() - 0.5,
      z = (v + u * 0.1) / 1.016 + rand() - 0.5
    if (z > -116 || z < -333 || Math.abs(x) > 250 || isLane(x, z) || rand() < 0.08) return
    const tree = rand() < 0.095
    const yaw = rand() * 6.28
    let scale = tree ? 0.4 + rand() * 0.42 : 0.98 + rand() * 0.73
    if (tree) {
      // At a farmstead, try the field side before dropping the tree.
      if (oakClearance(x, z) < 0.36) {
        for (const [dx, dz] of [[0, -3.4], [0, 3.4], [3.4, 0], [-3.4, 0]]) {
          if (isLane(x + dx, z + dz) || oakClearance(x + dx, z + dz) < 0.36) continue
          x += dx
          z += dz
          break
        }
      }
      scale = Math.min(scale, oakClearance(x, z))
      if (scale < 0.36) return
    }
    // Keep the seeded village variations independent of removed hedge segments.
    if (joined || (!tree && isLane(x, z, scale * 1.6))) return
    // Trim field thorns where their rows run through the village gardens.
    if (!tree && villages.some(([a,b]) => Math.hypot(x-a,z-b) < 34)) scale *= 0.53
    place(tree, x, ground(x, z) - 0.2, z, yaw, scale)
    // Hedges slow a runner pushing through; an oak's trunk blocks.
    registerPlant(x, z, tree ? 0.34 * scale : 1.05 * scale, tree)
  }
  for (let u = -306; u < 240; u += 51) {
    await pace()
    for (let v = -325; v < -87; v += 2.2) hedge(u, v)
  }
  for (let v = -296; v < -87; v += 37) {
    await pace()
    for (let u = -305; u < 240; u += 2.2) hedge(u, v, true)
  }
  for (const { x, z, tree, scale } of gardens) {
    place(tree, x, ground(x, z) - 0.16, z, x + z, scale)
  }
  // Orchard trees between lots and beside the churchyard, away from gates and graves.
  for (const [x, z] of [[-118,-214], [-100,-189], [-132,-178], [-18,-230], [-4.5,-235.5],
    [8,-217], [13.5,-239], [99,-198], [126,-196], [117,-171]]) {
    const scale = Math.min(0.46, oakClearance(x, z))
    if (scale > 0.23 && !isLane(x, z, 1.05)) place(true, x, ground(x, z) - 0.12, z, z, scale)
  }
  const records: number[] = []
  const packed = Array.from(cells.values(), cell => {
    const runs = []
    for (const asset of ['oak', 'bush'] as const) {
      if (!cell[asset].length) continue
      runs.push({ asset, offset: records.length / 8, count: cell[asset].length / 8 })
      records.push(...cell[asset])
    }
    return { x: cell.x, z: cell.z, runs }
  })
  const placements = new Float32Array(records).buffer
  function asset(glb: string, model: T.Group) {
    const box = new T.Box3().setFromObject(model)
    return { glb, bounds: { min: box.min.toArray(), max: box.max.toArray() } }
  }
  const center = new T.Vector3(0, 0, -224)
  return WorldCells.load({
    url: '/vegetation/world.json',
    // Keep the full map resident from the aerial camera outside the playable bounds.
    follow: { get position() { return camera.position.y > 100 ? center : camera.position } },
    ring: 4, prefetchSeconds: 0, terrain: false, surface, assets,
    shadows: { cast: false, receive: true },
    // CPU fallback also reserves a 16-byte LOD range per 32-byte placement.
    budgets: { residentCells: cells.size, instances: records.length / 8, bytes: placements.byteLength * 1.5 },
    loadModel: async url => url.endsWith('oak.glb') ? oak : bush,
    data: { placements, manifest: {
      version: 1, cellSize: 64, cells: packed, placements: 'hedges.bin',
      extent: { minX: -256, minZ: -384, sizeX: 512, sizeZ: 320 },
      terrain: { heightmap: 'unused', columns: 9, rows: 6, spacing: 64, heightMin: 0, heightMax: 1 },
      assets: { oak: asset('oak.glb', oak), bush: asset('bush.glb', bush) },
    } },
  })
}

export async function inland(
  ctx: Pick<ICtx, 'scene' | 'camera' | 'assets' | 'add' | 'beforeRender'>,
  ground: (x: number, z: number) => number,
  { buildings, rand }: ReturnType<typeof planVillage>,
  fireTime = uniform(0),
) {
  const group = new T.Group()
  group.name = 'Inland'
  const [render, stone, stoneN, wood, woodN, page, concrete, bush, oak, props, fern, families, gorse, residences, yard] =
    await loadInlandAssets(ctx.assets)
  for (const mesh of yard.scene.children) {
    const section = mesh.clone()
    section.position.add(yardOrigin)
    section.castShadow = section.receiveShadow = true
    group.add(section)
  }
  // Spend spare beach frames on scenery. A map or inland arrival needs it immediately.
  let start = performance.now()
  async function pace() {
    if (ctx.camera.position.y > 7 || ctx.camera.position.z <= -20 || performance.now() - start < 2.5) return
    await new Promise<void>(resolve => {
      const off = ctx.beforeRender(() => { off(); resolve() })
    })
    start = performance.now()
  }
  await pace()
  for (const source of [bush.scene, oak.scene]) {
    source.traverse((o) => {
      if (o instanceof T.Mesh && o.material.name === 'foliage') {
        if (source === oak.scene) o.material = oakLeaves(o.material)
        else {
          // The final thornbush mip averages 33/255 alpha. A higher cutoff erases every leaf.
          o.material.alphaTest = 0.115
          o.material.color.setHex(0xb7979f)
        }
      }
    })
  }

  plantVillage(group, ground, fern.scene, bush.scene, gorse.scene)

  // Project by metres, since each material shares one draw across differently sized buildings.
  const p = positionWorld,
    n = normalWorldGeometry
  const horizontal = mix(p.x, p.z, n.x.abs())
  const face = vec2(horizontal, mix(p.y, p.z, n.y.abs()))
  const stoneUV = face.div(2.28)
  const lime = texture(render, face.div(4.3)).rgb
  // Splashback and vertical runoff break up the bright, uniform wall bases.
  const stain = texture(render, face.mul(vec2(0.67, 0.17))).r
  const damp = p.y.add(stain.mul(1.35)).smoothstep(22.38, 23.57).mul(0.47).add(0.53)
  const moss = mix(vec3(0.55,0.61,0.38), vec3(1), damp.mul(2.2).sub(1.2).clamp())
  // Smoke stains rise from the broken bays and widen towards the eaves.
  const nearest = (points: number[][]) => points.map(([x,z]) => p.xz.sub(vec2(x,z)).length()).reduce((a,b) => a.min(b))
  const fromBay = nearest(damaged.map(([x,z,w,d]) => [x - 0.64 * w, z + d]))
  const sootEdge = fromBay.add(stain.mul(1.54)).add(lime.r.mul(0.86)).sub(p.y.sub(24).mul(0.13))
  const scorched = sootEdge.smoothstep(0.76, 2.38).oneMinus()
    .mul(p.y.add(stain).smoothstep(23.2, 24.55)).mul(-0.88).add(1)
  const rubble = texture(stone, stoneUV).rgb.mul(moss).mul(damp).mul(scorched)
  const masonry = new MeshStandardNodeMaterial({ roughness: 0.92 })
  masonry.colorNode = rubble.mul(lime.r.mul(1.55).add(0.72))
  masonry.normalNode = normalMap(texture(stoneN, stoneUV), vec2(0.9))
  const fromFire = nearest(damaged.map(([x,z]) => [x - 1.6, z + 1.34]))
  const boards = new MeshStandardNodeMaterial({ roughness: 0.82 })
  const grain = face.div(1.08)
  boards.colorNode = texture(wood, grain).rgb.mul(2.36)
  boards.normalNode = normalMap(texture(woodN, grain), vec2(0.8))
  const ray = reflect(p.sub(cameraPosition).normalize(), n)
  const ashlar = new MeshStandardNodeMaterial({ roughness: 0.84 })
  ashlar.colorNode = lime.mul(rubble.r.mul(1.13).add(1.1)).mul(scorched)
  ashlar.normalNode = normalMap(texture(stoneN, stoneUV), vec2(0.34))
  const block = new T.BoxGeometry()
  const foundation = block.clone(),
    joinery = block.clone(),
    trim = block.clone()
  // Keep the formwork grain at the same scale across the slab, soffit and reveals.
  const cast = new MeshStandardNodeMaterial({ roughness: 0.95 })
  const pour = texture(concrete, face.div(2.65)).rgb
  const wear = texture(render, face.div(1.68)).r
  cast.colorNode = pour.mul(wear.mul(2.3).add(0.71))
  cast.normalNode = normalMap(texture(stoneN, face.div(1.28)), vec2(0.36))
  // Chamfer only the exposed vertical edges. Keep planar normals on the broad faces.
  const corner = new T.ExtrudeGeometry(new T.Shape([
    [-.5,-.45],[-.45,-.5],[.46,-.5],[.5,-.46],[.5,.44],[.44,.5],[-.45,.5],[-.5,.45],
  ].map(([a,b]) => new T.Vector2(a,b))), {depth:1, bevelEnabled:false})
    .translate(0,0,-.5).rotateX(Math.PI/2)
  const gable = new T.ExtrudeGeometry(
    new T.Shape([new T.Vector2(-1, 0), new T.Vector2(0, 1), new T.Vector2(1, 0)]),
    { depth: 1, bevelEnabled: false },
  )
    .translate(0, 0, -0.5)
    .rotateY(Math.PI / 2)
  const finishes = new Map<T.BufferGeometry, T.Material>([
    [block, masonry],
    [gable, masonry],
    [joinery, boards],
    [foundation, cast],
    [trim, ashlar],
    [corner, ashlar],
  ])
  let base = trim
  const sectors = new Map<number, Map<T.BufferGeometry, [T.Matrix4, number][]>>()
  function piece(
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    tint: number,
    angle = 0,
    geo: T.BufferGeometry = base,
    yaw = 0,
  ) {
    const matrix = new T.Matrix4()
      .makeRotationFromEuler(new T.Euler(angle, yaw, 0, 'YXZ'))
      .scale(new T.Vector3(w, h, d))
      .setPosition(x, y, z)
    // Cull dense details per village in both camera and shadow passes. Keep sparse shells together.
    const dense = geo === corner || geo === joinery || geo === trim
    const sector = z > -140 ? 2 : dense ? Math.round(x / 120) : 0
    if (!sectors.has(sector)) sectors.set(sector, new Map())
    const batches = sectors.get(sector)!
    if (!batches.has(geo)) batches.set(geo, [])
    batches.get(geo)!.push([matrix, tint])
  }
  const sill = 0xd1c4b1
  const round = new T.CylinderGeometry(0.5,0.5,1,20)
  // Soft window reflection on the crockery, wear and darkening at each recessed rim.
  const glaze = new MeshStandardNodeMaterial({ roughness: 0.39 })
  const radius = uv().sub(0.5).length()
  const wearGlaze = texture(render, face.mul(2.4)).r.mul(1.55).add(0.51)
  const key = n.dot(vec3(-0.68, 0.35, 0.64)).mul(0.5).add(0.71)
  const rimShade = radius.smoothstep(0.32,0.51).mul(-0.47).add(1)
  glaze.colorNode = wearGlaze.mul(key).mul(rimShade)
  glaze.emissiveNode = ray.dot(vec3(-0.79, 0.22, 0.57)).smoothstep(0.955, 0.998).mul(vec3(0.10,0.12,0.14))
  finishes.set(round, glaze)
  const contact = new T.PlaneGeometry().rotateX(-Math.PI / 2)
  const shade = new MeshBasicNodeMaterial({ transparent: true, depthWrite: false, color: 0x100a05 })
  shade.opacityNode = radius.smoothstep(0.14, 0.5).oneMinus().mul(0.78)
  finishes.set(contact, shade)
  const wave = fireTime.mul(8).add(p.x.mul(4)).add(p.y)
  const flicker = wave.sin().mul(0.18).add(wave.mul(2.7).sin().mul(0.1)).add(0.68)
  // Light reflected through the broken windows falls on the scattered rafters and lime.
  const firelight = vec3(1,0.38,0.12).mul(flicker).mul(fromBay.smoothstep(0,3.8).oneMinus())
  // Bounce from the exposed loft fades across the first intact slate courses.
  const loft = vec3(0.58, 0.125, 0.021).mul(flicker).mul(fromFire.smoothstep(0.32, 2.7).oneMinus().pow2())
  boards.emissiveNode = firelight.mul(boards.colorNode).mul(0.18)
    .add(loft.mul(p.y.smoothstep(25.5, 27)).mul(boards.colorNode.r.mul(3).add(0.12)))
  masonry.emissiveNode = firelight.mul(masonry.colorNode).mul(0.21)

  // Catch the same overcast sky on the saloon's curved lacquer and village panes.
  const sky = texture(ctx.scene.environment!, equirectUV(ray)).rgb
  // Old panes pick up a muted, uneven reflection, strongest at grazing angles.
  const grazing = ray.dot(n).abs().oneMinus().pow2()
  const dust = texture(render, face.div(1.65)).r
  const glazing = sky.mul(vec3(0.68, 0.81, 0.91)).mul(dust.mul(0.48).add(0.78))
    .mul(ray.y.smoothstep(-0.13, 0.42).mul(0.095).add(grazing.mul(0.12)).add(0.025))
  const reflections = new Map<T.Material, MeshStandardNodeMaterial>()
  residences.scene.traverse(o => {
    if (!(o instanceof T.Mesh)) return
    const source = o.material
    if (source.name !== 'Glazing' && source.name !== 'Lacquer') return
    let finish = reflections.get(source)
    if (!finish) {
      finish = new MeshStandardNodeMaterial()
      T.MeshStandardMaterial.prototype.copy.call(finish, source)
      finish.emissiveNode = source.name === 'Glazing' ? glazing
        : sky.mul(ray.y.smoothstep(-0.15, 0.45).mul(0.14).add(0.025))
      reflections.set(source, finish)
    }
    o.material = finish
  })
  dressVillage(group, ground, residences.scene, buildings)
  for (const [i, [x, z]] of benches.entries()) {
    const y = ground(x, z), oak = 0x997353, side = i % 2 ? -1 : 1
    for (const s of [-1, 1]) {
      piece(x + s * 0.78, y + 0.2, z, 0.13, 0.47, 0.48, oak, 0, joinery)
      piece(x + s * 0.78, y + 0.62, z - side * 0.22, 0.1, 0.62, 0.08, oak, -side * 0.15, joinery)
      piece(x, y + 0.46, z + s * 0.115, 2.08, 0.07, 0.21, oak, 0, joinery)
    }
    piece(x, y + 0.81, z - side * 0.19, 2.08, 0.21, 0.06, oak, -side * 0.15, joinery)
  }
  // The cottages are over 80 m apart. Share one pair of pendant lights across them.
  const pendants = [new T.PointLight(0xffc78a, 13, 4.4), new T.PointLight(0xffc78a, 13, 4.4)]
  group.add(...pendants)
  ctx.beforeRender(() => {
    const { x, z } = ctx.camera.position
    const room = rooms.find(({ home: [a, b] }) => Math.abs(a - x) < 24 && Math.abs(b - z) < 24)
    for (const light of pendants) light.intensity = room ? 13 : 0
    if (!room) return
    const [a, b] = room.home
    const y = ground(a, b) + 2.16
    pendants[0].position.set(a - 1.51, y, b - 0.2)
    pendants[1].position.set(a + 1.51, y, b - 0.2)
  })
  // Leave the interactive papers and breakfast settings in the mission layer.
  for (const room of rooms) {
    const { home: [x, z], table: [tx, tz] } = room
    const y = ground(x, z), oak = 0xa37f5a
    for (const [a, b, w, d] of [room.table, room.hearth, room.cupboard])
      piece(a, y + 0.103, b, w * 3, 1, d * 3, 0xffffff, 0, contact)
    const surface = y + 0.9475, pair = x === 108
    const cream = 0xd6c3a6, rim = pair ? 0x446985 : 0x934c37
    if (room === ledgerRoom) {
      const [lx, lz] = ledger
      const pages = new T.PlaneGeometry()
      page.colorSpace = T.SRGBColorSpace
      page.anisotropy = 4
      finishes.set(pages, new T.MeshBasicMaterial({ map: page, color: 0xc9bfae }))
      const yaw = Math.PI / 2 - 0.075
      piece(lx, surface + 0.01, lz, 0.67, 0.02, 0.43, 0x71351f, 0, joinery, yaw)
      piece(lx, surface + 0.035, lz, 0.64, 0.03, 0.4, cream, 0, trim, yaw)
      piece(lx, surface + 0.052, lz, 0.64, 0.4, 1, 0xffffff, -Math.PI / 2, pages, yaw)
    } else if (!pair) {
      // Vierville schoolbooks and a slate left beside breakfast.
      const sx = tx + 0.38
      piece(sx, surface + 0.002, tz, 0.83, 1, 1.04, 0xffffff, 0, contact)
      for (const [i, cover] of [0x503127, 0x394639, 0x803522].entries()) {
        const sy = surface + i * 0.065, yaw = 0.15 - i * 0.14
        for (const dy of [0.005, 0.06])
          piece(sx, sy + dy, tz - 0.22, 0.34, 0.01, 0.41, cover, 0, trim, yaw)
        piece(sx, sy + 0.0325, tz - 0.22, 0.32, 0.045, 0.39, cream, 0, trim, yaw)
      }
      piece(sx, surface + 0.013, tz + 0.24, 0.33, 0.026, 0.39, oak, 0, joinery, -0.08)
      piece(sx, surface + 0.027, tz + 0.24, 0.29, 0.004, 0.35, 0x363b39, 0, trim, -0.08)
      piece(sx + 0.08, surface + 0.037, tz + 0.31, 0.016, 0.09, 0.016, cream, Math.PI/2, round, 0.42)
    }
    const note = familyNotes.find(n => n.home === room.home)
    if (note) {
      const [nx,nz] = note.paper
      const letter = new T.PlaneGeometry()
      const uv = letter.attributes.uv
      for (let i = 0; i < uv.count; i++) uv.setY(i, (uv.getY(i) + Number(note.west)) / 2)
      families.colorSpace = T.SRGBColorSpace
      finishes.set(letter, new T.MeshBasicMaterial({ map: families, color: 0xc9bfae }))
      // Rest on the schoolbooks in Vierville and directly on the table in Colleville.
      piece(nx, surface + (note.west ? 0.198 : 0.004), nz, 0.38, 0.253, 1, 0xffffff, -Math.PI/2, letter, Math.PI/2 - 0.08)
    }
    const bx = tx - 0.12, bz = tz + 0.08, cider = 0x435233
    piece(bx, surface + 0.002, bz, 0.26, 1, 0.26, 0xffffff, 0, contact)
    piece(bx, surface + 0.1, bz, 0.091, 0.2, 0.091, cider, 0, round)
    piece(bx, surface + 0.106, bz, 0.093, 0.078, 0.093, 0xe7cd93, 0, round)
    piece(bx, surface + 0.212, bz, 0.068, 0.024, 0.068, cider, 0, round)
    piece(bx, surface + 0.264, bz, 0.033, 0.08, 0.033, cider, 0, round)
    piece(bx, surface + 0.312, bz, 0.043, 0.016, 0.043, cider, 0, round)
    for (const side of pair ? [1, -1] : [1]) {
      const px = tx - side * 0.49, pz = tz + side * 0.29
      piece(px, surface + 0.002, pz, 0.49, 1, 0.46, 0xffffff, 0, contact)
      piece(px, surface + 0.009, pz, 0.26, 0.018, 0.26, cream, 0, round)
      piece(px, surface + 0.02, pz, 0.25, 0.004, 0.25, rim, 0, round)
      piece(px, surface + 0.024, pz, 0.23, 0.004, 0.23, cream, 0, round)
      const mx = px + side * 0.19, mz = pz - side * 0.14
      piece(mx, surface + 0.002, mz, 0.22, 1, 0.22, 0xffffff, 0, contact)
      piece(mx, surface + 0.048, mz, 0.099, 0.096, 0.099, cream, 0, round)
      piece(mx, surface + 0.1, mz, 0.104, 0.008, 0.104, rim, 0, round)
      piece(mx, surface + 0.105, mz, 0.087, 0.002, 0.087, 0x402719, 0, round)
      for (const dy of [0.027, 0.081])
        piece(mx + side * 0.063, surface + dy, mz, 0.038, 0.012, 0.016, cream, 0, trim)
      piece(mx + side * 0.082, surface + 0.054, mz, 0.012, 0.066, 0.016, cream, 0, trim)
    }
  }
  await pace()
  const ty = ground(church[0], church[1])
  // Low walls leave the church doors and the route across the square clear.
  for (const [x, z, w, d] of churchyard) {
    const y = ground(x, z)
    piece(x, y + 0.34, z, w * 2, 1.05, d * 2, 0xb1aa98, 0, block)
    piece(x, y + 0.92, z, w * 2 + (w < d ? 0.1 : 0), 0.14, d * 2 + (w > d ? 0.1 : 0), 0xb7b09f)
  }
  for (const x of [2.29, 7.9]) {
    piece(x, ty + 0.68, -236.1, 0.65, 1.42, 0.64, sill)
    piece(x, ty + 1.43, -236.1, 0.77, 0.15, 0.77, 0xafa999)
  }
  for (const [i, [x, z, w, d]] of graves.entries()) {
    const y = ground(x, z), stone = [0x999181, 0xd1cdbc, 0x817f73][i % 3]
    piece(x, y + 0.04, z, w * 2, 0.21, d * 2, stone)
    piece(x, y + 0.17, z, w * 1.7, 0.07, d * 1.81, sill)
    const top = z - 0.61
    piece(x, y + 0.34, top, 0.54, 0.28, 0.32, stone)
    if (i % 3 === 0) {
      piece(x, y + 0.68, top, 0.49, 0.54, 0.15, stone)
      piece(x, y + 0.97, top, 0.39, 0.09, 0.15, stone)
    } else {
      piece(x, y + 0.83, top, 0.12, 0.85, 0.14, stone)
      piece(x, y + 0.99, top, 0.52, 0.12, 0.14, stone)
    }
  }
  // Saint-Laurent aid post. The ridge runs back from the open road frontage.
  {
    const [ax, az] = aidPost, ay = ground(ax, az) + 0.08
    const olive = 0x95945f, webbing = 0x5c5a39, oak = 0xad8558, linen = 0xfff4d7
    const put = (x: number, y: number, z: number, w: number, h: number, d: number,
      tint: number, geo: T.BufferGeometry = trim, angle = 0, yaw = 0) =>
      piece(ax+x, ay+y, az+z, w, h, d, tint, angle, geo, yaw)
    const across = Math.PI/2
    put(0,-0.14,0,5.84,0.28,5.76,0x866849,joinery)
    put(0,1,-2.77,5.72,2.1,0.06,webbing)
    for (const z of [-2.77,2.68]) {
      put(0,2.02,z,0.055,1.22,2.87,olive,gable,0,across)
      put(0,2.03,z,5.76,0.12,0.11,oak,joinery)
    }
    put(0,3.18,0,0.115,0.115,5.81,oak,joinery)
    put(0,1.59,-2.68,0.11,3.18,0.11,oak,joinery)
    for (const side of [-1,1]) {
      const pitch = side*Math.atan(1.22/2.87)
      put(1.49*side,2.607,0,5.85,0.06,3.27,olive,trim,pitch,across)
      put(2.83*side,0.98,0,0.06,2.04,5.55,olive)
      put(2.83*side,0.1,0,0.08,0.2,5.57,webbing)
      put(2.47*side,1,2.68,0.78,2,0.055,olive)
      for (const z of [-2.73,0,2.73]) {
        put(2.9*side,0.97,z,0.09,2.12,0.09,oak,joinery)
        put(1.49*side,2.635,z,0.062,0.037,3.27,webbing,trim,pitch,across)
        put(3.17*side,0.91,z,0.023,2.19,0.023,0xd0b994,trim,-side*0.27,across)
        put(3.43*side,0,z,0.07,0.42,0.07,oak,joinery)
      }
      // Rolled entrance flaps bound to the poles with canvas straps.
      put(2*side,1,2.72,0.21,2.03,0.2,olive,round)
      for (const y of [0.64,1.43]) put(2*side,y,2.72,0.226,0.067,0.218,webbing,round)
      put(1.88*side,1.07,2.7,0.093,2.14,0.093,oak,joinery)
      put(0.94*side,2.636,2.7,0.084,2.19,0.083,oak,joinery,-side,across)

      // Folding stretchers with crossed legs, linen pillows and wool at the foot.
      const bed = 1.66*side
      put(bed,0.005,-0.65,2.2,1,3.5,0xffffff,contact)
      for (const end of [-1,1]) {
        put(bed+0.405*end,0.48,-0.65,0.05,0.06,2.31,oak,joinery)
        for (const angle of [-1,1]) put(bed,0.235,-0.65+0.77*end,0.044,0.96,0.05,oak,joinery,angle,across)
      }
      put(bed,0.49,-0.65,0.79,0.085,1.99,0xc8bc94,corner)
      put(bed,0.59,-1.36,0.64,0.12,0.39,linen,corner,0,side*0.08)
      for (const y of [0.57,0.645]) put(bed,y,0.055,0.83,0.074,0.49,0x686451,corner)
      for (const x of [-0.31,0.31]) put(bed+x,0.684,0.055,0.033,0.006,0.48,0xcdbc95)
      for (const y of [0.21,0.64]) {
        put(2.34*side,y,1.49,0.76,0.42,0.62,oak,joinery)
        for (const x of [-0.26,0.26]) put(2.34*side+x,y,1.49,0.064,0.429,0.65,webbing)
      }
    }

    // Trestle counter, buckled medical case, amber bottles and bandage rolls.
    put(0,0.006,1.95,3.5,1,2,0xffffff,contact)
    for (const x of [-0.91,0.91]) for (const angle of [-0.36,0.36])
      put(x,0.455,2,0.074,0.96,0.068,oak,joinery,angle)
    put(0,0.94,2,2.26,0.08,0.81,oak,joinery)
    put(0,1.15,2.08,0.68,0.34,0.38,0x555b40,corner)
    put(0,1.34,2.08,0.7,0.09,0.4,0x76774e,corner)
    put(0,1.427,2.08,0.23,0.035,0.04,0x553521)
    for (const x of [-0.24,0.24]) {
      put(x,1.21,2.282,0.046,0.22,0.022,0x684530)
      put(x,1.21,2.297,0.062,0.046,0.014,0xcfa25b)
      put(x*0.38,1.395,2.08,0.033,0.066,0.04,0x553521)
    }
    for (const [x,z,h] of [[-0.88,2.09,0.2],[-0.71,1.92,0.25],[-0.57,2.14,0.15]]) {
      put(x,0.98+h/2,z,0.113,h,0.113,0x713515,round)
      put(x,0.98+h/2,z,0.115,0.074,0.115,linen,round)
      put(x,1.006+h,z,0.055,0.054,0.055,0x472817,round)
      put(x,1.04+h,z,0.064,0.025,0.064,0x292520,round)
    }
    for (const [x,y] of [[0.6,1.05],[0.75,1.05],[0.675,1.174]]) {
      put(x,y,2.07,0.14,0.24,0.14,linen,round,across)
      put(x,y,2.19,0.046,0.004,0.046,0x80674b,round,across)
    }
    for (const [y,z,size] of [[2.47,2.82,0.93],[1.164,2.284,0.234]]) {
      put(0,y,z,size,size,0.035,0xfffdf1)
      put(0,y,z+0.022,size*0.72,size*0.24,0.01,0x154d37)
      put(0,y,z+0.023,size*0.24,size*0.72,0.01,0x154d37)
    }
  }
  const iron = 0x302b28
  // Bark on the sides, saw cuts on the ends. All logs share a single instanced draw.
  const log = new T.CylinderGeometry(0.5, 0.48, 1, 9)
  const firewood = new MeshStandardNodeMaterial({ roughness: 0.93 })
  const radial = uv().sub(0.5).length()
  const cuts = radial.mul(108).sin().mul(0.065).add(0.75).mul(radial.smoothstep(0.37, 0.48).oneMinus())
  const bark = texture(wood, uv().mul(vec2(0.5, 1.4))).rgb.mul(1.4)
  firewood.colorNode = mix(
    bark,
    vec3(0.36, 0.35, 0.3).mul(lime.r.add(0.78)),
    cuts.mul(n.z.abs().smoothstep(0.9, 1)),
  )
  finishes.set(log, firewood)
  const pileY = ground(-1.86, -239.8)
  for (let row = 0; row < 4; row++)
    for (let column = row === 3 ? 2 : 0; column < 9 - row; column++) {
      const seed = row * 23 + column * 77
      const diameter = 0.276 + 0.024 * Math.cos(seed)
      piece(
        -1.86 + (column - 4 + row / 2) * 0.266,
        pileY + 0.1 + row * 0.222 + 0.015 * Math.cos(seed * 9),
        -239.8 + 0.12 * Math.sin(seed),
        diameter,
        1.43 + 0.22 * Math.sin(seed * 3),
        diameter,
        [0xbda486, 0xa68d72, 0x99806c][(column + row) % 3],
        Math.PI / 2,
        log,
      )
    }

  const [mx, mz] = market,
    my = ground(mx, mz)
  base = joinery
  const timber = 0xa38264
  for (const side of [-1, 1]) {
    for (const end of [-1, 1]) piece(mx + side * 1.91, my + 1.08, mz + end * 0.8, 0.13, 2.34, 0.13, timber)
    piece(mx, my + 2.19, mz + side * 0.8, 4.1, 0.13, 0.14, timber)
    for (let stripe = -5; stripe <= 5; stripe++) {
      const cloth = stripe % 2 ? 0x8e4939 : 0xe6d4b6
      piece(mx + stripe * 0.4, my + 2.39, mz + side * 0.56, 0.4, 0.07, 1.26, cloth, side * 0.41)
      piece(mx + stripe * 0.4, my + 2.07, mz + side * 1.11, 0.4, 0.22, 0.07, cloth)
    }
    piece(mx, my + 0.43, mz + side * 0.38, 3.7, 0.96, 0.14, timber)
  }
  piece(mx, my + 0.89, mz, 4, 0.11, 1.18, 0x937659)
  base = foundation
  const y = ground(42, -111)
  for (const [i, [x, z, w, d]] of lookout.entries()) {
    const high = i === 0 ? 0.54 : 2.68
    piece(x, y + high / 2 - 0.5, z, w * 2, high + 1, d * 2, 0x858581)
  }
  piece(42, y + 2.91, -111, 7.8, 0.65, 6.92, 0x696663)
  piece(42.35, y + 2.39, -108.15, 6.46, 0.49, 0.98, 0x857d70)
  piece(42.4, y + 0.54, -108.25, 6.26, 0.13, 1.36, 0xb7ad99)
  piece(42, y + 0.003, -111, 6.96, 0.04, 6.25, 0x78736c)
  for (let i = 0; i < 4; i++) {
    const h = y + 2.21 + i * 0.11
    const depth = 0.46 + i * 0.14
    piece(42.33, h, -108.4 - depth / 2, 5.56, 0.115, depth, 0x8b8071)
    piece(42.33, h - 0.048, -108.4 - depth, 5.56, 0.029, 0.07, 0xc2b8a4)
  }
  for (let i = 0; i < 7; i++) piece(42, y + 2.57, -108.56 - i * 0.77, 6.9, 0.1, 0.757, 0x82796c)
  // A loop of cable along the sill and clips against the inside face.
  const wire = new T.CatmullRomCurve3([
    [44.77, 2.51, -109.64], [44.77, 0.56, -109.64], [44.69, 0.39, -109.56],
    [44.45, 0.38, -108.61], [44.18, 0.38, -108.56], [43.3, 0.29, -108.56],
    [42.4, 0.38, -108.56], [41.1, 0.25, -108.56], [39.88, 0.38, -108.56],
  ].map(([x,h,z]) => new T.Vector3(x,y+h,z)), false, 'catmullrom', 0.21)
  const conduit = new T.Mesh(new T.TubeGeometry(wire, 60, 0.015, 6), new T.MeshStandardMaterial({color:0x231f1d}))
  conduit.receiveShadow = true
  group.add(conduit)
  piece(44.75, y+1.34, -109.64, 0.16, 0.27, 0.22, 0x393535)
  for (const h of [0.74, 1.9, 2.35]) piece(44.77, y+h, -109.64, 0.082, 0.035, 0.087, 0x685d50)
  // Field glasses on a folding tabletop tripod.
  const ledge = y + 0.605, stand = 43.12, brass = 0xae8958
  for (const yaw of [-Math.PI / 3, Math.PI / 3, Math.PI]) {
    const dx = 0.095 * Math.sin(yaw), dz = 0.095 * Math.cos(yaw)
    piece(stand+dx, ledge+0.225, -108.67+dz, 0.031, 0.488, 0.031, 0x775037, -0.4, round, yaw)
    piece(stand+2*dx, ledge+0.016, -108.67+2*dz, 0.041, 0.038, 0.041, iron, -0.4, round, yaw)
    piece(stand+2*dx, ledge+0.001, -108.67+2*dz, 0.13, 1, 0.12, 0xffffff, 0, contact)
  }
  piece(stand, ledge+0.46, -108.67, 0.102, 0.095, 0.102, iron, 0, round)
  piece(stand, ledge+0.513, -108.67, 0.21, 0.042, 0.085, brass, 0, trim)
  piece(stand, ledge+0.542, -108.67, 0.046, 0.123, 0.046, iron, Math.PI/2, round)
  for (const side of [-1, 1]) {
    const bx = stand + side * 0.079
    for (const [z, diameter, length, color] of [
      [-108.595, 0.122, 0.208, 0x5b6054], [-108.50, 0.131, 0.032, iron],
      [-108.69, 0.125, 0.014, brass], [-108.732, 0.111, 0.073, iron],
      [-108.78, 0.068, 0.042, brass], [-108.81, 0.078, 0.036, 0x211e1c],
      [-108.829, 0.051, 0.005, 0x365363],
    ]) piece(bx, ledge+0.55, z, diameter, length, diameter, color, Math.PI/2, round)
  }
  // Leather carrying case and survey notes on the opposite end of the sill.
  piece(40.74, ledge+0.001, -108.72, 0.64, 1, 0.41, 0xffffff, 0, contact)
  piece(40.74, ledge+0.124, -108.72, 0.36, 0.248, 0.222, 0x70432b, 0, corner)
  piece(40.74, ledge+0.253, -108.72, 0.375, 0.066, 0.24, 0x442d20, 0, corner)
  for (const x of [40.64, 40.84]) {
    piece(x, ledge+0.153, -108.839, 0.035, 0.241, 0.019, iron, 0, trim)
    piece(x, ledge+0.185, -108.85, 0.045, 0.026, 0.012, brass, 0, trim)
  }
  piece(41.18, ledge+0.004, -108.709, 0.44, 0.008, 0.302, 0xd4b988, 0, trim, 0.16)
  piece(41.23, ledge+0.01, -108.725, 0.406, 0.005, 0.278, 0xffebbd, 0, trim, -0.09)
  for (let i = 0; i < 7; i++)
    piece(41.28, ledge+0.013, -108.766+i*0.021, 0.18+0.051*Math.sin(i*4), 0.002, 0.005, 0x78664c, 0, trim, -0.09)
  piece(41.11, ledge+0.019, -108.754, 0.013, 0.193, 0.013, 0xb14c21, Math.PI/2, round, -0.54)
  for (let i = 0; i < 68; i++) {
    const x = 42.35 + 2.4 * Math.sin(45.1*i)
    if (x > 40.51 && x < 41.47) continue
    const r = 0.011 + 0.042 * Math.sin(i*13.2)**6
    piece(x,y+0.606,-108.79+0.18*Math.sin(i*8),r,r*0.62,r*0.79,i%2 ? 0xbaa992 : 0x726757,i)
  }
  props.scene.updateMatrixWorld(true)
  props.scene.traverse((o) => {
    if (!(o instanceof T.Mesh) || !['2', '3'].includes(o.name)) return
    const bags = o.name === '2'
    const geo = o.geometry.clone().applyMatrix4(o.matrixWorld)
    geo.computeBoundingBox()
    const bounds = geo.boundingBox!,
      center = bounds.getCenter(new T.Vector3())
    geo.translate(-center.x, -bounds.min.y, -center.z)
    const material = o.material.clone()
    material.color.setScalar(bags ? 1.12 : 0.65)
    for (const [x, h, z, s] of bags
      ? [
          [40.58, y + 0.567, -108.16, 0.35],
          [43.87, y + 0.567, -108.16, 0.38],
        ]
      : [
          [39.52, y, -112.55, 0.85],
          [40.48, y, -112.74, 0.77],
          [39.49, y + 0.603, -112.55, 0.7],
          [mx + 0.47, my + 0.935, mz, 0.65],
          [mx + 1.23, my + 0.935, mz, 0.73],
          [mx - 1.27, my + 0.935, mz, 0.68],
          [126, 22, -177, 1],
          [126, 22, -178.1, 1],
          [126, 22.7, -177, 0.9],
          [124, 22, -191, 0.91],
        ]) {
      const obj = new T.Mesh(geo, material)
      obj.position.set(x, h, z)
      obj.scale.setScalar(s)
      obj.rotation.y = rand() * 0.15
      obj.castShadow = obj.receiveShadow = true
      group.add(obj)
    }
  })
  await pace()
  for (const batches of sectors.values()) for (const [geo, items] of batches) {
    const mesh = new T.InstancedMesh(geo, finishes.get(geo)!, items.length)
    items.forEach(([matrix, tint], i) => {
      mesh.setMatrixAt(i, matrix)
      mesh.setColorAt(i, new T.Color(tint))
    })
    mesh.castShadow = mesh.receiveShadow = geo !== contact
    group.add(mesh)
  }
  await pace()
  group.add(ctx.add(await hedgeCells(ctx, bush.scene, oak.scene, ground, masonry, pace)))
  return group
}
