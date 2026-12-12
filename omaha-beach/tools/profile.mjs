import { chromium } from 'playwright'
const paced = process.argv.includes('--paced')
const virtual = process.argv.includes('--xvfb')
const b = await chromium.launch({
  headless: false,
  args: [
    '--enable-unsafe-webgpu',
    ...(paced ? [] : ['--disable-frame-rate-limit', '--disable-gpu-vsync']),
    ...(virtual
      ? ['--disable-vulkan-surface', '--enable-features=Vulkan']
      : ['--use-angle=vulkan', '--enable-features=Vulkan,DefaultANGLEVulkan,VulkanFromANGLE']),
    '--disable-gpu-sandbox',
    '--ignore-gpu-blocklist',
    '--ozone-platform=x11',
  ],
})
try {
  const p = await b.newPage({ viewport: { width: 1440, height: 810 } })
  const errors = []
  p.on('pageerror', (e) => errors.push(e))
  p.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text())
  })
  p.on('console', (m) => {
    if (m.text().includes('TN_FRAME_BUDGET')) console.log(m.text().slice(0, 800))
  })
  await p.routeWebSocket('**', () => {})
  // Exercise the Store art set on a developer machine with private assets installed.
  if (process.argv.includes('--store')) {
    await p.route('**/src/*.ts*', async route => {
      const response = await route.fetch()
      await route.fulfill({ response, body: (await response.text()).replace(/import\.meta\.env\.HAS_\w+/g, 'false') })
    })
    p.on('request', req => {
      if (/^\/(local\/|ranger\.glb)/.test(new URL(req.url()).pathname)) errors.push(req.url())
    })
  }
  await p.route('**/src/main.ts*', async (route) => {
    const response = await route.fetch()
    await route.fulfill({
      response,
      body: (await response.text())
        .replace('this.tick = tick;', 'window.landing=this; this.tick=tick;')
        .replace('autoBatch: false', 'autoBatch:false,plugins:[{setup(ctx){window.ctx=ctx}}]'),
    })
  })
  await p.goto('http://127.0.0.1:5319/')
  await p.waitForSelector('button:enabled', { timeout: 60000 })
  await p.click('button')
  console.log('display', virtual ? 'xvfb' : 'default', paced ? 'browser-paced' : 'uncapped', await p.evaluate(() => {
    const { backend, domElement } = window.ctx.renderer.raw
    const adapter = backend.device?.adapterInfo
    return [adapter?.vendor, adapter?.architecture, domElement.width, domElement.height]
  }))
  const cdp = await p.context().newCDPSession(p)
  const sampleCPU = !process.argv.includes('--timing-only')
  if (sampleCPU) await cdp.send('Profiler.enable')
  await cdp.send('Performance.enable')
  const crossing = process.argv.includes('--crossing')
  const village = process.argv.includes('--village')
  const phases = village ? ['entry', 'street', 'village', 'church']
    : crossing ? ['crossing'] : ['surf', 'walk', 'sprint', 'overview', 'hill', 'post', 'lookout', 'village', 'church']
  for (const phase of phases) {
    if (phase === 'overview' || phase === 'hill') {
      await p.keyboard.down('m')
      await p.waitForTimeout(180)
      await p.keyboard.up('m')
    }
    const viewpoint = {
      hill: [-11, -53.5, 3, -0.81, 0],
      post: [-1.8, -86, 3, 0.27, 0],
      lookout: [40.32, -110.07, 4, 2.615, -0.245],
      entry: [116.5, -167, 6, 0, 0],
      village: [117, -180, 6, -0.35, 0],
      church: [5, -230, 9, 0, -0.29],
    }[phase]
    if (viewpoint && !village)
      await p.evaluate(([x, z, step, yaw, pitch]) => {
        Object.assign(window.landing.run, { x, z, step, time: 110 })
        Object.assign(window.landing, { yaw, pitch })
      }, viewpoint)
    if (!village) {
      await p.waitForTimeout(phase === 'surf' ? 4800 : 2400)
      await p.waitForFunction(() => window.ctx.scene.getObjectByName('drygrass')?.stats.pending === 0)
    }
    const moving = crossing || phase === 'street' || phase === 'walk' || phase === 'sprint'
    if (moving) {
      if (crossing || phase === 'sprint') await p.keyboard.down('Shift')
      await p.keyboard.down('w')
    }
    if (sampleCPU) await cdp.send('Profiler.start')
    const result = await p.evaluate(async ({ crossing, jump }) => {
      if (jump) {
        const [x, z, step, yaw, pitch] = jump
        Object.assign(window.landing.run, { x, z, step, time: 110 })
        Object.assign(window.landing, { yaw, pitch })
      }
      const start = performance.now(),
        frames = []
      const startZ = window.landing.run.z
      const { scene, camera, renderer } = window.ctx
      // Each resolved timestamp can remain current across several animation callbacks.
      const gpu = []
      let lastSample = renderer.gpuFrameSample()?.frame ?? -1
      const root = scene.getObjectByName('FirstPerson')
      const relative = camera.matrixWorld.clone()
      let maxDrift = 0
      const original = scene.onAfterRender
      const intervals = []
      let inlandAt = null, worst = 0, worstAt = 0
      const warm = crossing && !!scene.getObjectByName('Inland')
      let prev = start,
        lastRender = start,
        drawCalls = 0,
        triangles = 0,
        delivered = 0
      // Exclude shadow and environment passes. Track browser opportunities separately
      // because multiple submissions can land between animation callbacks.
      scene.onAfterRender = function (renderer, world, view, target) {
        original.apply(this, arguments)
        if (view !== camera) return
        // Read the actual interpolated draw pose. Frozen ticks hide camera drift.
        if (root.visible) {
          relative.multiplyMatrices(camera.matrixWorldInverse, root.matrixWorld)
          const e = relative.elements
          maxDrift = Math.max(maxDrift, Math.hypot(e[12], e[13], e[14]))
        }
        const now = performance.now()
        if (crossing && now - lastRender > worst) {
          worst = now - lastRender
          worstAt = now - start
        }
        intervals.push(now - lastRender)
        lastRender = now
        drawCalls += renderer.info.render.drawCalls
        triangles += renderer.info.render.triangles
      }
      try {
        while (performance.now() - start < (crossing ? 8500 : 4100)) {
          await new Promise(requestAnimationFrame)
          if (crossing && inlandAt === null && scene.getObjectByName('Inland')) inlandAt = performance.now() - start
          const sample = renderer.gpuFrameSample()
          if (sample && sample.frame > lastSample) {
            lastSample = sample.frame
            gpu.push(sample.ms)
          }
          if (delivered === intervals.length) continue
          const t = performance.now()
          frames.push(t - prev)
          prev = t
          delivered = intervals.length
        }
      } finally {
        scene.onAfterRender = original
      }
      if (!intervals.length || !triangles) throw Error('No main camera renders')
      // Count complete one-second windows immediately before each new camera draw.
      let low = Infinity, elapsed = 0, windowMs = 0, left = 0
      for (let i = 0; i < intervals.length; i++) {
        elapsed += intervals[i]
        windowMs += intervals[i]
        while (windowMs > 1000) windowMs -= intervals[left++]
        if (elapsed >= 1000) low = Math.min(low, i + 1 - left)
      }
      intervals.sort((a, b) => a - b)
      frames.sort((a, b) => a - b)
      gpu.sort((a, b) => a - b)

      if (window.landing.run.status !== 'Running') throw Error('Mission ended while sampling')
      return {
        ...(crossing ? { warm, inlandAt, worstAt, worst, over33: intervals.filter(ms => ms > 33.4).length } : {}),
        gpuSamples: gpu.length,
        gpuP95: gpu[Math.floor(gpu.length * 0.95)] ?? null,
        maxDrift,
        distance: Math.abs(window.landing.run.z - startZ),
        fps: (frames.length * 1000) / (performance.now() - start),
        median: frames[Math.floor(frames.length / 2)],
        p95: frames[Math.floor(frames.length * 0.95)],
        renderFps: (intervals.length * 1000) / (lastRender - start),
        lowestSecond: low,
        renderP95: intervals[Math.floor(intervals.length * 0.95)],
        meanDrawCalls: Math.round(drawCalls / intervals.length),
        meanTriangles: Math.round(triangles / intervals.length),
        withinBudget: frames.filter((ms) => ms <= 1000 / 60).length / frames.length,
      }
    }, { crossing, jump: village ? viewpoint : null })
    const { profile } = sampleCPU ? await cdp.send('Profiler.stop') : { profile: { nodes: [] } }
    if (moving) {
      await p.keyboard.up('w')
      await p.keyboard.up('Shift')
      if (crossing && (!result.warm || result.inlandAt === null || result.distance < 30))
        throw Error('Expected a prepared village before a 30 m sprint')
      if (result.distance < 5) throw Error(phase + ' did not advance')
    }
    // Interleave a hidden-scene baseline on the same display. Simulation still runs.
    if (process.argv.includes('--control')) {
      const baseline = await p.evaluate(async () => {
        const { scene, renderer } = window.ctx
        const hud = document.querySelector('main')
        const display = hud.style.display
        hud.style.display = 'none'
        scene.visible = false
        try {
          await new Promise((resolve) => setTimeout(resolve, 300))
          const frames = []
          const start = performance.now()
          let last = start
          while (last - start < 2200) {
            await new Promise(requestAnimationFrame)
            const now = performance.now()
            frames.push(now - last)
            last = now
          }
          frames.sort((a,b) => a - b)
          return { p95: frames[Math.floor(frames.length * 0.95)], draws: renderer.raw.info.render.drawCalls }
        } finally {
          scene.visible = true
          hud.style.display = display
        }
      })
      console.log('control', phase, JSON.stringify(baseline))
    }
    if (result.maxDrift > 0.0001) throw Error('First-person camera drift in metres: ' + result.maxDrift)
    if (errors.length) throw new AggregateError(errors)
    const { metrics } = await cdp.send('Performance.getMetrics')
    const hot = profile.nodes
      .sort((a, b) => b.hitCount - a.hitCount)
      .slice(0, 6)
      .map((n) => [n.callFrame.functionName, n.hitCount])
    console.log(
      phase,
      JSON.stringify({ result, hot, heap: metrics.find((m) => m.name === 'JSHeapUsedSize')?.value }),
    )
  }
} finally {
  await b.close()
}
