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
  const requests = []
  page.on('pageerror', error => errors.push(error.message))
  page.on('console', msg => { if (msg.type() === 'error') errors.push(msg.text().slice(0,250)) })
  page.on('response', response => {
    if (response.status() >= 400) errors.push(response.url())
    requests.push(new URL(response.url()).pathname)
  })
  const shot = name => page.screenshot({path:process.env.HOME+'/Downloads/Omaha/'+process.argv[3]+'-'+name+'.png'})
  const start = Date.now()
  await page.goto(process.argv[2], {waitUntil:'domcontentloaded'})
  const button = page.locator('button:enabled')
  await button.waitFor({timeout:90000})
  console.log('Ready in ms', Date.now()-start, await button.textContent(), errors.slice(0,3))
  assert.match(await button.textContent(),/Begin landing/)
  assert.ok(requests.includes('/village/houses.glb'), 'decode the village kit before the sprint')
  await page.waitForTimeout(2400)
  await shot('brief')
  if (process.argv.includes('--screens')) {
    for (const [width, height] of [[960,540],[1280,600],[1440,810]]) {
      await page.setViewportSize({width,height})
      await shot('brief-' + width + 'x' + height)
      assert.ok(await page.evaluate(() => {
        const box = selector => document.querySelector(selector).getBoundingClientRect()
        return box('header').bottom < box('#brief').top && box('#brief').bottom < box('footer').top
      }), 'briefing overlaps the header or controls at ' + width + 'x' + height)
    }
  }
  assert.ok(!requests.some(s => ['/village/ledger.jpg', '/village/families.jpg'].includes(s)), 'cottage papers loaded before landing')
  await button.click()
  async function hold(key, delay) {
    await page.keyboard.down(key)
    await page.waitForTimeout(delay)
    await page.keyboard.up(key)
    await page.waitForTimeout(400)
  }
  await page.keyboard.down('w')
  await page.waitForTimeout(900)
  await shot('walking')
  await page.waitForTimeout(550)
  await page.keyboard.up('w')
  await page.waitForTimeout(400)
  assert.equal(await page.textContent('#supply span'),'8')
  assert.equal(await page.textContent('#supply sup'),'80')
  assert.equal(await page.isVisible('footer'),false)
  assert.equal(await page.isVisible('#vitals'),true)
  const gap = await page.locator('#vitals').evaluate(el =>
    el.querySelector('progress').getBoundingClientRect().left - el.querySelector('svg').getBoundingClientRect().right)
  assert.ok(gap >= 4, 'Stamina bar overlaps the icon')
  assert.equal(await page.isVisible('h2'), true, 'the current objective should stay in view while walking')
  assert.equal(await page.isVisible('#mark span'), false, 'keep the moving label clear of mission text')
  assert.ok(await page.locator('#mark i').evaluate(icon => {
    const r = icon.getBoundingClientRect(), pin = getComputedStyle(icon.parentElement)
    return Math.hypot(r.left + r.width/2 - parseFloat(pin.left), r.top + r.height/2 - parseFloat(pin.top)) < 1
  }), 'the waypoint icon must stay centred on the projected target')
  await shot('surf')
  await hold('m',150)
  await page.waitForTimeout(2200)
  await shot('atlas')
  assert.deepEqual(await page.locator('#atlas .exit').allTextContents(), ['D-1','D-3','E-3','F-1'])
  assert.ok(await page.locator('#atlas path').evaluate(path => path.getTotalLength() > 500))
  if (process.argv.includes('--screens')) {
    const failures = []
    for (const [width, height] of [[1024,768],[1280,1024],[1920,810],[1280,720],[1440,810]]) {
      await page.setViewportSize({width,height})
      await page.waitForTimeout(500)
      await shot('atlas-' + width + 'x' + height)
      const clipped = await page.evaluate(() => {
        const labels = [...document.querySelectorAll('#atlas span')]
        const canvas = document.querySelector('canvas')
        if (canvas.clientWidth !== innerWidth || canvas.clientHeight !== innerHeight)
          return ['canvas', canvas.clientWidth, canvas.clientHeight]
        return labels.filter((el, i) => {
          const r = el.getBoundingClientRect()
          return r.left < 0 || r.right > innerWidth || r.top < 0 || r.bottom > innerHeight ||
            labels.slice(i+1).some(other => {
              const b = other.getBoundingClientRect()
              return b.left < r.right && b.right > r.left && b.top < r.bottom && b.bottom > r.top
            })
        }).map(el => el.textContent)
      })
      if (clipped.length) failures.push({width,height,clipped})
    }
    assert.deepEqual(failures, [], 'clipped or overlapping map labels')
  }
  await hold('m',150)
  await hold('p',150)
  assert.equal(await button.textContent(),'Resume')
  await button.click()
  await hold('w',2500)
  await shot('beach')
  if (process.argv.includes('--profile')) {
    const devtools = await page.context().newCDPSession(page)
    await devtools.send('Profiler.enable')
    await devtools.send('Profiler.start')
    const frames = await page.evaluate(async () => {
      const adapter = await navigator.gpu?.requestAdapter()
      const times = []
      let previous = await new Promise(requestAnimationFrame)
      const start = previous
      while (previous - start < 5000) {
        const time = await new Promise(requestAnimationFrame)
        times.push(time - previous)
        previous = time
      }
      times.sort((a,b)=>a-b)
      return {gpu:adapter?.info.vendor, fps:1000*times.length/(previous-start), p95:times[Math.floor(.95*times.length)]}
    })
    const {profile} = await devtools.send('Profiler.stop')
    console.log('Stationary beach',frames,'CPU samples',profile.samples.length)
  }
  const stats = await page.evaluate(()=>performance.getEntriesByType('resource').map(r=>[new URL(r.name).pathname,Math.round(r.startTime),r.transferSize]))
  console.log('Resources',requests.length,'bytes',stats.reduce((n,r)=>n+r[2],0),'ledger',stats.find(r=>r[0]==='/village/ledger.jpg'),'duplicates',requests.filter((s,i)=>requests.indexOf(s)<i))
  for (const asset of ['/field.glb', '/village/houses.glb', '/props.glb', '/vegetation/oak-1944-lod2.glb', '/vegetation/thornbush-1944-lod2.glb'])
    assert.equal(requests.filter(path => path === asset).length, 1, asset)
  assert.ok(requests.includes('/village/ledger.jpg'))
  assert.equal(requests.filter(s => s === '/village/families.jpg').length, 1)
  assert.ok(!requests.some(s=>/^\/(local\/|ranger.glb)/.test(s)))
  assert.deepEqual(errors,[])
} finally {await browser.close()}
