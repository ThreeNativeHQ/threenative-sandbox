import * as T from 'three'
import { avoidRocks } from './rocks.js'

// X at 14 m intervals through gaps in the beach obstacles, starting in the surf.
export const routes = [
  [7, 2, 4, 0, -1.6, -1.6],
  [19, 19, 18, 13, 14, 14],
  [33, 35, 30, 30, 34, 34],
  [42, 44, 42, 37, 37, 37],
  [58, 56, 53, 54, 51, 51],
  [76, 71, 69, 66, 62, 62],
  [85, 83, 84, 88, 88.5, 88.5],
  [109, 109, 107, 112, 113, 113],
  [131, 134, 132, 135, 137, 137],
  [146, 149, 150, 153, 153, 153],
]

export function advance(route: number[], distance: number) {
  const i = Math.floor(distance / 14)
  const dx = route[i+1] - route[i]
  return { x: route[i] + dx * (distance / 14 - i), z: 5 - distance, yaw: -Math.atan(dx / 14) }
}

export function reinforcements(
  scene: T.Scene,
  ground: (x: number, z: number) => number,
  standIn: (group: T.Group, i: number) => (pose: { action: string, phase: number }) => void,
  disc: T.BufferGeometry,
  shadow: T.Material,
) {
  const group = new T.Group()
  group.visible = false
  scene.add(group)
  const figure = new T.Group()
  const run = standIn(figure, 0)
  const parts: T.Mesh<T.BufferGeometry, T.MeshStandardMaterial>[] = []
  figure.traverse(o => { if (o instanceof T.Mesh) parts.push(o) })
  // Bake one stride of the existing distant figure, seating its lowest boot in each pose.
  const poses = Array.from({ length: 16 }, (_, i) => {
    run({ action: 'Run', phase: i * Math.PI / 8 })
    figure.updateMatrixWorld()
    const floor = new T.Box3().setFromObject(figure, true).min.y
    return parts.map(p => p.matrixWorld.clone().setPosition(
      p.matrixWorld.elements[12], p.matrixWorld.elements[13] - floor, p.matrixWorld.elements[14],
    ))
  })
  const count = routes.length * 8
  const batches = new Map<T.BufferGeometry,T.InstancedMesh>()
  const material = new T.MeshStandardMaterial({ roughness: 1 })
  const meshes = parts.map(({ geometry, material: surface }, i) => {
    if (!batches.has(geometry)) {
      const shape = geometry instanceof T.SphereGeometry
        ? new T.SphereGeometry(geometry.parameters.radius, 5, 4)
        : geometry
      const batch = new T.InstancedMesh(shape, material, count * parts.filter(p => p.geometry === geometry).length)
      batches.set(geometry, batch)
      group.add(batch)
    }
    const mesh = batches.get(geometry)!
    const offset = count * parts.slice(0, i).filter(p => p.geometry === geometry).length
    for (let n = 0; n < count; n++) mesh.setColorAt(offset + n, surface.color)
    return { mesh, offset }
  })
  const shade = new T.InstancedMesh(disc, shadow, count)
  group.add(shade)
  for (const batch of [...batches.values(), shade]) batch.frustumCulled = false
  const bounds = new T.Box3(new T.Vector3(-4, -1, -67), new T.Vector3(158, 7, 6))
  const body = new T.Object3D()
  const transform = new T.Matrix4()
  let appear = 0, last = 0
  return (t: number, camera: T.Camera, frustum: T.Frustum) => {
    // A jump in time (a retry, a first frame) counts as one short step.
    const dt = t - last >= 0 && t - last < 0.1 ? t - last : 0.1
    last = t
    // From the bluff top the far runners grow in and out over 0.8 s instead of popping at the threshold.
    const wanted = camera.position.y > 12 && camera.position.z < -80
    appear = wanted ? Math.min(1, appear + dt / 0.8) : Math.max(0, appear - dt / 0.8)
    group.visible = appear > 0 && frustum.intersectsBox(bounds)
    if (!group.visible) return
    for (let n = 0; n < count; n++) {
      const lane = Math.floor(n / 8)
      const speed = 4.45 + .32 * Math.sin(lane)
      const distance = (t * speed + lane * 19 + (n % 8 < 4 ? 0 : 35)
        + (n % 4) * 3.4 + 0.9 * Math.sin(n * 47)) % 70
      const point = advance(routes[lane], distance)
      point.x += 1.1 * Math.sin(n * 7 + distance * 0.15)
      avoidRocks(point)
      const { x, z, yaw } = point
      const y = ground(x,z)
      shade.setMatrixAt(n, transform.makeScale(0.82 * appear, 1, 0.52 * appear).setPosition(x, y+0.045, z))
      body.position.set(x, y-0.015, z)
      body.rotation.y = yaw
      body.scale.setScalar(appear)
      body.updateMatrix()
      const pose = poses[Math.floor(t * speed * poses.length / 2.45 + n * 6.3) % poses.length]
      meshes.forEach(({ mesh, offset }, i) => mesh.setMatrixAt(offset + n, transform.multiplyMatrices(body.matrix, pose[i])))
    }
    for (const batch of batches.values()) batch.instanceMatrix.needsUpdate = true
    shade.instanceMatrix.needsUpdate = true
  }
}
