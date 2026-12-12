import { oakClearance, oakLeaves } from './inland.js'
import { clearRocks, registerRock } from './rocks.js'
import { bunkers, exitDistance, isLane, trenchDepth, wireDistance } from './inland-layout.js'
import * as T from 'three'
import { MeshStandardNodeMaterial } from 'three/webgpu'
import { bumpMap, float, mix, normalFlat, normalViewGeometry, normalWorldGeometry, positionWorld, texture, triplanarTexture, vec3 } from 'three/tsl'
import { InstancedModel, ScatterField3D, type ICtx } from '@threenative/core'
import { GLTFLoader, type GLTF } from 'three/addons/loaders/GLTFLoader.js'

function reserved(x: number, z: number, grass = false) {
  if (z < -51 && z > -99 && exitDistance(x, z) < 3.6 + .4 * Math.sin(z)) return true
  if (trenchDepth(x, z) > 0) return true
  if (z < -96) {
    const edge = grass ? 0.42 + 0.28 * Math.sin(2.7*x + z) + 0.22 * Math.sin(5*z - x) : 1
    if (isLane(x, z, edge)) return true
  }
  return grass ? Math.abs(x - 42) < 12 && z < -90 && z > -116 : x > 21 && x < 55 && z < -88 && z > -116
}

// Scan decimation left open edges throughout the surface, including interior seams.
// Extend each exposed rim into the terrain, sharing its upper normals and discarding buried triangles.
function stoneBatch(source: T.BufferGeometry, cliff = false) {
  const p = source.attributes.position
  const faces = source.index!.array
  const edges = new Map<number, number>()
  for (let i = 0; i < faces.length; i++) {
    const a = faces[i],
      b = faces[i % 3 === 2 ? i - 2 : i + 1]
    const key = Math.min(a, b) * p.count + Math.max(a, b)
    if (!edges.delete(key)) edges.set(key, i)
  }
  const positions: number[] = [],
    indices: number[] = []
  const points = new Float32Array(p.count * 3),
    heights = new Float32Array(p.count)
  const remap = new Int32Array(p.count * 2)
  function vertex(i: number, layer = 0) {
    const slot = layer * p.count + i
    if (remap[slot] < 0) {
      remap[slot] = positions.length / 3
      const x = points[3 * i],
        y = points[3 * i + 1] + (layer === 1 ? (cliff ? -1.5 : -0.6) : heights[i]),
        z = points[3 * i + 2]
      positions.push(x, y, layer === 1 && cliff ? z - 1.2 - 0.34 * Math.cos(3 * x) : z)
    }
    return remap[slot]
  }
  return {
    add(ground: (x: number, z: number) => number, project: (point: T.Vector3) => void, cutoff = -0.08) {
      const point = new T.Vector3()
      remap.fill(-1)
      for (let i = 0; i < p.count; i++) {
        project(point.fromBufferAttribute(p, i))
        heights[i] = point.y
        point.y = ground(point.x, point.z)
        point.toArray(points, i * 3)
      }
      if (!cliff) registerRock(points, heights)
      for (let i = 0; i < faces.length; i += 3) {
        const a = faces[i],
          b = faces[i + 1],
          c = faces[i + 2]
        if (Math.max(heights[a], heights[b], heights[c]) >= cutoff)
          indices.push(vertex(a), vertex(b), vertex(c))
      }
      for (const i of edges.values()) {
        const a = faces[i],
          b = faces[i % 3 === 2 ? i - 2 : i + 1]
        if (Math.max(heights[a], heights[b]) >= cutoff)
          indices.push(vertex(b), vertex(a), vertex(a, 1), vertex(b), vertex(a, 1), vertex(b, 1))
      }
    },
    build() {
      const g = new T.BufferGeometry()
      g.setAttribute('position', new T.Float32BufferAttribute(positions, 3))
      g.setIndex(indices)
      g.computeVertexNormals()
      return g
    },
  }
}

