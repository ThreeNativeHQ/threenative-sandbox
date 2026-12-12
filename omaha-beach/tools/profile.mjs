import { chromium } from 'playwright'
const b = await chromium.launch({
  headless: false,
  args: [
    '--enable-unsafe-webgpu',
    '--disable-frame-rate-limit',
    '--disable-gpu-vsync',
    '--use-angle=vulkan',
    '--enable-features=Vulkan,DefaultANGLEVulkan,VulkanFromANGLE',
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
  const cdp = await p.context().newCDPSession(p)
  await cdp.send('Profiler.enable')
  await cdp.send('Performance.enable')
  for (const phase of ['surf', 'sprint', 'overview', 'hill', 'post']) {
    if (phase === 'overview' || phase === 'hill') {
      await p.keyboard.down('m')
      await p.waitForTimeout(180)
      await p.keyboard.up('m')
    }
    if (phase === 'hill' || phase === 'post')
      await p.evaluate((phase) => {
        const landing = window.landing
        Object.assign(
          landing.run,
          phase === 'hill' ? { x: -11, z: -53.5, step: 3 } : { x: -1.8, z: -86, step: 3 },
        )
        landing.yaw = phase === 'hill' ? -0.81 : 0.27
      }, phase)
    await p.waitForTimeout(phase === 'surf' ? 4800 : 2400)
    await p.waitForFunction(() => window.ctx.scene.getObjectByName('drygrass')?.stats.pending === 0)
    if (phase === 'sprint') {
      await p.keyboard.down('Shift')
      await p.keyboard.down('w')
    }
    await cdp.send('Profiler.start')
    const result = await p.evaluate(async () => {
      const start = performance.now(),
        frames = []
      const startZ = window.landing.run.z
      let calls = window.ctx.renderer.raw.info.render.calls
      let prev = start,
        drawCalls = 0,
        triangles = 0
      while (prev - start < 4100) {
        await new Promise(requestAnimationFrame)
        const t = performance.now()
        if (t - start > 9000) throw Error('Renderer stopped')
        if (window.ctx.renderer.raw.info.render.calls === calls) continue
        calls = window.ctx.renderer.raw.info.render.calls
        frames.push(t - prev)
        prev = t
        const info = window.ctx.renderer.raw.info.render
        if (info.drawCalls) {
          drawCalls = info.drawCalls
          triangles = info.triangles
        }
      }
      frames.sort((a, b) => a - b)

      if (window.landing.run.status !== 'Running') throw Error('Mission ended while sampling')
      return {
        distance: Math.abs(window.landing.run.z - startZ),
        fps: (frames.length * 1000) / (prev - start),
        median: frames[Math.floor(frames.length / 2)],
        p95: frames[Math.floor(frames.length * 0.95)],
        drawCalls,
        triangles,
      }
    })
    const { profile } = await cdp.send('Profiler.stop')
    if (phase === 'sprint') {
      await p.keyboard.up('w')
      await p.keyboard.up('Shift')
      if (result.distance < 5) throw Error('Sprint did not advance')
    }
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
