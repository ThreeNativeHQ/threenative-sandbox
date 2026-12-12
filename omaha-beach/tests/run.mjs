import { bunkers } from "../src/inland-layout.js"
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Run, route, craft, blocks } from '../src/run.js'
const starts = new Map([[-4,-168],[-3,-125],[-2,-81],[-1,-27],[0,0],[1,79],[2,125],[3,170]])
for (const flank of starts.keys()) for (const west of [false, true])
test('complete the ' + (west ? 'western' : 'eastern') + ' dispatches from landing ' + flank, () => {
  const r = new Run(flank)
  r.advance(1, 0, 0)
  assert.equal(r.step, 0)
  for (const index of route.keys()) {
    if (index === 5 && west) r.switchRelay()
    for (let i = 0; i < 2600 && r.step === index; i++) {
      const [x,z] = r.waypoint
      const d = Math.hypot(x - r.x, z - r.z)
      r.advance(1 / 60, d > .12 ? (x-r.x)/d : 0, d > .12 ? (z-r.z)/d : 0, false, true)
    }
    assert.equal(r.step,index+1, JSON.stringify([index,r.x,r.z,r.time]))
  }
  assert.equal(r.status, 'Delivered')
  r.advance(90, 1, 0)
  assert.equal(r.status, 'Delivered')
})
test('missed deadline ends run', () => {
  const r = new Run()
  r.advance(100, 0, 0)
  assert.equal(r.status, 'Time expired')
})
test('landing and checkpoint deadlines expire on the last 60 Hz tick', () => {
  for (const checkpoint of [0, 4, 7, 10]) {
    const previous = new Run()
    previous.checkpoint = checkpoint
    previous.status = 'Time expired'
    const r = previous.retry()
    const ticks = r.time * 60
    for (let i = 1; i < ticks; i++) r.advance(1 / 60, 0, 0)
    assert.equal(r.status, 'Running')
    r.advance(1 / 60, 0, 0)
    assert.equal(r.status, 'Time expired')
    assert.equal(r.time, 0)
  }
})
test('the runner cannot walk through a wreck', () => {
  const r = new Run()
  r.x = 52
  r.z = 4
  for (let i = 0; i < 180; i++) r.advance(1 / 60, 0, 1)
  const wreck = r.battle.tanks[3]
  const side = (r.x - wreck.x) * Math.cos(wreck.yaw) - (r.z - wreck.z) * Math.sin(wreck.yaw)
  assert.ok(side >= 1.7 - 1e-6 && r.z < wreck.z)
})
test('radio creates an inland checkpoint and a timed-out runner can resume', () => {
  const r = new Run()
  r.step = 3
  r.x = 0
  r.z = -92
  r.advance(1 / 60, 0, 0)
  assert.equal(r.status, 'Running')
  assert.equal(r.step,4)
  r.advance(200,0,0)
  assert.equal(r.status,'Time expired')
  const resumed=r.retry()
  assert.equal(resumed.step,4)
  assert.equal(resumed.time, 75)
  assert.equal(resumed.status,'Running')
})

test('lookout survey and last transmission require sustained interaction',()=>{
  const r=new Run()
  for (const i of [4,8,9,11]) {
    r.step=i
    ;[r.x,r.z]=route[i]
    r.advance(.25,0,0)
    assert.equal(r.step,i)
    r.advance(.5,0,0,false,true)
    r.advance(.1,0,0)
    assert.equal(r.interaction,0)
    r.advance(1.3,0,0,false,true)
    assert.equal(r.step,i+1)
  }
  assert.equal(r.status,'Delivered')
})

