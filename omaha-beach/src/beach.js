import { baseGeometryOf, markStatic, unmarkStatic } from '@threenative/core'
import { Box3, BufferAttribute, Frustum, Matrix4, Vector3 } from 'three'

// X and Z stay fixed even when the sand changes. Start each search at the
// first possible cell in a narrow strip, then check the exact stretched edges.
const terrainAxes = new WeakMap()
function axisLookup(xyz, axis, step, end) {
  const origin = xyz[axis], bins = end * 4
  const scale = bins / (xyz[end * step + axis] - origin)
  const first = new Uint32Array(bins)
  for (let i = 0; i < bins; i++) first[i] = interval(xyz, axis, step, end, origin + i / scale)
  return value => {
    const bin = Math.floor((value - origin) * scale)
    if (bin < 0) return 0
    if (bin >= bins) return end - 1
    let cell = first[bin]
    while (cell + 1 < end && xyz[(cell + 1) * step + axis] < value) cell++
    return cell
  }
}

// The terrain is a packed PlaneGeometry. The sand simulation edits Y in place.
export function beachHeight(grid, x, z) {
  const xyz = grid.attributes.position.array
  const { widthSegments, heightSegments } = grid.parameters
  const stride = (widthSegments + 1) * 3
  let axes = terrainAxes.get(xyz)
  if (!axes) {
    axes = { col: axisLookup(xyz, 0, 3, widthSegments), row: axisLookup(xyz, 2, stride, heightSegments) }
    terrainAxes.set(xyz, axes)
  }
  const i = axes.row(z) * stride + axes.col(x) * 3
  const u = (x - xyz[i]) / (xyz[i + 3] - xyz[i])
  const v = (z - xyz[i + 2]) / (xyz[i + stride + 2] - xyz[i + 2])
  const b = xyz[i + stride + 1], c = xyz[i + 4]
  // Follow the same diagonal as PlaneGeometry, including on the stretched rows.
  return u + v <= 1
    ? xyz[i + 1] * (1 - u - v) + b * v + c * u
    : xyz[i + stride + 4] * (u + v - 1) + b * (1 - u) + c * (1 - v)
}

function interval(xyz, axis, step, end, value) {
  let start = 0
  while (end - start > 1) {
    const mid = (start + end) >> 1
    if (xyz[mid * step + axis] < value) start = mid
    else end = mid
  }
  return start
}

// Clip each wave row to the horizontal wedge between the outermost camera rays.
// The wave only moves vertically, so these bounds also hold on the crests.
export function surfWindow(grid) {
  const { widthSegments: cols } = grid.parameters
  const xyz = grid.attributes.position.array, full = grid.index
  const index = full.clone()
  return (geometry, start, end, eye, left, right) => {
    if (geometry !== grid) return
    if (!Number.isFinite(left)) return grid.setIndex(full)
    let count = 0
    for (let row = start; row < end; row++) {
      const z = 3 * row * (cols + 1) + 2
      const far = eye.z - xyz[z], near = Math.max(0, eye.z - xyz[z + 3 * (cols + 1)])
      const lo = interval(xyz, 0, 3, cols, eye.x + left * (left < 0 ? far : near))
      const hi = interval(xyz, 0, 3, cols, eye.x + right * (right > 0 ? far : near)) + 1
      const from = (row * cols + lo) * 6, to = (row * cols + hi) * 6
      index.array.set(full.array.subarray(from, to), count)
      count += to - from
    }
    index.clearUpdateRanges()
    index.addUpdateRange(0, count)
    index.needsUpdate = true
    grid.setIndex(index)
    grid.setDrawRange(0, count)
  }
}

// The overview keeps every contour row but spans two columns per quad.
function mapIndex({ widthSegments: cols, heightSegments: rows }) {
  const indices = new Uint32Array(cols * rows * 3)
  let i = 0
  for (let row = 0; row < rows; row++) {
    for (let x = 0; x < cols; x += 2) {
      const a = row * (cols + 1) + x, b = a + cols + 1
      indices[i++] = a
      indices[i++] = b
      indices[i++] = a + 2
      indices[i++] = b
      indices[i++] = b + 2
      indices[i++] = a + 2
    }
  }
  return new BufferAttribute(indices, 1)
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
      let j = i + interval(p.array, 0, 3, stride - 1, lo)
      while (j < i + stride && p.getY(j) > top) {
        if (p.getX(j) >= hi) return true
        j++
      }
    }
    return false
  }
}

// The engine selects a detail level for every instance, even when the parent is hidden.
// For static LOD batches, feed it only the placements needed by either camera.
function visibleInstances(mesh) {
  if (!mesh.isInstancedMesh || mesh.instanceColor) return
  const base = baseGeometryOf(mesh)
  if (base === mesh.geometry) return
  if (!base.boundingSphere) base.computeBoundingSphere()
  const matrix = new Matrix4()
  const sites = Array.from({ length: mesh.count }, (_, i) => {
    mesh.getMatrixAt(i, matrix)
    return base.boundingSphere.clone().applyMatrix4(matrix.premultiply(mesh.matrixWorld))
  })
  const matrices = mesh.instanceMatrix.array.slice()
  const visible = sites.map(() => true)
  return (view, shadow) => {
    let count = 0, changed = false
    for (let i = 0; i < sites.length; i++) {
      const show = !!(view?.intersectsSphere(sites[i]) || shadow?.intersectsSphere(sites[i]))
      if (show !== visible[i]) changed = true
      visible[i] = show
      if (!show) continue
      if (changed) mesh.instanceMatrix.array.set(matrices.subarray(i * 16, i * 16 + 16), count * 16)
      count++
    }
    if (changed) mesh.instanceMatrix.needsUpdate = true
    mesh.count = count
  }
}

