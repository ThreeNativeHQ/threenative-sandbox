import { alignFlash, equip, standingPosts, recoilTime } from './gunners.js'
import { reinforcements } from './reinforcements.js'
import { createRagdoll } from './ragdoll.js'
import { createCast } from './cast.js'
import { streamInland } from './stream.js'
import { planVillage, cottageLights, inland, farmMap, gravelBanks, mudRidges } from './inland.js'
import { aidPost, westPost, stairHeight, bunkerBerm, bunkers, exitDistance, inlandHeight, trenchGrade } from './inland-layout.js'
import { InstancedModel, lodChainOf, type ICtx } from '@threenative/core'
import { beachSand } from './sand.js'
import { beachHeight, coastVisibility, prepareScenery } from './beach.js'
import { terrainMaterial } from './terrain.js'
import { MeshStandardNodeMaterial } from 'three/webgpu'
import { uniform, texture, positionWorld, mix, vec3, uv } from 'three/tsl'
import { fallen } from './fallen.js'
import { type Battle, troopCount, isEnemy, isAutomatic } from './battle.js'
import { fortifications } from './fortifications.js'
import { createViewmodel } from './viewmodel.js'
import { debrisSites } from './debris.js'
import { scatterCoast } from './foliage.js'
import { clone } from 'three/addons/utils/SkeletonUtils.js'
import { effects, uploadParticles } from './effects.js'
import { casings } from './casings.js'
import * as T from 'three'
import { channel } from './sea.js'
import { GLTFLoader, type GLTF } from 'three/addons/loaders/GLTFLoader.js'
import { obstacleSites, route, craft, seatHeight, clearOfCover } from './run.js'

const { sin, cos, max, min } = Math
const clamp = (x: number) => max(0, min(1, x))
const craters = [
  [-13, -17, 4],
  [3, -33, 3.8],
  [21, -9, 4.4],
  [-31, -46, 4.8],
  [8, -49, 3],
  [-42, -7, 3.2],
  [34, -38, 3.9],
  [50, -19, 4],
  [-61, -29, 3.7],
]
function burnt(x: number, z: number) {
  if (z > 0 || z < -58 || Math.abs(x) > 191) return 0
  let depth = 0
  for (const [a, b, r] of craters) {
    const d = ((x - a) ** 2 + (z - b) ** 2) / (r * r)
    if (d < 1.75) depth += 0.78 * max(0, 1 - d) ** 2 - 0.18 * max(0, 1 - 3.2 * Math.abs(d - 0.88))
  }
  // Churned spoil forms a broken lip along the crater edges.
  const churn = sin(x*2.84+sin(z*1.85))*cos(z*1.68+x*.91)
  return depth - clamp((-z-2)/6)*clamp((z+58)/6) *
    (.078*churn + .09*max(0,sin(x*.88+z*1.25)+churn-.69))
}
const terrainGrids: T.PlaneGeometry[] = []
export function ground(x:number,z:number) {
  const grid=terrainGrids[z>=-62?0:z>=-66?1:2]
  return grid && z>=-820 && z<=45 && Math.abs(x)<=865 ? beachHeight(grid,x,z) + stairHeight(x,z) : elevation(x,z)
}
// Mean toe-to-crest profile of three IGN RGE ALTI transects across the Omaha bluffs (lon -0.893, -0.876, -0.868),
// normalised in height and width: the face climbs straight off the shingle and rolls over a long shoulder.
const bluffProfile = [0, 0.13, 0.25, 0.42, 0.58, 0.77, 0.86, 0.9, 0.94, 0.97, 1]
function bluffCurve(t: number) {
  const i = Math.min(9, Math.floor(t * 10)), f = t * 10 - i
  return bluffProfile[i] + (bluffProfile[i + 1] - bluffProfile[i]) * f * f * (3 - 2 * f)
}
// Fill the downhill side of each shell before meshing, so its footing and the walking surface agree.
const foundations = bunkers.filter(b => b.i !== 0).map(({ x, z }) => ({ x, z, floor: hillside(x, z) - .55 }))
function elevation(x: number, z: number) {
  let h = hillside(x, z)
  if (z < -115 || z > -81) return h
  const berm = bunkerBerm(x,z)
  for (const pad of foundations) {
    if (Math.abs(x - pad.x) >= 11) continue
    const r = Math.hypot(x - pad.x, z - pad.z)
    if (r < 11) {
      if (h < pad.floor) h = T.MathUtils.lerp(pad.floor, h, T.MathUtils.smoothstep(r, 7.3, 11))
      // Shape the fill to the new shell instead of leaving a vertical rim around the old one.
      const apron = pad.floor + .55
      const rim = T.MathUtils.lerp(min(h,apron), h, T.MathUtils.smoothstep(r,5.6,10))
      h = Math.max(rim, min(apron + berm, rim + berm))
    }
  }
  return trenchGrade(x, z, h)
}
function hillside(x: number, z: number) {
  const slope = clamp((-z - 61) / 36)
  const height =
    -z * 0.041 -
    burnt(x, z) +
    bluffCurve(slope) *
      (14 + 3 * sin(0.084 * x + 0.035 * z) + 1.2 * cos(0.32 * x + 0.057 * z)) +
    (0.24 * sin(x * 0.38 + z * 0.21) + 0.15 * sin(x * 0.88) * sin(z * 0.75)) * clamp((-z + 4) / 24)
  // The bluff turns out to sea beyond the two outer landings. Keep the fleet channel clear.
  if (Math.abs(x) > 195 && z > -89) {
    // A recessed bay beyond Charlie, with a second point behind it.
    const inlet = T.MathUtils.smoothstep(-x, 263, 354) * T.MathUtils.smoothstep(x, -552, -390)
    const reach = 8 + 11 * sin(0.039*x) + 6 * cos(0.11*x) + 3 * sin(0.19*x)
    const cape = T.MathUtils.smoothstep(Math.abs(x), 195, 262) *
      T.MathUtils.smoothstep(z, -89, -64) * T.MathUtils.smoothstep(reach - z, -4, 23)
    const ridge = height + cape * (19 + 4 * cos(0.055*x + 0.11*z) + 1.8 * sin(0.16*x - 0.28*z) - height)
    if (!inlet || z <= -86) return ridge
    const edge = -58 + 8 * cos(0.067*x) + 3 * sin(0.16*x)
    const bank = T.MathUtils.smoothstep(edge - z, -6, 19)
    return T.MathUtils.lerp(ridge, bank * 25 - 4, inlet * T.MathUtils.smoothstep(z, -86, -77))
  }
  // The post and bunker share a level earthwork, blended back into the bluff.
  const terrace = clamp((15 - Math.abs(x)) / 8) * clamp((-z - 77) / 14) * clamp((z + 119) / 12)
  return inlandHeight(x,z,height + (17 - height) * terrace * terrace * (3 - 2 * terrace))
}
export function hullMaterial(paint: T.MeshStandardMaterial, rust: T.Texture) {
  paint.map!.anisotropy = paint.normalMap!.anisotropy = 4
  const plate = new MeshStandardNodeMaterial({
    side: T.DoubleSide,
    metalness: paint.metalness,
    normalMap: paint.normalMap,
    normalScale: paint.normalScale,
  })
  // Anchor wear to the rocking hull. Only the wet edge follows sea level.
  const wear = texture(rust, uv().mul(12)).r
  const dry = positionWorld.y.add(wear.mul(0.09)).smoothstep(0.08, 0.34)
  plate.colorNode = texture(paint.map!).rgb.mul(wear.mul(0.85).add(1.19)).mul(dry.mul(0.32).add(0.68))
  plate.roughnessNode = texture(paint.roughnessMap!).g.add(0.13).add(dry.mul(0.21)).min(1)
  return plate
}