for (const flank of starts.keys()) test('each rescue needs 72 ticks of aid, an interruption drains it over 0.6 s, and rewards once at landing ' + flank, () => {
  const r = new Run(flank)
  const help = (ticks) => {
    for (let i = 0; i < ticks; i++) r.advance(1 / 60, 0, 0, false, true)
  }
  assert.equal(r.wounded.length, 3)
  for (const [i, person] of r.wounded.entries()) {
    r.x = person.x
    r.z = person.z
    help(36)
    assert.equal(r.patient, person)
    assert.ok(Math.abs(r.aid - 0.5) < 1e-6)
    // Letting go drains the bandage gradually instead of losing all of it.
    r.advance(1 / 60, 0, 0)
    assert.ok(Math.abs(r.aid - (0.5 - 1 / 36)) < 1e-6)
    help(36)
    assert.equal(person.saved, false)
    // Leave inland to avoid teleporting into the moving vehicle at the waterline.
    r.z -= 4
    help(1)
    assert.equal(r.patient, undefined)
    assert.ok(r.aid > 0.9)
    help(36)
    assert.equal(r.aid, 0)
    r.z = person.z
    r.energy = 0.1
    const before = r.time
    help(71)
    assert.equal(person.saved, false)
    help(1)
    assert.equal(person.saved, true)
    assert.equal(r.rescued, i + 1)
    assert.equal(r.energy, 1)
    assert.ok(Math.abs(r.time - before + 1.2 - 5) < 1e-6)
    help(72)
    assert.equal(r.patient, undefined)
    assert.equal(r.aid, 0)
    assert.ok(Math.abs(r.time - before + 2.4 - 5) < 1e-6)
  }
  const retry = new Run()
  assert.equal(retry.rescued, 0)
  assert.ok(retry.wounded.every((p) => !p.saved))
})

test('the highest of three obstacle feet still meets the sloping beach', async () => {
  const { seatHeight } = await import('../src/run.js')
  const feet = [
    [-1, -0.91, 1],
    [1, -0.86, 0],
    [0, -0.8, -1],
  ]
  const slope = (x, z) => x * 0.07 + z * 0.13
  const y = seatHeight(feet, slope)
  const gaps = feet.map(([x, h, z]) => y + h - slope(x, z))
  assert.ok(Math.max(...gaps) <= 0 && Math.max(...gaps) > -0.1)
})

test('shingle sits on the actual triangles of the stretched beach grid', async () => {
  const { beachHeight } = await import('../src/beach.js')
  const { PlaneGeometry, Mesh, Raycaster, Vector3 } = await import('three')
  const g = new PlaneGeometry(2, 2, 3, 2).rotateX(-Math.PI / 2)
  const p = g.attributes.position
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i),
      z = p.getZ(i)
    p.setXYZ(i, x + x ** 3, x * z, z)
  }
  const mesh = new Mesh(g)
  for (const [x, z] of [
    [-1.9, -0.7],
    [0.14, 0.61],
    [0.82, -0.36],
    [2, 1],
  ]) {
    const hit = new Raycaster(new Vector3(x, 10, z), new Vector3(0, -1, 0)).intersectObject(mesh)[0]
    assert.ok(Math.abs(beachHeight(g, x, z) - hit.point.y) < 1e-6)
  }
})

test('village relay gives the same deadline on arrival and retry', () => {
  const r = new Run()
  r.step = 6
  ;[r.x, r.z] = route[6]
  r.advance(1 / 60, 0, 0)
  assert.equal(r.step, 7)
  const remaining = r.time
  r.advance(200, 0, 0)
  const retry = r.retry()
  assert.equal(retry.step, 7)
  assert.equal(retry.time, remaining)
})

test('foot speed ramps up, brakes and respects shore and sprint limits', () => {
  for (const [z, sprint, cap] of [[24, false, 3.8 * .68], [-120, false, 3.8], [-120, true, 7]]) {
    const r = new Run()
    r.z = z
    function tick(dx) {
      const x = r.x
      r.advance(1 / 60, dx, 0, sprint)
      return 60 * (r.x - x)
    }
    const first = tick(1)
    assert.ok(first > 0 && first < cap, 'first step at ' + first)
    for (let i = 0; i < 10; i++) assert.ok(tick(1) <= cap + 1e-8)
    assert.ok(Math.abs(tick(1) - cap) < 1e-8)
    const release = tick(0)
    assert.ok(release > 0 && release < cap)
    for (let i = 0; i < 12; i++) tick(0)
    assert.equal(tick(0), 0)
  }
})

