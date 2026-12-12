import { villageSolids } from './village-sites.js'
import { registerPlant } from './cover.js'
import { addFerns } from './fern.js'
import { dressVillage } from './village-props.js'
import * as T from 'three'
import { MeshBasicNodeMaterial, MeshLambertNodeMaterial, MeshStandardNodeMaterial, type Node } from 'three/webgpu'
import {
  cameraPosition,
  cameraViewMatrix,
  dFdx,
  dFdy,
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
import { missingSlate, rooms, ledgerRoom, ledger, familyNotes, houses, church, churchyard, graves, market, aidPost, lookout, roads, villages, trenchDepth, isLane } from './inland-layout.js'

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
    const h = nave ? 8 : rand() < 0.37 ? 3.6 : 6.25
    const style = Math.floor(rand() * 4)
    const grey = nave || rand() < 0.67
    const span = nave ? width : Math.min(width, depth)
    const rise = (nave ? 0.95 : 0.7 + 0.105 * Math.sin(x * z)) * span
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
  const { scene } = ctx
  const group = new T.Group()
  group.name = 'Inland'
  const [render, stone, stoneN, slateMap, slateN, wood, woodN, page, concrete, bush, oak, props, fern, families] =
    await loadInlandAssets(ctx.assets)
  // Spend spare beach frames on scenery. A map or inland arrival needs it immediately.
  let start = performance.now()
  async function pace() {
    if (ctx.camera.position.y > 7 || ctx.camera.position.z <= -20 || performance.now() - start < 2.5) return
    await new Promise<void>(resolve => {
      const off = ctx.beforeRender(() => { off(); resolve() })
    })
    start = performance.now()
  }
  addFerns(group, ground, fern.scene)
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
  const facade = new MeshStandardNodeMaterial({ roughness: 0.95 })
  const wash = lime.r.smoothstep(0.18, 0.33)
  facade.colorNode = mix(rubble.mul(0.76), lime.mul(1.48).mul(damp).mul(scorched), wash)
  facade.normalNode = normalMap(texture(stoneN, stoneUV), vec2(wash.mul(-0.7).add(0.96)))
  const shingles = new MeshStandardNodeMaterial({ roughness: 0.74 })
  const sidePitch = n.x.abs().greaterThan(n.z.abs())
  const slope = sidePitch.select(p.x.mul(n.x.sign()), p.z.mul(n.z.sign()))
  const pitch = vec2(sidePitch.select(p.z, p.x), n.y.abs().greaterThan(0.55).select(slope.mul(-1.21), p.y)).div(
    3.1,
  )
  // The scan includes a bright ridge cap. Repeat between two slate joints (rows 103 and 952)
  // and use the unwrapped gradients to preserve mip selection through each seam.
  const courses = 849 / 1024
  const slateUV = vec2(pitch.x, pitch.y.div(courses).fract().mul(courses).add(71 / 1024))
  const tiles = (map: T.Texture) => texture(map, slateUV).grad(dFdx(pitch), dFdy(pitch))
  const slateTone = tiles(slateMap).rgb
  // Fade soot across intact courses, with an irregular edge around each breach.
  const fromFire = nearest(damaged.map(([x,z]) => [x - 1.6, z + 1.34]))
  const char = fromFire.add(slateTone.r.mul(2.4)).smoothstep(1.85, 4.1)
  shingles.colorNode = slateTone.mul(slateTone.r.mul(2.1).add(0.73)).mul(char.mul(0.97).add(0.03))
  shingles.normalNode = normalMap(tiles(slateN), vec2(1.3))
  shingles.roughnessNode = mix(1, slateTone.r.smoothstep(0.035, 0.19).mul(-0.16).add(0.89), char)
  const boards = new MeshStandardNodeMaterial({ roughness: 0.82 })
  const grain = face.div(1.08)
  boards.colorNode = texture(wood, grain).rgb.mul(2.36)
  boards.normalNode = normalMap(texture(woodN, grain), vec2(0.8))
  const glazing = new MeshStandardNodeMaterial({ roughness: 0.21, metalness: 0.36 })
  // Old panes warp the reflected cloud layer. Dust and recess shade collect at their edges.
  const grit = texture(render, face.mul(0.54)).r
  // Slightly different angles and putty shadows distinguish the six panes in each sash.
  const cell = uv().mul(vec2(2, 3))
  const pane = cell.fract()
  const bevel = pane.min(pane.oneMinus()).sub(0.04).smoothstep(0, 0.12)
  const warp = cell.floor().dot(vec2(8.6, 3.1)).sin().mul(0.021)
  const ray = reflect(p.sub(cameraPosition).normalize(), n)
  const sky = texture(
    scene.environment!,
    equirectUV(vec3(ray.x, ray.y.add(grit.mul(0.16)).add(warp), ray.z).normalize()),
  ).rgb
  const edge = uv().oneMinus().min(uv())
  const reveal = edge.x.min(edge.y).smoothstep(0, 0.16)
  const shine = ray.y.smoothstep(-0.05, 0.45).mul(0.36).add(0.048)
  const reflection = sky.mul(shine).mul(bevel.x.mul(bevel.y).mul(0.43).add(0.57))
    .mul(reveal.mul(0.7).add(0.3)).mul(grit.add(0.56))
  glazing.emissiveNode = reflection
  // Project through the glass to linen hanging 17 cm behind it. Keep the sky on the pane.
  const draped = new MeshStandardNodeMaterial({ roughness: 0.29, metalness: 0.25 })
  const eye = cameraPosition.sub(p).normalize()
  const offset = vec2(eye.dot(vec3(0, 1, 0).cross(n)), eye.y).div(eye.dot(n).max(0.14))
  const cloth = uv().sub(offset.mul(vec2(0.147, 0.11)))
  const gather = cloth.y.sub(0.36).pow2()
  const fold = cloth.x.add(gather.mul(0.18)).mul(83)
  const pleats = fold.sin().mul(0.26).add(fold.mul(2.13).sin().mul(0.11)).add(0.62)
  const openingWidth = cloth.x.sub(0.47).abs().add(gather.mul(0.41))
  const hem = cloth.y.add(fold.sin().mul(0.004)).sub(0.072)
  const backdrop = openingWidth.smoothstep(0.243, 0.26).mul(pleats)
    .mul(hem.smoothstep(-0.006, 0.006)).mul(hem.smoothstep(0.018, 0.026).mul(0.29).add(0.71)).mul(cloth.y.smoothstep(0.76, 1.08).oneMinus())
  const net = backdrop.mul(reveal).mul(grit.mul(1.4).add(0.7)).mul(vec3(0.14, 0.108, 0.074))
  draped.emissiveNode = reflection.mul(0.73).add(net)
  const ashlar = new MeshStandardNodeMaterial({ roughness: 0.84 })
  ashlar.colorNode = lime.mul(rubble.r.mul(1.13).add(1.1)).mul(scorched)
  ashlar.normalNode = normalMap(texture(stoneN, stoneUV), vec2(0.34))
  const block = new T.BoxGeometry()
  const foundation = block.clone(),
    plaster = block.clone(),
    roof = block.clone(),
    panes = block.clone(),
    curtained = block.clone(),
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
  const spire = new T.ConeGeometry(Math.SQRT1_2, 1, 4).rotateY(Math.PI / 4)
  const finishes = new Map<T.BufferGeometry, T.Material>([
    [block, masonry],
    [gable, masonry],
    [plaster, facade],
    [roof, shingles],
    [spire, shingles],
    [joinery, boards],
    [panes, glazing],
    [curtained, draped],
    [foundation, cast],
    [trim, ashlar],
    [corner, ashlar],
  ])
  let base = trim
  const sectors = new Map<number, Map<T.BufferGeometry, [T.Matrix4, number][]>>()
  let quarterTurn: T.Matrix4 | undefined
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
    if (quarterTurn) matrix.premultiply(quarterTurn)
    // Cull dense details per village in both camera and shadow passes. Keep sparse shells together.
    const dense = geo === corner || geo === joinery || geo === trim
    const sector = z > -140 ? 2 : dense ? Math.round(x / 120) : 0
    if (!sectors.has(sector)) sectors.set(sector, new Map())
    const batches = sectors.get(sector)!
    if (!batches.has(geo)) batches.set(geo, [])
    batches.get(geo)!.push([matrix, tint])
  }
  const sill = 0xd1c4b1,
    slate = 0xb2b9c4,
    glass = 0x394348
  const shutters = [0x90b3b3, 0xa5886d, 0x9ba886, 0xb9cfd4]
  // Use room UVs for contact shade and diffuse light from the three openings.
  const floorboards = block.clone(), carpet = block.clone()
  const floorMat = new MeshStandardNodeMaterial({ name: 'Cottage floor', roughness: 0.87 })
  const along = uv().x.add(edge.y.mul(0.14)).sub(0.5).abs()
  const opening = along.min(along.sub(0.32).abs()).smoothstep(0.035,0.155).oneMinus()
  const spill = opening.mul(edge.y.smoothstep(0,0.58).oneMinus())
  const contactShade = edge.x.min(edge.y).smoothstep(0.025,0.19).mul(0.74).add(0.26)
  floorMat.colorNode = texture(wood, grain).rgb.mul(contactShade.mul(2.25).add(spill.mul(vec3(9,10,11))))
  floorMat.normalNode = normalMap(texture(woodN, grain), vec2(0.53))
  finishes.set(floorboards, floorMat)
  const wool = new MeshStandardNodeMaterial({ name: 'Cottage rug', roughness: 1 })
  const border = edge.x.min(edge.y)
  const motif = uv().mul(vec2(9,7)).fract().sub(0.5).abs()
  const thread = motif.x.add(motif.y).sub(0.38).abs().smoothstep(0.02,0.085).oneMinus()
  const band = border.sub(0.093).abs().smoothstep(0.008,0.015).oneMinus()
  const nap = texture(render, uv().mul(3)).r.mul(1.5).add(0.48)
  wool.colorNode = nap.mul(thread.mul(0.48).add(band.mul(0.9)).add(0.94))
  finishes.set(carpet, wool)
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
  // Local contact shadows under projecting joinery. Keep the open cottage bays clear.
  const recess = new T.PlaneGeometry()
  const occlusion = new MeshBasicNodeMaterial({ name: 'Facade contact', transparent: true, depthWrite: false, color: 0x130f09 })
  const falloff = edge.x.smoothstep(0, 0.19).mul(edge.y.smoothstep(0, 0.18))
  occlusion.opacityNode = falloff.pow2().mul(stain.mul(0.32).add(0.45))
  finishes.set(recess, occlusion)
  // Light from the side windows rakes across worn limewash above the stone plinth.
  const lining = block.clone()
  const limewash = new MeshStandardNodeMaterial({ roughness: 0.95 })
  const bounce = edge.x.smoothstep(0, 0.46).oneMinus().mul(edge.y.smoothstep(0, 0.32))
  const patina = mix(rubble, lime, lime.r.smoothstep(0.14, 0.28))
  limewash.colorNode = patina.mul(reveal.mul(0.72).add(0.34).add(bounce.mul(vec3(2.4,2.7,3.2))))
  limewash.normalNode = normalMap(texture(stoneN, stoneUV), vec2(0.25))
  finishes.set(lining, limewash)
  // Candle spill stays on the chimney breast, with no scene-wide light pass.
  const chimney = block.clone()
  const soot = new MeshStandardNodeMaterial({ roughness: 0.94 })
  const dist = uv().x.sub(0.5).abs().sub(0.43).mul(1.88).pow2().add(uv().y.sub(0.35).mul(1.6).pow2())
  soot.colorNode = rubble.mul(0.67)
  soot.emissiveNode = rubble.mul(vec3(0.26,0.098,0.028)).mul(edge.x.smoothstep(0,0.063)).div(dist.mul(4).add(0.065))
  soot.normalNode = masonry.normalNode
  finishes.set(chimney, soot)
  // Charred openings share a single draw. The uneven glow falls away inside the jambs.
  const breach = block.clone()
  const embers = new MeshBasicNodeMaterial()
  embers.name = 'Scorched windows'
  const heat = lime.r.mul(1.7).add(stain.mul(0.85)).add(uv().y.mul(0.31)).smoothstep(0.32, 1.15)
  const wave = fireTime.mul(8).add(p.x.mul(4)).add(p.y)
  const flicker = wave.sin().mul(0.18).add(wave.mul(2.7).sin().mul(0.1)).add(0.68)
  embers.colorNode = vec3(0.015, 0.009, 0.006).add(
    vec3(0.72, 0.145, 0.019).mul(heat.pow2()).mul(flicker).mul(reveal).mul(edge.x.smoothstep(0, 0.42)))
  finishes.set(breach, embers)
  // Light reflected through the broken windows falls on the scattered rafters and lime.
  const firelight = vec3(1,0.38,0.12).mul(flicker).mul(fromBay.smoothstep(0,3.8).oneMinus())
  // Bounce from the exposed loft fades across the first intact slate courses.
  const loft = vec3(0.58, 0.125, 0.021).mul(flicker).mul(fromFire.smoothstep(0.32, 2.7).oneMinus().pow2())
  shingles.emissiveNode = loft.mul(slateTone.r.mul(1.75).add(0.32)).mul(n.y.abs().mul(-0.71).add(1))
  boards.emissiveNode = firelight.mul(boards.colorNode).mul(0.18)
    .add(loft.mul(p.y.smoothstep(25.5, 27)).mul(boards.colorNode.r.mul(3).add(0.12)))
  masonry.emissiveNode = firelight.mul(masonry.colorNode).mul(0.21)
  // Gather the linen at the tie, leaving the hem free to flare over the sill.
  const panel = new T.PlaneGeometry(1, 1, 24, 10)
  const folds = panel.attributes.position
  for (let i = 0; i < folds.count; i++) {
    const u = folds.getX(i), v = folds.getY(i)
    const pull = Math.exp(-21 * (v + 0.14) ** 2)
    const pleat = Math.sin(21 * u + 0.54 * v + 1.8 * v * v)
    folds.setXYZ(i, u * (1 - pull * 0.61) + pull * 0.21, v + pleat * (0.5 - v) * 0.008,
      0.036 * pleat + 0.014 * Math.sin(8 * u + v))
  }
  panel.computeVertexNormals()
  const linen = new MeshStandardNodeMaterial({ roughness: 1, side: T.DoubleSide })
  const selvedge = edge.x.sub(0.08).abs().smoothstep(0.012,0.034)
  linen.colorNode = nap.mul(selvedge.mul(0.63).add(0.43))
  finishes.set(panel, linen)
  const flame = new T.SphereGeometry(0.5, 8, 6)
  finishes.set(flame, new T.MeshBasicMaterial({ color: 0xffebbc, toneMapped: false }))
  function furnish(room: (typeof rooms)[number], y: number, h: number, paint: number, wallGeo: T.BufferGeometry) {
    const { home: [x, z, w, d], jamb, wall, table, cupboard, hearth } = room
    const oak = 0xa37f5a, dark = 0x6b5240, iron = 0x38312a
    const ceiling = 2.81, floor = y + 0.10
    // House walls return around real window reveals. The windows keep their exterior joinery.
    piece(x, y + (h + ceiling) / 2, z, w * 2, h - ceiling, d * 2, paint, 0, wallGeo)
    piece(x, y + ceiling - 0.04, z, 2 * w - 2 * wall, 0.08, 2 * d - 2 * wall, 0xb8aa93, 0, plaster)
    piece(x, floor - 0.18, z, 2 * w - 0.03, 0.36, 2 * d - 0.03, 0xb39a80, 0, floorboards)
    for (let i = -3; i <= 3; i++)
      piece(x + i * 1.27, y + ceiling - 0.17, z, 0.19, 0.21, 2 * (d - wall), dark, 0, joinery)
    for (const sign of [-1, 1]) {
      const side = x + sign * (w - wall / 2), edge = z + sign * (d - wall / 2)
      piece(side, y + ceiling / 2, z, wall, ceiling, 2 * (d - wall), paint, 0, wallGeo)
      piece(side, y + 0.27, z, wall + 0.09, 0.54, 2 * (d - wall), 0x928879, 0, block)
      piece(x + sign * (w - wall - 0.007), y + 1.65, z, 0.014, 2.18, 2 * (d - wall), 0xe2ccb2, 0, lining)
      const bay = (a: number, b: number, lo: number, hi: number, tint = paint, geo = wallGeo) =>
        piece(x + (a + b) / 2, y + (lo + hi) / 2, edge, b - a, hi - lo, wall, tint, 0, geo)
      bay(-w, w, 2.48, ceiling)
      bay(-jamb, jamb, sign > 0 ? 2.18 : 0, 2.48)
      for (const dir of [-1, 1]) {
        const mid = w * 0.64, cx = x + dir * mid
        const segment = (a: number, b: number, bottom: number, top: number) =>
          bay(dir < 0 ? -b : a, dir < 0 ? -a : b, bottom, top)
        segment(jamb, mid - 0.58, 0, 2.48)
        segment(mid + 0.58, w, 0, 2.48)
        segment(mid - 0.58, mid + 0.58, 0, 0.94)
        const rail = edge - sign * (wall / 2 + 0.106)
        piece(cx, y + 2.512, rail, 1.58, 0.034, 0.034, dark, 0, joinery)
        for (const end of [-1, 1]) {
          piece(cx + end * 0.72, y + 2.512, rail + sign * 0.053, 0.055, 0.06, 0.116, dark, 0, joinery)
          const shade = x < 0 ? 0xb08e73 : 0x88968d
          piece(cx + end * 0.51, y + 1.764, rail, 0.425, 1.49, 1, shade, 0, panel, end > 0 ? 0 : Math.PI)
          piece(cx + end * 0.60, y + 1.555, rail, 0.195, 0.054, 0.101, 0x906235, 0, joinery)
        }
        piece(cx, y + 0.92, edge - sign * 0.09, 1.36, 0.09, 0.56, sill)
        piece(x + dir * (w + jamb) / 2, y + 0.27, edge, w - jamb, 0.54, wall + 0.09, 0x928879, 0, block)
      }
    }

    // Oak dresser rail with blue-rimmed faience above the table.
    const left = x - w + wall, back = z - d + wall
    piece(left + 0.063, y + 0.15, z, 0.036, 0.18, 2 * (d - wall - 0.045), dark, 0, joinery)
    piece(left + 0.06, y + 0.55, z, 0.12, 0.045, 2 * (d - wall), oak, 0, joinery)
    piece(left + 0.02, y + 1.83, z, 0.04, 0.5, 2.1, dark, 0, joinery)
    for (const level of [1.58, 2.08])
      piece(left + 0.09, y + level, z, 0.18, 0.055, 2.22, oak, 0, joinery)
    for (const sign of [-1, 1])
      piece(left + 0.08, y + 1.83, z + sign, 0.16, 0.44, 0.06, oak, 0, joinery)
    for (let i = -2; i <= 2; i++) {
      const size = 0.33 - Math.abs(i) * 0.04 + 0.027 * Math.sin(i * 7 + x), at = z + i * 0.38
      const disc = (offset: number, scale: number, tint: number) =>
        piece(left + offset, y + 1.608 + size / 2, at, size * scale, 0.012, size * scale, tint, Math.PI / 2, round, Math.PI / 2)
      disc(0.046, 1, 0xcab798)
      disc(0.058, 0.92, x < 0 ? 0x67513b : 0x345676)
      disc(0.07, 0.78, 0xcab798)
    }
    piece(left + 0.097, y + 1.66, z, 0.042, 0.032, 2, oak, 0, joinery)
    // A peg rail with blackened copper pans beside the plate rack.
    const rack = z + (x > 0 ? 1.84 : -1.75)
    piece(left + 0.042, y + 1.87, rack, 0.066, 0.105, 1.06, oak, 0, joinery)
    for (const i of [-1, 0, 1]) {
      const at = rack + i * 0.34, size = 0.265 + i * 0.055, length = 0.37 + i * 0.067
      piece(left + 0.106, y + 1.87, at, 0.10, 0.023, 0.023, dark, 0, joinery)
      piece(left + 0.11, y + 1.89 - length / 2, at, 0.022, length, 0.04, iron, 0, trim)
      piece(left + 0.105, y + 1.89 - length, at, size, 0.09, size, 0xb07347, Math.PI / 2, round, Math.PI / 2)
      piece(left + 0.151, y + 1.89 - length, at, size * 0.82, 0.008, size * 0.82, 0x51392d, Math.PI / 2, round, Math.PI / 2)
    }
    // Small carved cross beside the hearth.
    piece(x + 1.58, y + 1.78, back + 0.024, 0.066, 0.53, 0.048, dark, 0, joinery)
    piece(x + 1.58, y + 1.87, back + 0.025, 0.34, 0.065, 0.05, dark, 0, joinery)

    const [tx, tz, tw] = table
    piece(tx, y + 0.9, tz, tw * 2, 0.095, 1.04, oak, 0, joinery)
    for (const i of [-1, 1]) {
      piece(tx, y + 0.54, tz + i * 0.84, tw * 1.92, 0.086, 0.34, oak, 0, joinery)
      for (const j of [-1, 1]) {
        piece(tx + j * 0.84, y + 0.48, tz + i * 0.36, 0.106, 0.76, 0.106, dark, 0, joinery)
        piece(tx + j * 0.74, y + 0.30, tz + i * 0.84, 0.12, 0.4, 0.24, dark, 0, joinery)
      }
    }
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
    const [cx, cz, cw, cd] = cupboard
    for (const sign of [-1, 1])
      piece(cx, y + 1.1, cz + sign * (cd - 0.055), cw * 2, 2.12, 0.11, dark, 0, joinery)
    piece(cx + 0.3, y + 1.1, cz, 0.11, 2.12, cd * 2, dark, 0, joinery)
    piece(cx, y + 0.5, cz, 0.64, 0.85, cd * 2, oak, 0, joinery)
    for (const sign of [-1, 1]) {
      piece(cx - 0.33, y + 0.52, cz + sign * 0.54, 0.04, 0.70, 1.06, dark, 0, joinery)
      piece(cx - 0.35, y + 0.52, cz + sign * 0.54, 0.022, 0.57, 0.92, oak, 0, joinery)
      piece(cx - 0.38, y + 0.69, cz + sign * 0.11, 0.054, 0.05, 0.05, 0xc09858, 0, trim)
    }
    for (let i = 0; i <= 3; i++) {
      const shelf = y + 0.94 + 0.41 * i
      piece(cx, shelf, cz, 0.74, 0.07, cd * 2, oak, 0, joinery)
      if (i === 3) break
      // Lidded stoneware in the gaps left by the books.
      const jar = cz + (i === 0 ? 0.64 : -0.71), height = 0.192 + 0.024 * i
      piece(cx - 0.16, shelf + 0.035 + height / 2, jar, 0.20, height, 0.20, cream, 0, round)
      piece(cx - 0.16, shelf + 0.046 + height, jar, 0.216, 0.024, 0.216, rim, 0, round)
      piece(cx - 0.16, shelf + 0.074 + height, jar, 0.05, 0.032, 0.05, rim, 0, round)
      for (let j = 0; j < 8; j++) {
        const height = 0.19 + 0.13 * Math.sin(x + 13 * j + 2 * i) ** 2
        piece(cx - 0.13, shelf + 0.035 + height / 2, cz + (j - 3.5) * 0.098 + 0.48 * (i - 1),
          0.28, height, 0.092, [0x754435, 0xa18e6b, 0x4b5947, 0x4e4842][(i + j) % 4], 0, joinery)
      }
    }
    const [hx, hz, hw, hd] = hearth
    piece(hx, y + 0.18, hz, hw * 2, 0.16, hd * 2, 0x8f8270)
    piece(hx, y + 0.72, hz - 0.37, 1.47, 0.92, 0.12, 0x292320)
    for (const i of [-1, 1])
      piece(hx + 0.78 * i, y + 0.73, hz - 0.14, 0.32, 0.96, 0.58, 0x968875, 0, block)
    piece(hx, y + 1.99, hz - 0.15, 1.88, 1.6, 0.56, 0xb4a794, 0, chimney)
    piece(hx, y + 1.27, hz + 0.012, 2.04, 0.14, 0.78, oak, 0, joinery)
    for (let i = -4; i <= 4; i++)
      piece(hx + i * 0.13, y + 0.43, hz + 0.11, 0.028, 0.36, 0.028, iron)
    piece(hx, y + 0.51, hz + 0.11, 1.15, 0.036, 0.036, iron)
    // A brass mantel clock, two wax tapers and the unburnt logs.
    const shelfZ = hz + 0.25
    const clockX = hx + (x < 0 ? -0.29 : 0.32)
    piece(clockX, y+1.342, shelfZ, 0.98, 1, 0.31, 0xffffff, 0, contact)
    piece(clockX, y+1.38, shelfZ, 0.54, 0.08, 0.22, dark, 0, joinery)
    piece(clockX, y+1.59, shelfZ, 0.41, 0.18, 0.41, 0x866038, Math.PI/2, round)
    piece(clockX, y+1.59, shelfZ+0.085, 0.385, 0.022, 0.385, 0xd3a053, Math.PI/2, round)
    piece(clockX, y+1.59, shelfZ+0.094, 0.35, 0.008, 0.35, 0x442d1a, Math.PI/2, round)
    piece(clockX, y+1.59, shelfZ+0.093, 0.337, 0.012, 0.337, 0xe9d3a2, Math.PI/2, round)
    for (let hour = 0; hour < 12; hour++) {
      const angle = hour * Math.PI/6, size = hour % 3 ? 0.009 : 0.017
      piece(clockX + Math.sin(angle)*0.143, y+1.59+Math.cos(angle)*0.143, shelfZ+0.099,
        size, 0.008, size, iron, Math.PI/2, round)
    }
    piece(clockX, y+1.59, shelfZ+0.112, 0.026, 0.01, 0.026, 0xc09858, Math.PI/2, round)
    piece(clockX, y+1.65, shelfZ+0.105, 0.012, 0.13, 0.012, iron, 0, joinery)
    piece(clockX-0.04, y+1.59, shelfZ+0.105, 0.094, 0.02, 0.012, iron, 0, joinery)
    for (const side of [-1, 1]) {
      const at = hx + side*0.81
      piece(at, y+1.342, shelfZ, 0.31, 1, 0.27, 0xffffff, 0, contact)
      piece(at,y+1.354,shelfZ,0.143,0.028,0.143,0x826439,0,round)
      piece(at,y+1.44,shelfZ,0.037,0.15,0.037,0x836039,0,round)
      piece(at,y+1.52,shelfZ,0.084,0.046,0.084,0xa4814c,0,round)
      piece(at,y+1.63+0.017*side,shelfZ,0.044,0.21+0.034*side,0.044,0xf6dbad,0,round)
      piece(at, y+1.758+0.034*side, shelfZ, 0.019, 0.049, 0.019, 0xfff4d1, 0, flame)
      piece(hx,y+0.35,hz-0.14+0.096*side,0.18,0.99,0.18,0x49372b,Math.PI/2,round,Math.PI/2)
    }
    const rug = x < 0 ? 0x69382d : 0x3d504b
    const [rx, rz, rw, rd] = room.rugBounds
    piece(rx, floor + 0.0085, rz, rw * 2, 0.017, rd * 2, rug, 0, carpet)
    for (const sign of [-1, 1]) {
      piece(x + 0.41 + sign * 1.35, floor + 0.02, z + 0.29, 0.055, 0.009, 2.14, sill)
      piece(x + 0.41, floor + 0.02, z + 0.29 + sign * 1.04, 2.64, 0.009, 0.055, sill)
    }
  }
  for (const { house, y, nave, h, style, grey, span, rise, burning } of buildings) {
    await pace()
    const [x, z, width, depth] = house
    const room = rooms.find((r) => r.home === house)
    // Face the long wall toward the lane, keeping the collision rectangle axis-aligned.
    const turn = !nave && depth > width
    const w = turn ? depth : width, d = turn ? width : depth
    if (turn) quarterTurn = new T.Matrix4().makeRotationY(Math.PI / 2).setPosition(x - z, 0, z + x)
    const paint = [0xcac4b7, 0xe5decd, 0xc2baab, 0xc6c3bc][style]
    const shutter = shutters[style]
    const tile = grey ? slate : 0xdf8665
    const wallGeo = nave || style % 2 ? block : plaster
    if (room) furnish(room, y, h, paint, wallGeo)
    else {
      piece(x, y + h / 2 - 1, z, 2 * w, h + 2, 2 * d, paint, 0, wallGeo)
      piece(x, y - 0.25, z, w * 2 + 0.16, 1.6, d * 2 + 0.16, 0x928879, 0, block)
    }
    // The church ridge runs from the bell tower to the chancel.
    const length = nave ? d : w, yaw = nave ? Math.PI / 2 : 0
    if (burning) {
      // Leave the loft hollow so the broken courses reveal a recessed floor.
      for (const side of [-1, 1])
        piece(x + side * (length - 0.14), y + h, z, 0.28, rise, span, paint, 0, gable)
      piece(x, y+h, z, length*2, 0.12, span*2, 0x241c17, 0, joinery)
    } else piece(x, y + h, z, 2 * length, rise, span, paint, 0, gable, yaw)
    // Recessed timber verge boards run down both slopes of each gable.
    if (!nave) for (const side of [-1, 1]) for (const end of [-1, 1]) {
      const rake = end * Math.atan(rise / span)
      piece(x + side * (w + 0.085), y + h + rise/2 - 0.18, z + end * d/2,
        0.2, 0.2, Math.hypot(span, rise) + 0.5, 0x534839, rake, joinery)
    }
    // Alternate the long face of the stones around each return.
    const courses = Math.round(h / 0.42)
    for (const side of [-1, 1]) for (const end of [-1, 1]) {
      const cx = x + side * w, cz = z + end * d
      for (let row = 0; row < courses; row++) {
        const wear = Math.sin(cx * 15 + cz + row * 17)
        const a = row % 2 ? 0.31 : 0.49, b = 0.8 - a
        const lip = 0.065 + 0.017 * wear
        piece(cx - side * (a/2 - lip), y + (row + 0.5) * h/courses,
          cz - end * (b/2 - lip), a, h/courses - 0.013, b,
          row === 0 ? 0x8d8473 : wear > 0 ? 0xb4ab99 : 0xa79d8d, 0, corner, wear * 0.031)
      }
    }
    piece(x, y + h + rise + 0.13, z, length * 2 + 0.76, 0.16, 0.36, tile, 0, roof, yaw)
    for (const sign of [-1, 1]) {
      const edge = z + sign * d
      if (burning && sign === 1) {
        const angle = Math.atan(rise / span)
        const slope = Math.cos(angle)
        const strips = Math.round((2 * length + 0.6) / 0.23)
        const width = (2 * length + 0.6) / strips
        for (let i = 0; i < strips; i++) {
          const offset = (i + 0.5 - strips / 2) * width
          const cut = missingSlate(x, offset, span)
          const at = (span + cut) / 2
          piece(x + offset, y + h + rise * (1 - at/span), z + at, width,
            0.23, (span - cut) / slope + 0.75, tile, angle, roof)
          if (!cut) continue
          // Loose slates tilt into the breach, overlapping the last intact course.
          const wear = Math.sin(i * 71 + x)
          const lip = cut - 0.27
          piece(x + offset, y + h + rise * (1 - lip/span) + 0.16, z + lip,
            width * 1.08, 0.055, 0.42, tile, angle + wear * 0.42, roof, wear * 0.26)
          if (i % 3) continue
          // Vary the snapped ends, anchoring each timber under the eaves.
          const end = Math.max(0, cut * (0.36 + wear * 0.42))
          const mid = (end + span) / 2
          piece(x + offset, y + h + rise * (1 - mid/span) - 0.15, z + mid,
            0.13, 0.17, (span - end) / slope, 0x38271c, angle, joinery)
          piece(x + offset + 0.03, y + h + rise * (1 - end/span) - 0.16, z + end,
            0.045, 0.09, 0.36, 0x70462c, angle + wear * 0.23, joinery, wear * 0.18)
        }
      } else piece(
        nave ? x + (sign * w) / 2 : x,
        y + h + rise / 2,
        nave ? z : z + (sign * d) / 2,
        length * 2 + 0.6,
        0.23,
        Math.hypot(span, rise) + 0.75,
        tile,
        sign * Math.atan(rise / span),
        roof,
        yaw,
      )
      if (nave) {
        const side = x + sign * w
        piece(side, y + h - 0.25, z, 0.53, 0.27, 2 * d + 0.46, 0xafa999)
        for (const bay of [-8.55, -3, 3, 8.55]) {
          piece(side, y + 3.5, z + bay, 0.89, 7, 0.67, sill)
          piece(side, y + 0.72, z + bay, 1.16, 1.48, 0.79, 0x978e7c)
          piece(side, y + 7.03, z + bay, 1.03, 0.21, 0.81, 0xaaa397)
        }
        for (const bay of [-2, 0, 2]) {
          piece(x + sign * w, y + 3.97, z + bay * 3, 0.25, 4.86, 1.6, 0xbeb7ae)
          piece(x + sign * (w + 0.13), y + 3.97, z + bay * 3, 0.08, 4.52, 1.26, glass, 0, panes)
          piece(x + sign * (w + 0.18), y + 3.97, z + bay * 3, 0.08, 4.52, 0.083, sill)
        }
        continue
      }
      piece(x, y + h - 0.18, edge, w * 2 + 0.55, 0.18, 0.48, 0x6c6051, 0, joinery)
      piece(x, y + h - 0.36, edge, w * 2 + 0.19, 0.12, 0.35, 0xafa999)
      const shadeBay = (cx: number, cy: number, width: number, height: number) =>
        piece(cx, cy, edge + sign * 0.012, width, height, 1, 0xffffff, 0, recess, sign < 0 ? Math.PI : 0)
      shadeBay(x, y + h - 0.48, w * 2, 0.96)
      // Fascia shadow and weathered drainpipe with iron retaining straps.
      piece(x, y + h - 0.3, edge + sign * 0.22, w * 2 + 0.42, 0.105, 0.14, 0x3f3d38, 0, joinery)
      const pipe = x + sign * (w - 0.43)
      piece(pipe, y + h/2 - 0.16, edge + sign * 0.152, 0.1, h - 0.28, 0.105, 0x454843, 0, corner)
      for (let dy = 0.54; dy < h - 0.3; dy += 1.8)
        piece(pipe, y + dy, edge + sign * 0.112, 0.16, 0.057, 0.25, 0x38342f)
      // Give sealed farmhouses a cart entrance or an asymmetric two-bay frontage.
      const plan = room || burning ? 0 : Math.abs(Math.round(x * 3 + z)) % 4
      for (let level = 0; level < h - 2; level += 3) {
        for (const bay of [-1, 0, 1]) {
          if (plan === 3 && bay === 0) continue
          if (plan === 1 && bay <= 0) {
            if (bay === 0) continue
            const mid = x - 0.36 * w, half = level ? 0.66 : 1.32
            const cy = y + (level ? 4.53 : 1.38), height = level ? 1.48 : 2.76
            shadeBay(mid, cy - 0.03, half * 2 + 1.58, height + 1.57)
            piece(mid, cy + height / 2 + 0.12, edge + sign * 0.1,
              half * 2 + 0.52, 0.24, 0.38, 0x8e7258, 0, joinery)
            for (const side of [-1, 1]) {
              const at = mid + side * half / 2
              piece(mid + side * (half + 0.09), cy, edge + sign * 0.09, 0.18, height, 0.32, sill, 0, corner)
              piece(at, cy, edge + sign * 0.068, half - 0.018, height, 0.14, 0x926345, 0, joinery)
              for (const row of [-1, 1]) {
                const strap = cy + row * height * 0.32
                piece(at + side * half * 0.08, strap, edge + sign * 0.15, half * 0.85, 0.092, 0.052, 0x564a3e, 0, joinery)
                for (const stud of [-0.23, 0.39])
                  piece(at + side * half * stud, strap, edge + sign * 0.178, 0.041, 0.041, 0.033, 0x887764, 0, joinery)
              }
              if (!level) piece(mid + side * 0.128, cy - 0.1, edge + sign * 0.162, 0.057, 0.28, 0.08, 0x645246, 0, joinery)
            }
            continue
          }
          const door = level === 0 && bay === (plan === 3 ? -1 : plan === 2 ? 1 : 0)
          const cx = x + bay * w * (plan === 3 ? 0.46 : 0.64),
            cy = y + level + (door ? 1 : 1.71)
          const out = (d: number) => edge + sign * d
          const top = cy + (door ? 1.18 : 0.77)
          const broken = burning && sign === 1 && bay === -1
          const frame = broken ? 0x483629 : 0xeadfc9
          const open = room && level === 0
          if (open && door && sign < 0) continue
          if (!open) shadeBay(cx, cy, door ? 2.51 : Math.min(2.94, w * 0.7), door ? 3.9 : 3.04)
          if (!open) piece(
            cx,
            cy,
            out(0.048),
            1.16,
            door ? 2.36 : 1.54,
            0.11,
            door ? 0xad8263 : broken ? (level ? 0xffffff : 0xcba890) : glass,
            0,
            door ? joinery : broken ? breach : Math.sin(cx * 2.3 + z + level) > -0.3 ? curtained : panes,
          )
          piece(cx, top + 0.105, out(0.12), 1.63, 0.21, 0.44, sill, 0, corner)
          piece(cx, top - 0.018, out(0.112), 1.17, 0.042, 0.13, 0x524b40, 0, joinery)
          for (const side of [-1, 1]) {
            piece(cx + side * 0.65, cy, out(0.103), 0.16, door ? 2.36 : 1.54, 0.32, sill, 0, corner)
            piece(cx + side * 0.55, cy, out(0.121), 0.056, door ? 2.36 : 1.54, 0.06, frame)
          }
          if (door) {
            piece(cx, y + 0.063, out(0.25), 1.53, 0.18, 0.68, 0x928579)
            if (open) {
              piece(cx + 1.29, cy + 0.17, out(0.31), 1.14, 2.1, 0.09, 0x997350, 0, joinery)
              piece(cx + 1.66, cy + 0.13, out(0.39), 0.13, 0.07, 0.08, 0x3f362b)
              for (const dy of [-0.52, 0.74])
                piece(cx + 1.29, cy + dy, out(0.37), 1.06, 0.09, 0.06, 0x66432e, 0, joinery)
              continue
            }
            piece(cx + 0.35, cy, out(0.13), 0.13, 0.07, 0.08, 0x3f362b)
            for (const dy of [-0.62, 0.62])
              piece(cx, cy + dy, out(0.13), 1.06, 0.1, 0.06, 0x775941, 0, joinery)
          } else {
            if (broken) {
              // Only the ends of the charred casement survive under the roof breach.
              piece(cx, cy + 0.51, out(0.122), 0.054, 0.52, 0.063, frame)
              piece(cx + (level ? -0.33 : 0.33), cy - 0.26, out(0.122), 0.46, 0.039, 0.06, frame)
              piece(cx, cy - 0.64, out(0.122), 0.054, 0.26, 0.063, frame)
            } else {
              piece(cx, cy, out(0.122), 0.054, 1.54, 0.063, frame)
              for (const dy of [-0.26, 0.26]) piece(cx, cy + dy, out(0.122), 1.12, 0.032, 0.06, frame)
            }
            piece(cx, cy - 0.84, out(0.15), 1.6, 0.14, 0.46, sill)
            for (const side of [-1, 1]) {
              if (broken && side === 1) continue
              const swing = 0.07 + 1.28 * Math.sin(cx * 9 + cy + side * 2 + z) ** 8
              const angle = -side * sign * swing
              const sx = cx + side * (0.74 + 0.27 * Math.cos(swing))
              const depth = 0.08 + 0.27 * Math.sin(swing)
              piece(sx, cy, out(depth), 0.54, 1.54, 0.095, shutter, 0, joinery, angle)
              for (const dy of [-0.5, 0.5])
                piece(sx + sign * 0.061 * Math.sin(angle), cy + dy, out(depth + 0.061 * Math.cos(angle)),
                  0.54, 0.064, 0.036, 0x39342c, 0, joinery, angle)
            }
          }
        }
      }
      const end = x + sign * w, loft = y + h + 0.62
      piece(end, loft, z, 0.15, 0.96, 0.71, glass, 0, panes)
      for (const side of [-1, 1]) {
        piece(end + sign * 0.08, loft, z + side * 0.38, 0.19, 0.98, 0.084, 0x836f57, 0, joinery)
        piece(end + sign * 0.09, loft + side * 0.53, z, 0.28, 0.12, 1.02, sill, 0, corner)
      }
      piece(end + sign * 0.09, loft, z, 0.043, 0.96, 0.038, 0xb5a690, 0, trim)
      for (const offset of [-0.16, 0.16])
        piece(end + sign * 0.09, loft + offset, z, 0.043, 0.034, 0.69, 0xb5a690, 0, trim)
    }
    if (!nave) {
      const cx = x + w - 0.82
      piece(cx, y + h + rise, z, 0.79, 2.25, 0.84, 0xb7947c, 0, block)
      piece(cx, y + h + rise + 1.15, z, 0.96, 0.22, 1, 0x544b44)
    }
    quarterTurn = undefined
  }
  // Square bell tower above the nave, louvres on each face.
  const [tx, tz] = church,
    ty = ground(tx, tz),
    front = tz + 7.03
  piece(tx, ty + 7, front, 5.4, 16, 5.4, 0xccc7ba, 0, block)
  piece(tx, ty + 20, front, 6.2, 10, 6.2, slate, 0, spire)
  for (const h of [8, 11, 15]) piece(tx, ty + h, front, 5.86, 0.38, 5.86, 0x736c60)
  for (const side of [-1, 1]) {
    for (const offset of [-0.85, 0.85]) {
      piece(tx + offset, ty + 13, front + side * 2.71, 0.8, 2.38, 0.16, glass)
      piece(tx + side * 2.71, ty + 13, front + offset, 0.16, 2.38, 0.8, glass)
    }
    // Deep mortar joints and slightly uneven courses give the buttresses a stepped profile.
    const pier = tx + side * 2.55
    piece(pier, ty + 5, front + 2.58, 0.65, 10, 0.66, 0x534f45)
    for (let course = 0; course < 25; course++) {
      const foot = course < 2 ? 0.14 : course < 9 ? 0.055 : 0
      const tone = [0xbab4a4, 0xb2ac9d, 0xb6af9c, 0xa7a296][
        (course * 7 + side + Math.floor(course / 4) + 1) % 4
      ]
      piece(
        pier,
        ty + course * 0.4 + 0.19,
        front + 2.61,
        0.73 + foot,
        0.383,
        0.73 + foot + 0.052 * Math.sin(course * 35),
        course < 2 ? 0x837964 : tone,
      )
    }
  }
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
  // Paired weathered oak leaves sit behind a dark timber jamb.
  piece(tx, ty + 1.77, front + 2.76, 2.86, 3.78, 0.32, 0x987f6e, 0, joinery)
  piece(tx, ty + 1.76, front + 2.93, 2.48, 3.53, 0.048, 0x221e1c)
  const iron = 0x302b28
  for (const side of [-1, 1]) {
    for (let board = 0; board < 7; board++) {
      const tone = [0xb49e88, 0xa88d77, 0xb8a48b, 0xa89074]
      piece(
        tx + side * (0.11 + board * 0.17),
        ty + 1.74,
        front + 2.986,
        0.163,
        3.51,
        0.096,
        tone[(board + side + 1) % 4],
        0,
        joinery,
      )
    }
    for (const h of [0.57, 1.81, 3.05]) {
      piece(tx + side * 0.77, ty + h, front + 3.045, 0.88, 0.076, 0.054, iron)
      piece(tx + side * 1.17, ty + h, front + 3.072, 0.057, 0.176, 0.063, iron)
      for (const bolt of [0.37, 0.66, 1.07])
        piece(tx + side * bolt, ty + h, front + 3.077, 0.041, 0.041, 0.024, 0x867565)
    }
    for (const h of [1.03, 1.32]) piece(tx + side * 0.13, ty + h, front + 3.075, 0.06, 0.06, 0.12, iron)
    piece(tx + side * 0.13, ty + 1.175, front + 3.135, 0.044, 0.333, 0.042, 0x564c41)
  }
  // A shallow stone flat arch tops the recessed four-light window.
  const wy = ty + 5.56
  piece(tx, wy, front + 2.71, 1.36, 2.61, 0.12, 0x4f4d47)
  piece(tx, wy, front + 2.78, 1.11, 2.31, 0.045, glass, 0, panes)
  for (const side of [-1, 1]) {
    for (let i = 0; i < 6; i++)
      piece(tx + side * 0.62, wy - 0.975 + 0.39 * i, front + 2.78, 0.16, 0.38, 0.26, 0x8f8b7c)
    piece(tx + side * 0.294, wy, front + 2.815, 0.025, 2.3, 0.034, 0x696760)
  }
  for (let i = -2; i <= 2; i++)
    piece(tx + i * 0.278, wy + 1.27, front + 2.81, 0.27, i === 0 ? 0.34 : 0.24, 0.31, 0x9f9a89)
  for (const dy of [-0.73, -0.32, 0.71]) piece(tx, wy + dy, front + 2.815, 1.1, 0.027, 0.027, 0x696760)
  piece(tx, wy - 1.21, front + 2.82, 1.47, 0.19, 0.36, 0xa79d8a)
  piece(tx, wy, front + 2.842, 0.134, 2.3, 0.135, 0xb8ae98)
  piece(tx, wy + 0.222, front + 2.854, 1.1, 0.135, 0.14, 0xb8ae98)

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
  piece(tx, ty + 25, front, 0.13, 2.45, 0.14, 0x211c17)
  piece(tx, ty + 25.35, front, 1.46, 0.14, 0.13, 0x211c17)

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
    mesh.castShadow = mesh.receiveShadow = geo !== contact && geo !== recess && geo !== flame
    group.add(mesh)
  }
  await pace()
  dressVillage(group, ground, props.scene, boards, masonry)
  group.add(ctx.add(await hedgeCells(ctx, bush.scene, oak.scene, ground, masonry, pace)))
  return group
}
