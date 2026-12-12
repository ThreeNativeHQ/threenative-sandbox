import { Box3, Ray, Vector3 } from 'three'
import { avoidRocks, rocks } from './rocks.js'
import { drag, avoidTrunks } from './cover.js'
import { exitDistance, aidPost, supplyTurn, bunkers, trenchWalls, ledgerRoom, ledger, familyNotes, solids as buildings, seawall, graves, churchyard, rooms, market } from './inland-layout.js'
import { barricades, carts, wells, benches, walls as yardWalls } from './village-sites.js'
import { height, sightLines } from './infantry.js'
import { Battle, crossingEnd } from './battle.js'
const { home: [houseX, houseZ, halfWidth, halfDepth] } = ledgerRoom
const doorZ = houseZ + halfDepth
const entrance = [houseX, doorZ + 1.25, 'Enter the ledger cottage']
const exit = [houseX, doorZ + 1.25, 'Return to the square']
export const route = [
  [-6, 5, 'Recover the field orders'],
  [16, -31, 'Collect the signal book'],
  [-13, -55, 'Recover the courier’s satchel'],
  [0, -92, 'Deliver to the radio post'],
  [42, -111, 'Survey the coast'],
  [90, -150, 'Take the Colleville road'],
  [119, -184, 'Reach Colleville relay'],
  [5, -230, 'Reach Saint-Laurent'],
  [houseX, houseZ, 'Read the cottage ledger'],
  [5, -230, 'Signal Lark from church'],
  [supplyTurn[0], supplyTurn[1], 'Collect the medical kit'],
  [aidPost[0], aidPost[1] + aidPost[3] + 1.5, 'Deliver to the aid post'],
]
export const westRoute = route.slice()
westRoute[5] = [-97, -131, 'Take the Vierville road']
westRoute[6] = [-112, -193, 'Reach Vierville relay']
const actions = { 4: 'SURVEY COAST', 8: 'READ LEDGER', 9: 'TRANSMIT TO LARK', 11: 'HAND OVER KIT' }
export const wrecks = [
  [-1.4, 1.05],
  [25, -41],
  [-14, -71],
  [52, 10],
  [-85, -4],
  [101, -38],
  [-101, -57],
]
export const craft = [
  [0, 32, 0],
  [-7.75, 15.25, 0.7],
  [7.15, 16.8, -0.7],
]
for (let i = -9; i <= 9; i++) {
  if (i !== -1 && i !== 0 && i % 5 !== 2)
    craft.push([i * 21 + 10 + Math.sin(i * 4) * 3, 12 + Math.sin(i * 11) * 5, Math.cos(i * 32) * 0.46])
}
export const obstacleSites = []
for (let i = -18; i <= 18; i++)
  for (let j = 0; j < 6; j++) {
    const x = i * 10 + 4 * Math.sin(i * 37 + j * 54) + 3,
      z = 15 - 13 * j + 3 * Math.cos(i * 43 + j * 73)
    if (route.some(([a, b]) => Math.hypot(a - x, b - z) <= 4)) continue
    // Open hull spans -5.94 to 6.83 m. Include the steel legs and clearance for wave motion.
    const occupied = craft.some(([a,b,yaw]) => {
      const side = (x-a)*Math.cos(yaw) - (z-b)*Math.sin(yaw)
      const along = (x-a)*Math.sin(yaw) + (z-b)*Math.cos(yaw)
      return Math.abs(side) < 3.7 && along > -8.1 && along < 9
    })
    // Preserve the random draws for removed sites along the first vehicle's full crossing.
    const crossing = Math.abs(z - wrecks[0][1]) < 3 && x > wrecks[0][0] - 4.8 && x < crossingEnd + 4.8
    const exit = z < -46 && exitDistance(x, z) < 4
    obstacleSites.push(occupied || crossing || exit ? null : [x,z])
  }
export const blocks = obstacleSites.filter(site => site !== null)
const solids = blocks.map(([x, z]) => [x, z, 1.17])
// Keep the original collision order within each strip, including its two edges.
const beachRows = Array.from({ length: 12 }, (_, i) => solids.filter(([,z,r]) =>
  z+r >= i*10-70 && z-r <= i*10-60))