test('the camera stride follows actual motion and stops against the map boundary', () => {
  const r = new Run()
  r.x = 185
  for (let i=0;i<60;i++) r.advance(1/60,1,0)
  assert.equal(r.gait, 0)
  assert.ok(Math.abs(r.vx) < 1e-9)
  for (let i=0;i<60;i++) r.advance(1/60,-1,0)
  assert.ok(r.gait > 1 && r.gait < 3)
})

test('scraping the lookout keeps sideways motion and lets the runner turn away immediately', () => {
  const r = new Run()
  r.x = 41
  r.z = -109
  for (let i = 0; i < 30; i++) r.advance(1 / 60, 1, 1)
  assert.ok(r.x > 42 && r.vx > 2.6)
  const contact = r.z
  r.advance(1 / 60, 0, -1)
  assert.ok(r.z < contact, 'still pushing into the wall after reversing')
})

test('the bluff radio and bunker stop forward travel from the checkpoint', () => {
  for (const [x,limit] of [[0,-91.15],[4,-94.2]]) {
    const r = new Run()
    r.step = 4
    r.x = x
    r.z = -90.8
    for (let i = 0; i < 100; i++) r.advance(1/60, 0, -1)
    assert.ok(r.z >= limit, 'penetration at ' + [x,r.z])
  }
})

test('the runner stays outside the eight closed bluff structures without blocking the lookout path', () => {
  const r = new Run()
  assert.equal(bunkers.filter(b => b.i !== 0).length, 8)
  for (const { i, x, z, angle } of bunkers) {
    if (!i) continue
    const s = Math.sin(angle), c = Math.cos(angle)
    r.x = x + 9*s
    r.z = z + 9*c
    r.vx = r.vz = 0
    for (let j = 0; j < 100; j++) r.advance(1/60, -s, -c, true)
    const clearance = (r.x-x)*s + (r.z-z)*c
    const front = i%2 ? 4.97 : 4
    assert.ok(Math.abs(clearance-front-.31) < .01, 'structure ' + i + ' clearance ' + clearance)
  }
  r.vx = r.vz = 0
  for (let x = 7; x <= 38; x += 0.5) {
    const z = -92 - x * 19 / 42
    r.x = x
    r.z = z
    r.advance(1/60, 0, 0)
    assert.ok(Math.hypot(r.x - x, r.z - z) < 0.001, 'blocked path at ' + x)
  }
})

test('western dispatch locks at pickup and survives a relay retry', () => {
  const r = new Run()
  r.switchRelay()
  assert.equal(r.route, route)
  r.step = 5
  r.switchRelay()
  assert.equal(r.route[6][0], -112)
  ;[r.x,r.z] = route[5]
  r.advance(1/60,0,0)
  assert.equal(r.step,5)
  for (const i of [5,6]) {
    ;[r.x,r.z] = r.route[i]
    const before = r.time
    r.advance(1/60,0,0)
    if (i === 5) assert.ok(Math.abs(r.time - before + 1/60 - 15) < 1e-6)
    r.switchRelay()
    assert.equal(r.route[6][0], -112)
    assert.equal(r.step,i+1)
  }
  r.advance(200,0,0)
  const retry = r.retry()
  assert.equal(retry.step,7)
  assert.equal(retry.route,r.route)
  assert.equal(retry.x,-112)
})

test('the ledger must be read indoors and the exit marker guides the runner back outside', () => {
  const r = new Run()
  r.step = 8
  ;[r.x,r.z] = r.waypoint
  r.advance(1.3,0,0,false,true)
  assert.equal(r.step,8)
  assert.equal(r.prompt,'')
  ;[r.x,r.z] = route[8]
  assert.equal(r.prompt,'READ LEDGER')
  r.advance(1.2,0,0,false,true)
  assert.equal(r.step,9)
  assert.ok(r.waypoint[1]>-230)
  r.z = -228
  assert.equal(r.waypoint,route[9])
  assert.equal(r.status,'Running')
})

