import * as T from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { InstancedBatch } from '@threenative/core'
import { churchyard, solids } from './inland-layout.js'
import { walls } from './village-sites.js'

export async function addFerns(group: T.Group, ground: (x: number, z: number) => number) {
  const { scene } = await new GLTFLoader().loadAsync('/vegetation/fern.glb')
  const { geometry, material } = scene.children[0] as T.Mesh<T.BufferGeometry, T.MeshStandardMaterial>
  material.alphaTest = 0.32
  material.color.setHex(0xa59898)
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
  // Fronds gather against stonework and the shady ends of the field hedges.
  for (const [x, z, w, d] of [...walls, ...churchyard.slice(2, 7)])
    patch(w > d ? x + w * 0.48 : x - w - 0.55, w > d ? z + d + 0.55 : z + d * 0.48, w > d)
  patch(30.2, -141, false)
  patch(83.5, -154, false)
  const mesh = fronds.build({ parent: group, name: 'fern' })
  if (mesh) mesh.receiveShadow = true
}
