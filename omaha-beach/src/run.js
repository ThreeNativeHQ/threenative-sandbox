import { Box3, Vector3 } from 'three'
import { avoidRocks } from './rocks.js'
import { exitDistance, aidPost, supplyTurn, bunkers, ledgerRoom, familyNotes, solids as buildings } from './inland-layout.js'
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
for (const [x, z, angle] of craft)
  for (let offset = -4; offset <= 4; offset += 2) {
    solids.push([x + offset * Math.sin(angle), z + offset * Math.cos(angle), 2.2])
  }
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
function avoid(unit, tanks) {
  // The imported concrete shell reaches 6.54 m. The central post has its own rectangular walls.
  if (unit.z < -86 && unit.z > -110)
    for (const b of bunkers) if (b.i !== 0) separate(unit, b.x, b.z, 6.86)
  if (unit.z < -90) for(const [x,z,w,h] of buildings){
    const dx=unit.x-x, dz=unit.z-z
    const px=w+.31-Math.abs(dx), pz=h+.31-Math.abs(dz)
    if(px<=0||pz<=0)continue
    if(px<pz)unit.x+=px*(Math.sign(dx)||1)
    else unit.z+=pz*(Math.sign(dz)||1)
  }
  const row = beachRows[Math.floor((unit.z + 70) / 10)]
  if (row) for (const s of row) separate(unit, s[0], s[1], s[2])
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
  }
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
  battle = new Battle(wrecks)
  x = 0
  z = 24
  loaded = 8
  reserve = 80
  refillTime = 0
  refill() {
    if (!this.refillTime && this.reserve && this.loaded < 8) this.refillTime = 1.25
  }
  spendRound() {
    if (!this.loaded || this.refillTime) return false
    if (!--this.loaded) this.refill()
    return true
  }
  stance = 'stand'
  shoot(ray, ground) {
    const box = new Box3(), p = new Vector3()
    let distance = 150, hit
    function check(x,z,w,d,h,unit = undefined) {
      if (Math.abs(x-ray.origin.x)>distance+w || Math.abs(z-ray.origin.z)>distance+d) return
      const y = ground(x,z)
      box.min.set(x-w,y,z-d)
      box.max.set(x+w,y+h,z+d)
      if (!ray.intersectBox(box,p)) return
      const depth = ray.origin.distanceTo(p)
      if (depth < distance) {
        distance = depth
        hit = unit
      }
    }
    for (const t of this.battle.troops)
      if (!t.down) check(t.x,t.z,.36,.36,t.action==='Crouch'?1.15:1.78,t)
    for (const t of this.battle.tanks) check(t.x,t.z,2,2,2.45)
    for (const [x,z,w,d] of buildings) check(x,z,w,d,5)
    for (const b of bunkers) if (b.i) check(b.x,b.z,5,5,3.5)
    for (const [x,z] of blocks) check(x,z,.55,.55,1.25)
    for (let depth=.25;depth<distance;depth+=.25) {
      ray.at(depth,p)
      if (p.y <= Math.max(0,ground(p.x,p.z))) {
        distance = depth
        hit = undefined
        break
      }
    }
    if (distance===150) return
    if (hit?.enemy) this.battle.fell(hit, [ray.direction.x * 2.4, 0.5, ray.direction.z * 2.4])
    ray.at(distance,p)
    this.battle.events.push({kind:'dust',x:p.x,y:p.y,z:p.z,time:this.battle.time})
  }
  gait = 0
  bob = 0
  vx = 0
  vz = 0
  step = 0
  status = 'Running'
  energy = 1
  shock = 0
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
    for (const ally of this.battle.troops.slice(0, 4)) {
      ally.x += this.x
      ally.home = ally.x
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
    if (this.step === 7 && (this.detour || this.message)) {
      const [x,z] = this.note.home
      if (Math.hypot(this.x-x,this.z-z) > 1.35) return ''
      return this.message ? 'REREAD NOTE' : 'READ FAMILY NOTE'
    }
    if (!actions[this.step]) return ''
    const [x,z] = this.route[this.step]
    if (Math.hypot(this.x-x,this.z-z) > (this.step === 9 ? 3 : 1.35)) return ''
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
    const fast = this.stance === "stand" && sprint && this.energy > 0 && !!(dx || dz)
    this.energy = Math.max(0, Math.min(1, this.energy + dt * (fast ? -0.18 : sprint && this.stance === "stand" ? 0 : 0.09)))
    // Cap the whole velocity change so a diagonal gets the same 100 ms start as a straight run.
    const speed = (fast ? 7 : this.stance === 'prone' ? 1.05 : this.stance === 'crouch' ? 2.1 : 3.8) * (this.z > 6 ? 0.68 : 1)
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
    avoid(this, this.battle.tanks)
    avoidRocks(this)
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
    this.gait += distance / (fast ? 1.88 : this.z > 6 ? 1.25 : 1.52)
    const amplitude = Math.min(1, distance / Math.max(0.001, dt * 3.8)) * (fast ? 0.041 : 0.027)
    this.bob += (amplitude - this.bob) * (1 - Math.exp(-14 * dt))
    const patient = aidHeld && this.patient
    this.aid = patient ? this.aid + dt / 1.2 : 0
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
      for (let j = 0; j < i; j++) separate(t, troops[j].x, troops[j].z, 0.68)
      separate(t, this.x, this.z, 1.15)
      avoidRocks(t)
    }
    if (this.needsCourier) return
    const [x, z] = this.route[this.step]
    if (actions[this.step] || this.detour) {
      this.interaction=this.prompt && aidHeld ? this.interaction+dt/1.2 : 0
      if(this.interaction < 1-1e-9)return
      this.interaction=0
      if (this.detour) {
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
