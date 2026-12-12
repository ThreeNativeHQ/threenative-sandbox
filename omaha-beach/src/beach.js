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