function separate(unit, a, b, radius) {
  const x = unit.x - a,
    z = unit.z - b
  if (Math.abs(x) >= radius || Math.abs(z) >= radius) return
  const d = Math.hypot(x, z)
  if (d < radius) {
    unit.x = a + radius * (d ? x / d : 1)
    unit.z = b + radius * (d ? z / d : 0)
  }
}
/**
 * A landing craft as thin side and stern walls with the bow ramp lowered: units walk out over the ramp
 * and along the deck, but not through the hull. The hull spans -5.94 to 6.83 m along the keel, ±1.75 m wide.
 */
function boardCraft(unit, x, z, yaw) {
  const dx = unit.x - x, dz = unit.z - z
  if (Math.abs(dx) > 9 || Math.abs(dz) > 9) return
  const s = Math.sin(yaw), c = Math.cos(yaw)
  let along = dx * s + dz * c, side = dx * c - dz * s
  // Each wall is a slab from the inner face (less a shoulder) to the outer face (plus a shoulder).
  const inner = 1.5 - 0.31, outer = 1.75 + 0.31, stern = 6.83
  if (along > -5.94 && along < stern + 0.31 && Math.abs(side) > inner && Math.abs(side) < outer) {
    const sign = Math.sign(side) || 1
    side = Math.abs(side) - inner < outer - Math.abs(side) ? sign * inner : sign * outer
  } else if (Math.abs(side) < outer && along > stern - 0.25 - 0.31 && along < stern + 0.31) {
    along = along - (stern - 0.56) < stern + 0.31 - along ? stern - 0.56 : stern + 0.31
  } else return
  unit.x = x + along * s + side * c
  unit.z = z + along * c - side * s
}
function avoid(unit, tanks) {
  // Resolve the rotated shell in local space to leave both trench exits walkable.
  if (unit.z < -86 && unit.z > -110)
    for (const b of bunkers) {
      const dx = unit.x-b.x, dz = unit.z-b.z
      if (!b.i || Math.abs(dx)>7 || Math.abs(dz)>7) continue
      const c = Math.cos(b.angle), s = Math.sin(b.angle)
      const u = dx*c-dz*s, v = dx*s+dz*c
      const across = (b.i%2 ? 5 : 4.7)+.31-Math.abs(u)
      const along = (b.i%2 && v>0 && Math.abs(u)<3.2 ? 4.97 : 4)+.31-Math.abs(v)
      if (across<=0 || along<=0) continue
      const a = across<along ? across*(Math.sign(u)||1) : 0
      const d = across<along ? 0 : along*(Math.sign(v)||1)
      unit.x += a*c+d*s
      unit.z += d*c-a*s
    }
  if (unit.z < -90) for(const [x,z,w,h] of buildings){
    const dx=unit.x-x, dz=unit.z-z
    const px=w+.31-Math.abs(dx), pz=h+.31-Math.abs(dz)
    if(px<=0||pz<=0)continue
    if(px<pz)unit.x+=px*(Math.sign(dx)||1)
    else unit.z+=pz*(Math.sign(dz)||1)
  }
  const row = beachRows[Math.floor((unit.z + 70) / 10)]
  if (row) for (const s of row) separate(unit, s[0], s[1], s[2])
  if (unit.z > 0) for (const [x, z, yaw] of craft) boardCraft(unit, x, z, yaw)
  for (const tank of tanks) {
    const dx = unit.x - tank.x, dz = unit.z - tank.z
    if (Math.abs(dx) > 4 || Math.abs(dz) > 4) continue
    // Project into the hull axes and leave shoulder clearance at the closest face.
    const s = Math.sin(tank.yaw), c = Math.cos(tank.yaw)
    const along = dx*s + dz*c, side = dx*c - dz*s
    const endGap = 3.61 - Math.abs(along), sideGap = (tank.enemy ? 2 : 1.7) - Math.abs(side)
    if (endGap <= 0 || sideGap <= 0) continue
    const a = endGap < sideGap ? endGap * (Math.sign(along) || 1) : 0
    const b = endGap < sideGap ? 0 : sideGap * (Math.sign(side) || 1)
    unit.x += a*s + b*c
    unit.z += a*c - b*s
    // A moving hull does not slide the runner aside gently: it knocks him clear, with a short lockout.
    if (tank.speed > 0.1 && unit.knock !== undefined) {
      const n = Math.hypot(a*s + b*c, a*c - b*s) || 1
      unit.vx = 3.2 * (a*s + b*c) / n
      unit.vz = 3.2 * (a*c - b*s) / n
      unit.knock = Math.max(unit.knock, 0.2)
    }
  }
}
// Shot heights of low solids, so bullets pass over benches, walls, graves and tables.
const heights = new Map([
  ...trenchWalls.map(s => [s, 1.8]),
  ...carts.map((s) => [s, 1.2]), ...wells.map((s) => [s, 0.9]), ...benches.map((s) => [s, 0.48]),
  ...barricades.map((s) => [s, 1.2]),
  ...yardWalls.map((s) => [s, 0.78]), ...graves.map((s) => [s, 0.6]), ...churchyard.map((s) => [s, 0.78]),
  ...rooms.flatMap((r) => [[r.table, 0.84], [r.hearth, 1.1], [r.cupboard, 1.9]]), [market, 1.1],
  ...buildings.filter(([x, z]) => (x === 0 && z === -92) || (x === 5 && z === -232.1)).map((s) => [s, 0.84]),
])
const world = sightLines({ blocks, seawall, buildings, heights, bunkers, craft, rocks })
/** Push a point (a falling body's joint) out of hulls, walls, posts and boulders. */
export function clearOfCover(unit, tanks) {
  avoid(unit, tanks)
  avoidRocks(unit)
}
const checkpointTime = step => step === 4 ? 75 : step === 10 ? 45 : 70