for (const flank of starts.keys()) if (flank) test('flank landing ' + flank + ' reaches the post and preserves retries', () => {
  const r = new Run(flank)
  assert.equal(r.x, starts.get(flank))
  assert.equal(r.time, [95,80,75,65,65,75,80,95][flank+4])
  assert.equal(r.waypoint[0], r.x)
  assert.ok(r.battle.troops.slice(0, 4).every(t => Math.abs(t.x - r.x) <= 5))
  assert.ok(r.wounded.some(t => Math.abs(t.x - r.x) < 30))
  r.advance(r.time + 1, 0, 0)
  const retry = r.retry()
  assert.equal(retry.x, r.x)
  for (let i = 0; i < 4; i++) {
    for (let j = 0; j < 2300 && retry.step === i; j++) {
      const [x, z] = retry.waypoint
      const d = Math.hypot(x - retry.x, z - retry.z)
      retry.advance(1/60, d > .1 ? (x - retry.x)/d : 0, d > .1 ? (z - retry.z)/d : 0, false, retry.needsCourier)
    }
    assert.equal(retry.step, i+1)
  }
  assert.equal(retry.route, route)
  retry.advance(80, 0, 0)
  const post = retry.retry()
  assert.equal(post.step, 4)
  assert.equal(post.flank, flank)
  assert.equal(post.x, 0)
})

test('every starting squad and dispatch clears the landing craft and beach obstacles', () => {
  for (const flank of starts.keys()) {
    const r = new Run(flank)
    for (const t of [r, ...r.battle.troops.slice(0,4)]) {
      for (const [x,z,a] of craft) for (let d=-4; d<=4; d+=2)
        assert.ok(Math.hypot(t.x-x-d*Math.sin(a),t.z-z-d*Math.cos(a)) >= 2.2, 'boat at landing ' + flank)
    }
    for (const [x,z] of r.route.slice(0,2)) for (const [a,b] of blocks)
      assert.ok(Math.hypot(x-a,z-b) >= 1.5, 'dispatch at landing ' + flank)
  }
})

test('the courier must be stabilized before the dropped dispatch is revealed', () => {
  const positions = new Set()
  for (const flank of starts.keys()) {
    const r = new Run(flank)
    r.step = 2
    const courier = r.wounded[2]
    positions.add(courier.x)
    assert.deepEqual(r.waypoint.slice(0, 2), [courier.x, courier.z])
    ;[r.x, r.z] = r.route[2]
    r.advance(1/60, 0, 0)
    assert.equal(r.step, 2)
    r.x = courier.x
    r.z = courier.z
    r.advance(0.8, 0, 0, false, true)
    r.advance(1/60, 0, 0)
    assert.equal(courier.saved, false)
    r.advance(1.2, 0, 0, false, true)
    assert.equal(courier.saved, true)
    assert.equal(r.waypoint, r.route[2])
    ;[r.x, r.z] = r.waypoint
    r.advance(1/60, 0, 0)
    assert.equal(r.step, 3)
  }
  assert.equal(positions.size, 5)
})

test('early aid counts when the courier objective begins', () => {
  const r = new Run(3)
  const {x,z} = r.wounded[2]
  Object.assign(r, {x,z})
  r.advance(1.2, 0, 0, false, true)
  for (const [x,z] of r.route.slice(0,2)) {
    Object.assign(r,{x,z})
    r.advance(1/60, 0, 0)
  }
  assert.equal(r.step, 2)
  assert.equal(r.rescued, 1)
  assert.equal(r.waypoint, r.route[2])
})

test('shore obstacles clear the hulls and lowered ramps of all landing craft', () => {
  assert.ok(blocks.length > 190)
  for (const [x,z,yaw] of craft) for (const [a,b] of blocks) {
    const side = (a-x)*Math.cos(yaw) - (b-z)*Math.sin(yaw)
    const along = (a-x)*Math.sin(yaw) + (b-z)*Math.cos(yaw)
    const clearance = Math.hypot(Math.max(0,Math.abs(side)-1.67), Math.max(0,-6-along,along-6.9))
    assert.ok(clearance > 2, 'obstacle intersects hull at ' + [x,z])
  }
})

