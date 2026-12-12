import * as T from 'three'
import { MeshStandardNodeMaterial, type Node } from 'three/webgpu'
import { mix, positionWorld, texture, vec2, vec3 } from 'three/tsl'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { InstancedModel } from '@threenative/core'
import { houses, church, market, lookout, roads, villages, isLane } from './inland-layout.js'

// Bake parcel boundaries and worn lanes into the ground itself so no decal floats on a slope.
function farmland(mat: MeshStandardNodeMaterial, gravel: T.Texture) {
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
      const a = (x + 0.16 * z) / 51,
        b = (z - 0.1 * x) / 37
      const k = Math.floor(a) * 17 + Math.floor(b) * 19
      const tint = crops[((k % crops.length) + crops.length) % crops.length]
      const furrow = k & 1 ? 0.86 + 0.14 * Math.cos(a * 170) : 1
      for (let n = 0; n < 3; n++) data[offset + n] = tint[n] * furrow
    }
  function track(x: number, z: number, r: number) {
    const cx = (x + 320) / size,
      cy = (-89 - z) / size
    const range = Math.ceil((r + 1) / size)
    for (let j = Math.round(cy) - range; j <= Math.round(cy) + range; j++)
      for (let i = Math.round(cx) - range; i <= Math.round(cx) + range; i++) {
        const d = Math.hypot(i - cx, j - cy) * size
        const offset = (j * width + i) * 4 + 3
        data[offset] = Math.max(data[offset], 255 * (1 - T.MathUtils.smoothstep(d, r - 0.75, r + 0.56)))
      }
  }
  for (const [x, z] of villages) track(x, z, 10.5)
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
  const stones = texture(gravel, p.mul(0.25)).rgb
  const land = mat.colorNode as Node<'vec3'>
  const turf = land.mul(parcel.rgb.mul(vec3(1.68, 2.45, 1.67)))
  const dirt = stones.mul(vec3(0.88, 0.89, 0.84))
  const road = parcel.a
    .mul(p.x.abs().smoothstep(250, 317).oneMinus())
    .add(stones.r.sub(0.18).mul(0.95))
    .smoothstep(0.18, 1)
  mat.colorNode = mix(land, mix(turf, dirt, road), p.y.smoothstep(94, 114))
}