export const aidSites = [[-1,-3], [6,-17], [3,-43], [-100,-12], [-45,-37], [100,-12], [45,-34], [-150,-17], [150,-17],
  [-60,-56], [-47,-56], [45,-56], [60,-56]]

// Ordered west to east as on the overview. Easy Green keeps the original crossing.
export const sectors = [
  { name: 'Charlie', x: -168, signal: -88, seconds: 95, patients: [7,4,9] },
  { name: 'Dog Green', x: -125, signal: -66, seconds: 80, patients: [3,4,9] },
  { name: 'Dog White', x: -81, signal: -48, seconds: 75, patients: [3,4,10] },
  { name: 'Dog Red', x: -27, signal: -21, seconds: 65, patients: [0,4,2] },
  { name: 'Easy Green', x: 0, signal: 16, seconds: 65, patients: [0,1,2] },
  { name: 'Easy Red', x: 79, signal: 40, seconds: 75, patients: [5,6,11] },
  { name: 'Fox Green', x: 125, signal: 66, seconds: 80, patients: [5,6,12] },
  { name: 'Fox Red', x: 170, signal: 78, seconds: 95, patients: [8,6,12] },
]
export const center = sectors.findIndex(s => s.x === 0)

export class Run {
  battle = new Battle(wrecks, world)
  x = 0
  z = 24
  loaded = 8
  reserve = 80
  refillTime = 0
  // Keep the carry in frame. Accent the existing reload sound at .55 and 1.05 s.
  get reloadDip() {
    if (!this.refillTime) return 0
    const age = 1.25 - this.refillTime
    const ramp = Math.min(1, age / .22, this.refillTime / .2)
    const beat = Math.max(0, 1 - Math.min(Math.abs(age - .55), Math.abs(age - 1.05)) / .11)
    return .13 * ramp * ramp * (3 - 2 * ramp) + .045 * beat * beat
  }
  /** Set when a partial en-bloc clip is thrown out by a reload, until the renderer takes it. */
  clipOut = false
  /** Seconds before a sprint resumes after a shot. */
  recover = 0
  refill() {
    if (this.refillTime || !this.reserve || this.loaded >= 8) return
    // The Garand reloads only by a full clip: a partial one is thrown, its loose rounds kept.
    if (this.loaded) {
      this.reserve += this.loaded
      this.loaded = 0
      this.clipOut = true
    }
    this.refillTime = 1.25
  }
  spendRound() {
    if (!this.loaded || this.refillTime) return false
    this.recover = 0.35
    if (!--this.loaded) this.refill()
    return true
  }
  stance = 'stand'
  /**
   * Hitscan along the ray. Returns where it struck and the surface, or nothing past 400 m.
   * Boxes are oriented in their own axes: side across, along the hull.
   */
  shoot(ray, ground) {
    const strike = this.traceScenery(ray, ground, 400, true)
    if (!strike) return
    const { hit, ...point } = strike
    if (hit?.enemy) this.battle.fell(hit, [ray.direction.x * 2.4, 0.5, ray.direction.z * 2.4])
    for (const t of this.battle.troops)
      if (t.enemy && Math.hypot(t.x-point.x,t.z-point.z) < 2) this.battle.suppress(t)
    const event = { kind: 'dust', ...point, time: this.battle.time }
    this.battle.events.push(event)
    return event
  }
  traceScenery(ray, ground, limit, includeTroops = false, originPost = undefined) {
    const box = new Box3(), p = new Vector3(), local = new Ray()
    let distance = limit, hit, surface = 'earth'
    function check(x, z, w, d0, d1, y, h, kind, yaw = 0, unit = undefined) {
      const reach = distance + w + Math.max(-d0, d1)
      if (Math.abs(x - ray.origin.x) > reach || Math.abs(z - ray.origin.z) > reach) return
      const s = Math.sin(yaw), c = Math.cos(yaw)
      const ox = ray.origin.x - x, oz = ray.origin.z - z, dx = ray.direction.x, dz = ray.direction.z
      local.origin.set(ox * c - oz * s, ray.origin.y, ox * s + oz * c)
      local.direction.set(dx * c - dz * s, ray.direction.y, dx * s + dz * c)
      box.min.set(-w, y, d0)
      box.max.set(w, y + h, d1)
      if (!local.intersectBox(box, p)) return
      const depth = local.origin.distanceTo(p)
      if (depth < distance) {
        distance = depth
        hit = unit
        surface = kind
      }
    }
    if (includeTroops) for (const t of this.battle.troops)
      if (!t.down) check(t.x, t.z, .36, -.36-.66*t.prone, .36+.58*t.prone, ground(t.x, t.z), height(t), 'flesh', t.prone ? t.yaw : 0, t)
    // Hulls 6.6 by 2.7 m, turned with the vehicle as avoid() turns them.
    for (const t of this.battle.tanks) check(t.x, t.z, 1.35, -3.3, 3.3, ground(t.x, t.z), 2.45, 'metal', t.yaw)
    // Landing craft float at the sea surface; the hull spans -5.94 to 6.83 m along the keel.
    for (const [x, z, yaw] of craft) check(x, z, 1.75, -5.94, 6.83, -0.5, 2.4, 'metal', yaw)
    for (const s of buildings) check(s[0], s[1], s[2], -s[3], s[3], ground(s[0], s[1]), heights.get(s) ?? 5, 'stone')
    for (const b of bunkers) if (b.i && b.i !== originPost) check(b.x, b.z, 5, -5, 5, ground(b.x, b.z), 3.5, 'stone')
    for (const [x, z] of blocks) check(x, z, .55, -.55, .55, ground(x, z), 1.25, 'metal')
    for (const [x, z] of seawall) check(x, z, .25, -1.55, 1.55, ground(x, z), 1.6, 'wood', Math.PI / 2)
    for (const rock of rocks) {
      const r = (rock.radius - 0.46) * 0.8
      check(rock.x, rock.z, r, -r, r, ground(rock.x, rock.z), 1.8, 'stone')
    }
    for (let depth = .25; depth < distance; depth += .25) {
      ray.at(depth, p)
      const floor = ground(p.x, p.z)
      if (p.y <= Math.max(0, floor)) {
        distance = depth
        hit = undefined
        surface = floor < 0 ? 'water' : 'earth'
        break
      }
    }
    if (distance === limit) return
    ray.at(distance, p)
    return { surface, x: p.x, y: p.y, z: p.z, hit }
  }
  gait = 0
  bob = 0
  vx = 0
  vz = 0
  step = 0
  status = 'Running'
  energy = 1
  shock = 0
  /** @type {((x: number, z: number) => number) | undefined} Terrain height, supplied by the scene. Without it, the surf line stands in for depth. */
  ground = undefined
  /** Water depth at the runner, metres. */
  depth = 0
  /** The patient the aid progress belongs to. */
  aidFor = undefined
  /** Where the loudest recent blast came from, for the shock bearing. */
  shockFrom = [0, 0]
  /** Ground-control lockout after a blast shove, in seconds. */
  knock = 0
  /** The last blast that kicked the view: direction toward it, strength and age. */
  kick = { x: 0, z: 0, power: 0, age: Infinity }
  aid = 0
  interaction = 0
  detour = false
  message = ''
  checkpoint = 0
  route = route
  constructor(flank = 0) {
    this.flank = flank
    const {x, signal, seconds, patients} = sectors[center + flank]
    this.x = x
    this.battle.center = x
    this.time = seconds
    this.wounded = patients.map(i => ({ x: aidSites[i][0], z: aidSites[i][1], saved: false }))
    if (!flank) return
    this.route = [
      [this.x, -3, 'Recover the field orders'],
      [signal, -25, 'Collect the signal book'],
      ...route.slice(2),
    ]
    // The whole beach fight moves to the sector, folded back inside the 185 m frontage.
    for (const t of this.battle.troops) {
      if (t.inland) continue
      const x = t.x + this.x
      t.x = Math.abs(x) > 180 ? Math.sign(x) * (360 - Math.abs(x)) : x
      t.home = t.x
    }
  }
  switchRelay() {
    if (this.status !== 'Running') return
    if (this.step === 7 && !this.message) {
      this.detour = !this.detour
      this.interaction = 0
    }
    if (this.step === 5)
      this.route = this.route === route ? westRoute : route
  }
  get note() {
    const note = familyNotes.find(note => note.west === (this.route === westRoute))
    if (!note) throw Error('Missing relay cottage')
    return note
  }
  get needsCourier() {
    return this.step === 2 && !this.wounded[2].saved
  }
  get waypoint() {
    if (this.needsCourier) {
      const {x, z} = this.wounded[2]
      return [x, z, 'Aid the wounded courier']
    }
    if (this.step === 7) {
      const [x,z,w,d] = this.note.home
      const inside = Math.abs(this.x-x) < w && this.z <= z+d+0.55 && this.z > z-d
      if (inside && !this.detour) return [x, z+d+1.25, 'Leave the cottage']
      if (this.detour) {
        if (inside || (Math.abs(this.x-x) <= 0.26 && Math.abs(this.z-z-d) < 1.6))
          return [x, z, 'Read the family note']
        return [x, z+d+1.25, 'Find the family cottage']
      }
    }
    const inHouse = Math.abs(this.x - houseX) < halfWidth && this.z <= doorZ + 0.55 && this.z > houseZ - halfDepth
    if (this.step === 8 && !inHouse && (Math.abs(this.x - houseX) > 0.26 || this.z > doorZ + 1.6)) return entrance
    if (this.step === 9 && inHouse) return exit
    return this.route[Math.min(this.step, this.route.length - 1)]
  }
  retry(){
    const run=new Run(this.flank)
    if(this.status==='Time expired' && this.checkpoint){
      run.checkpoint=run.step=this.checkpoint
      run.route = this.route
      if (run.checkpoint === 10) run.message = this.message
      run.x=+run.route[run.step-1][0]
      run.z=+run.route[run.step-1][1]+1.2
      run.time = checkpointTime(run.step)
      run.wounded=this.wounded.map(p=>({...p}))
    }
    return run
  }
  get prompt() {
    if (this.status !== 'Running') return ''
    // Papers are read at their table: 2.3 m covers the middle of the room, not its far side.
    if (this.step === 7) {
      const [x,z] = this.note.paper
      if (Math.hypot(this.x-x,this.z-z) > 2.3) return ''
      return this.message ? 'REREAD NOTE' : 'READ FAMILY NOTE'
    }
    if (!actions[this.step]) return ''
    const [x,z] = this.step === 8 ? ledger : this.route[this.step]
    if (Math.hypot(this.x-x,this.z-z) > (this.step === 9 ? 3 : this.step === 8 ? 2.3 : 1.35)) return ''
    return actions[this.step]
  }
  get patient() {
    if (this.status !== 'Running') return
    return this.wounded.find((p) => !p.saved && Math.hypot(p.x - this.x, p.z - this.z) <= 2.5)
  }
  get rescued() {
    return this.wounded.filter((p) => p.saved).length
  }
  /** A blast at (x, z). Force is 0 to 1 after falloff and cover; hearing it alone sets the shock. */
  blast(x, z, force) {
    const dx = this.x - x, dz = this.z - z, d = Math.hypot(dx, dz) || 1e-3
    const felt = 1 - d / 28
    if (felt > this.shock) {
      this.shock = felt
      this.shockFrom = [x, z]
    }
    if (force <= 0) return
    // Shove away from the blast, capped below Enemy Territory's 12 m/s explosive clamp.
    const speed = Math.min(8, 14 * force)
    this.vx += (dx / d) * speed
    this.vz += (dz / d) * speed
    // Twice the knockback in ms, clamped to 50 to 200 ms (Enemy Territory).
    this.knock = Math.min(0.2, Math.max(0.05, 0.4 * force))
    this.energy = Math.max(0, this.energy - 0.5 * force)
    if (force >= this.kick.power * Math.max(0, 1 - this.kick.age / 0.8) && this.kick.age >= 0.15)
      this.kick = { x: -dx / d, z: -dz / d, power: force, age: 0 }
  }
  advance(dt, dx, dz, sprint = false, aidHeld = false) {
    if (this.status !== 'Running') return
    this.knock = Math.max(0, this.knock - dt)
    this.recover = Math.max(0, this.recover - dt)
    this.kick.age += dt
    if (this.refillTime && (this.refillTime = Math.max(0,this.refillTime-dt)) === 0) {
      const count = Math.min(8-this.loaded,this.reserve)
      this.reserve -= count
      this.loaded += count
    }
    this.shock = Math.max(0, this.shock - dt)
    this.time -= dt
    if (this.time <= 1e-9) {
      this.time = 0
      this.aid = 0
      this.status = 'Time expired'
      return
    }
    // Water depth from the terrain when the scene supplies it; the old surf line otherwise.
    this.depth = this.ground ? Math.max(0, -this.ground(this.x, this.z)) : this.z > 2 ? 0.25 : 0
    // Too deep to lie down: the runner stays crouched with his head above the surf.
    if (this.stance === 'prone' && this.depth > 0.3) this.stance = 'crouch'
    const fast = this.stance === "stand" && sprint && this.energy > 0 && !this.recover && !!(dx || dz)
    this.energy = Math.max(0, Math.min(1, this.energy + dt * (fast ? -0.18 : 0.09)))
    // Wading scales speed from 1 down to 0.5 at 1.2 m deep (Enemy Territory's water level rule).
    const wade = this.ground ? 1 - 0.5 * Math.min(1, this.depth / 1.2) : this.z > 6 ? 0.68 : 1
    // Uphill grades past 0.25 cost speed, down to 45 %.
    let climb = 1
    if (this.ground && (dx || dz)) {
      const n = Math.hypot(dx, dz), ux = dx / n, uz = dz / n
      const grade = (this.ground(this.x + ux * 0.5, this.z + uz * 0.5) - this.ground(this.x - ux * 0.5, this.z - uz * 0.5))
      climb = Math.max(0.45, Math.min(1, 1 - 0.9 * (grade - 0.25)))
    }
    // Giving aid or using an object while held keeps the runner to a shuffle.
    const busy = aidHeld && (this.patient || this.prompt) ? 0.35 : 1
    // Cap the whole velocity change so a diagonal gets the same 100 ms start as a straight run.
    const speed = (fast ? 7 : this.stance === 'prone' ? 1.05 : this.stance === 'crouch' ? 2.1 : 3.8) * wade * climb * busy * drag(this.x, this.z)
    const scale = speed / Math.max(1, Math.hypot(dx, dz))
    const ax = dx * scale - this.vx, az = dz * scale - this.vz
    // During a blast lockout only air control applies: a tenth of the ground acceleration.
    const change = Math.min(1, (this.knock ? 1 : 10) * dt * speed / Math.max(1e-9, Math.hypot(ax, az)))
    this.vx += ax * change
    this.vz += az * change
    const startX = this.x, startZ = this.z
    const nextX = this.x + this.vx * dt, nextZ = this.z + this.vz * dt
    // The back road and the eastern crossroads extend past the landing frontage.
    const edge = 185 + Math.min(35, Math.max(0, -nextZ - 106))
    this.x = Math.max(-edge, Math.min(edge, nextX))
    this.z = Math.max(-301, Math.min(28, nextZ))
    this.battle.advance(dt, this)
    // Two passes, so a boulder's push cannot leave the runner inside a hull or a wall.
    for (let pass = 0; pass < 2; pass++) {
      avoid(this, this.battle.tanks)
      avoidRocks(this)
      avoidTrunks(this)
    }
    // The separation vector points out of cover. Keep only motion along or away from it.
    const nx = this.x - nextX, nz = this.z - nextZ
    const inward = this.vx * nx + this.vz * nz
    if (inward < 0) {
      const projection = inward / (nx * nx + nz * nz)
      this.vx -= projection * nx
      this.vz -= projection * nz
    }
    // Camera and footfalls use accepted travel so pushing into cover stays quiet.
    const distance = Math.min(speed * dt, Math.hypot(this.x - startX, this.z - startZ))
    this.gait += distance / (fast ? 1.88 : wade < 0.9 ? 1.25 : 1.52)
    const amplitude = Math.min(1, distance / Math.max(0.001, dt * 3.8)) * (fast ? 0.041 : 0.027)
    this.bob += (amplitude - this.bob) * (1 - Math.exp(-14 * dt))
    const patient = aidHeld && this.patient
    // Letting go drains the bandage over 0.6 s instead of losing it at once. Progress belongs to one patient.
    if (this.patient && this.patient !== this.aidFor) {
      this.aid = 0
      this.aidFor = this.patient
    }
    this.aid = patient ? this.aid + dt / 1.2 : Math.max(0, this.aid - dt / 0.6)
    if (patient && this.aid >= 1 - 1e-9) {
      patient.saved = true
      this.aid = 0
      this.time += 5
      this.energy = 1
    }
    const troops = this.battle.troops
    for (const [i, t] of troops.entries()) {
      if (t.down) continue
      avoid(t, this.battle.tanks)
      for (let j = 0; j < i; j++) if (!troops[j].down) separate(t, troops[j].x, troops[j].z, 0.68)
      // Runner and soldier share the shove: neither bowls the other across the beach.
      const bx = t.x, bz = t.z
      separate(t, this.x, this.z, 1.15)
      const px = (t.x - bx) / 2, pz = (t.z - bz) / 2
      t.x -= px
      t.z -= pz
      this.x -= px
      this.z -= pz
      avoidRocks(t)
      avoidTrunks(t)
      // The stride follows accepted travel, so a soldier held by cover does not run in place.
      if (t.stride) {
        const accepted = Math.hypot(t.x - t.sx, t.z - t.sz)
        t.phase -= (Math.max(0, t.planned - accepted) * 2 * Math.PI) / t.stride
        t.planned = 0
      }
    }
    if (this.needsCourier) return
    const [x, z] = this.route[this.step]
    // The family note reads without the Q detour; its bonus still comes once, with the message.
    const unread = this.step === 7 && !this.message && !!this.prompt
    if (actions[this.step] || this.detour || unread) {
      this.interaction=this.prompt && aidHeld ? this.interaction+dt/1.2 : 0
      if(this.interaction < 1-1e-9)return
      this.interaction=0
      if (this.detour || unread) {
        this.message = this.note.message
        this.detour = false
        this.time += 15
        return
      }
    }else if(Math.hypot(this.x-x,this.z-z)>(this.step===3?1.7:2.5))return
    // Vierville adds about 95 m of travel. Award the detour once, at pickup.
    if (this.step === 5 && this.route === westRoute) this.time += 15
    this.step++
    if (this.step === 4) this.route = route
    if(this.step===4 || this.step===7 || this.step===10){
      this.checkpoint=this.step
      this.energy=1
      this.time = checkpointTime(this.step)
    }
    if(this.step===route.length)this.status='Delivered'
  }
}

