// Game-space heights in metres. The same blend drives the pose and the target volume.
export function height(t) {
  if (t.stance) return t.stance === 'prone' ? 0.48 : t.stance === 'stand' ? 1.78 : 1.15
  return 1.78 - 0.44 * (t.low ?? 0) - 0.68 * (t.prone ?? 0)
}

export function posture(t, dt, action, diving) {
  const approach = (v, goal, duration) => v + Math.max(-dt / duration, Math.min(dt / duration, goal - v))
  t.low = approach(t.low, action === 'Crouch' ? 1 : 0, 0.16)
  t.prone = approach(t.prone, diving && t.low >= 1 ? 1 : 0, 0.36)
  t.low = Math.max(t.low, t.prone)
}

// Index the same static rectangles as the player's ray by beach strip.
export function sightLines({ blocks, seawall, buildings, heights, bunkers, craft, rocks }) {
  const rows = new Map()
  function add(x, z, w, h, top, yaw = 0) {
    const box = { x, z, w, h, top, s: Math.sin(yaw), c: Math.cos(yaw) }
    for (let i = Math.floor((z - w - h) / 10); i <= Math.floor((z + w + h) / 10); i++) {
      if (!rows.has(i)) rows.set(i, [])
      rows.get(i).push(box)
    }
  }
  for (const [x, z] of blocks) add(x, z, 0.55, 0.55, 1.25)
  for (const [x, z] of seawall) add(x, z, 1.55, 0.25, 1.6)
  for (const b of buildings) add(...b.slice(0, 4), heights.get(b) ?? 5)
  for (const b of bunkers) if (b.i) add(b.x, b.z, 5, 5, 3.5)
  for (const [x, z, a] of craft) add(x + 0.445 * Math.sin(a), z + 0.445 * Math.cos(a), 1.75, 6.385, Infinity, a)

  function clear(a, b, eye, target, ground = flat) {
    const dx = b.x - a.x,
      dz = b.z - a.z
    const y = ground(a.x, a.z) + eye,
      dy = ground(b.x, b.z) + target - y
    const minX = Math.min(a.x, b.x),
      maxX = Math.max(a.x, b.x)
    function intersects(x, z, w, h, top, s = 0, c = 1) {
      if (x + w + h < minX || x - w - h > maxX) return false
      const u = (x - a.x) * c - (z - a.z) * s,
        v = (x - a.x) * s + (z - a.z) * c
      const du = dx * c - dz * s || 1e-10,
        dv = dx * s + dz * c || 1e-10
      const near = Math.max(0, u / du - w / Math.abs(du), v / dv - h / Math.abs(dv))
      const far = Math.min(1, u / du + w / Math.abs(du), v / dv + h / Math.abs(dv))
      return near <= far && y + dy * (dy < 0 ? far : near) <= ground(x, z) + top
    }
    for (let i = Math.floor(Math.min(a.z, b.z) / 10); i <= Math.floor(Math.max(a.z, b.z) / 10); i++) {
      const row = rows.get(i)
      if (row)
        for (const box of row) if (intersects(box.x, box.z, box.w, box.h, box.top, box.s, box.c)) return false
    }
    for (const rock of rocks) {
      const r = (rock.radius - 0.46) * 0.8
      if (intersects(rock.x, rock.z, r, r, 1.8)) return false
    }
    if (ground !== flat) {
      const steps = Math.ceil(Math.hypot(dx, dz) * 4)
      for (let i = 1; i < steps; i++) {
        const f = i / steps
        if (y + dy * f <= Math.max(0, ground(a.x + dx * f, a.z + dz * f))) return false
      }
    }
    return true
  }
  return { clear, sites: [...blocks.map(([x, z]) => [x, z, false]), ...seawall.map(([x, z]) => [x, z, true])] }
}
const flat = () => 0

// Only commit to a short, straight run with both concealment and a firing line.
export function seek(b, t, mark, sites) {
  let best,
    range = 6
  for (const [x, z, wall] of sites) {
    if (Math.abs(x - t.x) > 8 || Math.abs(z - t.z) > 8) continue
    const d = Math.hypot(x - mark.x, z - mark.z)
    if (d < 2) continue
    const goal = wall
      ? { x, z: z + 1.45 * Math.sign(z - mark.z) }
      : { x: x + (1.32 * (x - mark.x)) / d, z: z + (1.32 * (z - mark.z)) / d }
    const travel = Math.hypot(goal.x - t.x, goal.z - t.z)
    if (
      travel >= range ||
      b.troops.some((o) => o !== t && o.cover && Math.hypot(o.cover.x - goal.x, o.cover.z - goal.z) < 1)
    )
      continue
    if (!b.clear(t, goal, 0.3, 0.3) || b.clear(goal, mark, 1.15) || !b.clear(goal, mark, 1.4)) continue
    goal.prone = b.clear(goal, mark, 1.34)
    range = travel
    best = goal
  }
  return best
}
