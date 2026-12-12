// Inject the clock only in this browser, leaving the shipping game untouched.
import { chromium } from 'playwright'
import assert from 'node:assert/strict'
const browser = await chromium.launch({
  headless: false,
  args: [
    '--enable-unsafe-webgpu',
    '--enable-features=Vulkan',
    ...(process.argv.includes('--xvfb') ? ['--disable-vulkan-surface'] : []),
    '--disable-gpu-sandbox',
    '--ignore-gpu-blocklist',
    '--ozone-platform=x11',
  ],
})
try {
  const page = await browser.newPage({ viewport: { width: 1440, height: 810 } })
  const errors = []
  await page.routeWebSocket('**', () => {})
  page.on('pageerror', (e) => {
    console.error(e)
    errors.push(e.message)
  })
  page.on('console', (m) => {
    if (m.type() === 'error') {
      console.error(m.text().slice(0, 400))
      errors.push(m.text())
    }
  })
  await page.route('**/src/main.ts*', async (route) => {
    const response = await route.fetch()
    const body = (await response.text()).replace('this.tick = tick;', 'window.landing=this; this.tick=tick;').replace(
      'autoBatch: false',
      'autoBatch:false,plugins:[{setup(ctx,api){window.clock=api;window.gameCtx=ctx}}]',
    )
    await route.fulfill({ response, body })
  })
  await page.goto('http://127.0.0.1:5319/')
  console.log(
    await page.evaluate(async () => {
      const a = await navigator.gpu.requestAdapter()
      return [a.info.vendor, a.info.architecture, a.info.description]
    }),
  )
  await page.waitForSelector('button:enabled', { timeout: 60000 })
  await page.evaluate(() => window.clock.freezeClock(0))
  // Dead-reckoned key holds need a runner that blasts do not shove. tests/blast.mjs covers the shove.
  await page.evaluate(() => {
    const proto = Object.getPrototypeOf(window.landing.run), blast = proto.blast
    proto.blast = function (x, z) { blast.call(this, x, z, 0) }
  })
  const shot = async (name) => {
    // A frozen clock needs draws to publish the streamed tree cells.
    if (name === 'map') await page.waitForFunction(() => {
      window.clock.renderCurrent()
      const cells = window.gameCtx.scene.getObjectByName('Inland')?.children.find(o => typeof o.stats === 'function')
      const stats = cells?.stats()
      return stats?.loadedCells > 0 && stats.loadedCells === stats.residentCells
    }, null, { timeout: 8000 })
    await page.evaluate(() => {
      for (const field of window.gameCtx.scene.children) field.prewarm?.()
      window.clock.renderCurrent()
    })
    if (name === 'approach')
      console.log(await page.evaluate(() => window.gameCtx.scene.getObjectByName('drygrass')?.stats))
    await page.waitForTimeout(400)
    await page.screenshot({
      path: process.env.HOME + '/Downloads/Omaha/' + process.argv[2] + '-' + name + '.png',
    })
  }
  async function hold(key, n) {
    if (key) await page.keyboard.down(key)
    await page.evaluate((n) => window.clock.fixedStep(n, { render: false }), n)
    if (key) await page.keyboard.up(key)
  }
  const sector = process.argv.find(a => a.startsWith('--sector='))?.slice(9)
  const flank = process.argv.includes('--dog') ? -3 : process.argv.includes('--fox') ? 2 : Number(sector ?? 0)
  assert.ok(Number.isInteger(flank) && flank >= -4 && flank <= 3)
  if (flank) {
    await page.locator('input[value="' + flank + '"]').check()
    await hold('', 2)
  }
  const start = await page.evaluate(() => ({x:window.landing.run.x,time:window.landing.run.time}))
  assert.equal(await page.locator('#landings input').count(), 8)
  const selected = page.locator('#landings label:has(:checked)')
  assert.equal(await selected.locator('small').textContent(), start.time + ' s')
  const sectorName = await selected.evaluate(label => label.childNodes[1].textContent.toUpperCase())
  await shot('brief')
  assert.equal(
    await page.evaluate(() => {
      let n = 0
      window.gameCtx.scene.traverse((o) => {
        if (o.name === 'Body_057') n++
      })
      return n
    }),
    1,
    'one player rig per scene',
  )
  await page.click('button')
  async function checkControls() {
    const pose = () => page.evaluate(() => {
      const {camera} = window.gameCtx
      return [camera.rotation.y, camera.rotation.x, camera.position.y, window.landing.shotAge]
    })
    await hold('', 2)
    const [yaw,pitch,standing] = await pose()
    assert.ok(Math.abs(yaw)<.01 && Math.abs(pitch+.04)<.01, "menu click does not turn the camera")
    // CDP sends zero relative deltas without OS focus on the private display.
    const look = (x,y) => page.evaluate(([movementX,movementY]) =>
      window.dispatchEvent(new MouseEvent('mousemove',{movementX,movementY})), [x,y])
    await look(736,-330)
    await hold('',1)
    assert.equal((await pose())[0],yaw,'ignore initial pointer warp')
    await look(120,-35)
    await hold('', 1)
    const turned = await pose()
    assert.ok(turned[0] < yaw-.2 && turned[1] > pitch+.05, 'mouse rotates the camera on both axes')
    await look(-120,35)
    await hold('', 1)
    await page.mouse.down()
    await page.mouse.up()
    await hold('', 1)
    assert.equal((await pose())[3],0,'a quick click fires')
    assert.equal(await page.textContent('#supply span'),'7')
    assert.equal(await page.textContent('#supply sup'),'80')
    assert.equal(await page.isVisible('footer'),false)
    assert.equal(await page.isVisible('#mark i'),true)
    const sparks = () => page.evaluate(() => window.gameCtx.scene.getObjectByName('Flash particles')?.count ?? 0)
    await shot('flash')
    assert.ok(await sparks() > 3, 'flash emits individual light particles')
    await hold('', 11)
    await shot('smoke')
    assert.equal(await sparks(), 0, 'light particles expire before the smoke clears')
    await hold('r', 10)
    assert.equal(await page.textContent('#supply div'),'Reloading')
    await hold('',70)
    assert.equal(await page.textContent('#supply span'),'8')
    assert.equal(await page.textContent('#supply sup'),'79')
    await hold('c', 22)
    assert.ok((await pose())[2] < standing-.22)
    await shot('crouch')
    await hold('',1)
    await hold('c',22)
    assert.ok(Math.abs((await pose())[2]-standing)<.05)
    await hold('Control',22)
    assert.ok((await pose())[2] < standing-.22)
    await hold('',22)
    assert.ok(Math.abs((await pose())[2]-standing)<.05)
    await hold('z',22)
    await shot('prone')
    await hold('',1)
    assert.ok((await pose())[2] < standing-.25)
    await hold('z',22)
    assert.ok(Math.abs((await pose())[2]-standing)<.05)
    await hold('m',1)
    await page.mouse.down()
    await page.mouse.up()
    await hold('',1)
    assert.ok((await pose())[3]>1,'overview suppresses fire')
    await hold('m',1)
    await hold('Space',1)
    assert.equal((await pose())[3],0)
    const carry = () => page.evaluate(()=>window.gameCtx.camera.getObjectByName('WalkCarry').position.y)
    await hold('w',58)
    assert.ok(await carry() < -.008,'movement lowers the viewmodel')
    await hold('',32)
    assert.ok(Math.abs(await carry()) < .001,'stopping brings the viewmodel back')
    await page.keyboard.down('w')
    await hold('',40)
    await hold('Space',3)
    assert.ok(Math.abs(await carry()) < .003,'firing raises the viewmodel in motion')
    await hold('',42)
    await page.mouse.down({button:'right'})
    await hold('',25)
    assert.ok(Math.abs(await carry()) < .002,'aiming overrides the carry cycle')
    await page.keyboard.up('w')
    await page.mouse.up({button:'right'})
    assert.deepEqual(errors,[])
    console.log('PASS mouse, click, stances, overview and Space')
  }
  if (process.argv.includes('--controls')) await checkControls()
  else await checkDelivery()
  async function checkDelivery() {
  await hold('', 61)
  const idleWrites = await page.evaluate(() => {
    const observer = new MutationObserver(() => {})
    for (const node of document.querySelectorAll('h2,section small,progress,strong')) {
      observer.observe(node, { childList: true, attributes: true })
    }
    window.clock.fixedStep(4, { render: false })
    const writes = observer.takeRecords().length
    observer.disconnect()
    return writes
  })
  assert.equal(idleWrites, 0, 'stationary HUD should retain its text and stamina nodes')
  const kitSize = await page.evaluate(() => {
    const kit = window.gameCtx.scene.getObjectByName('Beach debris')
    return new Set(kit.children.filter(mesh => mesh.count > 0).map(mesh => mesh.geometry)).size
  })
  assert.equal(kitSize, 30, 'every selected model has a viable site on the rendered terrain')
  await shot('surf')
  const armPose = () =>
    page.evaluate(() => {
      const { scene } = window.gameCtx
      const palm = scene.getObjectByName('Palm')
      const cuff = scene.getObjectByName('Cuff')
      if (!palm || !cuff || !palm.parent.isMesh || palm.parent !== cuff.parent)
        throw Error('Both arm parts must follow the same animated prop')
      return [palm.matrix.elements, cuff.matrix.elements]
    })
  const resting = await armPose()
  const cached = await page.evaluate(async () => {
    await new Promise(requestAnimationFrame)
    window.clock.renderCurrent()
    return {
      triangles: window.gameCtx.renderer.raw.info.render.triangles,
      auto: window.gameCtx.scene.children.find((o) => o.isDirectionalLight).shadow.autoUpdate,
    }
  })
  assert.ok(
    !cached.auto && cached.triangles > 0 && cached.triangles < 3_000_000,
    'frozen surf should reuse sun shadows, got ' + JSON.stringify(cached),
  )

  await page.mouse.down({ button: 'right' })
  await hold('', 4)
  await shot('raising')
  assert.deepEqual(await armPose(), resting)
  await hold('', 26)
  await shot('aim')
  assert.deepEqual(await armPose(), resting)
  assert.ok(await page.evaluate(() => window.gameCtx.camera.fov < 55), 'right click zoom')
  await page.mouse.up({ button: 'right' })
  await hold('', 30)
  assert.ok(await page.evaluate(() => window.gameCtx.camera.fov > 67), 'release zoom')
  await shot('stride')
  await hold('m', 1)
  await shot('map')
  assert.ok(await page.evaluate(() => {
    const {bus,run} = window.landing
    const p = bus.listener.matrixWorld.elements
    return Math.hypot(p[12]-run.x,p[14]-run.z)<0.1
  }), 'overview moved the audio listener away from the player')
  const mapTriangles = await page.evaluate(() => window.gameCtx.renderer.raw.info.render.triangles)
  assert.ok(mapTriangles > 0 && mapTriangles < 3_850_000, 'frozen overview geometry budget exceeded ' + mapTriangles)
  await hold('', 1)
  assert.equal(await page.textContent('#atlas [aria-current]'), sectorName)
  const heading = await page.evaluate(() => {
    const { camera } = window.gameCtx
    const { run, yaw } = window.landing
    const a = camera.position.clone().set(run.x, 1, run.z)
    const b = a.clone()
    b.x += Math.sin(yaw)
    b.z -= Math.cos(yaw)
    a.project(camera)
    b.project(camera)
    return [Math.atan2((b.x-a.x)*camera.aspect, b.y-a.y),
      parseFloat(document.querySelector('#player').style.transform.split('rotate(')[1])]
  })
  assert.ok(Math.abs(heading[0]) > .2, 'oblique coast view')
  assert.ok(Math.abs(heading[0]-heading[1]) < .02, 'map arrow follows player heading')
  const mapClear = await page.evaluate(() => {
    const labels = [...document.querySelectorAll('#atlas span')].slice(0,3)
    const marker = document.querySelector('#mark i').getBoundingClientRect()
    const player = document.querySelector('#player').getBoundingClientRect()
    const title = document.querySelector('h2').getBoundingClientRect()
    return {
      player: (player.bottom < title.top || player.left > title.right) && [...document.querySelectorAll("#atlas span")].slice(4).every(el => {
        const r = el.getBoundingClientRect()
        return player.bottom < r.top || (el.classList.contains("exit") && player.top > r.bottom) || player.right < r.left || player.left > r.right
      }),
      roofs: labels.every(el => el.getBoundingClientRect().bottom < el.offsetTop - innerHeight * 0.05),
      aid: [...document.querySelectorAll('.medic:not([hidden])')].every(el => {
        const r = el.getBoundingClientRect()
        const clear = (b, gap = 0) => r.left > b.right + gap || r.right < b.left - gap || r.top > b.bottom + gap || r.bottom < b.top - gap
        return clear(marker) && [...document.querySelectorAll('#atlas span')].every(label => clear(label.getBoundingClientRect(), 3))
      }),
    }
  })
  assert.deepEqual(mapClear, { player:true, roofs:true, aid:true })
  await hold('m', 1)
  assert.equal(await page.isVisible('#atlas'), false)
  await hold('p', 1)
  assert.equal(await page.textContent('h1'), 'Paused')
  assert.equal(await page.isVisible('#landings'), false)
  await page.click('button')
  async function aidCourier(){
    await hold('', 6)
    assert.equal(await page.textContent('h2'), 'Aid the wounded courier')
    await hold('e', 36)
    await shot('courier')
    assert.ok(await page.locator('#aid').evaluate(el => el.getBoundingClientRect().bottom < innerHeight * .3), 'keep aid clear of the courier')
    assert.match(await page.textContent('#aid'), /50%/)
    await hold('e', 36)
    assert.equal(await page.textContent('h2'), 'Recover the courier’s satchel')
    await shot('satchel')
  }
  for (let i = 0; i < 4; i++) {
    if (i === 2) {
      const [x,z] = await page.evaluate(() => window.landing.run.waypoint)
      await walkTo(x,z,i,1.7)
      await aidCourier()
    }
    if (flank || i > 1) {
      const [x,z] = await page.evaluate(() => window.landing.run.waypoint)
      if (!flank && i === 3) {
        for (const [distance, caption] of [[8,'approach'], [4,'post'], [2,'handoff']]) {
          await walkTo(x,z,i,distance)
          await shot(caption)
        }
      }
      await walkTo(x,z,i)
    } else if (i === 1) {
      await hold('ArrowRight', 27)
      await hold('w', 63)
      await shot('shallows')
      await hold('m', 1)
      await shot('signal-map')
      await hold('', 1)
      const signal = await page.locator('#mark i').boundingBox()
      const sector = await page.locator('#atlas').getByText('EASY GREEN').boundingBox()
      assert.ok(signal.y + signal.height < sector.y, 'sector label obscures the signal book')
      await hold('m', 1)
      assert.equal(await page.isVisible('#atlas'), false)
      await hold('w', 118)
      await hold('e', 36)
      await shot('rescue')
      assert.match(await page.textContent('#aid'), /50%/)
      await hold('e', 36)
      assert.match(await page.textContent('#aid'), /SOLDIER AIDED/)
      await hold('w', 483)
      await hold('ArrowLeft',44)
      await hold('w',65)
      await shot('shingle')
      // The approach can finish short after wading or being nudged by another runner.
      const [x,z] = await page.evaluate(() => window.landing.run.route[1])
      await walkTo(x,z,i)
    } else {
      await hold('ArrowLeft', 10)
      await hold('w', 405)
    }
    await hold('', 6)
    console.log(i, await page.textContent('h2'), await page.textContent('strong'))
    await shot(['shore', 'beach', 'hill', 'bluff'][i])
  }
  // Follow the route from simulation telemetry using only ordinary key events.
  async function walkTo(x,z,step,stop=0){
    for(let n=0;n<35;n++){
      const state=await page.evaluate(()=>{
        const {yaw,run:{x,z,step,status}}=window.landing
        return {x,z,step,yaw,status}
      })
      assert.equal(state.status,'Running',JSON.stringify(state))
      if(state.step>step || Math.hypot(x-state.x,z-state.z)<stop+.35)return
      const diff=Math.atan2(x-state.x,state.z-z)-state.yaw
      const ticks=Math.round(Math.atan2(Math.sin(diff),Math.cos(diff))/.03)
      if(ticks)await hold(ticks>0?'ArrowRight':'ArrowLeft',Math.abs(ticks))
      await hold('w',Math.min(90,Math.max(1,Math.floor((Math.hypot(x-state.x,z-state.z) - stop)*60/3.8))))
      if(n===3)await shot('lane'+step)
    }
    throw Error('Route blocked before '+step+' at '+JSON.stringify(await page.evaluate(()=>[window.landing.run.x,window.landing.run.z])))
  }
  assert.equal(await page.textContent('h2'),'Survey the coast')
  await hold('m', 1)
  await shot('inland-map')
  await hold('', 1)
  const pin = await page.locator('#atlas span').nth(3).boundingBox()
  const diamond = await page.locator('#mark i').boundingBox()
  assert.ok(pin.y + pin.height < diamond.y, 'lookout name obscures the objective')
  await hold('m', 1)
  assert.equal(await page.isVisible('#atlas'), false)
  await walkTo(42,-111,4)
  await hold('e',52)
  await shot('lookout')
  assert.ok(await page.evaluate(() => {
    const camera = window.gameCtx.camera
    const direction = camera.getWorldDirection(camera.position.clone())
    const right = camera.position.clone().set(39.87, 29.2, -107.78).project(camera)
    const top = camera.position.clone().set(42, 29.645, -108.53).project(camera)
    return direction.x > .45 && direction.z > .6 && direction.y < -.18 &&
      right.x > 0 && right.x < 1 && top.y > 0 && top.y < 1
  }), 'survey should look diagonally down the coast from the window')
  assert.match(await page.textContent('#aid'),/SURVEY COAST/)
  await hold('e',24)
  const west = process.argv.includes('--west')
  assert.equal(await page.isVisible('#relay'), true)
  if (west) await hold('q', 1)
  const village = west ? 'Vierville' : 'Colleville'
  assert.match(await page.textContent('h2'), new RegExp(village))
  await shot('choice')
  await hold('m', 2)
  await shot('route')
  await hold('', 1)
  await hold('m', 1)
  if (west) await walkTo(-97,-131,5)
  else await walkTo(90,-150,5)
  await hold('q', 1)
  assert.equal(await page.isVisible('#relay'), false)
  assert.match(await page.textContent('h2'), new RegExp(village))
  await shot('crossroads')
  if (west) await walkTo(-112,-193,6)
  else await walkTo(119,-184,6)
  assert.equal(await page.textContent('h2'), 'Reach Saint-Laurent')
  await shot('village')
  const gaps = await page.evaluate(() => {
    const inland = window.gameCtx.scene.getObjectByName('Inland')
    const levels = (name, face) => {
      const mesh = inland.children.find(o => o.material?.name === name)
      const matrix = mesh.matrix.clone()
      return Array.from({ length: mesh.count }, (_, i) => {
        mesh.getMatrixAt(i, matrix)
        return matrix.elements[13] + face * matrix.elements[5] / 2
      })
    }
    const shade = inland.children.filter(o => o.material?.name === 'Facade contact')
    if (!shade.length || shade.some(o => o.castShadow || o.material.depthWrite))
      throw Error('Facade shading must stay out of the shadow and depth buffers')
    const floor = levels('Cottage floor', 1)
    return levels('Cottage rug', -1).map((bottom, i) => bottom - floor[i])
  })
  assert.equal(gaps.length, 3)
  for (const gap of gaps) assert.ok(Math.abs(gap) < 0.003, 'rug clearance ' + gap)
  if (process.argv.includes('--note')) {
    await hold('q', 1)
    assert.equal(await page.textContent('h2'), 'Find the family cottage')
    const x = west ? -95 : 108, z = west ? -207 : -198
    await walkTo(x, west ? -201.75 : -193.25, 7)
    await shot('family-door')
    await walkTo(x, z, 7)
    await hold('e', 57)
    await shot('family-note')
    assert.match(await page.textContent('#aid'), /READ FAMILY NOTE/)
    const prompt = await page.locator('#aid').boundingBox()
    assert.ok(prompt.y + prompt.height < 160, 'keep the signature visible')
    await hold('e', 60)
    assert.ok(await page.evaluate(() => window.gameCtx.camera.fov < 30), 'keep reading while held')
    assert.match(await page.textContent('#relay'), west ? /farm/ : /mill/)
    await walkTo(x, west ? -201.75 : -193.25, 7)
    await shot('family-exit')
    assert.equal(await page.textContent('h2'), 'Reach Saint-Laurent')
  }
  await walkTo(5,-230,7)
  assert.equal(await page.textContent('h2'), 'Enter the ledger cottage')
  await walkTo(-10.7,-228.65,8)
  await shot('door')
  await walkTo(-10.7,-232.7,8)
  await hold('e',52)
  assert.match(await page.textContent('#aid'), /READ LEDGER/)
  await shot('ledger')
  assert.ok(await page.evaluate(() => window.gameCtx.camera.fov < 40), 'inspect the open ledger')
  await hold('e',22)
  assert.equal(await page.textContent('h2'), 'Return to the square')
  assert.match(await page.textContent('#relay'), /CALL SIGN.*LARK/)
  await walkTo(-10.7,-228.65,9)
  assert.equal(await page.textContent('h2'), 'Signal Lark from church')
  await shot('return')
  await walkTo(5,-230,9)
  await hold('e',52)
  await shot('church')
  assert.equal(await page.isVisible('#mark'), false)
  await hold('e',22)
  assert.equal(await page.textContent('h2'), 'Collect the medical kit')
  assert.match(await page.textContent('#aid'), /CHECKPOINT.*CHURCH/)
  await shot('call')
  await walkTo(44,-223,10,4)
  await shot('kit')
  await walkTo(44,-223,10)
  assert.equal(await page.textContent('h2'), 'Deliver to the aid post')
  await hold('m',1)
  await shot('hospital-map')
  await hold('',1)
  await hold('m',1)
  await walkTo(44,-272,11,9)
  await shot('tent')
  await walkTo(44,-272,11)
  await hold('e',52)
  assert.match(await page.textContent('#aid'), /HAND OVER KIT/)
  assert.equal(await page.evaluate(() => {
    const medic = window.gameCtx.scene.getObjectByName('Aid post attendant')
    return medic.visible && Math.abs(medic.position.y - 22.58) < 0.1
  }), true, 'Attendant stands on the tent floor')
  await shot('handoff')
  await hold('e',22)
  await shot('delivered')
  assert.equal(await page.textContent('h1'), 'Delivered')
  if (process.argv.includes('--note')) assert.match(await page.textContent('#brief p'), /Message sent/)
  await page.click('button')
  await hold('', 110)
  await shot('burst')
  await hold('', 751)
  await shot('ignition')
  await hold('', 6)
  for (let tick = 867; tick <= 872; tick++) {
    await shot('flash-' + tick)
    await hold('', 1)
  }
  await hold('', 7)
  await shot('explosion')
  await hold('', 31)
  await shot('debris')
  await hold('', 75)
  await shot('plume')
  await hold('', start.time * 60 - 984)
  assert.equal(await page.textContent('h1'), 'Time expired')
  await page.click('button')
  await hold('', 1)
  assert.equal(await page.textContent('h2'), 'Recover the field orders')
  assert.equal(await page.evaluate(() => window.landing.run.x), start.x)
  assert.deepEqual(errors, [])
  console.log('PASS delivery, timeout, restart, pause')
  }
} finally {
  await browser.close()
}
