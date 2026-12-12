import { beachWire, bunkers, bunkerBerm, exitDistance, seawall, wireBelts, wireContour } from './inland-layout.js'
import { inRock } from './rocks.js'
import { rubble } from './village-sites.js'

// Hedges and oaks are seeded by the inland renderer. It registers each one here as it places it.
const plants = new Map()
const cell = (x, z) => Math.floor(x / 8) * 1000 + Math.floor(z / 8)
export function registerPlant(x, z, radius, tree) {
  const key = cell(x, z)
  if (!plants.has(key)) plants.set(key, [])
  plants.get(key).push([x, z, radius, tree])
}
export function clearPlants() {
  plants.clear()
}
function nearPlants(x, z, visit) {
  for (let i = -1; i <= 1; i++)
    for (let j = -1; j <= 1; j++) for (const p of plants.get(cell(x + i * 8, z + j * 8)) ?? []) visit(p)
}

export function wireGap(x,z) {
  return Math.abs(x) < 8 || exitDistance(x,z) < 7 || bunkerBerm(x,z) > .2 ||
    inRock(x,z,1.4) || bunkers.some(b => (x-b.x)**2 + (z-b.z)**2 < 8**2)
}

/** True where a concertina section of a bluff belt stands, with the same gaps the renderer leaves. */
export function beltAt(x, z) {
  for (const [row, phase] of wireBelts) {
    const sx = -192 + Math.round((x + 192) / 3.05) * 3.05, sz = wireContour(row, phase, sx)
    // The toe belt has a second row 1.3 m behind the first.
    const offset = z - wireContour(row, phase, x), back = row > -70 ? 1.3 : 0
    if (Math.abs(sx) > 192 || offset > 1.1 || offset < -1.1 - back) continue
    if (wireGap(sx, sz)) continue
    return true
  }
  return false
}

/**
 * Speed factor from the ground's cover at (x, z): 1 in the open.
 * Climbing the timber sea wall 0.35, wire 0.3, hedge 0.45, rubble 0.6.
 * ponytail: axis-aligned boxes for the loose beach wire, oriented boxes if a yawed coil feels wrong.
 */
export function drag(x, z) {
  let f = 1
  if (z < -61 && z > -65)
    for (const [sx, sz] of seawall) if (Math.abs(x - sx) < 1.55 && Math.abs(z - sz) < 0.6) f = Math.min(f, 0.35)
  if (z < -64 && z > -95 && beltAt(x, z)) f = Math.min(f, 0.3)
  if (z > -66 && z < 4)
    for (const [wx, wz] of beachWire) if (Math.abs(x - wx) < 1.6 && Math.abs(z - wz) < 0.7) f = Math.min(f, 0.3)
  if (z < -110) {
    nearPlants(x, z, ([px, pz, r, tree]) => {
      if (!tree && (x - px) ** 2 + (z - pz) ** 2 < r * r) f = Math.min(f, 0.45)
    })
    for (const [rx, rz, r] of rubble) if ((x - rx) ** 2 + (z - rz) ** 2 < (0.8 * r) ** 2) f = Math.min(f, 0.6)
  }
  return f
}

/** Oak trunks block like posts. */
export function avoidTrunks(unit) {
  if (unit.z > -110) return
  nearPlants(unit.x, unit.z, ([px, pz, r, tree]) => {
    if (!tree) return
    const dx = unit.x - px, dz = unit.z - pz, d = Math.hypot(dx, dz), reach = r + 0.31
    if (d >= reach) return
    unit.x = px + (d ? dx / d : 1) * reach
    unit.z = pz + (d ? dz / d : 0) * reach
  })
}