export function seatHeight(feet, ground) {
  return Math.min(...feet.map(([x, y, z]) => ground(x, z) - y)) - 0.065
}

/**
 * View offset from a blast, in radians. dirX/dirZ point from the runner toward the blast.
 * Doom 3 damage kick: forward pitches, side rolls and yaws at half strength, quadratic return.
 * Generals shaker: a damped 15 to 12.5 Hz shake, yaw strongest.
 */
export function blastKick(dirX, dirZ, yaw, power, age) {
  const life = 0.3 + 0.5 * Math.min(1, power)
  if (!(age < life)) return { pitch: 0, yaw: 0, roll: 0 }
  const fade = (1 - age / life) ** 2
  const ahead = dirX * Math.sin(yaw) - dirZ * Math.cos(yaw),
    side = dirX * Math.cos(yaw) + dirZ * Math.sin(yaw)
  const amp = Math.min(0.3, 0.14 * power) * fade
  const shake = 0.02 * Math.min(1, power) * fade * Math.sin(2 * Math.PI * (15 - 2.5 * age / life) * age)
  const clamp = (a) => Math.max(-0.3, Math.min(0.3, a))
  return { pitch: clamp(amp * ahead + 0.5 * shake), yaw: clamp(-0.5 * amp * side + shake), roll: clamp(amp * side + 0.33 * shake) }
}