export async function scatterCoast(
  scene: T.Scene,
  ground: (x: number, z: number) => number,
  random: () => number,
  cliffStone: T.Texture,
  turf: T.Texture,
  soilMap: T.Texture,
) {
  const loader = new GLTFLoader()
  const cliff = loader.loadAsync('/coastal_cliff_02.glb')
  const ids = ['sand_rocks_small_01', 'coast_rocks_05', 'coast_land_rocks_03', 'wild_rooibos_bush']
  const models = await Promise.all(ids.map((id) => loader.loadAsync('/' + id + '.glb')))
  // Project in metres so deformed scan faces and their buried rims have the same grain.
  function stoneSurface(name: string, scale: number, tone: number) {
    const material = new MeshStandardNodeMaterial({ side: T.DoubleSide, roughness: 0.91 })
    material.name = name
    const map = texture(cliffStone)
    const stone = triplanarTexture(map, map, map, float(scale)).rgb
    material.colorNode = stone.mul(vec3(tone, tone * 1.46, tone * 2))
    // Folded rims can face away from their triangle winding. Blend toward the face normal at creases.
    const normal = normalFlat.add(normalViewGeometry.mul(normalViewGeometry.dot(normalFlat).mul(3))).normalize()
    material.normalNode = bumpMap(stone.r, float(0.54), normal)
    return material
  }
  const details: T.Mesh[] = []
  clearRocks()
  models.forEach(({ scene: source }, i) => {
    const bounds = new T.Box3().setFromObject(source)
    const center = bounds.getCenter(new T.Vector3())
    const rock = source.children[0] as T.Mesh<T.BufferGeometry, T.MeshStandardMaterial>
    const stones = new Map<number, ReturnType<typeof stoneBatch>>()
    if (i === 3) source.traverse((o) => {
      if (o instanceof T.Mesh) {
        o.material.color.multiplyScalar(0.41)
        if (o.material.transparent) {
          o.material.transparent = false
          o.material.alphaTest = 0.42
        }
      }
    })
    source.position.set(-center.x, -bounds.min.y, -center.z)
    const batch = i === 3 ? new InstancedModel({ source: new T.Group().add(source), cellSize: 115 }) : null
    const count = [215, 168, 78, 379][i]
    for (let j = 0; j < count; j++) {
      let x = (random() - 0.5) * [180, 200, 240, 314][i],
        z = 0,
        scale = 1,
        turn = random() * 6.28
      switch (i) {
        case 0:
          z = -random() * 62
          scale = 0.1 + 0.5 * random()
          break
        case 1:
          z = -55 - random() * 24
          scale = 0.45 + random()
          break
        case 2:
          z = -64 - random() * 30
          scale = 0.59 + random()
          break
        case 3:
          z = -63 - random() * (j >= 295 ? 35 : 94)
          scale = 0.85 + random() * 3.1
          if (z > -98 && Math.sin(x * 0.28 + z * 0.22) + Math.cos(z * 0.51) < 0) continue
      }
      if (i > 0 && Math.abs(x) < [0, 4, 8, 4][i]) continue
      if (i === 1 && j >= 115) {
        x = (j - 141) * 7.5 + 5 * Math.sin(j * 24)
        if (Math.abs(x) < 21) continue
        z = -80 + Math.sin(j * 3.45) * 7
        scale = 2.5 + random() * 2.1
      }
      if (z < -48 && z > -106 && exitDistance(x, z) < 5 + scale * (batch ? 1 : 3)) continue
      // Earth berms bank against each casemate out to about 12 m.
      if (!batch && bunkers.some((b) => b.i && Math.hypot(x - b.x, z - b.z) < 13 + 2 * scale)) continue
      if (!batch) {
        // Clear the patrol path along the shingle, allowing for the rotated rock footprint.
        const radius = (i === 1 ? 2.4 : 5) * scale
        if (i > 0 && Math.abs(x) < 51 + radius && Math.abs(z + 66.5) < 2.5 + radius) continue
        const cell = Math.floor(x / 85)
        if (!stones.has(cell)) stones.set(cell, stoneBatch(rock.geometry))
        const sin = Math.sin(turn),
          cos = Math.cos(turn)
        stones.get(cell)!.add(
          ground,
          (p) => {
            const u = p.x * scale,
              v = p.z * scale
            p.set(x + u * cos + v * sin, (p.y - [0.23, 0.54, 0.71][i]) * scale, z - u * sin + v * cos)
          },
          -0.03 * scale,
        )
        continue
      }
      if (reserved(x, z)) continue
      const d = 0.25
      const normal = new T.Vector3(
        ground(x - d, z) - ground(x + d, z),
        2 * d,
        ground(x, z - d) - ground(x, z + d),
      ).normalize()
      const up = new T.Vector3(0, 1, 0)
      const orientation = new T.Quaternion()
        .setFromUnitVectors(up, normal)
        .multiply(new T.Quaternion().setFromAxisAngle(up, turn))
      const rot = new T.Euler().setFromQuaternion(orientation)
      batch.place({
        position: [x, ground(x, z) - 0.07 * scale, z],
        rotation: [rot.x, rot.y, rot.z],
        scale,
      })
    }
    const surface = batch ? null : stoneSurface(rock.material.name, [0.64, 0.29, 0.36][i], [0.49, 0.36, 0.43][i])
    const meshes = batch
      ? batch.build()
      : Array.from(stones.values(), (b) => new T.Mesh(b.build(), surface!))
    for (const mesh of meshes) {
      mesh.castShadow = i === 1
      details.push(mesh)
      mesh.receiveShadow = true
      scene.add(mesh)
    }
  })
  // Each casemate sees the beach through a notch in the face below it.
  const loophole = (x: number) => Math.min(...bunkers.filter((b) => b.i).map((b) => Math.abs(x - b.x - 3 * Math.sin(b.angle))))
  const face = (await cliff).scene
  face.updateMatrixWorld(true)
  face.traverse((o) => {
    if (!(o instanceof T.Mesh)) return
    const source = o.geometry.clone().applyMatrix4(o.matrixWorld).center()
    const outcrops = stoneBatch(source, true)
    // Leave each casemate's field of fire clear of the scanned faces.
    for (const x of [-185, -151, -121, -91, -70, -49, -29, 71, 106, 138, 173]) {
      const z = -86 + Math.cos(x * 34) * 2,
        size = 0.84 + 0.07 * Math.sin(x * 27)
      outcrops.add(ground, (p) => {
        const u = p.x,
          v = p.z
        const wx = x + u * size,
          wz = z + v * size + Math.sin(x) * u * 0.09
        // Sink all open side and back edges into the hill instead of leaving a scan floating above it.
        const margin = T.MathUtils.smoothstep(Math.abs(u), 12, 20.4)
        const back = T.MathUtils.smoothstep(-v, 1, 4.3)
        const height =
          p.y * size * 0.98 +
          1.02 +
          v * 0.12 +
          0.28 * Math.cos(wx * 0.91) +
          0.12 * Math.sin(wx * 2.7 + wz) -
          5.9 * Math.max(margin, back, 1 - T.MathUtils.smoothstep(Math.min(exitDistance(wx, wz), loophole(wx)), 4, 10))
        p.set(wx, height, wz)
      })
    }
    const material = stoneSurface(o.material.name, 0.24, 0.41)
    // Normandy's bluff is loess and clay over shale: eroded sandy banks under a turf cap, not grey crag.
    const bank = texture(soilMap)
    const raw = triplanarTexture(bank, bank, bank, float(0.11)).rgb
    const clay = mix(vec3(raw.dot(vec3(0.3, 0.59, 0.11))), raw, 0.55).mul(vec3(1.14, 1.08, 0.95))
    const crag = texture(cliffStone)
    const rocky = triplanarTexture(crag, crag, crag, float(0.24)).rgb.mul(vec3(0.35, 0.5, 0.66))
    // Alternate loess and shale strata, broken up along the face.
    const strata = positionWorld.y.mul(1.7).add(positionWorld.x.mul(0.13).sin().mul(0.8)).sin().mul(0.5).add(0.5)
    const lit = mix(clay, rocky, strata.mul(0.42).add(0.08))
    const cap = normalWorldGeometry.y.smoothstep(0.72, 0.9)
    material.colorNode = mix(lit, texture(turf, positionWorld.xz.mul(0.09)).rgb.mul(vec3(0.62, 0.72, 0.5)), cap)
    const rock = new T.Mesh(outcrops.build(), material)
    rock.receiveShadow = true
    details.push(rock)
    scene.add(rock)
  })
  return details
}

