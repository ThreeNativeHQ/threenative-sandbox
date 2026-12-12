import { addFerns } from './fern.js'
import { dressVillage } from './village-props.js'
import * as T from 'three'
import { MeshLambertNodeMaterial, MeshStandardNodeMaterial, type Node } from 'three/webgpu'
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
  vec2,
  vec3,
} from 'three/tsl'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { InstancedModel } from '@threenative/core'
import { houses, church, churchyard, graves, market, lookout, roads, villages, isLane } from './inland-layout.js'

// Two reversible bends keep the hedgerows on the same field edges as the baked soil.
const bendEast = (v: number) => Math.sin(v * 0.031) * 7
const bendSouth = (u: number) => Math.sin(u * 0.038) * 4.4

// Bake parcel boundaries and worn lanes into the ground itself so no decal floats on a slope.
export function farmland(land: Node<'vec3'>, gravel: T.Texture) {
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
      const v = z - 0.1 * x,
        a = (x + 0.16 * z - bendEast(v)) / 51,
        b = (v - bendSouth(a * 51)) / 37
      const k = Math.floor(a) * 17 + Math.floor(b) * 19 + Math.floor(a) * Math.floor(b) * 13
      // Bake a grassy bank and contact shade along the same boundaries as the hedge meshes.
      const margin = Math.min(51 * Math.abs(a - Math.round(a)), 37 * Math.abs(b - Math.round(b)))
      const bank = T.MathUtils.smoothstep(margin, 0.08, 1.55)
      const tint = crops[((k % crops.length) + crops.length) % crops.length]
      const furrow = k & 1 ? 0.86 + 0.14 * Math.cos(a * 170) : 1
      for (let n = 0; n < 3; n++) data[offset + n] = T.MathUtils.lerp(crops[2][n] * 0.62, tint[n] * furrow, bank)
    }
  // Bake contact shade where the building footprints meet the ground.
  for (const [x, z, w, d] of [...houses, church, market]) {
    const cx = (x + 320) / size,
      cy = (-89 - z) / size
    for (let j = Math.floor(cy - (d + 2) / size); j < cy + (d + 2) / size; j++)
      for (let i = Math.floor(cx - (w + 2) / size); i < cx + (w + 2) / size; i++) {
        const edge = Math.max(Math.abs(i - cx) * size - w, Math.abs(j - cy) * size - d)
        const ao = 0.32 + 0.68 * T.MathUtils.smoothstep(edge, -0.25, 1.4)
        for (let n = 0; n < 3; n++) data[(j * width + i) * 4 + n] *= ao
      }
  }
  function track(x: number, z: number, r: number) {
    const cx = (x + 320) / size,
      cy = (-89 - z) / size
    const range = Math.ceil((r + 1) / size)
    for (let j = Math.round(cy) - range; j <= Math.round(cy) + range; j++)
      for (let i = Math.round(cx) - range; i <= Math.round(cx) + range; i++) {
        const d = Math.hypot(i - cx, j - cy) * size
        const offset = (j * width + i) * 4 + 3
        data[offset] = Math.max(data[offset], 255 * (1 - T.MathUtils.smoothstep(d, r - 1.7, r + 0.79)))
      }
  }
  for (const [x, z] of villages) track(x, z, 10.5)
  track(5, -237.5, 2.3)
  for (const road of roads)
    for (let i = 1; i < road.length; i++) {
      const [x, z] = road[i - 1],
        dx = road[i][0] - x,
        dz = road[i][1] - z
      const steps = Math.ceil(Math.hypot(dx, dz) * 1.6)
      for (let n = 0; n <= steps; n++)
        track(x + (dx * n) / steps, z + (dz * n) / steps, 2.12 + 0.19 * Math.sin(n * 0.23))
    }
  const map = new T.DataTexture(data, width, height)
  map.magFilter = T.LinearFilter
  map.minFilter = T.LinearMipMapLinearFilter
  map.generateMipmaps = true
  map.needsUpdate = true
  const p = vec2(positionWorld.x, positionWorld.z.negate())
  const parcel = texture(map, p.add(vec2(320, -89)).div(vec2(640, 320)))
  const stones = texture(gravel, p.mul(0.34)).rgb
  const turf = land.mul(parcel.rgb.mul(vec3(1.68, 2.45, 1.67)))
  const shoulder = mix(stones, turf, 0.58)
  const rut = parcel.a.sub(0.8).abs().smoothstep(0.025, 0.12)
  const churn = texture(gravel, p.mul(0.078)).r
  const dirt = stones.mul(vec3(0.84, 1.04, 1.19)).mul(rut.mul(0.39).add(0.61))
    .mul(churn.mul(2.9).add(0.52))
  const verge = mix(turf, shoulder, parcel.a.smoothstep(0.05, 0.8))
  const road = parcel.a
    .mul(1.3)
    .mul(p.x.abs().smoothstep(250, 317).oneMinus())
    .add(stones.r.sub(0.18).mul(1.8))
    .smoothstep(0.18, 1)
  const inland = p.y.smoothstep(94, 114)
  return { tint: mix(land, mix(verge, dirt, road), inland), lane: road.mul(inland) }
}

