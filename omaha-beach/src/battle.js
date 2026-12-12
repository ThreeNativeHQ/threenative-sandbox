import { height, posture, seek } from './infantry.js'
import { bunkers, villages } from './inland-layout.js'
import { drag } from './cover.js'

const beachCount = 33
export const crossingEnd = 11
// One Allied soldier and three German patrols on separate paths through each square.
const villagePatrols = [[0, 4.5], [0, -4.5], [-1.1, -0.65], [1.1, 1.8]]
export const troopCount = beachCount + villages.length * villagePatrols.length
export const isEnemy = (i) => i < beachCount ? i >= 27 : (i - beachCount) % villagePatrols.length !== 0

export const isAutomatic = i => i % 4 === 1

function soldier(_, i) {
  const enemy = isEnemy(i)
  const village = villages[Math.floor((i - beachCount) / villagePatrols.length)]
  const patrol = villagePatrols[(i - beachCount) % villagePatrols.length]
  const x = village ? village[0] + patrol[0] : enemy
    ? [-41, -26, -13, 11, 24, 43][i - 27]
    : i < 4
      ? [-1.06, 1.05, -4.4, 5][i]
      : 85 * Math.sin(i * 43)
  const z = village ? village[1] + patrol[1] : enemy ? -64 - (i % 3) * 2 : i < 4 ? [21.65, 21, 16, 13][i] : 21 - ((i * 47) % 76)
  return {
    x,
    z,
    enemy,
    down: false,
    inland: !!village,
    rushing: !enemy && !village,
    home: x,
    line: village ? z : enemy ? -68 + (i % 5) * 1.25 : -57 + ((i * 7) % 12),
    phase: i * 3.94,
    action: enemy ? 'Walk' : 'Run',
    elapsed: 0,
    offset: (i * 5.73) % 13,
    automatic: isAutomatic(i),
    yaw: enemy ? Math.PI : 0,
    mode: enemy ? 'patrol' : 'advance',
    reactAt: 0,
    until: 0,
    duck: 0,
    downAt: 0,
    /** @type {object | undefined} What the soldier is shooting at: a soldier or the runner. */
    target: undefined,
    sighted: 0,
    low: 0, prone: 0, scanAt: 0, seekAt: 0,
    memory: undefined, cover: undefined,
    shotAt: -100,
    sx: 0,
    sz: 0,
    stride: 0,
    runSpeed: 0,
    planned: 0,
    /** @type {number[] | undefined} Launch velocity of the fall, m/s. */
    hit: undefined,
    wound: '',
    side: i % 2 ? 1 : -1,
  }
}

// Blast radii in metres. Inside kill a soldier falls; inside reach the blast throws, flinches and shoves.
const SHELL = { kill: 2.1, reach: 6 }, WRECK = { kill: 5, reach: 10 }
// Explosive throw clamp, the 3:2 ratio of Enemy Territory's 480/320 u/s cap scaled to a falling body.
const THROW = 7.5, LIFT = 5
// The central post (i 0) is the Allied radio objective. Only German casemates fire.
const casemates = bunkers.filter((b) => b.i !== 0)
// Turret traverse in rad/s, and the muzzle's reach ahead of the hull centre in metres.
const TRAVERSE = 0.42, MUZZLE = 3.3
// Small arms: aimed rifle cadence and machine-gun cyclic in seconds, rifle range in metres.
const RIFLE = 1.1, RANGE = 80
export const BURST = 0.11
/** Reaction before a new target can be shot: 0.5 s, down to half at point blank (Return to Castle Wolfenstein's 384 units). */
export const reaction = (d) => 0.5 * (d < 9.75 ? 0.5 + (0.5 * d) / 9.75 : 1)
/**
 * Chance that one aimed round hits a soldier at d metres. A machine-gun round is a quarter of it.
 * Ducking halves it, a fire trench leaves a fifth. ponytail: one exponential, tune per weapon if it reads wrong.
 */
export const hitChance = (d, burst, ducked, trench) => 0.25 * Math.exp(-d / 15) * (burst ? 0.25 : 1) * (ducked ? 0.5 : 1) * (trench ? 0.2 : 1)

