import { bunkers, villages } from './inland-layout.js'

const beachCount = 33
export const crossingEnd = 11
export const troopCount = beachCount + villages.length * 2
export const isEnemy = (i) => i < beachCount ? i >= 27 : (i - beachCount) % 2 === 1

function soldier(_, i) {
  const enemy = isEnemy(i)
  const village = villages[Math.floor((i - beachCount) / 2)]
  const x = village ? village[0] : enemy
    ? [-41, -26, -13, 11, 24, 43][i - 27]
    : i < 4
      ? [-1.06, 1.7, -4.4, 5][i]
      : 85 * Math.sin(i * 43)
  const z = village ? village[1] + (enemy ? -4.5 : 4.5) : enemy ? -64 - (i % 3) * 2 : i < 4 ? [21.65, 21, 16, 13][i] : 21 - ((i * 47) % 76)
  return {
    x,
    z,
    enemy,
    down: false,
    inland: !!village,
    home: x,
    line: village ? z : enemy ? -68 + (i % 5) * 1.25 : -57 + ((i * 7) % 12),
    phase: i * 3.94,
    action: enemy ? 'Walk' : 'Run',
    elapsed: 0,
    offset: (i * 5.73) % 13,
    automatic: i % 4 === 1,
    yaw: enemy ? Math.PI : 0,
    mode: enemy ? 'patrol' : 'advance',
    reactAt: 0,
    until: 0,
    side: i % 2 ? 1 : -1,
  }
}

export class Battle {
  time = 0
  troops = Array.from({ length: troopCount }, soldier)
  /** @type {{kind:string,x:number,y?:number,z:number,time:number}[]} */
  events = []
  volleys = 0
  next = 1.8
  constructor(wrecks) {
    this.tanks = wrecks.map(([x, z], i) => ({
      x,
      z,
      enemy: i === 2,
      yaw: i === 0 ? Math.PI / 2 : i === 1 ? Math.PI : i === 2 ? -Math.PI / 2 : x,
      hp: i < 3 ? 3 : 0,
      destroyedAt: -100,
      next: 3 + i * 2.5,
    }))
  }

  strike(x, z, target) {
    const time = this.time
    if (target) {
      x = target.x
      z = target.z
      if (--target.hp === 0) target.destroyedAt = time
    }
    this.events.push({ kind: target?.hp === 0 ? 'explosion' : target ? 'vehicle' : 'impact', x, z, time })
    for (const t of this.troops) {
      if (t.down) continue
      const distanceSq = (t.x - x) ** 2 + (t.z - z) ** 2
      if (distanceSq < (target?.hp === 0 ? 25 : 4.4) && t.z < 1) {
        t.down = true
        t.mode = 'fallen'
      } else if (distanceSq < 144) {
        if (time >= t.until) t.reactAt = time + .06 + .021 * t.offset
        t.until = time + 1.22 + .03 * t.offset
        t.side = t.x < x ? -1 : 1
      }
    }
  }

  advance(dt, player) {
    const time = (this.time += dt)
    while (this.events.length && this.events[0].time < time - 3) this.events.shift()
    if (time >= this.next) {
      const n = this.volleys++,
        { x, z, angle } = bunkers[3 + n % 3]
      this.events.push({
        kind: 'bunker',
        x: x + 4 * Math.sin(angle),
        z: z + 4 * Math.cos(angle),
        time,
      })
      const target = n % 2 === 1 && this.tanks.find((t) => t.hp && !t.enemy)
      const runner = this.troops[(n * 7) % 27]
      this.strike(runner.x + 2, runner.z, target)
      this.next = time + 3.1 + 1.8 * Math.abs(Math.sin(n * 48))
    }
    for (const t of this.tanks) {
      if (!t.hp) continue
      if (t === this.tanks[0]) t.x = Math.min(crossingEnd, t.x + 1.02 * dt)
      else if (t.enemy) t.x = Math.min(-8, t.x + 0.8 * dt)
      else t.z = Math.max(t.x < 0 ? -21 : -46, t.z - 0.8 * dt)
      if (time < t.next) continue
      this.events.push({ kind: 'tank', x: t.x, z: t.z, time })
      const target = this.tanks.find((other) => other.enemy !== t.enemy && other.hp)
      const rival = this.troops[t.enemy ? this.volleys % 27 : 27 + (this.volleys % 6)]
      this.strike(rival.x, rival.z, target)
      t.next = time + 9 + t.hp
    }

    for (const t of this.troops) {
      if (t.down) continue
      let dx, dz
      if (t.inland) {
        t.mode = 'patrol'
        if (Math.abs(t.x - t.home) > 4.5) t.side = Math.sign(t.home - t.x)
        dx = t.side
        // Swing around a player standing in the middle of the square.
        const blocked = Math.abs(player.x - t.x) < 2.4 && Math.abs(player.z - t.line) < 1.3
        dz = t.line - t.z + (blocked ? (player.z < t.line ? 1.6 : -1.6) : 0)
      } else if (time >= t.reactAt && time < t.until) {
        t.mode = 'evade'
        dx = t.side
        dz = t.enemy ? -0.5 : 0.5
      } else if (t.enemy || t.z <= t.line) {
        t.mode = t.enemy ? 'patrol' : 'regroup'
        const center = t.home + (t.enemy && player.z < -50 ? Math.max(-5, Math.min(5, player.x - t.home)) : 0)
        if (Math.abs(t.x - center) > 6) t.side = Math.sign(center - t.x)
        dx = t.side
        dz = t.enemy ? Math.max(-1, Math.min(1, (t.line + (player.z < -50 ? 4 : 0) - t.z) * 0.3)) : 0
      } else {
        t.mode = 'advance'
        dx = Math.max(-1, Math.min(1, (t.home - t.x) * 0.22 + 0.2 * Math.sin(time + t.home)))
        dz = -1
      }
      const cycle = (time + t.offset) % 13
      let action = t.mode === 'advance' || cycle < 1.4 ? 'Run' : 'Walk'
      if (t.mode === 'evade') action = 'Run'
      else if (t.z < 8 && cycle >= 5) {
        if (cycle < 6.5) action = 'Crouch'
        else if (cycle < 7.9) action = 'Aim'
        else if (cycle < 9.5) action = t.automatic ? 'Burst' : 'Rifle'
        else if (t.mode !== 'advance') {
          if (cycle < 11) action = 'Idle'
          else if (cycle < 12.34 && Math.floor((time + t.offset) / 13) % 3 === 0) action = 'Throw'
        }
      }
      t.elapsed = action === t.action ? t.elapsed + dt : 0
      t.action = action
      const moving = action === 'Walk' || action === 'Run'
      const heading = moving ? Math.atan2(-dx, -dz) : (t.enemy ? Math.PI : 0) + 0.22 * Math.sin(t.offset)
      const delta = heading - t.yaw
      const turn = Math.atan2(Math.sin(delta), Math.cos(delta))
      t.yaw += Math.max(-7 * dt, Math.min(7 * dt, turn))
      if (!moving) continue
      const speed = t.mode === 'evade' ? 3.6 : action === 'Run' ? 2.45 : 1.25
      const distance = dt * speed * Math.max(0.3, Math.cos(turn))
      t.x -= Math.sin(t.yaw) * distance
      t.z -= Math.cos(t.yaw) * distance
      // Two steps per cycle, matched to the planted boots' travel in each clip.
      t.phase += distance * 2 * Math.PI / (action === 'Walk' ? 1.1 : 1.9)
    }
  }
}