for (const west of [false, true]) test('optional family message at the ' + (west ? 'school' : 'mill family cottage'), () => {
  const r = new Run()
  r.step = 5
  if (west) r.switchRelay()
  r.step = 6
  ;[r.x, r.z] = r.route[6]
  const tick = (held = false) => r.advance(1 / 60, 0, 0, false, held)
  tick()
  assert.equal(r.waypoint[2], 'Reach Saint-Laurent')
  r.switchRelay()
  const [x,z] = west ? [-95,-207] : [108,-198]
  assert.deepEqual(r.waypoint.slice(0,2), [x, z + (west ? 5.25 : 4.75)])
  r.switchRelay()
  assert.equal(r.waypoint[2], 'Reach Saint-Laurent')
  r.switchRelay()
  r.x = x
  r.z = z
  assert.equal(r.prompt, 'READ FAMILY NOTE')
  for (let i = 0; i < 71; i++) tick(true)
  assert.equal(r.message, '')
  tick()
  assert.equal(r.interaction, 0)
  const before = r.time
  for (let i = 0; i < 72; i++) tick(true)
  assert.ok(Math.abs(r.time - before - 13.8) < 1e-6)
  assert.match(r.message, west ? /farm/ : /mill/)
  assert.equal(r.waypoint[2], 'Leave the cottage')
  r.switchRelay()
  r.z += 6
  tick(true)
  assert.equal(r.waypoint[2], 'Reach Saint-Laurent')
  assert.equal(r.step, 7)
  r.advance(100,0,0)
  const retry = r.retry()
  assert.equal(retry.message, '')
  assert.equal(retry.time, 70)
})

test('church saves the transmitted note and the last leg requires the kit and a sustained handoff', () => {
  const r = new Run()
  r.step = 9
  r.message = r.note.message
  ;[r.x,r.z] = route[9]
  r.advance(1.2,0,0,false,true)
  assert.equal(r.status,'Running')
  assert.equal(r.checkpoint,10)
  assert.equal(r.step,10)
  ;[r.x,r.z] = route[11]
  r.advance(1.2,0,0,false,true)
  assert.equal(r.step,10)
  ;[r.x,r.z] = route[10]
  r.advance(.1,0,0)
  assert.equal(r.step,11)
  ;[r.x,r.z] = route[11]
  r.advance(.7,0,0,false,true)
  r.advance(.1,0,0)
  assert.equal(r.interaction,0)
  r.advance(100,0,0)
  const retry = r.retry()
  assert.equal(retry.step,10)
  assert.equal(retry.message,r.message)
  assert.equal(retry.time,45)
  assert.equal(retry.x,5)
})

test('lower stances slow travel and suppress sprint', () => {
  const distances = ['stand','crouch','prone'].map(stance => {
    const r = new Run()
    r.stance = stance
    for (let i=0;i<30;i++) r.advance(1/60,0,-1,true)
    if (stance !== 'stand') assert.equal(r.energy,1)
    return 24-r.z
  })
  assert.ok(distances[0]>distances[1] && distances[1]>distances[2] && distances[2]>0)
})

test('center click resolves nearest character, cover and misses', async () => {
  const { Ray,Vector3 } = await import('three')
  const r = new Run()
  const ray = new Ray(new Vector3(0,1.2,-115), new Vector3(0,0,-1))
  const [far,near] = r.battle.troops.filter(t=>t.enemy)
  r.battle.troops = [far,near]
  Object.assign(far,{x:0,z:-125})
  Object.assign(near,{x:0,z:-119})
  r.shoot(ray,()=>0)
  assert.ok(near.down && !far.down)
  r.shoot(ray,(_,z)=>z < -120 ? 2 : 0)
  assert.ok(!far.down)
  ray.direction.set(0,1,0)
  r.shoot(ray,()=>0)
  assert.ok(!far.down)
})