// The oak has bent canopy normals. Keep the same diffuse light on both sides of each twig.
export function oakLeaves(source: T.MeshStandardMaterial) {
  const leaves = new MeshLambertNodeMaterial({
    name: 'foliage', map: source.map, vertexColors: true, side: T.DoubleSide,
    color: 0xd7b7cd, alphaTest: 0.39,
    emissive: 0x5f535b, emissiveMap: source.map,
  })
  const crown = normalWorldGeometry.mul(vec3(0.75, 0.47, 0.75)).add(vec3(0, 0.65, 0))
  leaves.normalNode = crown.transformDirection(cameraViewMatrix)
  return leaves
}

export async function inland(
  scene: T.Scene,
  ground: (x: number, z: number) => number,
) {
  const group = new T.Group()
  group.name = 'Inland'
  const ferns = addFerns(group, ground)
  scene.add(group)
  const loader = new GLTFLoader(),
    maps = new T.TextureLoader()
  const surface = (id: string) => maps.loadAsync('/village/' + id + '.jpg')
  const [render, stone, stoneN, slateMap, slateN, wood, woodN, concrete, bush, oak, props] =
    await Promise.all([
      surface('plastered_wall_03'),
      surface('plaster_stone_wall_02'),
      surface('plaster_stone_wall_02_nor_gl'),
      surface('roof_slates_03'),
      surface('roof_slates_03_nor_gl'),
      surface('wood_planks_grey'),
      surface('wood_planks_grey_nor_gl'),
      maps.loadAsync(
        import.meta.env.HAS_SAND ? '/local/german-concrete-bunker.jpg' : '/cracked_concrete_wall.jpg',
      ),
      ...['vegetation/thornbush-1944-lod2', 'vegetation/oak-1944-lod2', 'props'].map((id) =>
        loader.loadAsync('/' + id + '.glb'),
      ),
    ] as const)
  for (const map of [render, stone, stoneN, slateMap, slateN, wood, woodN, concrete]) {
    map.wrapS = map.wrapT = T.RepeatWrapping
    map.anisotropy = 4
    if (map !== stoneN && map !== slateN && map !== woodN) map.colorSpace = T.SRGBColorSpace
  }
  let seed = 1944
  const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647
  for (const source of [bush.scene, oak.scene]) {
    source.traverse((o) => {
      if (o instanceof T.Mesh && o.material.name === 'foliage') {
        if (source === oak.scene) o.material = oakLeaves(o.material)
        else {
          o.material.alphaTest = 0.32
          o.material.color.setHex(0xb7979f)
        }
      }
    })
  }
  const shrubs = new InstancedModel({ source: bush.scene, cellSize: 150 })
  const trees = new InstancedModel({ source: oak.scene, cellSize: 150 })
  // Same oblique axes as the fields, with gaps at gates and road crossings.
  function hedge(u: number, v: number) {
    v += bendSouth(u)
    u += bendEast(v)
    const x = (u - v * 0.16) / 1.016 + rand() - 0.5,
      z = (v + u * 0.1) / 1.016 + rand() - 0.5
    if (z > -116 || z < -333 || Math.abs(x) > 250 || isLane(x, z) || rand() < 0.08) return
    const tree = rand() < 0.095
    ;(tree ? trees : shrubs).place({
      position: [x, ground(x, z) - 0.2, z],
      rotation: [0, rand() * 6.28, 0],
      scale: tree ? 0.4 + rand() * 0.42 : 0.98 + rand() * 0.73,
    })
  }
  for (let u = -306; u < 240; u += 51) for (let v = -325; v < -87; v += 2.2) hedge(u, v)
  for (let v = -296; v < -87; v += 37) for (let u = -305; u < 240; u += 2.2) hedge(u, v)
  for (const field of [shrubs, trees])
    for (const mesh of field.build()) {
      mesh.receiveShadow = true
      group.add(mesh)
    }

  // Project by metres, since each material shares one draw across differently sized buildings.
  const p = positionWorld,
    n = normalWorldGeometry
  const horizontal = mix(p.x, p.z, n.x.abs())
  const face = vec2(horizontal, mix(p.y, p.z, n.y.abs()))
  const stoneUV = face.div(2.28)
  const lime = texture(render, face.div(4.3)).rgb
  const rubble = texture(stone, stoneUV).rgb
  const masonry = new MeshStandardNodeMaterial({ roughness: 0.92 })
  masonry.colorNode = rubble.mul(lime.r.mul(1.55).add(0.72))
  masonry.normalNode = normalMap(texture(stoneN, stoneUV), vec2(0.9))
  const facade = new MeshStandardNodeMaterial({ roughness: 0.95 })
  const wash = lime.r.smoothstep(0.18, 0.33)
  facade.colorNode = mix(rubble.mul(0.76), lime.mul(1.48), wash)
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
  shingles.colorNode = slateTone.mul(slateTone.r.mul(2.1).add(0.73))
  shingles.normalNode = normalMap(tiles(slateN), vec2(1.3))
  shingles.roughnessNode = slateTone.r.smoothstep(0.035, 0.19).mul(-0.31).add(0.86)
  const boards = new MeshStandardNodeMaterial({ roughness: 0.82 })
  const grain = face.div(1.08)
  boards.colorNode = texture(wood, grain).rgb.mul(2.36)
  boards.normalNode = normalMap(texture(woodN, grain), vec2(0.8))
  const glazing = new MeshStandardNodeMaterial({ roughness: 0.21, metalness: 0.36 })
  // Old panes warp the reflected cloud layer. Dust and recess shade collect at their edges.
  const grit = texture(render, face.mul(0.54)).r
  const ray = reflect(p.sub(cameraPosition).normalize(), n)
  const sky = texture(
    scene.environment!,
    equirectUV(vec3(ray.x, ray.y.add(grit.mul(0.16)), ray.z).normalize()),
  ).rgb
  const edge = uv().oneMinus().min(uv())
  const reveal = edge.x.min(edge.y).smoothstep(0, 0.16)
  const shine = ray.y.smoothstep(-0.05, 0.45).mul(0.36).add(0.048)
  glazing.emissiveNode = sky.mul(shine).mul(reveal.mul(0.7).add(0.3)).mul(grit.add(0.56))
  const ashlar = new MeshStandardNodeMaterial({ roughness: 0.84 })
  ashlar.colorNode = lime.mul(rubble.r.mul(1.13).add(1.1))
  ashlar.normalNode = normalMap(texture(stoneN, stoneUV), vec2(0.34))
  const block = new T.BoxGeometry()
  const foundation = block.clone(),
    plaster = block.clone(),
    roof = block.clone(),
    panes = block.clone(),
    joinery = block.clone(),
    trim = block.clone()
  // Keep the formwork grain at the same scale across the slab, soffit and reveals.
  const cast = new MeshStandardNodeMaterial({ roughness: 0.95 })
  const pour = texture(concrete, face.div(2.65)).rgb
  const wear = texture(render, face.div(1.68)).r
  cast.colorNode = pour.mul(wear.mul(2.3).add(0.71))
  cast.normalNode = normalMap(texture(stoneN, face.div(1.28)), vec2(0.36))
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
    [foundation, cast],
    [trim, ashlar],
  ])
  let base = trim
  const batches = new Map<T.BufferGeometry, [T.Matrix4, number][]>()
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
    if (!batches.has(geo)) batches.set(geo, [])
    batches.get(geo)!.push([matrix, tint])
  }
  const sill = 0xd1c4b1,
    slate = 0xb2b9c4,
    glass = 0x394348
  const shutters = [0x90b3b3, 0xa5886d, 0x9ba886, 0xb9cfd4]
  for (const [x, z, width, depth] of [...houses, church]) {
    const y = ground(x, z),
      nave = x === church[0] && z === church[1]
    // Face the long wall toward the lane, keeping the collision rectangle axis-aligned.
    const turn = !nave && depth > width
    const w = turn ? depth : width, d = turn ? width : depth
    if (turn) quarterTurn = new T.Matrix4().makeRotationY(Math.PI / 2).setPosition(x - z, 0, z + x)
    const h = nave ? 8 : rand() < 0.37 ? 3.6 : 6.25
    const style = Math.floor(rand() * 4)
    const paint = [0xcac4b7, 0xe5decd, 0xc2baab, 0xc6c3bc][style]
    const shutter = shutters[style]
    const tile = nave || rand() < 0.67 ? slate : 0xdf8665
    piece(x, y + h / 2 - 1, z, 2 * w, h + 2, 2 * d, paint, 0, nave || style % 2 ? block : plaster)
    piece(x, y - 0.25, z, w * 2 + 0.16, 1.6, d * 2 + 0.16, 0x928879, 0, block)
    // The church ridge runs from the bell tower to the chancel.
    const span = nave ? w : d, length = nave ? d : w, yaw = nave ? Math.PI / 2 : 0
    const rise = (nave ? 0.95 : 0.68) * span
    piece(x, y + h, z, 2 * length, rise, span, paint, 0, gable, yaw)
    // Stone quoins finish the exposed wall corners.
    for (const side of [-1, 1])
      for (const end of [-1, 1])
        piece(x + side * (w - 0.13), y + h / 2, z + end * (d - 0.12), 0.38, h, 0.37, 0xbcb09d)
    piece(x, y + h + rise + 0.13, z, length * 2 + 0.76, 0.16, 0.36, tile, 0, roof, yaw)
    for (const sign of [-1, 1]) {
      const edge = z + sign * d
      piece(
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
      for (let level = 0; level < h - 2; level += 3) {
        for (const bay of [-1, 0, 1]) {
          const door = level === 0 && bay === 0
          const cx = x + bay * w * 0.64,
            cy = y + level + (door ? 1 : 1.71)
          const out = (d: number) => edge + sign * d
          const top = cy + (door ? 1.18 : 0.77)
          const frame = 0xeadfc9
          piece(
            cx,
            cy,
            out(0.048),
            1.16,
            door ? 2.36 : 1.54,
            0.11,
            door ? 0xad8263 : glass,
            0,
            door ? joinery : panes,
          )
          piece(cx, top + 0.105, out(0.083), 1.61, 0.21, 0.34, sill)
          for (const side of [-1, 1]) {
            piece(cx + side * 0.65, cy, out(0.075), 0.16, door ? 2.36 : 1.54, 0.29, sill)
            piece(cx + side * 0.55, cy, out(0.121), 0.056, door ? 2.36 : 1.54, 0.06, frame)
          }
          if (door) {
            piece(cx, y + 0.063, out(0.25), 1.53, 0.18, 0.68, 0x928579)
            piece(cx + 0.35, cy, out(0.13), 0.13, 0.07, 0.08, 0x3f362b)
            for (const dy of [-0.62, 0.62])
              piece(cx, cy + dy, out(0.13), 1.06, 0.1, 0.06, 0x775941, 0, joinery)
          } else {
            piece(cx, cy, out(0.122), 0.054, 1.54, 0.063, frame)
            for (const dy of [-0.26, 0.26]) piece(cx, cy + dy, out(0.122), 1.12, 0.032, 0.06, frame)
            piece(cx, cy - 0.84, out(0.15), 1.6, 0.14, 0.46, sill)
            for (const side of [-1, 1]) {
              const sx = cx + side * 1.01
              piece(sx, cy, out(0.052), 0.54, 1.54, 0.11, shutter, 0, joinery)
              for (const dy of [-0.5, 0.5]) piece(sx, cy + dy, out(0.122), 0.55, 0.064, 0.052, 0x39342c)
            }
          }
        }
      }
      piece(x + sign * w, y + h + 0.55, z, 0.15, 1.1, 0.71, glass, 0, panes)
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
  for (let i = 0; i < 68; i++) {
    const x = 42.35 + 2.4 * Math.sin(45.1*i)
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
  for (const [geo, items] of batches) {
    const mesh = new T.InstancedMesh(geo, finishes.get(geo)!, items.length)
    items.forEach(([matrix, tint], i) => {
      mesh.setMatrixAt(i, matrix)
      mesh.setColorAt(i, new T.Color(tint))
    })
    mesh.castShadow = mesh.receiveShadow = true
    group.add(mesh)
  }
  dressVillage(group, ground, props.scene, boards, masonry)
  await ferns
}
