import * as T from 'three'

// Two separated contact patches, with broken tread and a thin sunlit edge.
function sole() {
  const data = new Uint8Array(32 * 64 * 4)
  for (let i = 0; i < 32 * 64; i++) {
    const x = i % 32 - 15.5, y = i >> 5
    const toe = Math.hypot(x, y - T.MathUtils.clamp(y, 36, 49)) - 11
    const heel = Math.hypot(x, y - T.MathUtils.clamp(y, 12, 15)) - 9
    const d = Math.min(toe, heel) + Math.sin(i * 13) * .8
    const shade = d > 0 && x < 0 ? 206 : (y + Math.floor(Math.abs(x) * .45)) % 6 < 2 ? 92 : 37
    data.set([shade, shade * .85, shade * .68, Math.round(136 * T.MathUtils.smoothstep(-d, -2, 2))], i * 4)
  }
  const map = new T.DataTexture(data, 32, 64)
  map.colorSpace = T.SRGBColorSpace
  map.magFilter = T.LinearFilter
  map.minFilter = T.LinearMipMapLinearFilter
  map.generateMipmaps = map.needsUpdate = true
  return map
}

export function beachSand(scene, grid, ground) {
  const { position: p, color, normal } = grid.attributes
  const stride = grid.parameters.widthSegments + 1
  const original = new Map(), phases = new WeakMap(), grains = []
  const pose = new T.Object3D(), up = new T.Vector3(0, 1, 0), slope = new T.Vector3()
  const prints = new T.InstancedMesh(new T.PlaneGeometry(.19, .38).rotateX(-Math.PI / 2),
    new T.MeshBasicMaterial({ map: sole(), transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1 }), 768)
  const spray = new T.InstancedMesh(new T.IcosahedronGeometry(1),
    new T.MeshStandardMaterial({ color: 0x614631, roughness: 1, flatShading: true }), 512)
  prints.name = 'Boot prints'
  spray.name = 'Airborne sand'
  prints.frustumCulled = spray.frustumCulled = false
  prints.count = spray.count = 0
  scene.add(prints, spray)
  let next = 0

  function step(unit) {
    const phase = Math.floor(unit.phase / Math.PI), previous = phases.get(unit)
    phases.set(unit, phase)
    if (previous === undefined || previous === phase || unit.down || unit.prone || unit.z > -1 || unit.z < -58) return
    const side = phase % 2 ? .11 : -.11
    const x = unit.x + side * Math.cos(unit.yaw), z = unit.z - side * Math.sin(unit.yaw)
    const y = ground(x, z)
    if (y < .04) return
    slope.set(ground(x-.1,z)-ground(x+.1,z), .2, ground(x,z-.1)-ground(x,z+.1))
    pose.position.set(x, y + .006, z)
    pose.quaternion.setFromUnitVectors(up, slope.normalize())
    pose.rotateY(unit.yaw + side)
    pose.scale.setScalar(1)
    pose.updateMatrix()
    prints.setMatrixAt(next, pose.matrix)
    prints.count = Math.max(prints.count, next + 1)
    next = (next + 1) % prints.instanceMatrix.count
    prints.instanceMatrix.needsUpdate = true
  }

  // Rebuild the six incident triangles only where a crater touches the mesh.
  const ring = [1, 1-stride, -stride, -1, stride-1, stride, 1]
  const dirty = new Set(), center = new T.Vector3(), a = new T.Vector3(), b = new T.Vector3()
  function refreshNormals() {
    for (const i of dirty) {
      if (i < stride || i >= p.count-stride || i%stride === 0 || i%stride === stride-1) continue
      center.fromBufferAttribute(p,i)
      slope.setScalar(0)
      for (let j = 0; j < 6; j++) {
        a.fromBufferAttribute(p,i+ring[j]).sub(center)
        b.fromBufferAttribute(p,i+ring[j+1]).sub(center)
        slope.add(a.cross(b))
      }
      slope.normalize()
      normal.setXYZ(i,slope.x,slope.y,slope.z)
    }
    dirty.clear()
    normal.needsUpdate = p.needsUpdate = color.needsUpdate = true
  }

  function excavate({ x, z, kind, time }) {
    const r = kind === 'explosion' ? 3.8 : kind === 'impact' ? 2.5 : kind === 'grenade' ? 1.25 : 0
    if (!r || z > 0 || z < -58 || Math.abs(x) > 191) return
    const y = ground(x,z)
    if (y < 0) return
    const reach = r * 1.4
    for (let j = 0; j < prints.count; j++) {
      prints.getMatrixAt(j, pose.matrix)
      if (Math.hypot(pose.matrix.elements[12]-x, pose.matrix.elements[14]-z) > reach) continue
      prints.getMatrixAt(--prints.count, pose.matrix)
      prints.setMatrixAt(j--, pose.matrix)
      prints.instanceMatrix.needsUpdate = true
      next = prints.count
    }
    // Work only on the affected rows of the stretched grid.
    let left = 0
    while (left < stride && p.getX(left) < x - reach) left++
    for (let row = 0; row < p.count; row += stride) {
      if (Math.abs(p.getZ(row)-z) > reach) continue
      for (let i = row + left; i < row + stride && p.getX(i) <= x + reach; i++) {
        const a = p.getX(i), b = p.getZ(i)
        const d = Math.hypot(a-x,b-z) / r * (1 + .08 * Math.sin(a*3+b) * Math.cos(b*2))
        if (d >= 1.25 || row === 0) continue
        dirty.add(i)
        for (const offset of ring) dirty.add(i+offset)
        if (!original.has(i)) original.set(i, [p.getY(i), color.getX(i)])
        const [base, shade] = original.get(i)
        const bowl = Math.max(0, 1-d*d) ** 2
        const rim = Math.max(0, 1 - Math.abs(d-.94)/.31) ** 2
        const delta = r * (.085 * rim - .31 * bowl)
        p.setY(i, T.MathUtils.clamp(p.getY(i)+delta, base-1.65, base+.38))
        const c = Math.min(color.getX(i), shade * (1 - .55*bowl - .16*rim))
        color.setXYZ(i,c,c,c)
      }
    }
    for (let k = 0; k < r*36 && grains.length < spray.instanceMatrix.count; k++) {
      const angle = k * 2.4 + x, speed = (1.4 + 4 * Math.random()) * Math.sqrt(r)
      grains.push({x,y,z,time, dx: Math.sin(angle)*speed, dz: Math.cos(angle)*speed,
        lift: (1.6 + Math.random()*5)*Math.sqrt(r), size: .009 + .059*Math.random()**3})
    }
  }

  function update(t, events) {
    for (const event of events) excavate(event)
    if (dirty.size) refreshNormals()
    spray.count = 0
    for (let i = grains.length-1; i >= 0; i--) {
      const g = grains[i], age = t-g.time
      const x = g.x + age*g.dx, z = g.z + age*g.dz, y = g.y + age*(g.lift-4.905*age)
      if (y < ground(x,z) || y < 0 || age > 3) {
        grains.splice(i,1)
        continue
      }
      pose.position.set(x,y,z)
      pose.rotation.set(age*9,i,age*13+i)
      pose.scale.set(g.size, g.size*.61, g.size*1.3)
      pose.updateMatrix()
      spray.setMatrixAt(spray.count++,pose.matrix)
    }
    if (spray.count) spray.instanceMatrix.needsUpdate = true
  }

  function reset() {
    next = prints.count = spray.count = grains.length = 0
    if (!original.size) return
    for (const [i,[height,shade]] of original) {
      p.setY(i,height)
      color.setXYZ(i,shade,shade,shade)
    }
    original.clear()
    grid.computeVertexNormals()
    p.needsUpdate = color.needsUpdate = true
  }
  return { step, update, reset }
}