function releaseScenery({ target }) {
  unmarkStatic(target)
  target.removeEventListener('removed', releaseScenery)
}

export function prepareScenery(scene, meshes) {
  const batches = []
  for (const mesh of meshes) {
    // AutoLOD rewrites child transforms and instance buffers every frame.
    if (mesh.isInstancedMesh && baseGeometryOf(mesh) !== mesh.geometry) batches.push(mesh)
    else if (!mesh.children.length) {
      markStatic(mesh)
      mesh.addEventListener('removed', releaseScenery)
    }
  }
  if (!batches.length) return
  // Hide empty partitions only between selection and the end of the draw.
  const hidden = []
  const before = scene.onBeforeRender, after = scene.onAfterRender
  scene.onBeforeRender = function (...args) {
    before.apply(this, args)
    for (const batch of batches) {
      if (!batch.visible) continue
      for (const part of batch.children) {
        if (!part.visible || part.count !== 0) continue
        part.visible = false
        hidden.push(part)
      }
    }
  }
  scene.onAfterRender = function (...args) {
    for (const part of hidden) part.visible = true
    hidden.length = 0
    after.apply(this, args)
  }
}

// Layer 1 keeps off-camera batches in the directional shadow pass.
export function coastVisibility(strips, details, sun, grid) {
  const hidden = grid && bluffOcclusion(grid)
  const full = grid?.index
  let overview
  sun.shadow.camera.layers.enable(1)
  sun.shadow.camera.updateProjectionMatrix()
  const casters = details.map(mesh => mesh.castShadow)
  const boxes = details.map(mesh => new Box3().setFromObject(mesh))
  const filter = details.map(visibleInstances)
  const upstream = new Frustum(), ray = new Vector3()
  const corner = new Vector3(), eye = new Vector3(), frustum = new Frustum(), vp = new Matrix4()
  return camera => {
    camera.updateWorldMatrix(true, false)
    frustum.setFromProjectionMatrix(vp.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse), camera.coordinateSystem)
    sun.updateWorldMatrix(true, false)
    sun.target.updateWorldMatrix(true, false)
    sun.shadow.updateMatrices(sun)
    const light = sun.shadow.getFrustum()
    // A shadow outside a view plane can only enter it if the sunlight points inward.
    sun.shadow.camera.getWorldDirection(ray)
    upstream.copy(frustum)
    for (const plane of upstream.planes) {
      if (plane.normal.dot(ray) > 0) plane.constant = Infinity
      else plane.constant += 3 // Keep a border for filtered shadows between shadow updates.
    }
    eye.setFromMatrixPosition(camera.matrixWorld)
    for (let i = 0; i < details.length; i++) {
      const mesh = details[i]
      if (mesh.parent?.visible === false) {
        if (mesh.count) filter[i]?.(null, null)
        continue
      }
      if (mesh.userData.drawDistance && boxes[i].distanceToPoint(eye) > mesh.userData.drawDistance) {
        if (mesh.count) filter[i]?.(null, null)
        mesh.visible = false
        continue
      }
      const inView = frustum.intersectsBox(boxes[i]) && !hidden?.(eye, boxes[i])
      mesh.castShadow = casters[i] && light.intersectsBox(boxes[i]) && upstream.intersectsBox(boxes[i])
      filter[i]?.(inView ? frustum : null, mesh.castShadow ? light : null)
      mesh.visible = inView || mesh.castShadow
      mesh.layers.set(inView ? 0 : 1)
    }

    // The perspective frustum lies between the eye and its four far corners.
    let lo = eye.z, hi = lo
    let left = Infinity, right = -Infinity
    for (let x = -1; x <= 1; x += 2)
      for (let y = -1; y <= 1; y += 2) {
        const z = corner.set(x, y, 1).unproject(camera).z
        lo = Math.min(lo, z)
        hi = Math.max(hi, z)
        const slope = z < eye.z ? (corner.x - eye.x) / (eye.z - z) : -Infinity
        left = Math.min(left, slope)
        right = Math.max(right, slope)
      }
    // Sea and land share PlaneGeometry row order, even across stretched sections.
    for (const mesh of strips) {
      const g = mesh.geometry, p = g.attributes.position
      const { widthSegments: columns, heightSegments: rows } = g.parameters
      let start = 0, end = rows
      while (start < rows && p.getZ((start + 1) * (columns + 1)) < lo) start++
      while (end > start && p.getZ((end - 1) * (columns + 1)) > hi) end--
      mesh.visible = end > start
      if (g === grid && columns % 2 === 0)
        g.setIndex(eye.y > 100 ? overview ??= mapIndex(g.parameters) : full)
      const rowSize = g.index.count / rows
      g.setDrawRange(start * rowSize, (end - start) * rowSize)
      if (mesh.visible) mesh.surfWindow?.(g, start, end, eye, left, right)
    }
    return frustum
  }
}
