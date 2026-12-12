import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import * as T from 'three'
import { InstancedModel, ScatterField3D } from '@threenative/core'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'

export async function scatterCoast(
  scene: T.Scene,
  ground: (x: number, z: number) => number,
  random: () => number,
) {
  const loader = new GLTFLoader()
  const cliff = loader.loadAsync('/coastal_cliff_02.glb')
  const ids = ['sand_rocks_small_01', 'coast_rocks_05', 'coast_land_rocks_03', 'wild_rooibos_bush']
  const models = await Promise.all(ids.map((id) => loader.loadAsync('/' + id + '.glb')))
  models.forEach(({ scene: source }, i) => {
    const bounds = new T.Box3().setFromObject(source)
    const center = bounds.getCenter(new T.Vector3())
    source.position.set(-center.x, -bounds.min.y, -center.z)
    source.traverse((o) => {
      if (o instanceof T.Mesh) {
        o.material.color.multiplyScalar(i === 3 ? 0.41 : 0.59)
        if (o.material.transparent) {
          o.material.transparent = false
          o.material.alphaTest = 0.42
        }
      }
    })
    const batch = new InstancedModel({ source, cellSize: 115 })
    const count = [215, 168, 78, 295][i]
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
          z = -63 - random() * 94
          scale = 0.7 + random() * 2.6
          if (z > -98 && Math.sin(x * 0.28 + z * 0.22) + Math.cos(z * 0.51) < 0) continue
      }
      if (i > 0 && Math.abs(x) < [0, 4, 8, 4][i]) continue
      // Put the scan into the local tangent plane on both axes, including the cliff shoulders.
      if (i === 1 && j >= 115) {
        x = (j - 141) * 7.5 + 5 * Math.sin(j * 24)
        if (Math.abs(x) < 21) continue
        z = -80 + Math.sin(j * 3.45) * 7
        scale = 2.5 + random() * 2.1
      }
      const d = i === 3 ? 0.25 : Math.max(0.35, scale)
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
        position: [x, ground(x, z) - [0.23, 0.54, 0.71, 0.07][i] * scale, z],
        rotation: [rot.x, rot.y, rot.z],
        scale,
      })
    }
    for (const mesh of batch.build()) {
      mesh.castShadow = i === 1
      mesh.receiveShadow = true
      scene.add(mesh)
    }
  })
  const face = (await cliff).scene
  face.updateMatrixWorld(true)
  face.traverse((o) => {
    if (!(o instanceof T.Mesh)) return
    const source = o.geometry.clone().applyMatrix4(o.matrixWorld).center()
    const outcrops = []
    for (const x of [-185, -151, -121, -91, -70, -49, -29, 35, 71, 106, 138, 173]) {
      const g = source.clone(),
        p = g.attributes.position
      const z = -86 + Math.cos(x * 34) * 2,
        size = 0.84 + 0.07 * Math.sin(x * 27)
      for (let j = 0; j < p.count; j++) {
        const u = p.getX(j),
          v = p.getZ(j)
        const wx = x + u * size,
          wz = z + v * size + Math.sin(x) * u * 0.09
        // Sink all open side and back edges into the hill instead of leaving a scan floating above it.
        const margin = T.MathUtils.smoothstep(Math.abs(u), 14, 19.4)
        const back = T.MathUtils.smoothstep(-v, 1.8, 4.1)
        const height =
          Math.min(4.35, p.getY(j) * size * 1.09 + 1.1 + v * 0.17) +
          0.23 * Math.cos(wx * 0.91) -
          8 * Math.max(margin, back)
        p.setXYZ(j, wx, ground(wx, wz) + height, wz)
      }
      g.computeVertexNormals()
      outcrops.push(g)
    }
    const rock = new T.Mesh(mergeGeometries(outcrops), o.material)
    rock.material.color.multiplyScalar(0.57)
    rock.receiveShadow = true
    scene.add(rock)
  })
}

// Ground cover follows the player. The hedgerows stay on the skyline from the surf.
export async function loadFlora(scene: T.Scene, ground: (x: number, z: number) => number) {
  const loader = new GLTFLoader()
  const species = [
    // preset, first LOD, candidates per m², base scale, leaf tint
    ['drygrass', 0, 6.8, 0.74, 0xb5b7b0],
    ['meadowgrass', 0, 10.3, 0.69, 0xc7b9cb],
    ['tussock', 0, 1.56, 0.7, 0xc9a2c1],
    ['thornbush', 1, 0.12, 0.63, 0xe4d1d3],
    ['oak', 2, 0.002, 0.53, 0xe6c3db],
    ['beech', 2, 0.002, 0.42, 0xdab6d4],
  ] as const
  const fields = await Promise.all(
    species.map(async ([name, first, density, size, tint], i) => {
      const tree = first === 2,
        grass = first === 0
      const levels = await Promise.all(
        [0, 1, 2].slice(first).map(async (lod) => {
          const { scene: model } = await loader.loadAsync('/vegetation/' + name + '-1944-lod' + lod + '.glb')
          const meshes: T.Mesh<T.BufferGeometry, T.MeshStandardMaterial>[] = []
          model.traverse((o) => {
            if (o instanceof T.Mesh) meshes.push(o)
          })
          return meshes
        }),
      )
      const parts = levels[0].map(({ material }, part) => {
        if (material.name === 'foliage') {
          material.color.setHex(tint)
          // The baked blades have real contours. Only the leafy branches need a cutout.
          material.alphaTest = grass ? 0 : 0.32
        }
        return { material, lods: levels.map((level) => level[part].geometry) }
      })
      const field = new ScatterField3D({
        parts,
        getHeight: ground,
        density,
        seed: 1944 + i,
        bounds: { minX: -210, maxX: 210, minZ: tree ? -211 : -124, maxZ: tree ? -111 : -65 },
        chunkSize: tree ? 106 : grass ? 16 : 36,
        drawDistance: tree ? 226 : grass ? 41 : 62,
        lodDistances: [8, 19],
        thinStart: 9,
        thinEnd: grass ? 39 : 82,
        farDensity: tree ? 1 : grass ? 0.32 : 0.34,
        maxSlope: 66,
        alignToGround: grass,
        castShadow: false,
        buildBudgetMs: 0.36,
        getDensity(x, z) {
          const patch =
            Math.sin(0.31 * x + 0.16 * z) + Math.cos(0.53 * z - 0.09 * x) + 0.45 * Math.sin(x * 1.8 + z * 0.7)
          if (tree) return Math.abs(Math.sin((z - 0.13 * x + patch * 2) * 0.105)) < 0.57 ? 0.45 : 0
          if (!grass) return patch > 0.6 ? 0.4 : 0
          return (0.53 + patch * (i === 0 ? -0.22 : 0.19)) * Math.min(1, (-65 - z) * 0.56)
        },
        place({ x, z }, out) {
          if (!tree) {
            if (z < -88 && Math.abs(x) < 6.5) return false
            if (Math.abs(x) < (grass ? 1.1 : 3.5) + 0.38 * Math.sin(z * 0.62)) return false
            if (!grass && z < -90 && z > -105) return false
          }
          out.y -= grass ? 0.038 : 0.14
          out.yaw = x * 43 + z * 17
          out.scale = size * (1 + 0.35 * Math.sin(x * 18 - z * 23))
          return true
        },
      })
      field.name = name
      scene.add(field)
      return field
    }),
  )
  return (camera: T.Camera) => {
    for (const field of fields) field.update(camera.position)
  }
}