export async function inland(
  scene: T.Scene,
  ground: (x: number, z: number) => number,
  mat: MeshStandardNodeMaterial,
) {
  const group = new T.Group()
  group.name = 'Inland'
  scene.add(group)
  const loader = new GLTFLoader(),
    maps = new T.TextureLoader()
  const [wall, gravel, concrete, bush, oak, props] = await Promise.all([
    maps.loadAsync('/cracked_concrete_wall.jpg'),
    maps.loadAsync('/coast_sand_01.jpg'),
    maps.loadAsync(
      import.meta.env.HAS_SAND ? '/local/german-concrete-bunker.jpg' : '/cracked_concrete_wall.jpg',
    ),
    ...['vegetation/thornbush-1944-lod2', 'vegetation/oak-1944-lod2', 'props'].map((id) =>
      loader.loadAsync('/' + id + '.glb'),
    ),
  ] as const)
  for (const map of [wall, gravel, concrete]) {
    map.wrapS = map.wrapT = T.RepeatWrapping
    map.anisotropy = 4
    map.colorSpace = T.SRGBColorSpace
  }
  farmland(mat, gravel)
  let seed = 1944
  const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647
  for (const source of [bush.scene, oak.scene]) {
    source.traverse((o) => {
      if (o instanceof T.Mesh && o.material.name === 'foliage') {
        o.material.alphaTest = 0.32
        o.material.color.setHex(0xb7979f)
      }
    })
  }
  const shrubs = new InstancedModel({ source: bush.scene, cellSize: 150 })
  const trees = new InstancedModel({ source: oak.scene, cellSize: 150 })
  // Same oblique axes as the fields, with gaps at gates and road crossings.
  function hedge(u: number, v: number) {
    const x = (u - v * 0.16) / 1.016 + rand() - 0.5,
      z = (v + u * 0.1) / 1.016 + rand() - 0.5
    if (z > -116 || z < -333 || Math.abs(x) > 250 || isLane(x, z) || rand() < 0.11) return
    const tree = rand() < 0.12
    ;(tree ? trees : shrubs).place({
      position: [x, ground(x, z) - 0.2, z],
      rotation: [0, rand() * 6.28, 0],
      scale: tree ? 0.4 + rand() * 0.42 : 0.75 + rand() * 0.68,
    })
  }
  for (let u = -306; u < 240; u += 51) for (let v = -325; v < -87; v += 2.2) hedge(u, v)
  for (let v = -296; v < -87; v += 37) for (let u = -305; u < 240; u += 2.2) hedge(u, v)
  for (const field of [shrubs, trees])
    for (const mesh of field.build()) {
      mesh.receiveShadow = true
      group.add(mesh)
    }

  const stone = new T.MeshStandardMaterial({ map: wall, roughness: 0.91 })
  const block = new T.BoxGeometry()
  const foundation = block.clone()
  const cast = new T.MeshStandardMaterial({ map: concrete, roughness: 0.95 })
  const gable = new T.ExtrudeGeometry(
    new T.Shape([new T.Vector2(-1, 0), new T.Vector2(0, 1), new T.Vector2(1, 0)]),
    { depth: 1, bevelEnabled: false },
  )
    .translate(0, 0, -0.5)
    .rotateY(Math.PI / 2)
  const spire = new T.ConeGeometry(Math.SQRT1_2, 1, 4).rotateY(Math.PI / 4)
  let base = block
  const batches = new Map<T.BufferGeometry, [T.Matrix4, number][]>()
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
  ) {
    const matrix = new T.Matrix4()
      .makeRotationX(angle)
      .scale(new T.Vector3(w, h, d))
      .setPosition(x, y, z)
    if (!batches.has(geo)) batches.set(geo, [])
    batches.get(geo)!.push([matrix, tint])
  }
  const sill = 0xbeb7ae,
    slate = 0x535960,
    glass = 0x19232b
  for (const [x, z, w, d] of [...houses, church]) {
    const y = ground(x, z),
      nave = x === church[0] && z === church[1]
    const h = nave ? 8 : rand() < 0.37 ? 3.6 : 6.25
    const paint = [0xacaa9f, 0xd8d1c3, 0xb7ada3, 0xaaa79b][Math.floor(rand() * 4)]
    const tile = nave || rand() < 0.67 ? slate : 0x894b3d
    piece(x, y + h / 2 - 1, z, 2 * w, h + 2, 2 * d, paint)
    piece(x, y - 0.25, z, w * 2 + 0.16, 1.6, d * 2 + 0.16, 0x888680, 0, foundation)
    const rise = (nave ? 0.83 : 0.68) * d
    piece(x, y + h, z, 2 * w, rise, d, paint, 0, gable)
    for (const sign of [-1, 1]) {
      const edge = z + sign * d
      piece(
        x,
        y + h + rise / 2,
        z + (sign * d) / 2,
        w * 2 + 0.6,
        0.23,
        Math.hypot(d, rise) + 0.75,
        tile,
        sign * Math.atan(rise / d),
      )
      piece(x, y + h - 0.18, edge, w * 2 + 0.55, 0.18, 0.48, 0x413e39)
      if (nave) {
        for (const bay of [-2, 0, 2]) {
          piece(x + sign * w, y + 3.97, z + bay * 3, 0.25, 4.86, 1.6, 0xbeb7ae)
          piece(x + sign * (w + 0.13), y + 3.97, z + bay * 3, 0.08, 4.52, 1.26, glass)
          piece(x + sign * (w + 0.18), y + 3.97, z + bay * 3, 0.08, 4.52, 0.083, sill)
        }
        continue
      }
      for (let level = 0; level < h - 2; level += 3) {
        for (const bay of [-1, 0, 1]) {
          const door = level === 0 && bay === 0
          const cx = x + bay * w * 0.64,
            cy = y + level + (door ? 1 : 1.71)
          piece(cx, cy, edge, 1.45, door ? 2.6 : 1.81, 0.22, sill)
          piece(cx, cy, edge + sign * 0.12, 1.16, door ? 2.35 : 1.5, 0.1, door ? 0x483b30 : glass)
          if (!door) {
            piece(cx, cy, edge + sign * 0.18, 0.07, 1.53, 0.06, sill)
            piece(cx, cy + 0.19, edge + sign * 0.18, 1.2, 0.065, 0.06, sill)
            piece(cx, cy - 0.84, edge + sign * 0.15, 1.6, 0.12, 0.46, sill)
            for (const side of [-1, 1])
              piece(cx + side * 0.97, cy, edge + sign * 0.08, 0.46, 1.55, 0.16, 0x405656)
          }
        }
      }
      piece(x + sign * w, y + h + 0.55, z, 0.15, 1.1, 0.71, glass)
    }
    if (!nave) {
      const cx = x + w - 0.82
      piece(cx, y + h + rise, z, 0.79, 2.25, 0.84, 0x856655)
      piece(cx, y + h + rise + 1.15, z, 0.96, 0.22, 1, 0x544b44)
    }
  }
  // Square bell tower above the nave, louvres on each face.
  const [tx, tz] = church,
    ty = ground(tx, tz),
    front = tz + 6.4
  piece(tx, ty + 7, front, 5.4, 16, 5.4, 0x9d998d)
  piece(tx, ty + 20, front, 6.2, 10, 6.2, slate, 0, spire)
  for (const h of [8, 11, 15]) piece(tx, ty + h, front, 5.86, 0.38, 5.86, 0x736c60)
  for (const side of [-1, 1]) {
    for (const offset of [-0.85, 0.85]) {
      piece(tx + offset, ty + 13, front + side * 2.71, 0.8, 2.38, 0.16, glass)
      piece(tx + side * 2.71, ty + 13, front + offset, 0.16, 2.38, 0.8, glass)
    }
    piece(tx + side * 2.55, ty + 5, front + 2.58, 0.76, 10, 0.78, 0x817e76)
  }
  piece(tx, ty + 1.75, front + 2.75, 2.92, 4.28, 0.3, 0x8d8579)
  piece(tx, ty + 1.75, front + 2.96, 2.42, 3.8, 0.2, 0x35291d)
  piece(tx, ty + 1.75, front + 3.06, 0.09, 3.8, 0.07, 0x171618)
  piece(tx, ty + 5.75, front + 2.78, 1.1, 2.21, 0.14, glass)
  piece(tx, ty + 5.75, front + 2.86, 0.1, 2.21, 0.06, sill)
  piece(tx, ty + 6, front + 2.86, 1.1, 0.13, 0.06, sill)
  piece(tx, ty + 25, front, 0.13, 2.45, 0.14, 0x211c17)
  piece(tx, ty + 25.35, front, 1.46, 0.14, 0.13, 0x211c17)

  const [mx, mz] = market,
    my = ground(mx, mz)
  const timber = 0x614535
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
  piece(39.54, y + 1.48, -108.15, 0.49, 2.22, 0.74, 0x93928e)
  piece(42, y + 2.39, -108.15, 6.9, 0.45, 0.98, 0x56524c)
  piece(42.4, y + 0.54, -108.15, 6.26, 0.13, 1.06, 0x999690)
  piece(42, y + 0.003, -111, 6.96, 0.04, 6.25, 0x655f59)
  for (let i = 0; i < 4; i++) {
    const h = y + 2.24 + i * 0.15
    piece(42.23, h, -108.52, 5.55, 0.13, 0.32, 0x443f37)
    piece(42.23, h - 0.06, -108.52, 5.55, 0.034, 0.45, 0x736c5b)
  }
  for (let i = 0; i < 7; i++) piece(42, y + 2.57, -108.56 - i * 0.77, 6.9, 0.1, 0.735, 0x4d4b45)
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
    const mesh = new T.InstancedMesh(geo, geo === foundation ? cast : stone, items.length)
    items.forEach(([matrix, tint], i) => {
      mesh.setMatrixAt(i, matrix)
      mesh.setColorAt(i, new T.Color(tint))
    })
    mesh.castShadow = mesh.receiveShadow = true
    group.add(mesh)
  }
}
