import * as T from 'three'

// Keep whole triangles on one side of the tear, including blended trouser seams.
export function partition(mesh: T.SkinnedMesh, wound: string, side: number) {
  const { index, attributes } = mesh.geometry
  const groups = mesh.skeleton.bones.map(({ name }) => {
    if (!/^(Thigh|Shin)/.test(name)) return 0
    const leg = name.endsWith('-1') ? -1 : 1
    if (wound === 'leg' && leg !== side) return 0
    return wound === 'burst' && leg < 0 ? 2 : 1
  })
  const parts: number[][] = [[], [], []]
  const region = (i: number) => groups[attributes.skinIndex.getX(i)]
  for (let i = 0; i < index!.count; i += 3) {
    const a = index!.getX(i), b = index!.getX(i+1), c = index!.getX(i+2)
    const x = region(a), y = region(b), z = region(c)
    parts[x === y || x === z ? x : y === z ? y : 0].push(a, b, c)
  }
  return parts
}

// Clones share the same triangle layout. Only the deformed positions depend on this frame.
function layout(mesh: T.SkinnedMesh, wound: string, side: number) {
  const [body, ...pieces] = partition(mesh, wound, side)
  const geometry = mesh.geometry.clone().setIndex(body)
  const unique: number[] = []
  const slot = new Int32Array(geometry.attributes.position.count).fill(-1)
  const parts = pieces.filter(ids => ids.length).map(ids => {
    const source = new T.BufferGeometry().setIndex(ids)
    source.attributes = { ...mesh.geometry.attributes }
    source.deleteAttribute('skinIndex')
    source.deleteAttribute('skinWeight')
    const from = ids.map(id => {
      if (slot[id] < 0) slot[id] = unique.push(id) - 1
      return slot[id]
    })
    return { from, template: source.toNonIndexed() }
  })
  return { geometry, parts, unique, positions: new Float32Array(3 * unique.length) }
}

type Layouts = Record<'left' | 'right' | 'waist' | 'burst', ReturnType<typeof layout>>
const layouts = new WeakMap<T.BufferGeometry, Layouts>()
export function prepareUniform(mesh: T.SkinnedMesh) {
  const source = mesh.geometry
  let variants = layouts.get(source)
  if (!variants) {
    variants = {
      left: layout(mesh, 'leg', -1), right: layout(mesh, 'leg', 1),
      waist: layout(mesh, 'waist', 1), burst: layout(mesh, 'burst', 1),
    }
    layouts.set(source, variants)
    source.addEventListener('dispose', () => {
      for (const variant of Object.values(variants!)) variant.geometry.dispose()
      layouts.delete(source)
    })
  }
  return variants
}

const stainMaterial = new T.MeshBasicMaterial({
  vertexColors: true, transparent: true, blending: T.MultiplyBlending,
  premultipliedAlpha: true, depthWrite: false, fog: false,
})

