import { Box3, Frustum, Matrix4, Vector3 } from 'three'

// The beach stretches along X and the inland terrain along Z.
// Sample the same diagonal as PlaneGeometry so small props sit on the crater rims.
export function beachHeight(grid, x, z) {
  const p = grid.attributes.position
  const stride = grid.parameters.widthSegments + 1
  const left = column(p, stride, x)
  let row = 0,
    end = grid.parameters.heightSegments
  while (end - row > 1) {
    const mid = (row + end) >> 1
    if (p.getZ(mid * stride) < z) row = mid
    else end = mid
  }
  const i = row * stride + left
  const u = (x - p.getX(left)) / (p.getX(left + 1) - p.getX(left))
  const v = (z - p.getZ(i)) / (p.getZ(i + stride) - p.getZ(i))
  const b = p.getY(i + stride),
    c = p.getY(i + 1)
  return u + v <= 1
    ? p.getY(i) * (1 - u - v) + b * v + c * u
    : p.getY(i + stride + 1) * (u + v - 1) + b * (1 - u) + c * (1 - v)
}

function column(p, stride, x) {
  let left = 0, right = stride - 1
  while (right - left > 1) {
    const mid = (left + right) >> 1
    if (p.getX(mid) < x) left = mid
    else right = mid
  }
  return left
}

// A continuous grid row blocks the batch only if it clears the entire projected box.
function bluffOcclusion(grid) {
  const p = grid.attributes.position, stride = grid.parameters.widthSegments + 1
  const rows = []
  for (let i = 0; i < p.count; i += stride) {
    const z = p.getZ(i)
    if (z >= -116 && z <= -76 && (!rows.length || z - rows.at(-1).z >= 6)) rows.push({ i, z })
  }
  return (eye, { min, max }) => {
    // Use the same crest from either side. A box crossing the eye has no finite projection.
    const inland = eye.z <= -116
    const front = inland ? min.z : max.z, back = inland ? max.z : min.z
    if (inland ? front <= -116 : front >= -76 || front >= eye.z) return false
    for (const { i, z } of rows) {
      if (inland ? z <= eye.z || z >= front : z >= eye.z || z <= front) continue
      const near = (eye.z - z) / (eye.z - front), far = (eye.z - z) / (eye.z - back)
      const top = eye.y + (max.y - eye.y) * (max.y > eye.y ? near : far) + 0.1
      const lo = eye.x + (min.x - eye.x) * (min.x < eye.x ? near : far)
      const hi = eye.x + (max.x - eye.x) * (max.x > eye.x ? near : far)
      if (lo < p.getX(0) || hi > p.getX(stride - 1)) continue
      let j = i + column(p, stride, lo)
      while (j < i + stride && p.getY(j) > top) {
        if (p.getX(j) >= hi) return true
        j++
      }
    }
    return false
  }
}

// Layer 1 keeps off-camera batches in the directional shadow pass.
export function coastVisibility(strips, details, sun, grid) {
  const hidden = grid && bluffOcclusion(grid)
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
    const eye = corner.setFromMatrixPosition(camera.matrixWorld)
    for (let i = 0; i < details.length; i++) {
      const mesh = details[i]
      if (mesh.parent?.visible === false) continue
      if (mesh.userData.drawDistance && boxes[i].distanceToPoint(eye) > mesh.userData.drawDistance) {
        mesh.visible = false
        continue
      }
      const inView = frustum.intersectsBox(boxes[i]) && !hidden?.(eye, boxes[i])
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
    return frustum
  }
}
