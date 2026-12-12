import * as T from 'three'
import { benches, carts, walls, wells } from './village-sites.js'

export function dressVillage(
  group: T.Group,
  ground: (x: number, z: number) => number,
  props: T.Group,
  boards: T.Material,
  masonry: T.Material,
) {
  const finish: (() => void)[] = []
  const origin = new T.Object3D()
  const part = new T.Object3D()
  function batch(geo: T.BufferGeometry, material: T.Material) {
    const matrices: T.Matrix4[] = []
    const colors: T.Color[] = []
    finish.push(() => {
      const mesh = new T.InstancedMesh(geo, material, matrices.length)
      matrices.forEach((matrix, i) => {
        mesh.setMatrixAt(i, matrix)
        mesh.setColorAt(i, colors[i])
      })
      mesh.castShadow = mesh.receiveShadow = true
      group.add(mesh)
    })
    return (x: number, y: number, z: number, w: number, h: number, d: number, tint: number, rx = 0, ry = 0, rz = 0) => {
      part.position.set(x, y, z)
      part.scale.set(w, h, d)
      part.rotation.set(rx, ry, rz)
      part.updateMatrix()
      matrices.push(new T.Matrix4().multiplyMatrices(origin.matrix, part.matrix))
      colors.push(new T.Color(tint))
    }
  }
  function site(x: number, z: number, angle = 0) {
    origin.position.set(x, ground(x, z), z)
    origin.rotation.y = angle
    origin.updateMatrix()
  }
  const iron = new T.MeshStandardMaterial({ roughness: 0.71, metalness: 0.36 })
  const plank = batch(new T.BoxGeometry(), boards)
  const stone = batch(new T.BoxGeometry(), masonry)
  const wheel = batch(new T.TorusGeometry(0.54, 0.041, 6, 24), iron)
  const rod = batch(new T.CylinderGeometry(0.5, 0.5, 1, 10), iron)
  const oak = 0x997353, rust = 0x635342
  const crate = props.getObjectByName('3') as T.Mesh<T.BufferGeometry, T.Material>
  crate.updateWorldMatrix(true, false)
  const geo = crate.geometry.clone().applyMatrix4(crate.matrixWorld)
  geo.computeBoundingBox()
  const bounds = geo.boundingBox!, center = bounds.getCenter(new T.Vector3())
  geo.translate(-center.x, -bounds.min.y, -center.z)
  const load = batch(geo, crate.material)

  for (const [i, [x, z]] of carts.entries()) {
    site(x, z, i === 1 ? Math.PI : 0)
    const paint = [0xa57257, 0x768274, 0x8f999a][i]
    plank(-0.58, 0.72, 0, 2.15, 0.11, 1.08, oak)
    rod(-0.58, 0.56, 0, 0.16, 1.72, 0.16, rust, Math.PI / 2)
    for (const s of [-1, 1]) {
      wheel(-0.58, 0.56, s * 0.71, 1, 1, 1, rust)
      for (let k = 0; k < 6; k++)
        plank(-0.58, 0.56, s * 0.71, 1.04, 0.039, 0.049, oak, 0, 0, k * Math.PI / 6)
      plank(0.85, 0.62, s * 0.4, 1.8, 0.085, 0.08, oak)
      plank(0.32, 0.29, s * 0.4, 0.08, 0.65, 0.08, oak)
      for (const end of [-1, 1])
        plank(-0.58 + end * 1.01, 0.97, s * 0.57, 0.08, 0.67, 0.07, oak)
      for (let k = 0; k < 3; k++) {
        plank(-0.58, 0.855 + k * 0.16, s * 0.5, 2.15, 0.135, 0.054, paint)
        plank(-0.58 + s * 1.04, 0.855 + k * 0.16, 0, 0.05, 0.135, 0.95, paint)
      }
    }
    if (i !== 1) load(-1.05, 0.775, 0, 0.87, 0.87, 0.87, 0xc5bca8, 0, 0.035)
    if (i === 2) load(-0.15, 0.775, 0, 0.76, 0.76, 0.76, 0xc5bca8, 0, -0.14)
  }
  for (const [i, [x, z]] of wells.entries()) {
    site(x, z, i * Math.PI / 2)
    // Axis-aligned courses keep the facade's world-projected stone at its intended scale.
    rod(0, 0.14, 0, 1.72, 0.3, 1.72, 0x211e17)
    for (const s of [-1, 1]) {
      stone(0, 0.33, s * 0.76, 1.8, 0.8, 0.28, 0xb9ac98)
      stone(s * 0.76, 0.33, 0, 0.28, 0.8, 1.24, 0xb9ac98)
      stone(0, 0.79, s * 0.76, 1.88, 0.14, 0.36, 0x958877)
      stone(s * 0.76, 0.79, 0, 0.36, 0.14, 1.16, 0x958877)
      plank(s * 0.76, 1.54, 0, 0.15, 1.81, 0.15, oak)
      plank(0, 2.19, s * 0.48, 2.21, 0.09, 1.15, 0x625649, s * 0.52)
      plank(0, 1.86, s * 0.83, 2.2, 0.12, 0.1, oak)
    }
    rod(0, 1.38, 0, 0.13, 1.97, 0.13, rust, 0, 0, Math.PI / 2)
    rod(0.98, 1.23, 0, 0.05, 0.36, 0.05, rust)
    for (let k = -4; k <= 4; k++)
      rod(k * 0.035, 1.38, 0, 0.18, 0.033, 0.18, 0xc7985a, 0, 0, Math.PI / 2)
    rod(0.14, 1.21, 0.07, 0.027, 0.35, 0.027, oak)
    rod(0.14, 0.90, 0.07, 0.32, 0.31, 0.32, 0x766450)
    rod(0.14, 1.063, 0.07, 0.34, 0.027, 0.34, rust)
    rod(0.14, 1.08, 0.07, 0.302, 0.009, 0.302, 0x241f1b)
  }
  for (const [i, [x, z]] of benches.entries()) {
    site(x, z, i % 2 * Math.PI)
    for (const s of [-1, 1]) {
      plank(s * 0.78, 0.2, 0, 0.13, 0.47, 0.48, oak)
      plank(s * 0.78, 0.62, -0.22, 0.1, 0.62, 0.08, oak, -0.15)
      plank(0, 0.46, s * 0.115, 2.08, 0.07, 0.21, oak)
    }
    plank(0, 0.81, -0.19, 2.08, 0.21, 0.06, oak, -0.15)
  }
  for (const [i, [x, z, w, d]] of walls.entries()) {
    site(x, z, w < d ? Math.PI / 2 : 0)
    const r = Math.max(w, d)
    const height = i % 3 === 1 ? 0.46 : 0.78
    stone(0, height / 2 - 0.04, 0, 2 * r - 0.5, height + 0.08, 0.33, 0xaca18e)
    stone(0, height + 0.045, 0, 2 * r - 0.5, 0.09, 0.39, 0x897f71)
    for (const s of [-1, 1]) {
      stone(s * (r - 0.22), 0.48, 0, 0.44, 1.13, 0.44, 0xb5a999)
      stone(s * (r - 0.22), 1.095, 0, 0.5, 0.11, 0.5, 0x897f71)
    }
  }
  // Shattered slate, lime rubble and scorched rafters gather against the lee walls.
  const chunk = batch(new T.IcosahedronGeometry(0.59), masonry)
  let seed = 194406
  const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647
  for (const [x, z, radius] of [
    [-125, -203, 2.15], [20.4, -239.5, 2.32], [24.9, -239.5, 1.1],
    [0.98, -235.43, 0.92], [9.42, -235.43, 0.86], [131.55, -174.9, 1.35],
    [115.2, -181.4, 0.67], [-112, -213.5, 1.2], [14.2, -219.75, 0.95],
    [135.4, -196.56, 2.27], [139.6, -196.56, 1.22],
  ]) {
    for (let i = 0; i < 46 * radius; i++) {
      const dx = (rand() * 2 - 1) * radius, dz = rand() ** 2 * radius * 0.81
      const heap = radius > 2 && Math.abs(dx) + dz < 1.45
      const size = (0.035 + (heap ? 0.47 : 0.19) * rand() ** 2) * (1 - 0.62 * dz / radius)
      site(x + dx, z + dz, rand() * Math.PI)
      const tile = i % 3 === 0
      const fragment = tile ? stone : chunk
      fragment(0, heap ? size * (tile ? 0.06 : 0.28) : 0, 0, size, size * (tile ? 0.18 : 0.81), size * 0.73,
        tile ? 0x998e86 : i % 4 ? 0xfff6e6 : 0xd28c69, rand() - 0.5, 0, rand() - 0.5)
    }
    if (radius > 2) for (let i = 0; i < 6; i++) {
      site(x + rand() * 2 - 1, z + rand(), rand() - 0.5)
      const length = rand() * 1.57 + 0.63, roll = 0.36 * rand()
      plank(0, 0.045 + length * Math.sin(roll) / 2, 0, length, 0.117, 0.139,
        i % 2 ? 0x634b3b : 0xa17a53, 0, 0, roll)
    }
  }
  finish.forEach((build) => build())
}
