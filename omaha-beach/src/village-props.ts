import { InstancedModel, mergeByMaterial } from '@threenative/core'
import * as T from 'three'
import { mergeAttributes } from 'three/addons/utils/BufferGeometryUtils.js'
import { rooms, ledgerRoom, villages } from './inland-layout.js'
import type { planVillage } from './inland.js'
import { barricades, carts, rubble, walls, wells } from './village-sites.js'

// Bake each module once. Keep the glass separate so Three can sort it.
export function villageKit(source: T.Group) {
  const kit = new T.Group()
  for (const model of source.children) {
    const module = new T.Group()
    module.name = model.name
    const parts = mergeByMaterial(model, {
      label: model.name,
      skip(mesh) {
        if (Array.isArray(mesh.material) || !mesh.material.transparent) return false
        module.add(mesh.clone())
        return true
      },
      onGroup(mesh, sources) {
        // The engine carries normals and UVs. Retain Blender's vertex paint as well.
        const colors = mergeAttributes(sources.map(s => s.geometry.attributes.color as T.BufferAttribute))
        if (!colors || colors.count !== mesh.geometry.attributes.position.count)
          throw new Error('Missing village paint on ' + model.name)
        mesh.geometry.setAttribute('color', colors)
      },
    })
    module.add(...parts)
    kit.add(module)
  }
  return kit
}

export function dressVillage(
  group: T.Group,
  ground: (x: number, z: number) => number,
  source: T.Object3D,
  buildings: ReturnType<typeof planVillage>['buildings'],
) {
  const models = new Map<string, InstancedModel>()
  function place(key: string, x: number, z: number, scale: number | [number, number, number], yaw = 0) {
    let batch = models.get(key)
    if (!batch) {
      const model = source.getObjectByName('Bourg_' + key)
      if (!model) throw new Error('Missing village asset ' + key)
      batch = new InstancedModel({ source: model, cellSize: 64 })
      models.set(key, batch)
    }
    batch.place({ position: [x, ground(x, z), z], rotation: [0, yaw, 0], scale })
  }

  // Only stretch sealed houses. Each open cottage is built to its exact doorway and story table.
  const cottages = ['Cottage', 'Auberge', 'Grange']
  const townhouses = ['Ferme', 'Manor', 'Mairie', 'Mercerie']
  for (const { house, nave, style, burning, h } of buildings) {
    const [x, z, width, depth] = house
    const room = rooms.find(r => r.home === house)
    if (nave) place('Eglise', x, z, 1)
    else if (room) place(room === ledgerRoom ? 'Laurent' : x < 0 ? 'Vierville' : 'Colleville', x, z, 1)
    else {
      const [cx, cz] = villages.reduce((a, b) => Math.abs(a[0] - x) < Math.abs(b[0] - x) ? a : b)
      const yaw = depth > width ? Math.sign(cx - x) * Math.PI / 2 : z > cz ? Math.PI : 0
      const types = h < 4 ? cottages : townhouses
      place(burning ? 'Ruine' : types[style % types.length], x, z,
        [Math.max(width, depth) / 5, 1, Math.min(width, depth) / 3.5], burning ? 0 : yaw)
    }
  }
  for (const [i, [x, z]] of barricades.entries())
    place(i % 2 ? 'Barricade' : 'Checkpoint', x, z, 1)
  for (const [i, [x, z]] of carts.entries()) {
    if (i === 1) place('Berline', x, z, 0.79)
    else place('Cart', x + 0.8, z, [0.67, 0.86, 0.94])
  }
  for (const [i, [x, z]] of wells.entries()) place('Fountain', x, z, 0.74, i * Math.PI / 2)
  for (const [i, [x, z, w, d]] of walls.entries()) {
    place(i % 3 === 1 ? 'Breach' : 'Wall', x, z, [Math.max(w, d) / 2.5, 0.53, 1], w < d ? Math.PI / 2 : 0)
    if (i % 4 === 0) place('Lamp', x + w - 0.18, z, 1)
  }
  for (const [i, [x, z, radius]] of rubble.entries()) {
    place('Tiles', x, z, radius / 1.37, i * 2.4)
    if (radius > 2) place('Wood', x, z, 1, i * 0.73)
  }
  for (const [name, batch] of models) {
    const meshes = batch.build({ name: 'Bourg ' + name, parent: group, castShadow: true, receiveShadow: true })
    // Keep the shell at every distance. Only the contents behind the windows disappear.
    for (const mesh of meshes) {
      const material = mesh.material
      if (!Array.isArray(material) && /^(jug_01|mantel_clock_01|painted_wooden_cabinet_02|wooden_bookshelf_worn|Pendant)/.test(material.name))
        mesh.userData.drawDistance = 64
    }
  }
}
