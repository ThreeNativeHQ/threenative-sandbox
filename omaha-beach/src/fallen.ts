import { aidSites } from './run.js'
import * as T from 'three'
import type { GLTF } from 'three/addons/loaders/GLTFLoader.js'
import { InstancedModel } from '@threenative/core'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'

const sites = [
  ...aidSites.slice(0, 3),
  [3, -4],
  [-1, -7],
  [1, -12],
  [7, -14],
  [10, -21],
  [14, -28],
  [8, -34],
  [-8, -50],
  [-19, -43],
  [-24, -37],
  [21, -23],
  ...aidSites.slice(3),
]

export function fallen(scene: T.Scene, ground: (x: number, z: number) => number, ranger: GLTF | null) {
  if (!ranger) {
    const kit = new T.MeshStandardMaterial({ color: 0x545440 })
    const torso = new T.CapsuleGeometry(0.21, 1.13)
    for (const [x, z] of aidSites) {
      const body = new T.Mesh(torso, kit)
      body.rotation.x = 1.52
      body.position.set(x, ground(x, z) + 0.16, z)
      scene.add(body)
    }
    return
  }
  // The supplied mesh has a baked rest pose. Splay the limbs once in its local coordinates.
  const patchGrid = new T.PlaneGeometry(1.75, 2.68, 22, 32).rotateX(-Math.PI / 2)
  const { width, height, widthSegments: cols, heightSegments: rows } = patchGrid.parameters
  const figures = [-1, 1].map((side) => {
    const source = new T.Group()
    ranger.scene.traverse((o) => {
      if (!(o instanceof T.Mesh) || !o.name.startsWith('DrawCall_')) return
      const g = o.geometry.clone()
      // The inside of one trouser leg crosses the centre line in the rest pose.
      const shinSide = o instanceof T.SkinnedMesh
        ? o.skeleton.bones.map(b => b.name === 'Shin1' ? 1 : b.name === 'Shin-1' ? -1 : 0)
        : []
      const joints = g.attributes.skinIndex
      g.deleteAttribute('skinIndex')
      g.deleteAttribute('skinWeight')
      const p = g.attributes.position
      for (let j = 0; j < p.count; j++) {
        const x = p.getX(j),
          y = p.getY(j),
          z = p.getZ(j),
          s = (joints && shinSide[joints.getX(j)]) || Math.sign(x)
        const leg = T.MathUtils.smoothstep(3.7 - y, 0, 3.6),
          arm = T.MathUtils.smoothstep(Math.abs(x), 0.96, 1.55)
        const spread = s === side ? 0.88 : 0.21
        const lateral = x + s * (leg * spread + arm * (1 - spread) * 0.45)
        const along = y - 3.6 + arm * spread * 0.87 + leg * spread * 0.23
        const depth = z * (1 - arm * 0.61)
        p.setXYZ(j, lateral * 0.25, 0.176 - depth * 0.236 - arm * 0.01 - leg * 0.045, along * 0.25)
      }
      g.computeVertexNormals()
      g.computeBoundingBox()
      g.computeBoundingSphere()
      source.add(new T.Mesh(g, o.material))
    })
    // Bake each pose's footprint once into the existing sand decal.
    const grid = patchGrid.attributes.position
    const contact = new Float32Array(grid.count)
    for (const mesh of source.children) {
      const p = (mesh as T.Mesh).geometry.attributes.position
      for (let j = 0; j < p.count; j++) {
        if (p.getY(j) > 0.24) continue
        const x = p.getX(j), z = p.getZ(j)
        const col = Math.round((x / width + 0.5) * cols), row = Math.round((z / height + 0.5) * rows)
        for (let r = row - 2; r <= row + 2; r++) for (let c = col - 2; c <= col + 2; c++) {
          if (c <= 0 || c >= cols || r <= 0 || r >= rows) continue
          const k = r * (cols + 1) + c
          const d = (grid.getX(k) - x) ** 2 + (grid.getZ(k) - z) ** 2
          contact[k] = Math.max(contact[k], 1 - T.MathUtils.smoothstep(d, 0, 0.035))
        }
      }
    }
    return { model: new InstancedModel({ source, cellSize: false, autoLod: false }), contact }
  })
  const stains = []
  const up = new T.Vector3(0, 1, 0)
  for (const [i, [x, z]] of sites.entries()) {
    const yaw = Math.sin(i * 29 + 7) * 2.9
    const normal = new T.Vector3(
      ground(x - 0.5, z) - ground(x + 0.5, z),
      1,
      ground(x, z - 0.5) - ground(x, z + 0.5),
    ).normalize()
    const rotation = new T.Quaternion()
      .setFromUnitVectors(up, normal)
      .multiply(new T.Quaternion().setFromAxisAngle(up, yaw))
    const euler = new T.Euler().setFromQuaternion(rotation)
    const { model, contact } = figures[i % 2]
    const scale = 0.96 + 0.04 * Math.cos(i)
    model.place({
      position: [x, ground(x, z), z],
      rotation: [euler.x, euler.y, euler.z],
      scale,
    })
    const patch = patchGrid.clone().scale(scale, 1, scale)
    const p = patch.attributes.position
    const colors = []
    for (let j = 0; j < p.count; j++) {
      const u = p.getX(j),
        v = p.getZ(j)
      const a = x + Math.cos(yaw) * u + Math.sin(yaw) * v,
        b = z - Math.sin(yaw) * u + Math.cos(yaw) * v
      p.setXYZ(j, a, ground(a, b) + 0.023, b)
      const r =
        Math.hypot(u + 0.17 * Math.sin(i * 7), v * 0.82 - 0.23) +
        0.09 * Math.sin(i + u * 34) * Math.cos(v * 21)
      const red = 1 - T.MathUtils.smoothstep(r, 0.29, 0.49 + 0.11 * Math.sin(i))
      const shadow = Math.max(0.64 * contact[j], 1 - T.MathUtils.smoothstep(Math.hypot(u, v * 0.41), 0.13, 0.54))
      colors.push(
        1 - 0.58 * shadow - 0.23 * red,
        1 - 0.66 * shadow - 0.33 * red,
        1 - 0.66 * shadow - 0.32 * red,
      )
    }
    patch.setAttribute('color', new T.Float32BufferAttribute(colors, 3))
    stains.push(patch)
  }
  // The terrain-conforming patches already shade these stationary figures.
  for (const { model } of figures) model.build({ parent: scene, receiveShadow: true, castShadow: false })
  const geometry = mergeGeometries(stains)
  scene.add(
    new T.Mesh(
      geometry,
      new T.MeshBasicMaterial({
        vertexColors: true,
        transparent: true,
        blending: T.MultiplyBlending,
        premultipliedAlpha: true,
        depthWrite: false,
        fog: false,
      }),
    ),
  )
}
