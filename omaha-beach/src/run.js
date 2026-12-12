import { solids as buildings } from './inland-layout.js'
import { Battle } from './battle.js'
export const route = [
  [-6, 5, 'Recover the field orders'],
  [16, -31, 'Collect the signal book'],
  [-13, -55, 'Find the missing courier'],
  [0, -92, 'Deliver to the radio post'],
  [42, -111, 'Survey the coast'],
  [90, -150, 'Recover the route map'],
  [119, -184, 'Reach the village relay'],
  [5, -230, 'Signal from the church'],

]
export const blocks = []
for (let i = -18; i <= 18; i++)
  for (let j = 0; j < 6; j++) {
    const x = i * 10 + 4 * Math.sin(i * 37 + j * 54) + 3,
      z = 15 - 13 * j + 3 * Math.cos(i * 43 + j * 73)
    if (route.every(([a, b]) => Math.hypot(a - x, b - z) > 4)) blocks.push([x, z])
  }
export const wrecks = [
  [-1.4, 1.05],
  [25, -41],
  [-14, -71],
  [52, 10],
  [-85, -4],
  [101, -38],
  [-38, 63],
  [-101, -57],
  [134, 44],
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
const solids = blocks.map(([x, z]) => [x, z, 1.17])
for (const [x, z, angle] of craft)
  for (let offset = -4; offset <= 4; offset += 2) {
    solids.push([x + offset * Math.sin(angle), z + offset * Math.cos(angle), 2.2])
  }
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
  if (unit.z < -95) for(const [x,z,w,h] of buildings){
    const dx=unit.x-x, dz=unit.z-z
    const px=w+.31-Math.abs(dx), pz=h+.31-Math.abs(dz)
    if(px<=0||pz<=0)continue
    if(px<pz)unit.x+=px*(Math.sign(dx)||1)
    else unit.z+=pz*(Math.sign(dz)||1)
  }
  for (const s of solids) separate(unit, s[0], s[1], s[2])
  for (const tank of tanks) separate(unit, tank.x, tank.z, 2.45)
}
const checkpointTime = step => step === 4 ? 75 : 55

export class Run {
  battle = new Battle(wrecks)
  x = 0
  z = 24
  step = 0
  time = 65
  status = 'Running'
  energy = 1
  shock = 0
  wounded = [
    { x: -1, z: -3, saved: false },
    { x: 6, z: -17, saved: false },
    { x: 3, z: -43, saved: false },
  ]
  aid = 0
  interaction = 0
  checkpoint = 0
  retry(){
    const run=new Run()
    if(this.status==='Time expired' && this.checkpoint){
      run.checkpoint=run.step=this.checkpoint
      run.x=+route[run.step-1][0]
      run.z=+route[run.step-1][1]+1.2
      run.time = checkpointTime(run.step)
      run.wounded=this.wounded.map(p=>({...p}))
    }
    return run
  }
  get prompt(){
    if(this.status!=='Running'||(this.step!==4&&this.step!==7))return ''
    const [x,z]=route[this.step]
    if(Math.hypot(this.x-x,this.z-z)> (this.step===4?1.35:3))return ''
    return this.step===4?'SURVEY COAST':'TRANSMIT ORDERS'
  }
  get patient() {
    if (this.status !== 'Running') return
    return this.wounded.find((p) => !p.saved && Math.hypot(p.x - this.x, p.z - this.z) <= 2.5)
  }
  get rescued() {
    return this.wounded.filter((p) => p.saved).length
  }
  advance(dt, dx, dz, sprint = false, aidHeld = false) {
    if (this.status !== 'Running') return
    this.shock = Math.max(0, this.shock - dt)
    this.time -= dt
    if (this.time <= 1e-9) {
      this.time = 0
      this.aid = 0
      this.status = 'Time expired'
      return
    }
    const fast = sprint && this.energy > 0 && !!(dx || dz)
    this.energy = Math.max(0, Math.min(1, this.energy + dt * (fast ? -0.18 : sprint ? 0 : 0.09)))
    const stride = ((fast ? 7 : 3.8) * (this.z > 6 ? 0.68 : 1) * dt) / Math.max(1, Math.hypot(dx, dz))
    this.x = Math.max(-185, Math.min(185, this.x + dx * stride))
    this.z = Math.max(-255, Math.min(28, this.z + dz * stride))
    this.battle.advance(dt, this)
    avoid(this, this.battle.tanks)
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
      avoid(t, this.battle.tanks)
      for (let j = 0; j < i; j++) separate(t, troops[j].x, troops[j].z, 0.68)
      separate(t, this.x, this.z, 1.15)
    }
    const [x, z] = route[this.step]
    if(this.step===4||this.step===7){
      this.interaction=this.prompt && aidHeld ? this.interaction+dt/1.2 : 0
      if(this.interaction < 1-1e-9)return
      this.interaction=0
    }else if(Math.hypot(this.x-x,this.z-z)>(this.step===3?1.7:2.5))return
    this.step++
    if(this.step===4 || this.step===7){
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
