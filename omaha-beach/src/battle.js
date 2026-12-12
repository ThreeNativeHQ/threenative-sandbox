function soldier(_, i) {
  const enemy = i >= 27
  const x = enemy
    ? [-41, -26, -13, 11, 24, 43][i - 27]
    : i < 4
      ? [-1.06, 1.7, -4.4, 5][i]
      : 85 * Math.sin(i * 43)
  const z = enemy ? -73 - (i % 3) * 5 : i < 4 ? [21.65, 21, 16, 13][i] : 21 - ((i * 47) % 76)
  return {
    x,
    z,
    enemy,
    home: x,
    line: enemy ? -79 + (i % 5) * 1.7 : -57 + ((i * 7) % 12),
    phase: i * 3.94,
    yaw: enemy ? Math.PI : 0,
    mode: enemy ? 'patrol' : 'advance',
    until: 0,
    side: i % 2 ? 1 : -1,
  }
}

export class Battle {
  time = 0
  troops = Array.from({ length: 33 }, soldier)
  /** @type {{kind:string,x:number,z:number,time:number}[]} */
  events = []
  volleys = 0
  next = 1.8
  constructor(wrecks) {
    this.tanks = wrecks.map(([x, z], i) => ({
      x,
      z,
      enemy: i === 2,
      yaw: i === 0 ? -Math.PI / 2 : i === 2 ? -Math.PI / 2 : i < 2 ? 0 : x,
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
    this.events.push({ kind: target?.hp === 0 ? 'explosion' : 'impact', x, z, time })
    for (const t of this.troops) {
      if ((t.x - x) ** 2 + (t.z - z) ** 2 < 144) {
        t.until = time + 1.3
        t.side = t.x < x ? -1 : 1
      }
    }
  }

  advance(dt, player) {
    const time = (this.time += dt)
    while (this.events.length && this.events[0].time < time - 3) this.events.shift()
    if (time >= this.next) {
      const n = this.volleys++,
        i = (n % 3) - 1,
        angle = Math.sin(i * 8) * 0.56
      this.events.push({
        kind: 'bunker',
        x: i * 42 + Math.sin(i * 23) * 9 + 4 * Math.sin(angle),
        z: -98 - 5 * Math.sin(i * 42) + 4 * Math.cos(angle),
        time,
      })
      const target = n % 2 === 1 && this.tanks.find((t) => t.hp && !t.enemy)
      const runner = this.troops[(n * 7) % 27]
      this.strike(runner.x + 2, runner.z, target)
      this.next = time + 3.1 + 1.8 * Math.abs(Math.sin(n * 48))
    }
    for (const t of this.tanks) {
      if (!t.hp) continue
      if (t === this.tanks[0]) t.x = Math.min(11, t.x + 1.02 * dt)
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
      let dx, dz
      if (time < t.until) {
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
      const speed = t.mode === 'evade' ? 3.6 : t.mode === 'advance' ? 2.45 : 1.6
      const stride = (dt * speed) / Math.hypot(dx, dz)
      t.x += dx * stride
      t.z += dz * stride
      t.yaw = Math.atan2(-dx, -dz)
      t.phase += dt * speed * 3.3
    }
  }
}
