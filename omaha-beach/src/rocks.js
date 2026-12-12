// One footprint per boulder, measured after the scan is rotated and buried.
export const rocks = []
export function clearRocks() {
  rocks.length = 0
}

export function registerRock(points, heights) {
  let left = Infinity, right = -Infinity, front = Infinity, back = -Infinity
  for (let i = 0; i < heights.length; i++) {
    if (heights[i] < 0.2) continue
    const x = points[i * 3], z = points[i * 3 + 2]
    left = Math.min(left, x)
    right = Math.max(right, x)
    front = Math.min(front, z)
    back = Math.max(back, z)
  }
  if (left === Infinity) return
  const x = (left + right) / 2, z = (front + back) / 2
  let radius = 0
  for (let i = 0; i < heights.length; i++) {
    if (heights[i] >= 0.2)
      radius = Math.max(radius, Math.hypot(points[i * 3] - x, points[i * 3 + 2] - z))
  }
  rocks.push({ x, z, radius: radius + 0.46 })
}

export function inRock(x, z, margin = 0) {
  return rocks.some(b => (x - b.x) ** 2 + (z - b.z) ** 2 < (b.radius + margin) ** 2)
}

export function avoidRocks(unit) {
  if (unit.z > 4 || unit.z < -110) return
  const startX = unit.x, startZ = unit.z
  for (let pass = 0; pass < 4; pass++) {
    let clear = true
    for (const rock of rocks) {
      const dx = unit.x - rock.x, dz = unit.z - rock.z
      const d2 = dx * dx + dz * dz
      if (d2 >= rock.radius ** 2) continue
      const push = (rock.radius + 0.001) / Math.sqrt(d2 || 1)
      unit.x = rock.x + (d2 ? dx : 1) * push
      unit.z = rock.z + dz * push
      clear = false
    }
    if (clear) return
  }
  // Overlapping footprints can push a spawn back into the same pocket on every pass.
  if (!rocks.some(b => (unit.x - b.x) ** 2 + (unit.z - b.z) ** 2 < b.radius ** 2)) return
  for (let r = 0.01; r < 16; r *= 2) {
    for (let i = 0; i < 16; i++) {
      const angle = i * Math.PI / 8
      const x = startX + Math.cos(angle) * r, z = startZ + Math.sin(angle) * r
      if (rocks.some(b => (x - b.x) ** 2 + (z - b.z) ** 2 < b.radius ** 2)) continue
      unit.x = x
      unit.z = z
      return
    }
  }
}
