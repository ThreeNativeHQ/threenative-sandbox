import * as T from 'three'
import { InstancedBatch, InstancedModel } from '@threenative/core'
import { church, churchyard, houses, isLane, solids } from './inland-layout.js'
import { walls } from './village-sites.js'

// Low planting hugs the outer masonry, leaving the centre of each frontage open.
export const borders: { x: number, z: number, size: number, flower: boolean }[] = []
for (const [i, site] of [...houses, church].entries()) {
  const [x, z, w, d] = site
  function border(a: number, b: number, size: number, flower: boolean) {
    if (!isLane(a, b, 0.28)) borders.push({ x: a, z: b, size, flower })
  }
  for (const s of [-1, 1]) {
    if (site === church) {
      border(x + s * 5.08, z + d + 0.32, 0.61, true)
      border(x + s * 5.73, z + d + 0.5, 0.68, false)
    } else {
      border(x + s * (w - 0.46), z + d + 0.61, 0.63 + 0.16 * Math.sin(i + s), false)
      if ((i + s) % 3) border(x + s * w * 0.61, z + d + 0.62, 0.58, true)
      border(x + s * (w + 0.82), z + s * d * 0.53, 0.84 + 0.19 * Math.cos(i + s), false)
    }
  }
}

export function plantVillage(group: T.Group, ground: (x: number, z: number) => number,
  scene: T.Group, bush: T.Group, gorse: T.Group) {
  const { geometry, material } = scene.children[0] as T.Mesh<T.BufferGeometry, T.MeshStandardMaterial>
  material.alphaTest = 0.32
  material.color.setHex(0xd2d6b4)
  material.emissiveMap = material.map
  material.emissive.setHex(0x73795a)
  material.roughness = 1
  material.metalness = 0
  const fronds = new InstancedBatch({ geometry, material })
  function patch(x: number, z: number, alongX: boolean) {
    for (const offset of [-0.52, 0, 0.67]) {
      const a = alongX ? x + offset : x
      const b = alongX ? z : z + offset
      if (solids.some(([cx, cz, w, d]) => Math.abs(a - cx) < w + 0.39 && Math.abs(b - cz) < d + 0.39)) continue
      fronds.place({
        position: [a, ground(a, b) - 0.024, b],
        rotation: [0, a * 8 + b * 3, 0],
        scale: 1.23 + 0.33 * Math.cos(a * 4 - b * 7),
      })
    }
  }
  // The garden beds stay in the eaves' shadow. Keep soft transmitted light on the leaves.
  function shrub(model: T.Group) {
    const source = model.clone()
    source.traverse(o => {
      if (!(o instanceof T.Mesh) || o.material.name !== 'foliage') return
      const leaves = o.material = o.material.clone()
      leaves.alphaTest = 0.2
      leaves.color.setHex(0xdfe9c7)
      leaves.emissiveMap = leaves.map
      leaves.emissive.setHex(model === gorse ? 0x9dab72 : 0x72785f)
    })
    return new InstancedModel({ source, cellSize: 64 })
  }
  const hedge = shrub(bush), blooms = shrub(gorse)
  for (const { x, z, size, flower } of borders) {
    const plants = flower ? blooms : hedge
    plants.place({ position: [x, ground(x, z) - 0.05, z], rotation: [0, x * 3 + z, 0], scale: size })
    if (flower || size > 0.85) patch(x, z + 0.25, true)
  }
  for (const batch of [hedge, blooms])
    batch.build({ parent: group, name: 'Garden', castShadow: true, receiveShadow: true })
  // Fronds gather against stonework and the shady ends of the field hedges.
  for (const [x, z, w, d] of [...walls, ...churchyard.slice(2, 7)])
    patch(w > d ? x + w * 0.48 : x - w - 0.55, w > d ? z + d + 0.55 : z + d * 0.48, w > d)
  patch(30.2, -141, false)
  patch(83.5, -154, false)
  const mesh = fronds.build({ parent: group, name: 'fern' })
  if (mesh) mesh.receiveShadow = true
}
