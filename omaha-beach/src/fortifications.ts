import { bunkerBerm, exitDistance, trenches, trenchSpacing, wireBelts, wireContour } from './inland-layout.js'
import { inRock } from './rocks.js'
import * as T from 'three'
import { lodChainOf, type ICtx } from '@threenative/core'
import type { GLTF } from 'three/addons/loaders/GLTFLoader.js'

export async function fortifications(
  group: T.Group,
  ground: (x: number, z: number) => number,
  assets: ICtx['assets'],
  rocksPlaced?: Promise<unknown>,
) {
  const [kit, props] = await Promise.all(
    ['trench', 'props'].map((name) => assets.model<GLTF>('/' + name + '.glb', { whole: true })),
  )
  // Preserve each mesh's authored proportions but discard the sample layout.
  function part(scene: T.Group, id: string) {
    scene.updateMatrixWorld(true)
    let source: T.Mesh | undefined
    scene.traverse((o) => {
      if (o instanceof T.Mesh && o.name === id) source = o
    })
    if (!source) throw Error('Missing kit piece ' + id)
    const g = source.geometry.clone().applyMatrix4(source.matrixWorld)
    g.computeBoundingBox()
    const box = g.boundingBox!,
      center = box.getCenter(new T.Vector3())
    g.translate(-center.x, -box.min.y, -center.z)
    const mat = (source.material as T.MeshStandardMaterial).clone()
    // The drum's near-black painted metal loses its detail under a sky without an environment probe.
    if (id === '1') {
      mat.color.setRGB(3.9, 4.6, 5.1)
      mat.metalness = 0.24
      mat.roughness = 0.71
      mat.emissive.setHex(0x202426)
    } else if (id === '2') {
      mat.color.setRGB(1.24, 1.46, 1.72)
      mat.normalScale.setScalar(0.65)
    } else if (id === '3') {
      mat.color.setRGB(0.59, 0.62, 0.64)
      mat.roughness = 0.86
    } else if (scene === kit.scene) {
      mat.color.setRGB(0.67, 0.93, 1.24)
      mat.roughness = .53
      mat.emissiveMap = mat.map
      mat.emissive.setRGB(.085,.107,.15)
    } else {
      mat.metalness = 0.36
      mat.roughness = 0.83
    }
    if (mat.map) mat.map.anisotropy = 4
    // Fade the foot of each reused section into the damp sand.
    const colors = [],
      p = g.attributes.position
    for (let j = 0; j < p.count; j++) {
      const shade = 0.53 + 0.47 * T.MathUtils.smoothstep(p.getY(j), 0, 0.38)
      if (id === 'Box019_Straight_section_0' && p.getY(j) < 1.4) {
        // Flatten the corrugated skirt where its folds would pierce the dirt floor.
        const x = p.getX(j)
        if (Math.abs(x) > 0.67 && p.getY(j) > 0.19)
          p.setX(j, Math.sign(x) * Math.max(Math.abs(x), 1.11))
        colors.push(shade * 0.78, shade * 0.49, shade * 0.28)
      } else colors.push(shade, shade, shade)
    }
    if (id === 'Box019_Straight_section_0') g.computeVertexNormals()
    const tint = new T.Float32BufferAttribute(colors, 3)
    for (const level of lodChainOf(g)?.levels ?? [g]) level.setAttribute('color', tint)
    mat.vertexColors = true
    return (x: number, y: number, z: number, rotation: number, scale = 1) => {
      const obj = new T.Mesh(g, mat)
      obj.position.set(x, y, z)
      obj.rotation.y = rotation
      obj.scale.setScalar(scale)
      group.add(obj)
      return obj
    }
  }
  const wood = part(kit.scene, 'Box088_Right_section_0')
  const floor = part(kit.scene, 'Box092_Floor_section_0')
  const wall = part(kit.scene, 'Box019_Straight_section_0')
  const bags = part(props.scene, '2'),
    drum = part(props.scene, '1'),
    crate = part(props.scene, '3')
  const fence = part(props.scene, '0'),
    wire = part(props.scene, '0001')
  for (const [start, count] of trenches) {
    for (let i = 0; i < count; i++) {
      const x = start - i * trenchSpacing, z = -102
      // Sample outside the excavated floor. Fit the kit to both banks without tilting its posts.
      const a = ground(x - 1.63, z - 2.4), b = ground(x + 1.63, z - 2.4)
      const c = ground(x - 1.63, z + 2.4), d = ground(x + 1.63, z + 2.4)
      const section = wall(x, Math.min(a + d, b + c) / 2 - 1.68, z, Math.PI / 2)
      section.updateMatrix()
      section.matrixAutoUpdate = false
      section.matrix.elements[1] = (a + b - c - d) / 9.6
      section.matrix.elements[9] = (b + d - a - c) / 6.52
      // Match each bank's grade so the wire and sandbags don't bridge the hillside.
      for (const side of [-1, 1]) {
        const left = side < 0 ? a : c, right = side < 0 ? b : d
        const bank = Math.min((left + right) / 2, ground(x, z + side * 2.4))
        const stacked = (i + side + 1) % 3 !== 0
        for (const place of stacked ? [bags] : [wire, fence]) {
          const prop = place(x, bank - (stacked ? 0.04 : 0.12), z + side * (stacked ? 1.98 : 2.4), 0)
          prop.scale.x = stacked ? 0.62 : 0.54
          prop.scale.y = stacked ? 0.88 : 1.35
          prop.updateMatrix()
          prop.matrixAutoUpdate = false
          prop.matrix.elements[1] = prop.scale.x * (right - left) / 3.26
        }
      }
      if (i === 1) crate(x, ground(x, z + 0.75) - 0.09, z + 0.75, 0.08, 0.63)
    }
  }
  for (const side of [-1, 1]) {
    for (let i = 0; i < (side > 0 ? 40 : 43); i++) {
      const x = side * (5.15 + i * 3.1),
        z = -63 + Math.sin(i * 0.5) * 0.66
      if (exitDistance(x, z) < 5.5) continue
      wood(x, ground(x, z) - 1.33, z, (side * Math.PI) / 2)
      if (i % 4 === 2 && exitDistance(x, z) > 7) {
        const y = ground(x, z - 0.65) - 0.08
        for (const place of [wire, fence]) place(x, y, z - 0.65, 0.08 * side).scale.y = 1.6
      }
      if (i % 4 === 0) bags(x, ground(x, z + 1) - 0.11, z + 1, 0.06 * Math.cos(i))
      if (i % 6 === 1) {
        for (const place of [wire, fence]) place(x, ground(x, z + 2.9) - 0.04, z + 2.9, 0.1 * i)
        drum(x + 1.1, ground(x + 1.1, z + 2) - 0.055, z + 2, 1.3 * i)
      }
    }
    bags(side * 3.25, 16.91, -93, 0, 0.89)
    wood(side * 4.12, 15.97, -91.3, side > 0 ? 0 : Math.PI)
    crate(side * 3.1, 16.97, -90.7, 0.2 * side)
    drum(side * 2.2, 16.95, -90.6, side * 1.2)
  }
  for (const [x, z, a] of [
    [-12, -2, 0.55],
    [9, -14, -0.42],
    [26, -24, 0.22],
    [-18, -38, 1.1],
    [33, -54, -0.5],
    [-42, -17, -0.7],
  ]) {
    for (const place of [wire, fence]) place(x, ground(x, z) - 0.08, z, a)
  }
  // Belts of concertina on pickets follow the contours: a mass along the toe, one across the face, one under the casemates.
  // They break at the draws, the central climb, the berms and the boulders.
  await rocksPlaced
  for (const [row, phase] of wireBelts) {
    // The toe belt is two staggered rows deep, with loose coils tumbled over them.
    const toe = row > -70
    const contour = (x: number, back = 0) => wireContour(row, phase, x) - back
    for (let k = 0, x = -192; x <= 192; k++, x = -192 + k * (toe ? 1.525 : 3.05)) {
      const back = toe && k % 2 ? 1.3 : 0
      const z = contour(x, back)
      if (Math.abs(x) < 8 || exitDistance(x, z) < 7 || bunkerBerm(x, z) > 0.2 || inRock(x, z, 1.4)) continue
      if (toe && k % 3 === 1) {
        const coil = wire(x + 0.4, ground(x, z) + 0.35, z + 0.5, 0.3 * Math.sin(k * 7.1))
        coil.rotation.x = 0.45 * Math.sin(k * 3.3)
        coil.rotation.z = 0.3 * Math.sin(k * 5.7)
        coil.scale.set(0.8, 1.2, 1.1)
      }
      const heading = -Math.atan((contour(x + 1.5, back) - contour(x - 1.5, back)) / 3)
      const left = ground(x - 1.55 * Math.cos(heading), z + 1.55 * Math.sin(heading)),
        right = ground(x + 1.55 * Math.cos(heading), z - 1.55 * Math.sin(heading))
      for (const place of [wire, fence]) {
        const prop = place(x, Math.min(left, right, ground(x, z)) - 0.1, z, heading)
        prop.scale.y = 1.6
        prop.updateMatrix()
        prop.matrixAutoUpdate = false
        prop.matrix.elements[1] = (right - left) / 3.26
      }
    }
  }
  // Ammunition crates and fuel drums dropped by the first waves lie across the sand and shingle.
  for (let i = 0; i < 46; i++) {
    const h = (k: number) => { const v = Math.sin(i * k) * 43758.5453; return v - Math.floor(v) }
    const x = 360 * h(7.31) - 180,
      z = -14 - 48 * h(3.97) ** 0.6
    if (exitDistance(x, z) < 5 || ground(x, z) < 0.2) continue
    if (i % 4) crate(x, ground(x, z) - 0.05, z, 6.3 * h(1.3), 0.55 + 0.25 * h(2.1))
    else drum(x, ground(x, z) - 0.06, z, 6.3 * h(1.9))
  }
  floor(0, 16.99, -91, 0)
  bags(-1.6, 17.78, -94.91, 0, 0.72)
  bags(2.1, 17.78, -94.91, 0.07, 0.72)
}