export class Battle {
  #world
  time = 0
  troops = Array.from({ length: troopCount }, soldier)
  /** @type {{kind:string,x:number,y?:number,z:number,time:number}[]} */
  events = []
  /** Blast events not yet heard by the renderer. A new run starts with its own list. */
  fresh = []
  /** Shells in flight, from muzzle to impact. */
  shells = []
  volleys = 0
  next = 1.8
  /** @type {{site: typeof bunkers[number], start: number, count: number} | undefined} */
  postBurst = undefined
  /** Landing frontage centre: the barrage follows the runner's sector. */
  center = 0
  barrage = true
  player = undefined
  seed = 1944
  rand() {
    return (this.seed = (this.seed * 16807) % 2147483647) / 2147483647
  }
  constructor(wrecks, world) {
    this.#world = world
    this.tanks = wrecks.map(([x, z], i) => ({
      x,
      z,
      enemy: i === 2,
      yaw: i === 0 ? Math.PI / 2 : i === 1 ? Math.PI : i === 2 ? -Math.PI / 2 : x,
      hp: i < 3 ? 3 : 0,
      /** World yaw of the turret and gun, on the hull's yaw convention. */
      turret: 0,
      destroyedAt: -100,
      next: 3 + i * 2.5,
      firedAt: -100,
      /** Ground speed this step, m/s. A moving hull shoves the runner. */
      speed: 0,
    }))
    for (const t of this.tanks) t.turret = t.yaw
  }

  /** True when a vehicle hull other than `except` lies on the line from the blast to the point. */
  shielded(x, z, px, pz, except) {
    for (const tank of this.tanks) {
      if (tank === except) continue
      const s = Math.sin(tank.yaw), c = Math.cos(tank.yaw)
      // Slab test in hull axes: 6.6 m long, 2.7 m wide.
      const a0 = (x - tank.x) * s + (z - tank.z) * c, b0 = (x - tank.x) * c - (z - tank.z) * s
      const a1 = (px - tank.x) * s + (pz - tank.z) * c, b1 = (px - tank.x) * c - (pz - tank.z) * s
      let enter = 0, leave = 1
      for (const [p, q, half] of [[a0, a1, 3.3], [b0, b1, 1.35]]) {
        const d = q - p
        if (Math.abs(d) < 1e-9) {
          if (Math.abs(p) > half) { leave = -1; break }
          continue
        }
        const u = (-half - p) / d, v = (half - p) / d
        enter = Math.max(enter, Math.min(u, v))
        leave = Math.min(leave, Math.max(u, v))
      }
      if (enter <= leave) return true
    }
    return false
  }

  fell(t, hit, wound = '') {
    t.target = t.memory = t.cover = undefined
    t.down = true
    t.mode = 'fallen'
    t.downAt = this.time
    t.hit = hit
    t.wound = wound
  }

  suppress(t) {
    if (t.down || (t.until && this.time < t.until + .5)) return
    t.reactAt = this.time + .1 + .008*t.offset
    t.duck = t.reactAt + .95
    t.until = t.duck + .75
  }

  strike(x, z, target, kind) {
    const time = this.time
    if (target && target.hp <= 0) target = undefined
    if (target) {
      x = target.x
      z = target.z
      if (--target.hp === 0) target.destroyedAt = time
    }
    kind ??= target?.hp === 0 ? 'explosion' : target ? 'vehicle' : 'impact'
    const event = { kind, x, z, time }
    this.events.push(event)
    this.fresh.push(event)
    const { kill, reach } = kind === 'explosion' ? WRECK : SHELL
    for (const t of this.troops) {
      if (t.down) continue
      const dx = t.x - x, dz = t.z - z, d = Math.hypot(dx, dz)
      if (d >= 12) continue
      const hidden = this.shielded(x, z, t.x, t.z, target)
      // Linear falloff. Cover passes a tenth, and only inside a fifth of the reach (Enemy Territory).
      const force = d < reach ? (1 - d / reach) * (hidden ? (d < 0.2 * reach ? 0.1 : 0) : 1) : 0
      if (d < kill && !hidden) {
        // Push away from the shell with 0.61 m of lift before normalising (Quake III's 24 units).
        const speed = 14 * (1 - d / reach), n = Math.hypot(d, 0.61)
        const horizontal = Math.min(THROW, (speed * d) / n)
        const severity = d / kill
        const wound = severity < .15 ? 'burst' : severity < .4 ? 'waist' : severity < .74 ? 'leg' : ''
        this.fell(t, [d ? (dx / d) * horizontal : 0, Math.min(LIFT, (speed * 0.61) / n), d ? (dz / d) * horizontal : 0], wound)
        continue
      }
      if (force > 0) {
        // Concussion: the soldier drops at once, then runs.
        t.reactAt = time
        t.duck = time + 0.45 + 0.8 * force
        t.until = t.duck + 1.22 + 0.03 * t.offset
      } else {
        if (time >= t.until) t.reactAt = time + 0.06 + 0.021 * t.offset
        t.until = Math.max(t.until, time + 1.22 + 0.03 * t.offset)
      }
      t.side = t.x < x ? -1 : 1
    }
    const p = this.player
    if (p?.blast) {
      const d = Math.hypot(p.x - x, p.z - z)
      const hidden = d < reach && this.shielded(x, z, p.x, p.z, target)
      p.blast(x, z, d < reach ? (1 - d / reach) * (hidden ? (d < 0.2 * reach ? 0.1 : 0) : 1) : 0)
    }
  }