export async function coast(ctx: Pick<ICtx, 'add' | 'assets' | 'scene' | 'camera' | 'interpolate' | 'beforeRender' | 'startup'>) {
  const { scene, camera } = ctx
  const gltf = new GLTFLoader(),
    loader = new T.TextureLoader()
  const defender = import.meta.env.HAS_DEFENDER ? await gltf.loadAsync('/local/defender.glb') : null
  const [ranger, automatic] = await Promise.all([
    gltf.loadAsync(import.meta.env.HAS_RANGERS ? '/ranger.glb' : '/field.glb'),
    gltf.loadAsync(new URL('../assets/mg42/mg42-display.glb', import.meta.url).href),
  ])
  const [hedge, arms, prop, wreck, posts, escort, radio, landing, armor, transport, trauma] = await Promise.all(
    ['hedge', 'arms', 'prop', 'wreck', 'bluff-posts', 'escort', 'radio', 'landing', 'armor', 'transport', 'blast'].map(
      (n) => n === 'bluff-posts' ? ctx.assets.model<GLTF>('/bluff-posts.glb', { whole: true }) :
        n === 'transport' ? ctx.assets.model<GLTF>('/transport.glb') : gltf.loadAsync('/' + n + '.glb'),
    ),
  )
  const wallMap = import.meta.env.HAS_SAND ? 'local/german-concrete-bunker' : 'cracked_concrete_wall'
  const [sky, ripples, sand, grass, rust, wall, stone, shingle, cliffStone, soil, planks] = await Promise.all([
    ...[
      'sky',
      'ripples',
      import.meta.env.HAS_SAND ? 'local/sand' : 'coast_sand_01',
      'aerial_grass_rock',
      'rusty_metal_02',
      wallMap,
      'coast_sand_rocks_02',
      'dry_river_pebbles',
      'rock_face_03',
      'excavated_soil_wall',
      'weathered_planks',
    ].map((n) => n === wallMap
      ? ctx.assets.texture('/' + n + '.jpg', { wrap: T.RepeatWrapping, anisotropy: 4, data: false })
      : loader.loadAsync('/' + n + '.jpg')),
  ])
  let seed = 556
  function rand() {
    seed = (seed * 16807) % 2147483647
    return seed / 2147483647
  }
  for (const t of [sky, sand, grass, rust, wall, stone, shingle, ripples, cliffStone, soil, planks]) {
    t.wrapS = t.wrapT = T.RepeatWrapping
    t.anisotropy = 4
    if (t !== ripples) t.colorSpace = T.SRGBColorSpace
  }
  sky.mapping = T.EquirectangularReflectionMapping
  scene.environment = sky
  scene.environmentIntensity = 0.39
  scene.background = sky
  scene.backgroundIntensity = 0.91
  scene.fog = new T.FogExp2(0x676973, 0.008)
  scene.add(new T.HemisphereLight(0xcbd1ef, 0x9c9193, 1.34))
  const sun = new T.DirectionalLight(0xf7eff1, 1.48)
  const sunlight = new T.Vector3(64, 78, -34)
  sun.position.copy(sunlight)
  const right = new T.Vector3(sunlight.z, 0, -sunlight.x).normalize()
  const up = new T.Vector3().crossVectors(sunlight, right).normalize()
  const casters: { mesh: T.Mesh; index: number }[] = []
  scene.add(sun, sun.target)
  sun.castShadow = true
  sun.shadow.mapSize.set(2048, 2048)
  Object.assign(sun.shadow.camera, { left: -56, right: 56, top: 56, bottom: -56, near: 1, far: 210 })
  sun.shadow.normalBias = 0.036
  sun.shadow.bias = -0.00009
  sun.shadow.radius = 3.5
  // A stationary sun only needs the moving cast refreshed, including after a restart.
  sun.shadow.autoUpdate = false
  let shadowFrame = -1
  const surface = (map: T.Texture | null, c: number) =>
    new T.MeshStandardMaterial({ map, color: c, roughness: 0.87 })
  const concrete = surface(wall, 0x787878),
    steel = surface(rust, 0x514f49),
    grey = surface(null, 0x434c50),
    dark = surface(null, 0x20272c),
    khaki = surface(null, 0x565742),
    rock = surface(stone, 0xb4a897),
    // Inner faces only, so the box reads as a room through the embrasure and never shows from outside.
    cell = new T.MeshStandardMaterial({ map: wall, color: 0x2c2d2c, roughness: 0.95, side: T.BackSide }),
    slab = new T.MeshStandardMaterial({ map: wall, color: 0x3a3b39, roughness: 0.95 }),
    brassShell = new T.MeshStandardMaterial({ color: 0x6b5424, metalness: 0.7, roughness: 0.45 }),
    roomLamp = new T.MeshStandardMaterial({ color: 0x000000, emissive: 0xffc77a, emissiveIntensity: 1.6 }),
    round = new T.CylinderGeometry(1, 0.8, 1, 10)

  const cube = new T.BoxGeometry(),
    ball = new T.SphereGeometry(1, 10, 8),
    pebble = new T.IcosahedronGeometry(1, 0),
    shingleRock = new T.IcosahedronGeometry(1, 1)
  function piece(
    parent: T.Object3D,
    m: T.Material,
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    geo: T.BufferGeometry = cube,
  ) {
    const obj = new T.Mesh(geo, m)
    obj.position.set(x, y, z)
    obj.scale.set(w, h, d)
    parent.add(obj)
    return obj
  }
  const parcels = farmMap()
  const { shoreMaterial, groundMaterial } = await terrainMaterial(sand, grass, stone, shingle, sky, parcels)
  const strips: T.Mesh[] = []
  terrainGrids.length = 0
  for (const [lo, hi] of [
    [-62, 45],
    [-66, -62],
    [-820, -66],
  ]) {
    const beach = hi === 45
    const g = new T.PlaneGeometry(2, 2, 460, beach ? 2 * (hi-lo) : hi - lo > 200 ? 155 : hi - lo)
    terrainGrids.push(g)
    const p = g.attributes.position,
      colors = []
    for (let i = 0; i < p.count; i++) {
      const u = p.getX(i),
        v = (1 + p.getY(i)) * 0.5
      const x = 152 * u + 713 * u ** 7,
        z = hi - lo > 200 ? hi - 148 * v - 606 * v ** 8 : hi - (hi - lo) * v
      p.setXYZ(i, x, elevation(x, z), z)
      const field = 1 - 0.23 * clamp((-z - 95) / 20)
      const damage = 1 - 0.75 * Math.abs(burnt(x, z))
      const mottling =
        1 +
        0.11 * sin(0.21 * x + sin(z * 0.54)) * cos(0.59 * z) +
        0.09 * cos(0.77 * x + z * 0.72) * sin(z * 0.45)
      // Preserve the scenery seed when filling in the extra half-metre beach rows.
      const noise = beach && Math.floor(i / (g.parameters.widthSegments + 1)) % 2 ? .5 : rand()
      const shade =
        mottling *
        damage *
        field *
        (0.61 + 0.39 * clamp((-z - 4 + sin(x * 0.65 + z * 0.5) * 1.5) / 7)) *
        (0.93 + 0.07 * sin(x * 0.15 + z * 0.57) * cos(z * 0.18) + noise * 0.04)
      colors.push(shade, shade, shade)
    }
    g.setAttribute('color', new T.Float32BufferAttribute(colors, 3))
    g.computeVertexNormals()

    const terrain = new T.Mesh(g, hi <= -66 ? groundMaterial : shoreMaterial)
    terrain.receiveShadow = true
    strips.push(terrain)
    scene.add(terrain)
  }
  const debris = import.meta.glob<string>([
    '../assets/debris/*.glb',
    '!../assets/debris/landing-ramp.glb',
    '!../assets/debris/overturned-jeep.glb',
  ], { eager: true, query: '?url', import: 'default' })
  const props = Promise.all(Object.values(debris).map(url => gltf.loadAsync(url)))
  const sandBed = beachSand(scene, terrainGrids[0], ground)
  const scans = scatterCoast(scene, ground, rand, cliffStone, grass, soil)
  const fireTime = uniform(0)
  const village = planVillage(ground)
  cottageLights(ctx, ground)
  let cullVillage: ReturnType<typeof coastVisibility> | undefined
  const country = streamInland(ctx.assets, async loading => {
    const group = await inland(ctx, ground, village, fireTime, loading)
    const buildings = group.children.filter(o => o instanceof T.Mesh)
    cullVillage = coastVisibility([], buildings, sun, terrainGrids[2])
    return group
  })
  const houses = country.prime()
  const hinterland = country.group
  scene.add(hinterland)
  const waterline: [number, number][] = []
  // Combine static details by material so a whole row of landing craft shares draw calls.
  const batches = new T.Group()
  const staticMeshes: T.Mesh[] = []
  const works = fortifications(batches, ground, ctx.assets, scans)
  const falloff = new Uint8Array(64 * 64 * 4)
  for (let i = 0; i < 4096; i++)
    falloff.set(
      [255, 255, 255, 255 * max(0, 1 - (((i % 64) - 32) ** 2 + ((i >> 6) - 32) ** 2) / 1024) ** 2],
      i * 4,
    )
  const soft = new T.DataTexture(falloff, 64, 64)
  soft.needsUpdate = true
  const shadowMat = new T.MeshBasicMaterial({
    map: soft,
    color: 0x16151a,
    transparent: true,
    opacity: 0.5,
    depthWrite: false,
  })
  const disc = new T.CircleGeometry(1, 16).rotateX(-Math.PI / 2)
  function shadow(x: number, z: number, r: number) {
    const s = piece(batches, shadowMat, x, ground(x, z) + 0.022, z, r, 1, r * 0.61, disc)
    s.rotation.x = Math.atan((ground(x, z - r) - ground(x, z + r)) / (2 * r))
    s.rotation.z = Math.atan((ground(x + r, z) - ground(x - r, z)) / (2 * r))
  }
  hedge.scene.updateMatrixWorld(true)
  hedge.scene.traverse((o) => {
    if (!(o instanceof T.Mesh)) return
    const g = o.geometry.clone().applyMatrix4(o.matrixWorld).center()
    // Keep one outer vertex per foot before transforming each instance.
    const tips: T.Vector3[] = []
    const corners = Array.from({ length: g.attributes.position.count }, (_, i) =>
      new T.Vector3().fromBufferAttribute(g.attributes.position, i),
    )
    for (const v of corners.sort((a, b) => a.y - b.y)) {
      if (tips.every((t) => t.distanceTo(v) > 0.38)) tips.push(v)
      if (tips.length === 3) break
    }
    for (const site of obstacleSites) {
      // Keep the random sequence stable for the other obstacles, stones and fleet.
      const tilt = rand(), turn = rand(), roll = rand()
      if (!site) continue
      const [x, z] = site
      const a = piece(batches, steel, x, 0, z, 2, 2, 2, g)
      a.rotation.set(0.045 + (tilt - 0.5) * 0.14, turn * 6, (roll - 0.5) * 0.14)
      a.updateMatrix()
      const feet = tips.map((v) => v.clone().applyMatrix4(a.matrix).toArray())
      a.position.y = seatHeight(feet, ground) - (z > 0 ? 0.12 : 0)
      // The steel extends below the surface. Shade where each leg enters the sand.
      for (const [fx, fy, fz] of feet) {
        const sand = ground(fx, fz)
        if (fz > -4) {
          // Project each submerged leg to the mean swash level, including the sloping shallows.
          const level = T.MathUtils.lerp(sand + (fz + 2.24) * 0.033, 0, T.MathUtils.smoothstep(fz, 2, 10))
          const t = (level - a.position.y) / fy
          waterline.push([x + (fx - x) * t, z + (fz - z) * t])
        }
        const depth = sand - (a.position.y + fy)
        const u = clamp(depth / -fy)
        shadow(fx + (x - fx) * u, fz + (z - fz) * u, 0.74)
      }
      shadow(x, z, 1.48)
    }
  })
  const sea = channel(scene, ripples, sky, ground, waterline)
  for (let i = 0; i < 1250; i++) {
    const x = rand() * 260 - 130,
      z = -rand() * 95,
      r = 0.035 + rand() ** 5 * 0.16
    piece(batches, rock, x, ground(x, z), z, r, r * 0.65, r * 0.77, pebble).rotation.y = x
    if (i % 17 === 0)
      piece(batches, steel, x, ground(x, z), z, r * 2, 0.11, r * 17).rotation.set(0.14, x, 0.12)
  }
  // Thin gravel wash lines gather around the last tide, with darker damp edges.
  const wash = new T.InstancedMesh(pebble, rock, 2700)
  const chip = new T.Object3D()
  const tint = new T.Color()
  for (let i = 0; i < wash.count; i++) {
    const x = 54 * sin(i * 462.33)
    const z = -3 - (i % 6) * 5 + 2 * sin(x * 0.38 + i % 6) + 1.4 * sin(i * 21.41)
    const r = 0.009 + 0.055 * sin(i * 31.75) ** 8
    chip.position.set(x, ground(x, z) - 0.09 * r, z)
    chip.scale.set(r, r * 0.48, r * 0.79)
    chip.rotation.y = i
    chip.updateMatrix()
    wash.setMatrixAt(i, chip.matrix)
    wash.setColorAt(i, tint.setScalar(0.27 + 1.15 * sin(i * 81) ** 2))
  }
  wash.receiveShadow = true
  scene.add(wash)
  staticMeshes.push(wash)
  const roadDetails: T.Mesh[] = []
  for (const bank of gravelBanks(parcels)) {
    const ridge = new T.Mesh(mudRidges(bank, ground), groundMaterial)
    ridge.castShadow = ridge.receiveShadow = true
    const chips = new T.InstancedMesh(pebble, rock, bank.length)
    bank.forEach(([x, z], i) => {
      const r = 0.011 + 0.044 * sin(i * 17.23) ** 4
      chip.position.set(x, ground(x, z) - 0.12 * r, z)
      chip.scale.set(r, r * 0.71, r * 0.79)
      chip.rotation.set(0.35 * sin(i), i, 0.24 * cos(i))
      chip.updateMatrix()
      chips.setMatrixAt(i, chip.matrix)
      chips.setColorAt(i, tint.setScalar(1.06 + 2.35 * sin(i * 13.27) ** 2))
    })
    chips.receiveShadow = true
    roadDetails.push(ridge, chips)
  }
  // Splintered driftwood and shingle accumulate around the impact rims.
  for (const [cx, cz, r] of craters) {
    for (let j = 0; j < 72; j++) {
      const a = rand() * Math.PI * 2,
        d = r * (0.8 + rand() ** 2 * 0.85),
        x = cx + d * sin(a),
        z = cz + d * cos(a)
      const s = 0.04 + rand() ** 3 * 0.28
      piece(batches, rock, x, ground(x, z) - s * 0.13, z, s * 1.2, s * 0.52, s, shingleRock).rotation.set(
        rand() * 0.8,
        a,
        rand() * 0.4,
      )
    }
  }
  // Broken boards from the sea wall, landing ramps and crates litter the shingle and the upper beach, thinning seaward.
  // One plank-width strip of the texture runs along each board; a sine hash keeps rand() stable for everything after.
  const timber = new T.MeshStandardMaterial({ map: planks, color: 0xe6e0d6, roughness: 0.92 })
  const board = new T.BoxGeometry()
  const grain = board.attributes.uv
  for (let k = 0; k < grain.count; k++) grain.setX(k, grain.getX(k) * 0.1)
  for (let i = 0; i < 820; i++) {
    const h = (k: number) => { const v = sin(i * k) * 43758.5453; return v - Math.floor(v) }
    const shingleBand = i < 620
    const x = 380 * h(12.9898) - 190,
      z = shingleBand ? -53 - 12 * h(78.233) : -6 - 48 * h(78.233) ** 0.7
    if (exitDistance(x, z) < 4 || ground(x, z) < 0.15) continue
    const length = 0.5 + 2.6 * h(37.719) ** 2,
      width = 0.16 + 0.12 * h(5.13)
    const wedge = i % 9 === 0 && z > -62 && z < -55
    const b = piece(batches, timber, x, ground(x, z) + 0.012, z, width, 0.035, length, board)
    // Some lean against the wall or a pile; the rest lie flat with a slight warp.
    b.rotation.set(wedge ? -0.55 - 0.4 * h(3.7) : 0.06 * (h(9.1) - 0.5), 6.3 * h(51.3), 0.08 * (h(17.7) - 0.5))
    if (wedge) b.position.y += 0.5 * length * Math.sin(-b.rotation.x)
    if (i % 5 === 0) {
      const s = piece(batches, timber, x + 0.4, ground(x + 0.4, z + 0.3) + 0.012, z + 0.3, 0.07, 0.03, 0.25 + 0.5 * h(2.2), board)
      s.rotation.y = 6.3 * h(23.1)
    }
  }
  // Snapped wall posts lean out of the shingle where the timber wall was breached.
  for (let i = 0; i < 70; i++) {
    const h = (k: number) => { const v = sin(i * k) * 43758.5453; return v - Math.floor(v) }
    const x = 360 * h(4.898) - 180,
      z = -61 - 3.5 * h(9.233)
    if (exitDistance(x, z) < 5) continue
    const tall = 0.5 + 1.1 * h(1.77)
    const post = piece(batches, timber, x, ground(x, z) + tall / 2 - 0.25, z, 0.2, tall + 0.5, 0.2, board)
    post.rotation.set(0.35 * (h(6.1) - 0.5), h(2.9) * 3, 0.35 * (h(8.3) - 0.5))
  }
  const postPart = (name: string) => posts.scene.getObjectByName(name)!.clone()
  const outpost = postPart('west-post')
  outpost.position.x = westPost.x
  outpost.position.y += westPost.floor
  outpost.position.z += westPost.z
  outpost.traverse(o => { o.castShadow = true })
  batches.add(outpost)
  for (const { i, x, z, angle } of bunkers) {
    const y = ground(x, z)
    const casemate = postPart(i === 0 ? 'entrance' : i % 2 === 0 ? 'lookout' : 'bunker')
    casemate.traverse(o => { o.castShadow = true })
    casemate.position.set(x, y - 1.7, z)
    casemate.rotation.y = angle
    batches.add(casemate)
    if (i !== 0) {
      // The gun room behind the embrasure: bare concrete lit only through the opening, its floor at the outside grade.
      // Ready rounds stand along one wall and ammunition boxes along the other.
      const room = new T.Group()
      room.position.copy(casemate.position)
      room.rotation.y = angle
      piece(room, cell, 0, 3.2, -1.2, 3.8, 2.2, 4)
      piece(room, slab, 0, 2.05, -0.5, 5.2, 0.1, 5.4)
      piece(room, concrete, 1.12, 2.71, 1.69, 1.38, 1.22, .52)
      for (let k = 0; k < 6; k++) piece(room, brassShell, -1.65, 2.36, -2.9 + k * 0.3, 0.09, 0.52, 0.09, round)
      for (const [h, w] of [[0, 0], [1, 0], [0, 1], [0, 2]])
        piece(room, khaki, 1.45, 2.27 + h * 0.34, -2.8 + w * 0.62, 0.62, 0.33, 0.5).rotation.y = 0.05 * (h + w)
      piece(room, roomLamp, 0, 4, -3.15, 0.22, 0.14, 0.08)
      batches.add(room)
    }
  }
  const boats: T.Group[] = []
  const scuff = texture(rust, positionWorld.xy.add(positionWorld.zy).mul(0.45)).r
  transport.scene.traverse((o) => {
    if (!(o instanceof T.Mesh) || o.material.name !== 'LCVP') return
    o.material = hullMaterial(o.material, rust)
  })
  landing.scene.traverse((o) => {
    if (
      !(o instanceof T.Mesh) ||
      !o.material.map ||
      !['LCVP_Texture', 'Camouflage_de_l_US_NAVY', 'Gris_Fonc'].includes(o.material.name)
    )
      return
    const paint = texture(o.material.map).rgb
    const faded = vec3(paint.dot(vec3(0.21, 0.6, 0.19)))
    const steel = new MeshStandardNodeMaterial({ side: T.DoubleSide, roughness: 0.79 })
    steel.colorNode = mix(faded, paint, 0.21).mul(scuff.mul(1.6).add(0.56))
    o.material = steel
  })
  const hemp = surface(rust, 0x594833)
  const rope = new T.TubeGeometry(
    new T.CatmullRomCurve3([
      new T.Vector3(0.74, 0.73, 4.84),
      new T.Vector3(0.84, 0.75, 5.36),
      new T.Vector3(0.93, 0.35, 5.33),
      new T.Vector3(1.12, 0.3, 5.23),
      new T.Vector3(1.34, 0.73, 5.14),
      new T.Vector3(1.44, 0.72, 4.73),
    ]),
    36,
    0.039,
    7,
  )
  function boat(x: number, z: number, angle: number) {
    const b = new T.Group()
    const hull = (z < 34 ? transport : landing).scene.clone()
    hull.position.z = -1.29
    hull.traverse((o) => {
      if (o instanceof T.Mesh) {
        // The water shader does not sample the shadow map.
        o.receiveShadow = true
      }
    })
    if (Math.abs(x) < 22 && z < 34 && x) {
      for (let j = 0; j < 3; j++) {
        const coil = new T.Mesh(rope, hemp)
        coil.scale.x = x < 0 ? 1 : -1
        coil.position.set(0, -j * 0.041, j * 0.018)
        b.add(coil)
      }
    }
    b.add(hull)
    b.position.set(x, 0, z)
    b.rotation.y = angle
    if (z >= 34) sea.wake(b, 5.6, 3.2, 9)
    if (Math.abs(x) < 22 && z < 34) {
      scene.add(b)
      boats.push(b)
    } else batches.add(b)
  }
  for (const [x, z, angle] of craft) boat(x, z, angle)
  for (let i = -9; i <= 9; i++) {
    boat(i * 27 + rand() * 20, 38 + rand() * 59, rand() - 0.5)
    if (i % 2 !== 0) continue
    const ship = escort.scene.clone()
    ship.rotation.y = 1.18 + sin(i * 5) * 0.46
    ship.scale.setScalar(0.42 + 0.13 * sin(i * 1.2))
    // The keel rises from local y=0 to y=5 along the 106 m hull.
    ship.position.set(i * 50 + sin(i) * 26, -6 * ship.scale.y, 125 + rand() * 85)
    sea.wake(ship, 53 * ship.scale.z, 18 * ship.scale.x, 0)
    batches.add(ship)
  }
  const [rocks, kit] = await Promise.all([scans, props, works, houses])
  // Bucket the scattered kit by location and leave small details out of the aerial map.
  const loose = new T.Group()
  loose.name = 'Beach debris'
  scene.add(loose)
  const pieces = new Map(kit.map(({ scene }) => [scene.children[0].name, new InstancedModel({ source: scene, cellSize: 24 })]))
  const pose = new T.Object3D()
  const sites = debrisSites(ground)
  for (const { name, x, y, z, dx, dz, yaw, r } of sites) {
    pose.position.set(x, y, z)
    pose.quaternion.setFromUnitVectors(pose.up, new T.Vector3(-dx, 1, -dz).normalize())
    pose.rotateY(yaw)
    pose.updateMatrix()
    pieces.get(name)!.add(pose.matrix)
    shadow(x, z, r)
  }
  for (const model of pieces.values()) {
    for (const mesh of model.build({ parent: loose, castShadow: true, receiveShadow: true })) {
      mesh.geometry.computeBoundingSphere()
      mesh.userData.drawDistance = Math.max(36, mesh.geometry.boundingSphere!.radius * 47)
      staticMeshes.push(mesh)
    }
  }
  batches.updateMatrixWorld(true)
  const groups = new Map<string, T.Mesh[]>()
  batches.traverse((o) => {
    if (o instanceof T.Mesh && o.visible) {
      const key = o.material.uuid + o.geometry.uuid
      if (!groups.has(key)) groups.set(key, [])
      groups.get(key)!.push(o)
    }
  })
  for (const list of groups.values()) {
    const { geometry, material, parent } = list[0]
    const vertices = geometry.attributes.position.count
    const indices = geometry.index?.count ?? vertices
    // AutoLOD already partitions its placements. Only split large single-detail rows.
    const model = new InstancedModel({
      source: new T.Mesh(geometry, material),
      cellSize: lodChainOf(geometry) ? false : indices * list.length >= 150000 ? 64 : indices * list.length > 72000 ? 128 : false,
    })
    for (const mesh of list) model.add(mesh.matrixWorld)
    staticMeshes.push(...model.build({
      parent: scene,
      // The size cutoff is for incidental clutter. Keep roofs and walls in the sun pass.
      castShadow: material !== shadowMat && (list[0].castShadow || (parent === batches && list.length < 1200 && vertices < 10000)),
      receiveShadow: true,
    }))
  }
  prepareScenery(scene, [...rocks, ...staticMeshes])
  const casualties = fallen(scene, ground, ranger, trauma.scene)
  staticMeshes.push(...casualties.meshes)
  hinterland.add(...roadDetails)
  const cull = coastVisibility([...strips, sea.mesh], [...rocks, ...roadDetails, ...staticMeshes], sun, terrainGrids[2])
  ctx.beforeRender(() => {
    if (hinterland.visible) cullVillage?.(camera)
    sea.setDistance(Math.max(camera.position.y, -camera.position.z))
    casualties.update(cull(camera))
  })
  const animateEffects = await effects(scene, ground, wreck.scene, camera, armor.scene, trauma.scene.getObjectByName('Round') as T.Mesh)
  const fabric = surface(wall, 0x747158),
    canvas = surface(stone, 0x797254),
    leather = surface(rust, 0x3a3329)
  function standIn(b: T.Group, i: number) {
    const torso = new T.Group()
    torso.position.y = 0.85
    b.add(torso)
    const cloth = isEnemy(i) ? canvas : i % 2 ? fabric : khaki
    piece(torso, cloth, 0, 0.32, 0, 0.275, 0.435, 0.18, ball)
    piece(torso, leather, 0, 0.08, 0, 0.26, 0.073, 0.19, ball)
    piece(torso, steel, 0, 0.71, -0.056, 0.132, 0.173, 0.134, ball)
    piece(torso, khaki, 0, 0.826, -0.05, 0.18, 0.143, 0.195, ball)
    piece(torso, leather, 0, 0.771, -0.05, 0.191, 0.034, 0.202, ball)
    piece(torso, canvas, 0, 0.42, 0.2, 0.38, 0.43, 0.21)
    piece(torso, fabric, 0, 0.55, 0.293, 0.37, 0.15, 0.063)
    piece(torso, canvas, 0, 0.17, 0.24, 0.265, 0.086, 0.11, ball)
    for (const s of [-1, 1]) {
      piece(torso, leather, s * 0.122, 0.425, 0.322, 0.032, 0.448, 0.028)
      piece(torso, cloth, s * 0.258, 0.453, -0.01, 0.105, 0.207, 0.119, ball).rotation.x = -0.5
      piece(torso, cloth, s * 0.255, 0.315, -0.16, 0.09, 0.21, 0.088, ball).rotation.x = 1.1
      piece(torso, canvas, s * 0.234, 0.044, 0.129, 0.087, 0.12, 0.09, ball)
    }
    const legs = [-1, 1].map((s) => {
      const leg = new T.Group()
      leg.position.set(0.121 * s, 0.89, 0)
      b.add(leg)
      piece(leg, cloth, 0, -0.217, 0, 0.12, 0.284, 0.137, ball)
      const knee = new T.Group()
      leg.add(knee)
      knee.position.y = -0.416
      piece(knee, cloth, 0, -0.166, 0, 0.095, 0.235, 0.106, ball)
      piece(knee, leather, 0, -0.33, 0, 0.091, 0.14, 0.093, ball)
      piece(knee, dark, 0, -0.426, -0.049, 0.087, 0.074, 0.152, ball)
      return { leg, knee }
    })
    return (soldier: Pick<Battle['troops'][number], 'phase' | 'action'>) => {
      const {phase, action} = soldier
      const a=action==='Walk'||action==='Run'?sin(phase):0
      torso.position.y=action==='Crouch'?.56:.85
      torso.rotation.set(-0.32 + 0.06 * a, 0.15 * a, 0)
      legs.forEach(({ leg, knee }, i) => {
        leg.rotation.x = 0.21 + (i ? 1 : -1) * 0.65 * a
        knee.rotation.x = -0.31 - 0.71 * max(0, (i ? 1 : -1) * cos(phase))
      })
    }
  }
  const land = reinforcements(scene, ground, standIn, disc, shadowMat)
  const frustum = new T.Frustum(),
    vp = new T.Matrix4(),
    bound = new T.Sphere(new T.Vector3(), 1.45)
  const enemyFabric = new Map<T.Material, T.MeshStandardMaterial>()
  const shades = new T.InstancedMesh(disc, shadowMat.clone(), troopCount * 3)
  shades.material.opacity = 0.66
  shades.frustumCulled = false
  shades.count = 0
  scene.add(shades)
  const shade = new T.Object3D()
  const slope = new T.Vector3()
  function contact(x: number, y: number, z: number, width: number, length: number) {
    shade.position.set(x, y, z)
    shade.scale.set(width, 1, length)
    shade.updateMatrix()
    shades.setMatrixAt(shades.count++, shade.matrix)
  }
  const wetCloth = new Map<T.Material, MeshStandardNodeMaterial>()
  function uniformForEnemy(o: T.Object3D) {
    if (!(o instanceof T.Mesh) || defender) return
    if (!enemyFabric.has(o.material)) {
      const grey = o.material.clone()
      grey.color.setHex(import.meta.env.HAS_RANGERS ? 0x758a99 : 0x9abbd1)
      enemyFabric.set(o.material, grey)
    }
    o.material = enemyFabric.get(o.material)
  }
  const updatePosts = standingPosts(scene, defender ?? ranger, automatic.scene, ground, uniformForEnemy)
  const squad = Array.from({ length: troopCount }, (_, i) => {
    const b = new T.Group()
    scene.add(b)
    ctx.interpolate(b)

    const fine: T.Mesh[] = []
    const actor = isEnemy(i) && defender ? defender : ranger
    const figure = clone(actor.scene)
    figure.rotation.y = Math.PI
    figure.scale.setScalar(0.252)
    b.add(figure)
    figure.traverse((o) => {
      if (isEnemy(i)) uniformForEnemy(o)
      if (o instanceof T.Mesh) {
        if (o.geometry.index?.count < 470) fine.push(o)
        if (o.geometry.index?.count > 1300) casters.push({ mesh: o, index: i })
        o.receiveShadow = true
        if (i < 4 && o.name.startsWith('DrawCall_0')) {
          if (!wetCloth.has(o.material)) {
            const wet = new MeshStandardNodeMaterial()
            T.MeshStandardMaterial.prototype.copy.call(wet, o.material)
            wet.emissiveNode = sea.lip
            wetCloth.set(o.material, wet)
          }
          o.material = wetCloth.get(o.material)
        }
      }
    })
    const tip = isEnemy(i) && isAutomatic(i) ? equip(figure, automatic.scene) : undefined
    const run = createCast(figure, actor.animations)
    return { b, run, fine, tip, fall: null as ReturnType<typeof createRagdoll>, settled: false }
  })
  const medic = clone(ranger.scene)
  medic.name = 'Aid post attendant'
  medic.getObjectByName('defaultMaterial')?.removeFromParent()
  medic.scale.setScalar(0.252)
  medic.position.set(aidPost[0]+0.49, ground(aidPost[0], aidPost[1])+0.08, aidPost[1]+1.14)
  medic.traverse(o => { if (o instanceof T.Mesh) o.receiveShadow = true })
  const medicMixer = new T.AnimationMixer(medic)
  medicMixer.clipAction(T.AnimationClip.findByName(ranger.animations, 'Idle')!).play()
  hinterland.add(medic)
  const crate = import.meta.env.HAS_CRATE ? (await gltf.loadAsync('/local/crate.glb')).scene : null
  function setDown(model: T.Group, x: number, y: number, z: number, width: number) {
    const box = new T.Box3().setFromObject(model),
      dim = box.getSize(new T.Vector3()),
      center = box.getCenter(new T.Vector3())
    const scale = width / Math.max(dim.x, dim.z)
    model.position.set(x - center.x * scale, y - box.min.y * scale, z - center.z * scale)
    model.scale.setScalar(scale)
    model.traverse((o) => {
      if (o instanceof T.Mesh) {
        o.castShadow = true
        o.receiveShadow = true
      }
    })
    scene.add(model)
    return dim.y * scale
  }
  const post = ground(0, -92)
  radio.scene.rotation.y = 0
  for (const [x,z] of [[0,-92],[5,-232.1]]) {
    const base = ground(x, z)
    const tableHeight = crate ? setDown(crate.clone(), x, base - 0.1, z, 1.25) - 0.1 : 0.8
    if (!crate) piece(scene, canvas, x, base + 0.38, z, 1.15, 0.84, 0.8)
    setDown(radio.scene.clone(), x, base + tableHeight, z, 0.68)
  }
  for (const x of [-1.52, 2.45]) {
    const ceiling = new T.PointLight(0xffd9a1, 4, 3.8)
    ceiling.position.set(x, post + 2.43, -98.84)
    scene.add(ceiling)
  }
  const lamp = new T.PointLight(0xffd69b, 23, 5)
  lamp.position.set(-1.15, post + 2.08, -90.9)
  scene.add(lamp)
  const brass = new T.MeshStandardMaterial({ color: 0x7e653c, roughness: 0.5 })
  const light = new T.MeshBasicMaterial({ color: 0xc9ac72 })
  piece(scene, brass, -0.72, post + 2.3, -92, 0.06, 0.08, 1)
  piece(scene, light, -0.72, post + 2.12, -91.58, 0.095, 0.16, 0.095, ball)
  piece(scene, steel, -0.72, post + 2.27, -91.58, 0.135, 0.04, 0.135, ball)
  if (crate) {
    setDown(crate.clone(), -1.8, post - 0.08, -93.28, 1.48)
    setDown(crate.clone(), -3, post - 0.12, -92.8, 1.12)
  }
  piece(scene, steel, -0.72, post + 1.65, -92.5, 0.045, 3.9, 0.045)
  piece(scene, khaki, -0.72, post + 3.25, -92.5, 0.6, 0.37, 0.02)
  const deliveries = [0,1,2,5,6,10]
  const markers = deliveries.map((step) => {
    const marker = new T.Group()
    scene.add(marker)
    const bag = piece(marker, canvas, 0, 0.246, 0, 0.86, 0.54, 0.58)
    bag.castShadow = true
    bag.receiveShadow = true
    for (const s of [-0.3, 0.3]) {
      piece(bag, leather, s, 0, 0, 0.09, 1.05, 1.04)
      piece(bag, grey, s, 0.13, 0.53, 0.13, 0.12, 0.03)
    }
    piece(bag, canvas, 0, 0.34, 0.51, 1, 0.29, 0.07)
    piece(bag, leather, 0, 0.59, 0, 0.28, 0.055, 0.06)
    for (const s of [-1, 1]) piece(bag, leather, s * 0.13, 0.55, 0, 0.047, 0.13, 0.06)
    if (step === 10) {
      const linen = new T.MeshStandardMaterial({color: 0xe5dbc1})
      const green = new T.MeshStandardMaterial({color: 0x215739})
      for (const sign of [-1,1]) {
        piece(bag, linen, 0.506 * sign, 0, 0, 0.02, 0.65, 0.61)
        piece(bag, green, 0.52 * sign, 0, 0, 0.02, 0.47, 0.14)
        piece(bag, green, 0.52 * sign, 0, 0, 0.02, 0.15, 0.44)
      }
    }
    piece(marker, shadowMat, 0, 0.04, 0, 0.76, 1, 0.46, disc).rotation.x = 0.05
    return marker
  })
  // One instanced draw for small, ballistic arcs of water near the moving cast and hulls.
  // Break larger crests into flecks. Mipmaps keep the fine droplets stable at distance.
  const flecks = falloff.slice()
  let spraySeed = 1944
  for (let i = 3; i < flecks.length; i += 4) {
    spraySeed = (spraySeed * 16807) % 2147483647
    flecks[i] = min(255, flecks[i] * (0.016 + 12 * (spraySeed / 2147483647) ** 8))
  }
  const sprayMap = new T.DataTexture(flecks, 64, 64)
  sprayMap.generateMipmaps = true
  sprayMap.minFilter = T.LinearMipmapLinearFilter
  sprayMap.magFilter = T.LinearFilter
  sprayMap.needsUpdate = true
  const mist = new T.InstancedMesh(
    new T.PlaneGeometry(),
    new T.MeshBasicMaterial({
      map: sprayMap,
      color: 0xe9f3f5,
      transparent: true,
      depthWrite: false,
      opacity: 0.58,
    }),
    1600,
  )
  mist.frustumCulled = false
  scene.add(mist)
  // A shared camera basis and precomputed spray pattern avoid hundreds of Object3D updates per tick.
  const droplets = Array.from({ length: 240 }, (_, j) => ({
    side: j % 2 ? 1 : -1,
    dx: sin(j * 2.4),
    dz: cos(j * 2.4),
    lift: 0.38 + 0.62 * sin(j * 34.16) ** 2,
    drift: 0.15 + 0.37 * sin(j * 47) ** 2,
    offset: cos(j * 13.1) * 0.24,
    size: 0.008 + 0.022 * sin(j * 67) ** 6,
  }))
  function drop(x: number, y: number, z: number, width: number, height: number) {
    if (mist.count >= mist.instanceMatrix.count) return
    const basis = camera.matrixWorld.elements,
      m = mist.instanceMatrix.array
    const start = 16 * mist.count++
    for (let k = 0; k < 3; k++) {
      m[start + k] = basis[k] * width
      m[start + 4 + k] = basis[4 + k] * height
      m[start + 8 + k] = basis[8 + k]
    }
    m[start + 12] = x
    m[start + 13] = y
    m[start + 14] = z
  }
  function spray(x: number, z: number, t: number, id: number, hull = false) {
    if (z < 0 || (camera.position.x - x) ** 2 + (camera.position.z - z) ** 2 > 21 ** 2) return
    const y = sea.heightAt(x, z, t),
      phase = t * 2.8 + id
    const left = 1 + 0.6 * cos(phase * 6.28 - 1),
      right = 1 + 0.6 * cos(phase * 6.28 + 1)
    for (let j = 0; j < (hull ? 240 : 134) && mist.count < mist.instanceMatrix.count; j++) {
      const q = (phase + j * 0.618) % 1
      const { side, lift, drift, offset, size } = droplets[j]
      const rise = (hull ? 0.58 : 0.31) * lift * (side < 0 ? left : right)
      const width = size * (1.12 - 0.73 * q),
        height = width * (1 + 0.64 * Math.abs(1 - 2 * q))
      drop(x + side * (0.14 + q * drift), y + 4 * q * (1 - q) * rise - 0.025, z + offset + q * 0.51, width, height)
    }
  }
  // Intersect each moving leg with the local wave, keeping the burst in the existing mist batch.
  const hit = new T.Vector3()
  function churn(x: number, y: number, z: number, t: number, phase: number,
    foot: T.Vector3 & { knee: T.Vector3; hip: T.Vector3 }, slope: T.Vector3) {
    const { knee, hip } = foot
    const sole = foot.y - foot.x * slope.x - foot.z * slope.z
    const level = sea.heightAt(x + knee.x, z + knee.z, t) - y
    if (level < sole - 0.04) return
    if (level < knee.y) {
      hit.set(foot.x, sole, foot.z).lerp(knee, clamp((level - sole) / max(0.01, knee.y - sole)))
    } else {
      hit.copy(knee).lerp(hip, clamp((level - knee.y) / max(0.01, hip.y - knee.y)))
    }
    x += hit.x
    z += hit.z
    y = sea.heightAt(x, z, t)
    const strength = clamp((level - sole + 0.04) * 8) * (0.8 + 0.2 * cos(phase))
    for (let j = 0; j < 72; j++) {
      const { drift, lift, size, dx, dz } = droplets[j]
      const q = (phase / Math.PI + lift * 7.1 + j * 0.427) % 1
      const base = j < 44
      const radius = 0.14 + (base ? 0.38 : 0.72) * drift * q
      const rise = 4 * q * (1 - q) * lift * strength * (base ? 0.087 : 0.27)
      const width = (base ? 0.049 + size * 1.9 : size * 1.3) * (1 - 0.65 * q) * strength
      drop(x + dx * radius, y + rise - 0.009,
        z + dz * radius + 0.12 * q, width, width * (base ? 0.82 : 1.62))
    }
  }
  const view = createViewmodel(ctx, arms, prop)
  // The ejection port sits on top of the receiver, in the rifle mesh's own frame.
  const rifle = prop.scene.children[0],
    port = new T.Vector3(),
    lastEye = camera.position.clone(),
    carried = new T.Vector3()
  const spent = casings(scene, ground)
  const shadowEye = new T.Vector3()
  let lastBattle: Battle | undefined
  return (
    t: number,
    dt: number,
    first: boolean,
    moving: boolean,
    sprinting: boolean,
    wading: boolean,
    focus: number,
    lean: number,
    shotAge: number,
    battle: Battle,
    step: number,
    itinerary: typeof route,
    impact: (x: number, z: number, kind: string) => void,
    emptied = false,
    tink: (landed: number) => void = () => {},
    clipOut = false,
    incoming: (event: Battle['fresh'][number]) => void = () => {},
  ) => {
    // The bluff occludes villages and their gravel roads at beach level.
    country.update(camera.position)
    hinterland.visible = camera.position.z < -60 || camera.position.y > 7
    const frame = Math.floor(t * 30 + 1e-6)
    // A sector switch on the briefing or the map moves the camera without advancing time.
    if (frame !== shadowFrame || shadowEye.distanceToSquared(camera.position) > 1) {
      shadowEye.copy(camera.position)
      // Snap in light space so moving across the beach never slides the shadow texels.
      const focus = sun.target.position.copy(camera.position)
      if (focus.y > 100) focus.set(0, 12, -93)
      const texel = (sun.shadow.camera.right - sun.shadow.camera.left) / sun.shadow.mapSize.x
      for (const axis of [right, up]) {
        const d = focus.dot(axis)
        focus.addScaledVector(axis, Math.round(d / texel) * texel - d)
      }
      sun.position.copy(focus).add(sunlight)
      for (const { mesh, index } of casters) {
        const { x, z } = battle.troops[index]
        mesh.castShadow = (x - focus.x) ** 2 + (z - focus.z) ** 2 < 24 ** 2
      }
      sun.shadow.needsUpdate = true
      shadowFrame = frame
    }
    fireTime.value = t
    mist.count = 0
    medic.visible = !!country.inland && camera.position.distanceToSquared(medic.position) < 70 ** 2
    if (medic.visible) medicMixer.update(dt)
    // A retry brings a new battle: the last attempt's brass goes with it.
    if (battle !== lastBattle) {
      spent.clear()
      sandBed.reset()
      lastBattle = battle
    }
    if (dt) carried.subVectors(camera.position, lastEye).divideScalar(dt)
    lastEye.copy(camera.position)
    const drawView = view(dt, first, moving, sprinting, wading, focus, lean, shotAge)
    // Eject from this frame's rifle pose, after the viewmodel has moved it.
    if (dt > 0 && first && (shotAge === 0 || clipOut)) {
      rifle.updateWorldMatrix(true, false)
      // A reload with rounds left throws the clip alone.
      spent.eject(rifle.localToWorld(port.set(0.012, 0.062, 0.13)), camera, carried, emptied || clipOut, shotAge === 0)
    }
    const landed = spent.update(dt)
    if (landed) tink(landed)
    sandBed.update(battle.time, battle.fresh)
    sea.setTime(t, battle.troops, battle.tanks[0])
    for (const b of boats) {
      const { x, z } = b.position
      const front = sea.heightAt(x, z - 4, t),
        back = sea.heightAt(x, z + 4, t)
      b.position.y = 0.045 + (front + back) * 0.29
      b.rotation.x = Math.atan((front - back) / 8)
      b.rotation.z = 0.025 * sin(t * 2 + x)
    }
    markers.forEach((o, i) => {
      const [x, z] = itinerary[deliveries[i]]
      if (o.position.x !== x || o.position.z !== z) o.position.set(+x, ground(+x, +z), +z)
      o.visible = deliveries[i] >= step && (deliveries[i] !== 10 || step === 10)
    })
    frustum.setFromProjectionMatrix(
      vp.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse),
      camera.coordinateSystem,
    )
    land(t, camera, frustum)
    for (const [x, z, angle] of craft.slice(1, 3))
      spray(
        x + 5.13 * sin(angle) + Math.sign(angle) * 1.26 * cos(angle),
        z + 5.13 * cos(angle) - Math.sign(angle) * 1.26 * sin(angle),
        t,
        Math.abs(x),
        true,
      )
    shades.count = 0
    for (const [i, { b, run, fine }] of squad.entries()) {
      const unit = battle.troops[i]
      sandBed.step(unit)
      const actor = squad[i]
      const { x, z: p, yaw } = unit
      if (unit.down) {
        if (!actor.fall) {
          b.position.set(x, ground(x, p), p)
          b.rotation.y = yaw
          run(unit, 0)
          const [vx, vy, vz] = unit.hit ?? [unit.side * 0.48, 0.15, 0.3]
          actor.fall = createRagdoll(b, ground, vx, vz, vy, (point) => clearOfCover(point, battle.tanks), trauma.scene, unit.wound, unit.side)
        }
        if (actor.fall && !actor.settled) actor.settled = actor.fall(dt)
        // Cull and shade the fallen like the living, from the pelvis.
        const center = actor.fall?.center
        if (!center) {
          b.visible = false
          continue
        }
        bound.center.copy(center)
        b.visible = center.distanceToSquared(camera.position) < 100 ** 2 && frustum.intersectsSphere(bound)
        if (b.visible) {
          slope.set((ground(center.x - 0.25, center.z) - ground(center.x + 0.25, center.z)) * 2, 1,
            (ground(center.x, center.z - 0.25) - ground(center.x, center.z + 0.25)) * 2)
          shade.rotation.set(Math.atan(slope.z), yaw, -Math.atan(slope.x))
          contact(center.x, ground(center.x, center.z) + 0.04, center.z, 0.62, 0.95)
        }
        continue
      }
      if (actor.fall) {
        actor.fall.reset()
        actor.fall = null
        actor.settled = false
      }
      // The bluff separates the villages from the beach below.
      if (camera.position.y < 32 && ((p < -150 && camera.position.z > -60) ||
          (p > -76 && camera.position.z < -155))) {
        b.visible = false
        continue
      }
      b.position.set(x, ground(x, p) - 0.014, p)
      b.rotation.y = yaw
      bound.center.copy(b.position)
      bound.center.y += 1
      b.visible = frustum.intersectsSphere(bound)
      if (!b.visible) continue
      const close = bound.center.distanceToSquared(camera.position) < 20 ** 2
      for (const mesh of fine) mesh.visible = close
      slope.set((ground(x - 0.25, p) - ground(x + 0.25, p)) * 2, 1,
        (ground(x, p - 0.25) - ground(x, p + 0.25)) * 2)
      const pose = actor.tip && unit.action === 'Burst'
        ? { ...unit, elapsed: recoilTime(battle.time - unit.shotAt) } : unit
      const feet = run(pose, dt, close || unit.prone ? slope : undefined, -b.position.y)
      if (feet && p > 0 && feet.length === 2) {
        churn(x, b.position.y, p, t, unit.phase, feet[0], slope)
        churn(x, b.position.y, p, t, unit.phase + Math.PI, feet[1], slope)
      } else spray(x, p, t, i)
      shade.rotation.set(Math.atan(slope.z), 0, -Math.atan(slope.x))
      contact(x, b.position.y + 0.04, p, 0.48, 0.52)
      if (feet) {
        shade.rotateY(yaw)
        for (const foot of feet) {
          const size = 1 - foot.y / 0.16
          if (size <= 0) continue
          const fx = x + foot.x, fz = p + foot.z
          contact(fx, ground(fx, fz) + 0.012, fz, size * 0.21, size * 0.29)
        }
      }
    }
    updatePosts(battle, camera.position)
    for (const event of battle.fresh) {
      if (!event.incoming) continue
      const actor = squad[event.actor]
      if (actor?.tip && actor.b.visible) alignFlash(event, actor.tip)
      incoming(event)
    }
    animateEffects(t, impact, battle, drop, hinterland.visible && !!country.inland, drawView)
    shades.instanceMatrix.needsUpdate = true
    uploadParticles(mist)
  }
}