export function separate(root: T.Object3D, assets: T.Group, wound: string, side: number, velocity: T.Vector3) {
  const mesh = root.getObjectsByProperty('isSkinnedMesh', true)
    .find(o => o.name.startsWith('DrawCall_0')) as T.SkinnedMesh
  // Refresh AttachedBindMode inverse after the actor moves, before sampling skinned vertices.
  mesh.updateMatrixWorld(true)
  const original = mesh.geometry
  const variants = prepareUniform(mesh)
  const variant = wound === 'leg' ? (side < 0 ? variants.left : variants.right)
    : wound === 'burst' ? variants.burst : variants.waist
  const hips = root.getObjectByName('Hips')!
  const stump = assets.getObjectByName('Stump')!
  const cap = (wound === 'leg' ? stump : assets.getObjectByName('Waist')!).clone()
  cap.scale.setScalar(1 / hips.getWorldScale(new T.Vector3()).x)
  cap.position.set(wound === 'leg' ? .43 * side : 0, -.12, 0)
  hips.add(cap)
  // Bake only the detached triangles in their current animated pose.
  const { unique, positions } = variant
  const point = new T.Vector3()
  for (let i = 0; i < unique.length; i++)
    mesh.getVertexPosition(unique[i], point).applyMatrix4(mesh.matrixWorld).toArray(positions, 3 * i)
  const fragments = variant.parts.map(({ from, template }, i) => {
    const g = template.clone()
    const p = g.attributes.position
    for (let j = 0; j < from.length; j++) {
      const k = 3 * from[j]
      p.setXYZ(j, positions[k], positions[k+1], positions[k+2])
    }
    g.computeVertexNormals()
    g.computeBoundingBox()
    const part = new T.Mesh(g, mesh.material)
    part.receiveShadow = true
    part.name = 'Detached uniform'
    g.boundingBox!.getCenter(part.position)
    g.center()
    part.rotation.order = 'YXZ'
    const sign = wound === 'leg' ? side : i ? -1 : 1
    for (const leg of wound === 'waist' ? [-1, 1] : [sign]) {
      const end = stump.clone()
      end.rotateZ(Math.PI)
      root.getObjectByName('Thigh' + leg)!.getWorldPosition(end.position).sub(part.position)
      part.add(end)
    }
    root.parent!.add(part)
    const v = velocity.clone().multiplyScalar(.55).add(new T.Vector3(sign * 2.7, 1.6, -sign * 1.2))
    return { part, v, sign, resting: false }
  })
  mesh.geometry = variant.geometry
  let stain: T.Mesh | undefined
  return {
    settle(center: T.Vector3, ground: (x: number, z: number) => number) {
      if (stain || ground(center.x, center.z) < 0) return
      const g = new T.PlaneGeometry(1.75, 1.75, 20, 20).rotateX(-Math.PI / 2)
      const p = g.attributes.position, colors = []
      for (let i = 0; i < p.count; i++) {
        const u = p.getX(i), v = p.getZ(i), x = u + center.x, z = v + center.z
        const edge = .1 * Math.sin(x * 18 + z * 29) + .055 * Math.cos(x * 43)
        const d = Math.hypot(u, v * 1.2) + edge + (wound === 'leg' ? .16 : 0)
        const red = 1 - T.MathUtils.smoothstep(d, .33, .69)
        colors.push(1 - .35 * red, 1 - .94 * red, 1 - .9 * red)
        p.setXYZ(i, x, ground(x, z) + .018, z)
      }
      g.setAttribute('color', new T.Float32BufferAttribute(colors, 3))
      stain = new T.Mesh(g, stainMaterial)
      stain.name = 'Blast stain'
      root.parent!.add(stain)
    },
    step(dt: number, ground: (x: number, z: number) => number, push?: (p: T.Vector3) => void) {
      for (const f of fragments) {
        if (f.resting) continue
        const { part, v, sign } = f
        v.y -= 9.81 * dt
        part.position.addScaledVector(v, dt)
        push?.(part.position)
        part.rotation.x += sign * 8 * dt
        part.rotation.y += 3 * dt
        if (part.position.y > ground(part.position.x, part.position.z) + .17) continue
        // Lay the longest axis along the beach, fitting the actual boot to the slope.
        const size = part.geometry.boundingBox!.getSize(new T.Vector3())
        part.rotation.x = size.y > size.z ? sign * Math.PI / 2 : 0
        const p = part.geometry.attributes.position, point = new T.Vector3()
        let floor = -Infinity
        for (let j = 0; j < p.count; j++) {
          point.fromBufferAttribute(p, j).applyQuaternion(part.quaternion)
          floor = Math.max(floor, ground(part.position.x + point.x, part.position.z + point.z) - point.y)
        }
        part.position.y = floor - .02
        f.resting = true
      }
      return fragments.every(f => f.resting)
    },
    reset() {
      mesh.geometry = original
      stain?.removeFromParent()
      stain?.geometry.dispose()
      cap.removeFromParent()
      for (const { part } of fragments) {
        part.removeFromParent()
        part.geometry.dispose()
      }
    },
  }
}