  clear(t, o, eye = height(t)-.13, target = height(o)-.16) {
    return !this.shielded(t.x,t.z,o.x,o.z) &&
      (!this.#world || this.#world.clear(t,o,eye,target,this.player?.ground))
  }

  /** Nearest live opponent in range and in the clear; Germans count the runner. Resets the reaction clock on a new one. */
  acquire(t) {
    let best, range = RANGE
    const consider = (o) => {
      const d = Math.hypot(o.x - t.x, o.z - t.z)
      const forward = (t.x-o.x)*Math.sin(t.yaw) + (t.z-o.z)*Math.cos(t.yaw)
      if (d < range && forward >= .34*d && this.clear(t,o)) (best = o), (range = d)
    }
    for (const o of this.troops) if (!o.down && o.enemy !== t.enemy && o.inland === t.inland) consider(o)
    if (t.enemy && this.player) consider(this.player)
    if (best) {
      t.memory ??= {}
      Object.assign(t.memory, { x: best.x, z: best.z, until: this.time + 1.35 })
    }
    if (best !== t.target) {
      t.target = best
      t.sighted = this.time
    }
    return best && this.time - t.sighted >= reaction(range) ? best : undefined
  }

  /** One round from t at the mark: a report and flash for the renderer, then a hit or a strike in the dirt beside it. */
  shoot(t, mark, burst) {
    const time = this.time
    if (!mark || mark !== t.target || mark.down || t.low) return
    if (!this.clear(t, mark, 1.4)) {
      t.target = undefined
      t.sighted = time
      return
    }
    if (time - t.shotAt < (burst ? BURST : RIFLE)) return
    const d = Math.hypot(mark.x - t.x, mark.z - t.z)
    if (d >= RANGE || time-t.sighted < reaction(d) || Math.cos(Math.atan2(t.x-mark.x,t.z-mark.z)-t.yaw) <= .998) return
    t.shotAt = time
    const yaw = Math.atan2(mark.x - t.x, mark.z - t.z)
    const report = { kind: 'rifle', incoming: burst && t.enemy && !t.inland, x: t.x + 0.6 * Math.sin(yaw), z: t.z + 0.6 * Math.cos(yaw), yaw, tracer: burst && this.volleys % 3 === 0, tx: mark.x, tz: mark.z, time }
    if (report.incoming) report.actor = this.troops.indexOf(t)
    this.events.push(report)
    this.fresh.push(report)
    const runner = mark === this.player
    const ducked = runner ? mark.stance !== 'stand' : mark.mode === 'dive' || mark.action === 'Crouch'
    const trench = !runner && mark.enemy && !mark.inland && mark.z < -62
    // ponytail: village patrols trade suppressing fire only, so the villages are still manned when the runner arrives.
    const settled = Math.min(1, .45 + (time-t.sighted)*.5)
    const chance = t.inland && !runner ? 0 : settled * hitChance(d, burst, ducked, trench) * (runner && mark.stance === 'prone' ? 0.7 : 1)
    if (this.rand() < chance) {
      if (runner) mark.blast?.(t.x, t.z, 0.12)
      else this.fell(mark, [Math.sin(yaw) * 1.2, 0.3, Math.cos(yaw) * 1.2])
      return
    }
    if (!runner && !mark.inland && burst) this.suppress(mark)
    // A miss kicks up the ground past or beside the mark.
    const a = yaw + (this.rand() - 0.5) * 0.5, past = 0.6 + 2.5 * this.rand()
    const miss = { kind: 'dust', surface: undefined, x: mark.x + Math.sin(a) * past, z: mark.z + Math.cos(a) * past, time }
    this.events.push(miss)
    if (report.incoming) report.miss = miss
  }

  /** A stick grenade or a Mk 2 thrown at the soldier's mark: about 12 m/s, a 4 s fuse from the pin (Enemy Territory). */
  lob(t) {
    const mark = t.target
    if (!mark || mark.down || mark === this.player && (!t.enemy || this.time-t.sighted < .5) || !this.clear(t,mark,1.4)) return
    const d = Math.hypot(mark.x - t.x, mark.z - t.z)
    if (d < 8 || d > 28 || t.inland) return
    const a = this.rand() * 6.28, miss = 1.5 * this.rand()
    // Released 0.6 s into the throw clip; it lands, rolls and bursts when the fuse ends.
    this.shells.push({ fromX: t.x, fromZ: t.z, x: mark.x + Math.sin(a) * miss, z: mark.z + Math.cos(a) * miss, kind: 'grenade',
      fired: this.time + 0.6, flight: d / 12, land: this.time + 0.6 + 3.4 })
  }

  /** Queue a shell. It strikes when its flight ends. */
  fire(fromX, fromZ, x, z, flight, aim, target, tank = -1) {
    this.shells.push({ fromX, fromZ, x, z, aim, target, tank, fired: this.time, land: this.time + flight })
  }

  advance(dt, player) {
    if (dt <= 0) return
    const time = (this.time += dt)
    this.player = player
    while (this.events.length && this.events[0].time < time - 3) this.events.shift()
    for (let i = 0; i < this.shells.length; i++) {
      const s = this.shells[i]
      if (s.land > time + 1e-9) continue
      this.shells.splice(i--, 1)
      this.strike(s.x, s.z, s.target, s.kind)
    }
    const allies = this.troops.filter((t, i) => i < 27 && !t.down)
    if (time >= this.next) {
      const n = this.volleys++
      // The three casemates closest to the runner's frontage take turns.
      const near = casemates.slice().sort((a, b) => Math.abs(a.x - player.x) - Math.abs(b.x - player.x))
      const site = near[n % 3]
      const { x, z, angle } = site
      this.postBurst = { site, start: time + .55, count: 0 }
      const mx = x + 4 * Math.sin(angle), mz = z + 4 * Math.cos(angle)
      const report = { kind: 'bunker', x: mx, z: mz, time }
      this.events.push(report)
      this.fresh.push(report)
      const target = n % 2 === 1 && this.tanks.find((t) => t.hp && !t.enemy)
      const close = allies.filter((t) => Math.abs(t.x - player.x) < 60)
      const pool = close.length ? close : allies
      const runner = pool.length ? pool[(n * 7) % pool.length] : undefined
      const ax = target ? target.x : runner ? runner.x + 2 : player.x + 12 * Math.sin(n),
        az = target ? target.z : runner ? runner.z : 8
      // About 1.9 s across the 115 m from the bluff, so the flash leads the impact.
      this.fire(mx, mz, ax, az, Math.min(2.5, 0.6 + Math.hypot(ax - mx, az - mz) / 90), runner, target || undefined)
      this.next = time + 3.1 + 1.8 * Math.abs(Math.sin(n * 48))
    }
    // Suppression uses the existing miss path. Keep damage, shells and the combat RNG unchanged.
    const burst = this.postBurst
    if (burst && burst.count < 9 && time >= burst.start + burst.count * BURST) {
      const { i, x, z, angle } = burst.site
      const k = burst.count++, s = Math.sin(angle), c = Math.cos(angle)
      const mx = x + 1.02*c + 1.92*s, mz = z - 1.02*s + 1.92*c
      const depth = 75 + 9*Math.sin(k*13+i), side = 2*Math.cos(k*7+i)
      const tx = mx + depth*s + side*c, tz = mz + depth*c - side*s
      const miss = { kind: 'dust', x: tx, z: tz, time }
      const report = { kind: 'rifle', post: i, incoming: true, x: mx, z: mz, yaw: angle,
        tx, tz, tracer: k % 3 === 0, time, miss }
      this.events.push(report,miss)
      this.fresh.push(report)
    }
    if (this.barrage) {
      // Off-map batteries keep four shells falling across the frontage on a 6.7 s cycle.
      for (let i = 0; i < 4; i++) {
        const phase = time + i * 1.63, cycle = Math.floor(phase / 6.7)
        if (cycle === 0 || phase - cycle * 6.7 >= dt) continue
        const x = this.center + 42 * Math.sin(7 * cycle + i * 62 + 1.5),
          z = i < 2 ? 12 + 8 * Math.sin(cycle * 57 + i * 9) : -8 - 49 * Math.abs(Math.cos(i * 49 + cycle))
        this.fire(x, -420, x, z, 1.4)
      }
    }
    for (const t of this.tanks) {
      t.speed = 0
      if (!t.hp) continue
      const [px, pz] = [t.x, t.z]
      if (t === this.tanks[0]) t.x = Math.min(crossingEnd, t.x + 1.02 * dt)
      else if (t.enemy) t.x = Math.min(-8, t.x + 0.8 * dt)
      else t.z = Math.max(t.x < 0 ? -21 : -46, t.z - 0.8 * dt)
      t.speed = Math.hypot(t.x - px, t.z - pz) / dt
      const target = this.tanks.find((other) => other.enemy !== t.enemy && other.hp)
      const rivals = t.enemy ? allies : this.troops.slice(27, 33).filter((r) => !r.down)
      const rival = rivals[this.volleys % Math.max(1, rivals.length)]
      const ax = target ? target.x : rival ? rival.x : t.x, az = target ? target.z : rival ? rival.z : t.z - 30
      // Hand traverse at about 24 degrees per second. The gun fires only on the line.
      const error = Math.atan2(Math.sin(Math.atan2(ax - t.x, az - t.z) - t.turret), Math.cos(Math.atan2(ax - t.x, az - t.z) - t.turret))
      t.turret += Math.max(-TRAVERSE * dt, Math.min(TRAVERSE * dt, error))
      if (time < t.next || Math.abs(error) > 0.03) continue
      const mx = t.x + MUZZLE * Math.sin(t.turret), mz = t.z + MUZZLE * Math.cos(t.turret)
      const report = { kind: 'tank', x: mx, z: mz, yaw: t.turret, index: this.tanks.indexOf(t), time }
      this.events.push(report)
      this.fresh.push(report)
      t.firedAt = time
      this.fire(mx, mz, ax, az, 0.15 + Math.hypot(ax - mx, az - mz) / 400, rival, target, report.index)
      t.next = time + 9 + t.hp
    }

    for (const t of this.troops) {
      if (t.down) continue
      let dx, dz
      if (t.inland && (time < t.reactAt || time >= t.until)) {
        t.mode = 'patrol'
        if (Math.abs(t.x - t.home) > 4.5) t.side = Math.sign(t.home - t.x)
        dx = t.side
        // Swing around a player standing in the middle of the square.
        const blocked = Math.abs(player.x - t.x) < 2.4 && Math.abs(player.z - t.line) < 1.3
        dz = t.line - t.z + (blocked ? (player.z < t.line ? 1.6 : -1.6) : 0)
      } else if (time >= t.reactAt && time < t.duck) {
        t.mode = 'dive'
        dx = 0
        dz = 0
      } else if (time >= t.reactAt && time < t.until) {
        t.mode = 'evade'
        dx = t.side
        dz = t.rushing && t.z > t.line ? -.85 : t.enemy ? -.5 : .5
      } else if (t.enemy || t.z <= t.line) {
        t.mode = t.enemy ? 'patrol' : 'regroup'
        const center = t.home
        if (Math.abs(t.x - center) > 6) t.side = Math.sign(center - t.x)
        dx = t.side
        dz = t.enemy ? Math.max(-1, Math.min(1, (t.line - t.z) * 0.3)) : 0
      } else {
        t.mode = 'advance'
        dx = Math.max(-1, Math.min(1, (t.home - t.x) * 0.22 + 0.2 * Math.sin(time + t.home)))
        dz = -1
      }
      // Stagger short bounds on the landing. Keep moving through the surf.
      const cycle = (time + t.offset) % (t.rushing ? 7.2 + .1*t.offset : 13)
      let action = t.mode === 'advance' || cycle < 1.4 ? 'Run' : 'Walk'
      if (t.mode === 'dive') action = 'Crouch'
      else if (t.mode === 'evade') action = 'Run'
      else if (t.rushing) {
        if (t.z > -4 || cycle < (t.mode === 'advance' ? 3.4 : 1.15)) action = 'Run'
        else if (cycle < 4.65 || cycle >= 6.95) action = 'Crouch'
        else if (cycle < 5.45) action = 'Aim'
        else action = t.automatic ? 'Burst' : 'Rifle'
      } else if (t.z < 8 && cycle >= 5) {
        if (cycle < 6.5) action = 'Crouch'
        else if (cycle < 7.9) action = 'Aim'
        else if (cycle < 9.5) action = t.automatic ? 'Burst' : 'Rifle'
        else if (t.mode !== 'advance') {
          if (cycle < 11) action = 'Idle'
          else if (cycle < 12.34 && Math.floor((time + t.offset) / 13) % 3 === 0) action = 'Throw'
        }
      }
      if (t.memory && time >= t.memory.until) t.memory = undefined
      const aiming = action === 'Aim' || action === 'Rifle' || action === 'Burst'
      const seeking = !t.inland && t.mode !== 'dive' && t.mode !== 'evade' &&
        (t.rushing ? t.z <= -4 && cycle < 4.65 : cycle >= 3 && cycle < 6.5)
      if (aiming || seeking || action === 'Throw' || action === 'Idle') {
        if (time >= t.scanAt || t.target) {
          this.acquire(t)
          t.scanAt = time + .12
        }
      } else t.target = undefined
      if (!seeking) t.cover = undefined
      else if (this.#world && t.target && time >= t.seekAt) {
        t.seekAt = time + .75
        if (!t.cover || this.clear(t.cover,t.target,1.15)) {
          const next = seek(this,t,t.target,this.#world.sites)
          if (next || !t.cover || Math.hypot(t.x-t.cover.x, t.z-t.cover.z) < .18) t.cover = next
        }
      }
      if (t.cover) {
        dx = t.cover.x-t.x
        dz = t.cover.z-t.z
        // Leave a margin for shoulder separation while settled at cover.
        const distance = Math.hypot(dx,dz)
        t.cover.settled = distance <= (t.cover.settled ? .4 : .18)
        action = t.cover.settled ? 'Crouch' : 'Run'
      }
      // Stay down between bounds if there is nothing to engage.
      if (t.rushing && aiming && !t.target && !t.memory) action = t.mode === 'advance' ? 'Run' : 'Crouch'
      const flatten = t.mode === 'dive' || (action === 'Crouch' && t.cover?.prone)
      if (t.prone > 0 && !flatten) action = 'Crouch'
      posture(t,dt,action,flatten)
      const moving = action === 'Walk' || action === 'Run'
      const mark = t.target
      const point = mark ?? t.memory
      const heading = moving ? Math.atan2(-dx, -dz) : point ? Math.atan2(t.x - point.x,t.z - point.z) : (t.enemy ? Math.PI : 0) + .22*Math.sin(t.offset)
      const ready = !t.low && mark && time-t.sighted >= reaction(Math.hypot(mark.x-t.x,mark.z-t.z)) && Math.cos(heading-t.yaw) > .998
      if (aiming && !ready && !moving && action !== 'Crouch') action = 'Aim'
      if (ready && action !== t.action && action === 'Throw') this.lob(t)
      t.elapsed = action === t.action ? t.elapsed + dt : 0
      t.action = action
      if (ready && (action === 'Rifle' || action === 'Burst')) this.shoot(t, mark, action === 'Burst')
      const delta = heading - t.yaw
      const turn = Math.atan2(Math.sin(delta), Math.cos(delta))
      t.yaw += Math.max(-7 * dt, Math.min(7 * dt, turn))
      if (!moving) {
        t.runSpeed = 0
        continue
      }
      let pace = t.mode === 'evade' ? 3.6 : action === 'Run' ? 2.45 : 1.25
      if (t.rushing) {
        // Wading slows the run. Build speed gradually across the wet sand.
        const shore = Math.max(0, Math.min(1, (7 - t.z) / 8))
        const cruise = 2.38 + .77 * shore + .026 * t.offset
        const braking = t.cover ? Math.sqrt(12 * Math.max(0, Math.hypot(dx,dz) - .15)) : cruise
        t.runSpeed = Math.min(cruise, braking, t.runSpeed + 6 * dt)
        pace = t.runSpeed
      }
      const speed = pace * drag(t.x, t.z)
      const distance = dt * speed * Math.max(0.3, Math.cos(turn))
      t.sx = t.x
      t.sz = t.z
      t.x -= Math.sin(t.yaw) * distance
      t.z -= Math.cos(t.yaw) * distance
      // Two steps per cycle, matched to the planted boots' travel in each clip.
      t.stride = action === 'Walk' ? 1.1 : t.rushing ? 2.22 : 1.9
      t.planned = distance
      t.phase += distance * 2 * Math.PI / t.stride
    }
  }
}
