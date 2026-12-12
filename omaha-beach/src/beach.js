import { Box3, Frustum, Matrix4, Vector3 } from 'three'

// The beach stretches along X and the inland terrain along Z.
// Sample the same diagonal as PlaneGeometry so small props sit on the crater rims.
export function beachHeight(grid, x, z) {
  const p = grid.attributes.position
  const stride = grid.parameters.widthSegments + 1
  let left = 0,
    right = stride - 1
  while (right - left > 1) {
    const mid = (left + right) >> 1
    if (p.getX(mid) < x) left = mid
    else right = mid
  }
  let row = 0,
    end = grid.parameters.heightSegments
  while (end - row > 1) {
    const mid = (row + end) >> 1
    if (p.getZ(mid * stride) < z) row = mid
    else end = mid
  }
  const i = row * stride + left
  const u = (x - p.getX(left)) / (p.getX(right) - p.getX(left))
  const v = (z - p.getZ(i)) / (p.getZ(i + stride) - p.getZ(i))
  const b = p.getY(i + stride),
    c = p.getY(i + 1)
  return u + v <= 1
    ? p.getY(i) * (1 - u - v) + b * v + c * u
    : p.getY(i + stride + 1) * (u + v - 1) + b * (1 - u) + c * (1 - v)
}

// Layer 1 keeps off-camera batches in the directional shadow pass.
export function coastVisibility(strips, details, sun) {
  sun.shadow.camera.layers.enable(1)
  sun.shadow.camera.updateProjectionMatrix()
  const casters = details.map(mesh => mesh.castShadow)
  const boxes = details.map(mesh => new Box3().setFromObject(mesh))
  const corner = new Vector3(), frustum = new Frustum(), vp = new Matrix4()
  return camera => {
    camera.updateWorldMatrix(true, false)
    frustum.setFromProjectionMatrix(vp.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse), camera.coordinateSystem)
    sun.updateWorldMatrix(true, false)
    sun.target.updateWorldMatrix(true, false)
    sun.shadow.updateMatrices(sun)
    const light = sun.shadow.getFrustum()
    for (let i = 0; i < details.length; i++) {
      const mesh = details[i]
      if (mesh.parent?.visible === false) continue
      const inView = frustum.intersectsBox(boxes[i])
      mesh.castShadow = casters[i] && light.intersectsBox(boxes[i])
      mesh.visible = inView || mesh.castShadow
      mesh.layers.set(inView ? 0 : 1)
    }

    // The perspective frustum lies between the eye and its four far corners.
    let lo = camera.matrixWorld.elements[14], hi = lo
    for (let x = -1; x <= 1; x += 2)
      for (let y = -1; y <= 1; y += 2) {
        const z = corner.set(x, y, 1).unproject(camera).z
        lo = Math.min(lo, z)
        hi = Math.max(hi, z)
      }
    // Sea and land share PlaneGeometry row order, even across stretched sections.
    for (const mesh of strips) {
      const g = mesh.geometry, p = g.attributes.position
      const { widthSegments: columns, heightSegments: rows } = g.parameters
      let start = 0, end = rows
      while (start < rows && p.getZ((start + 1) * (columns + 1)) < lo) start++
      while (end > start && p.getZ((end - 1) * (columns + 1)) > hi) end--
      mesh.visible = end > start
      g.setDrawRange(start * columns * 6, (end - start) * columns * 6)
    }
  }
}