// Ground cover follows the player. The hedgerows stay on the skyline from the surf.
export async function loadFlora(scene: T.Scene, ground: (x: number, z: number) => number, assets: ICtx['assets']) {
  const species = [
    // preset, first LOD, candidates per m², base scale, leaf tint
    ['drygrass', 0, 6.8, 0.74, 0x9ba8ba],
    ['meadowgrass', 0, 10.3, 0.69, 0xb7b8d1],
    ['tussock', 0, 1.56, 0.7, 0xdbc6ea],
    ['thornbush', 1, 0.12, 0.63, 0xe4d1d3],
    ['oak', 2, 0.002, 0.53, 0xe6c3db],
    ['beech', 2, 0.002, 0.42, 0xdab6d4],
    // The bluff face: gorse in bloom, brambles at its foot and marram on the sandy lower slope.
    ['gorse', 0, 0.07, 1.05, 0xc8d0b8],
    ['bramble', 0, 0.3, 1.1, 0xc9cfc0],
    ['marram', 0, 3.2, 1, 0xd8d6c8],
  ] as const
  const fields = await Promise.all(
    species.map(async ([name, first, density, size, tint], i) => {
      const tree = first === 2,
        bluff = name === 'gorse' || name === 'bramble' || name === 'marram',
        grass = first === 0 && (!bluff || name === 'marram')
      const levels = await Promise.all(
        [0, 1, 2].slice(first).map(async (lod) => {
          const { scene: model } = await assets.model<GLTF>('/vegetation/' + name + '-1944-lod' + lod + '.glb')
          const meshes: T.Mesh<T.BufferGeometry, T.MeshStandardMaterial>[] = []
          model.traverse((o) => {
            if (o instanceof T.Mesh) meshes.push(o)
          })
          return meshes
        }),
      )
      const parts = levels[0].map(({ material }, part) => {
        if (name === 'oak' && material.name === 'foliage') {
          return { material: oakLeaves(material), lods: [levels[0][part].geometry] }
        }
        if (material.name === 'foliage') {
          material.color.setHex(tint)
          if (grass) {
            // The baked normals follow the sky. Flipping them on back faces makes black stripes.
            const blades = new MeshStandardNodeMaterial({
              map: material.map, color: material.color, vertexColors: true, side: T.DoubleSide, roughness: 0.94,
            })
            blades.name = material.name
            blades.normalNode = normalViewGeometry
            return { material: blades, lods: levels.map((level) => level[part].geometry) }
          }
          material.alphaTest = name === 'thornbush' ? 0.2 : 0.32
        }
        return { material, lods: levels.map((level) => level[part].geometry) }
      })
      const field = new ScatterField3D({
        parts,
        getHeight: ground,
        density,
        seed: 1944 + i,
        bounds: { minX: -226, maxX: 226, minZ: tree ? -211 : bluff ? -101 : -310, maxZ: tree ? -111 : -65 },
        chunkSize: tree ? 106 : grass ? 12 : 36,
        // Only the slope test needs this grid. Each accepted plant samples its exact base below.
        heightSampleSpacing: tree ? 4 : grass ? 0.75 : 1.5,
        drawDistance: tree ? 226 : grass ? 41 : 143,
        lodDistances: [8, 19],
        thinStart: 9,
        thinEnd: grass ? 39 : 82,
        farDensity: tree ? 1 : grass ? 0.32 : 0.55,
        maxSlope: 66,
        alignToGround: grass,
        castShadow: false,
        buildBudgetMs: 0.36,
        getDensity(x, z) {
          const patch =
            Math.sin(0.31 * x + 0.16 * z) + Math.cos(0.53 * z - 0.09 * x) + 0.45 * Math.sin(x * 1.8 + z * 0.7)
          if (tree) return Math.abs(Math.sin((z - 0.13 * x + patch * 2) * 0.105)) < 0.57 ? 0.45 : 0
          if (bluff) {
            // Gorse fills broad drifts across the face; brambles tangle below them; marram holds the sand at the foot.
            const drift = Math.sin(0.11 * x - 0.05 * z) + Math.cos(0.07 * x + 0.19 * z) + 0.5 * Math.sin(0.4 * x)
            if (name === 'gorse') return drift > 1.1 ? 0.5 + 0.5 * Math.min(1, drift - 1.1) : 0.02
            if (name === 'bramble') return z > -84 && drift < 0.6 && patch > -0.4 ? 0.8 : 0.05
            return T.MathUtils.smoothstep(-z, 64, 67) * (1 - T.MathUtils.smoothstep(-z, 78, 92)) * (0.55 + 0.45 * Math.sin(x * 0.7 + z))
          }
          if (!grass) {
            // Broken bands of scrub below the crest, visible from the landing craft.
            if (z > -98 && z < -71) return patch > 0.12 ? 1 : 0
            return patch > 0.6 ? 0.4 : 0
          }
          return (0.53 + patch * (i === 0 ? -0.22 : 0.19)) * Math.min(1, (-65 - z) * 0.56)
        },
        place({ x, z }, out) {
          if (reserved(x, z, grass)) return false
          if (!tree && wireDistance(x, z) < (grass ? 1.1 : 2.2)) return false
          // Nothing grows through a casemate floor.
          if (!tree && z < -84 && bunkers.some((b) => b.i && (x - b.x) ** 2 + (z - b.z) ** 2 < 56)) return false
          if (!tree && z >= -105) {
            if (z < -88 && Math.abs(x) < 6.5) return false
            if (Math.abs(x) < (grass ? 1.1 : 3.5) + 0.38 * Math.sin(z * 0.62)) return false
            if (!grass && z < -90 && (z < -98 || isLane(x, z, 1.4))) return false
          }
          out.y = ground(x, z) - (grass ? 0.038 : 0.14)
          out.yaw = x * 43 + z * 17
          out.scale = size * (1 + 0.35 * Math.sin(x * 18 - z * 23))
          if (name === 'thornbush' && z > -98) out.scale *= 1.75 + 0.53 * Math.cos(x * .38)
          if (name === 'gorse') out.scale *= 1.15 + 0.4 * Math.sin(x * 0.9 + z * 1.3)
          if (name === 'oak' && out.scale > oakClearance(x, z)) return false
          if (grass) {
            const clump = Math.sin(x * 1.8 + z * 0.8) + Math.cos(x * 0.5 - z * 1.6)
            out.scale *= z < -105 ? 0.84 + 0.17 * clump : 1.06 + 0.23 * clump
            if (z < -105 && isLane(x, z, 1.36)) out.scale *= 0.53
          }
          return true
        },
      })
      field.name = name
      scene.add(field)
      // Give each species a tile for the covered shader pass. The ring evicts it on departure.
      field.update(new T.Vector3(0, 0, tree ? -150 : -88))
      return field
    }),
  )
  // Each scatter field always builds at least one tile. Stagger the three dense grass layers.
  const meadow = fields.slice(0, 3)
  const shrubs = fields.slice(3)
  let next = 0
  return (camera: T.Camera) => {
    meadow[next].update(camera.position)
    next = (next + 1) % meadow.length
    for (const field of shrubs) field.update(camera.position)
  }
}