test('HUD supply tracks shots, timed automatic refill and a partial reserve',()=>{
  const r = new Run()
  assert.deepEqual([r.loaded,r.reserve],[8,80])
  for(let i=0;i<8;i++) assert.ok(r.spendRound())
  assert.equal(r.spendRound(),false)
  r.advance(.5,0,0)
  assert.equal(r.loaded,0)
  r.advance(1,0,0)
  assert.deepEqual([r.loaded,r.reserve],[8,72])
  r.loaded=3
  r.reserve=2
  r.refill()
  assert.equal(r.spendRound(),false)
  r.advance(1.5,0,0)
  assert.deepEqual([r.loaded,r.reserve],[5,0])
})

test('the family note reads without the Q detour, once for the bonus; papers read from their table, not the far wall', async () => {
  const { ledgerRoom, ledger } = await import('../src/inland-layout.js')
  const r = new Run()
  r.step = 7
  const [x, z, w] = r.note.home
  const [px, pz] = r.note.paper
  r.x = x; r.z = z
  assert.equal(r.prompt, 'READ FAMILY NOTE')
  const before = r.time
  for (let i = 0; i < 72; i++) r.advance(1 / 60, 0, 0, false, true)
  assert.ok(r.message, 'the note did not read without Q')
  assert.ok(r.time - before > 13, 'no bonus')
  const after = r.time
  for (let i = 0; i < 72; i++) r.advance(1 / 60, 0, 0, false, true)
  assert.ok(after - r.time > 1.1, 'the bonus came twice')
  assert.equal(r.prompt, 'REREAD NOTE')
  // The far wall from the table.
  r.x = x + Math.sign(x - px) * (w - 0.3)
  r.z = z
  assert.equal(r.prompt, '')
  const ledgerRun = new Run()
  ledgerRun.step = 8
  const [hx, hz, hw] = ledgerRoom.home
  ledgerRun.x = hx; ledgerRun.z = hz
  assert.equal(ledgerRun.prompt, 'READ LEDGER')
  ledgerRun.x = hx + Math.sign(hx - ledger[0]) * (hw - 0.3)
  assert.equal(ledgerRun.prompt, '')
})

test('radio bunker doorway leads to the bunk room and stops at the back wall', () => {
  const r = new Run()
  r.step = 4
  r.x = -1
  r.z = -94
  for (let i=0;i<180;i++) r.advance(1/60,0,-1)
  assert.ok(r.z < -100 && r.z > -101.4, 'back wall at '+r.z)
  for (let i=0;i<140;i++) r.advance(1/60,0,1)
  assert.ok(r.z > -95)
})

test('west post admits a runner through the channel and up the stairs', async () => {
  const { westPost, stairHeight } = await import('../src/inland-layout.js')
  for (const dx of [0,5]) {
    const r = new Run()
    r.step=4
    r.x=westPost.x+dx
    r.z=westPost.z+8
    for(let i=0;i<200;i++) r.advance(1/60,0,-1)
    assert.ok(r.z < westPost.z-1)
    if(dx) assert.ok(stairHeight(r.x,r.z)>2)
  }
})

test('the exterior runs admit a runner at each end and block walking through the boards', async () => {
  const { trenches, trenchZ, trenchSpacing } = await import('../src/inland-layout.js')
  for (const [start,count] of trenches) {
    const end = start-(count-1)*trenchSpacing
    for (const sign of [-1,1]) {
      const r = new Run()
      r.step = 4
      r.z = trenchZ
      r.x = (sign > 0 ? end : start) - 1.85*sign
      for(let i=0;i<80;i++) r.advance(1/60,sign,0)
      assert.ok(r.x > end+1 && r.x < start-1)
      for(let i=0;i<55;i++) r.advance(1/60,0,sign)
      assert.ok(Math.abs(r.z-trenchZ)<1, 'wall at '+[r.x,r.z])
    }
  }
})
