import { partition } from './trauma.js'
import { aidSites } from './run.js'
import * as T from 'three'
import type { GLTF } from 'three/addons/loaders/GLTFLoader.js'
import { InstancedModel } from '@threenative/core'
import { mergeGeometries, mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js'

const sites = [
  ...aidSites.slice(0, 3),
  [3, -4, 3],
  [-1, -7],
  [1, -12],
  [7, -14, 2],
  [10, -21],
  [14, -28, 2],
  [8, -34],
  [-8, -50, 3],
  [-19, -43],
  [-24, -37, 2],
  [21, -23],
  ...aidSites.slice(3),
  [-6.8, -3.9, 2],
  [-4.2, -4],
  [-7, -6],
  [1.3, -5.5],
  [4.2, -9.3, 3],
  [12.8, -23],
  [1, -42, 2],
  [4.3, -45.5],
  [-15.7, -102.54],
  [-18.6, -102.39],
]

export function fallen(scene: T.Scene, ground: (x: number, z: number) => number, ranger: GLTF, assets: T.Group) {
  // The supplied mesh has a baked rest pose. Splay the limbs once in its local coordinates.
  const patchGrid = new T.PlaneGeometry(2.2, 3.8, 24, 42).rotateX(-Math.PI / 2).translate(0, 0, 0.56)
  const { width, height, widthSegments: cols, heightSegments: rows } = patchGrid.parameters
  const figures = [-1, 1, -1, 1].map((side, variant) => {
    const wound = ['', '', 'leg', 'waist'][variant]
    const source = new T.Group()
    ranger.scene.traverse((o) => {
      if (!(o instanceof T.Mesh) || !o.name.startsWith('DrawCall_')) return
      let g = o.geometry.clone()
      if (wound && o instanceof T.SkinnedMesh && o.name.startsWith('DrawCall_0')) {
        const [kept] = partition(o, wound, side)
        g = mergeVertices(g.setIndex(kept))
      }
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
    if (wound) {
      const cap = assets.getObjectByName(wound === 'leg' ? 'Stump' : 'Waist') as T.Mesh
      const g = cap.geometry.clone().rotateX(Math.PI / 2).translate(wound === 'leg' ? side * .11 : 0, .18, -.035)
      source.add(new T.Mesh(g, cap.material))
    }
    // Bake each pose's footprint once into the existing sand decal.
    const grid = patchGrid.attributes.position
    const contact = new Float32Array(grid.count)
    for (const mesh of source.children) {
      const p = (mesh as T.Mesh).geometry.attributes.position
      for (let j = 0; j < p.count; j++) {
        if (p.getY(j) > 0.24) continue
        const x = p.getX(j), z = p.getZ(j)
        const col = Math.round((x / width + 0.5) * cols), row = Math.round(((z - 0.56) / height + 0.5) * rows)
        for (let r = row - 2; r <= row + 2; r++) for (let c = col - 2; c <= col + 2; c++) {
          if (c <= 0 || c >= cols || r <= 0 || r >= rows) continue
          const k = r * (cols + 1) + c
          const d = (grid.getX(k) - x) ** 2 + (grid.getZ(k) - z) ** 2
          contact[k] = Math.max(contact[k], 1 - T.MathUtils.smoothstep(d, 0, 0.035))
        }
      }
    }
    return { model: new InstancedModel({ source, cellSize: false, autoLod: false }), contact, sites: [] as T.Sphere[] }
  })
  const stains = []
  const up = new T.Vector3(0, 1, 0)
  for (const [i, [x, z]] of sites.entries()) {
    const yaw = z < -100 ? (i % 2 ? 1.35 : -1.67) : Math.sin(i * 29 + 7) * 2.9
    // Fit the support plane along the boots and shoulders on the uneven trench floor.
    const dx = Math.sin(yaw)*.78, dz = Math.cos(yaw)*.78
    const heels = ground(x-dx,z-dz), head = ground(x+dx,z+dz)
    const normal = new T.Vector3(
      ground(x - 0.5, z) - ground(x + 0.5, z),
      1,
      ground(x, z - 0.5) - ground(x, z + 0.5),
    ).normalize()
    if (z < -100) {
      const slope = (heels-head)/(2*.78*.78)
      normal.set(dx*slope,1,dz*slope).normalize()
    }
    const rotation = new T.Quaternion()
      .setFromUnitVectors(up, normal)
      .multiply(new T.Quaternion().setFromAxisAngle(up, yaw))
    const euler = new T.Euler().setFromQuaternion(rotation)
    // Only marked non-patient sites override the two intact poses.
    const variant = sites[i][2] ?? i % 2
    const pose = figures[variant]
    const { model, contact } = pose
    const scale = 0.96 + 0.04 * Math.cos(i)
    pose.sites.push(new T.Sphere(new T.Vector3(x, ground(x, z), z), 1.5))
    model.place({
      position: [x, z < -100 ? (heels+head)*.5-.045 : ground(x, z) - (z >= -6 ? 0.035 : 0), z],
      rotation: [euler.x, euler.y, euler.z],
      scale,
    })
    const patch = patchGrid.clone().scale(scale, 1, scale)
    const p = patch.attributes.position
    const colors = []
    const drift = 0.26 * Math.cos(i * 7)
    const radius = 0.63 + 0.15 * Math.sin(i * 5)
    const length = i % 3 === 1 ? 2.26 : 0.82
    for (let j = 0; j < p.count; j++) {
      const u = p.getX(j),
        v = p.getZ(j)
      const a = x + Math.cos(yaw) * u + Math.sin(yaw) * v,
        b = z - Math.sin(yaw) * u + Math.cos(yaw) * v
      p.setXYZ(j, a, ground(a, b) + 0.023, b)
      const grain = Math.sin(i + u * 34) * Math.cos(v * 21) + 0.5 * Math.sin(v * 13 + u * 17)
      const r = Math.hypot(u - drift, (v - 0.35) * 0.84) + 0.09 * grain
      const pool = 1 - T.MathUtils.smoothstep(r, radius * 0.68, radius + 0.08)
      const across = Math.abs(u - drift * (1 + v * 0.42) + 0.06 * Math.sin(v * 6 + i))
      const streak = (1 - T.MathUtils.smoothstep(across + 0.055 * grain, 0.05, 0.24)) *
        T.MathUtils.smoothstep(v, 0, 0.4) * (1 - T.MathUtils.smoothstep(v, length * 0.6, length))
      const red = Math.max(pool, 0.83 * streak)
      const scuff = Math.max(0, grain) * (1 - T.MathUtils.smoothstep(Math.hypot(u, v * 0.79), 0.62, 0.98))
      const shadow = Math.max(0.64 * contact[j], 1 - T.MathUtils.smoothstep(Math.hypot(u, v * 0.41), 0.13, 0.54))
      const sand = (1 - 0.65 * shadow - 0.18 * scuff) * (variant >= 2 ? 1 - .55 * red : 1)
      colors.push(sand * (1 + 0.19 * red), sand * (1 - 0.77 * red), sand * (1 - 0.64 * red))
    }
    patch.setAttribute('color', new T.Float32BufferAttribute(colors, 3))
    stains.push(patch)
  }
  // The terrain-conforming patches already shade these stationary figures.
  // Keep all poses in their original draws. Only repack when a site enters or leaves view.
  const poses = figures.map(({ model, sites }) => {
    const parts = model.build({ parent: scene, receiveShadow: true, castShadow: false })
    const originals = parts.map(mesh => mesh.instanceMatrix.array.slice())
    const visible = sites.map(() => true)
    return { parts, originals, visible, sites }
  })
  const geometry = mergeGeometries(stains)
  const decal = new T.Mesh(
    geometry,
    new T.MeshBasicMaterial({
      vertexColors: true,
      transparent: true,
      blending: T.MultiplyBlending,
      premultipliedAlpha: true,
      depthWrite: false,
      fog: false,
    }),
  )
  // The field uniform bakes everything into one mesh. The ranger has a separate helmet.
  const helmet = ranger.scene.getObjectByName('DrawCall_1_DrawCall_1022_Material_#5967_0')
  const shell = helmet instanceof T.Mesh ? helmet.geometry.clone().center().scale(0.25, 0.25, 0.25)
    : new T.LatheGeometry([[0.148, 0], [0.15, 0.008], [0.136, 0.019], [0.128, 0.096],
        [0.11, 0.133], [0.071, 0.157], [0, 0.168]].map(([x, y]) => new T.Vector2(x, y)), 20).scale(1, 1, 1.14)
  const loose = [
    [-5.4, -3, 0.18], [-2.2, -4, 2.71], [2.1, -6, 0.33], [-4.8, -12, 1.92],
    [5.5, -10, 0.22], [7.7, -16, 2.6], [10.8, -24, 0.37], [13.4, -29, 1.48],
    [6.2, -35, 0.28], [2.1, -44, 2.28], [-6.1, -51, 0.19], [-12.1, -56, 0.4],
    [-16.8, -102, 2.62],
  ].map(([x, z, tilt]) => {
    const g = shell.clone().rotateZ(tilt).rotateY(x * 7)
    const p = g.attributes.position
    let y = -Infinity
    for (let i = 0; i < p.count; i++)
      y = Math.max(y, ground(x + p.getX(i), z + p.getZ(i)) - p.getY(i))
    return g.translate(x, y - 0.026, z)
  })
  const helmets = new T.Mesh(mergeGeometries(loose), helmet instanceof T.Mesh ? helmet.material.clone()
    : new T.MeshStandardMaterial({ color: 0x414337, roughness: 0.78 }))
  helmets.material.side = T.DoubleSide
  helmets.name = 'Loose helmets'
  helmets.receiveShadow = true
  scene.add(decal, helmets)
  return {
    meshes: [...poses.flatMap(pose => pose.parts), decal, helmets],
    update(frustum: T.Frustum) {
      for (const { parts, originals, visible, sites } of poses) {
        let changed = false
        for (let i = 0; i < sites.length; i++) {
          const show = frustum.intersectsSphere(sites[i])
          if (show !== visible[i]) changed = true
          visible[i] = show
        }
        if (!changed) continue
        parts.forEach((mesh, part) => {
          const source = originals[part]
          mesh.count = 0
          for (let i = 0; i < sites.length; i++) {
            if (visible[i]) mesh.instanceMatrix.array.set(source.subarray(i * 16, i * 16 + 16), mesh.count++ * 16)
          }
          mesh.instanceMatrix.needsUpdate = true
        })
      }
    },
  }
}