/** Look pitch plus the bluff tilt along the heading's grade, kept short of vertical. */
export function cameraPitch(pitch, climb, grade) {
  return Math.max(-1.48, Math.min(1.48, pitch + 0.45 * climb * Math.max(-1, Math.min(1, grade))))
}

const POSTURE = { stand: 1, crouch: 0.8, prone: 0.55 }
/** View kick for one Garand shot, in radians: up, with a small random side drift. rand is 0 to 1. */
export function recoilKick(stance, focus, moving, rand) {
  const scale = (POSTURE[stance] ?? 1) * (1 - 0.3 * focus) * (moving ? 1.3 : 1)
  return { pitch: 0.035 * scale, yaw: (rand - 0.5) * 0.024 * scale }
}
/** Counter-Strike punch decay: the kick shrinks by 10 degrees plus half its size per second. */
export function settleRecoil(punch, dt) {
  const size = Math.abs(punch), next = Math.max(0, size - (0.1745 + 0.5 * size) * dt)
  return Math.sign(punch) * next
}
/** Bullet cone half-angle in radians from posture, focus and ground speed. */
export function spreadCone(stance, focus, speed, sprinting) {
  const posture = stance === 'prone' ? 0.5 : stance === 'crouch' ? 0.7 : 1
  return (0.0015 + 0.0025 * speed + (sprinting ? 0.02 : 0)) * posture * (1 - 0.6 * focus)
}

/** Posture while the duck key is held: it crouches a standing runner and leaves a prone one down. */
export function stanceFor(posture, duck) {
  return duck && posture !== 'prone' ? 'crouch' : posture
}

/** Sprint only forward (dz < 0 in view space) and not while aiming down the sights. */
export function sprinting(held, dz, focus) {
  return held && dz < 0 && focus < 0.5
}
