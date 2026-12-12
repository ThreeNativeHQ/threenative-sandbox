// tools/capture-lock.sh node tools/pose.mjs <label> [pose,pose] — captures named bluff poses to ~/Downloads/Omaha/bluff (needs the dev server on 5319)
import { chromium } from 'playwright'
const label = process.argv[2] || 'shot'
const only = process.argv[3]
const poses = {
  sea:     [10, 3, 15, 10, 12, -90],
  beach:   [20, 1.7, -40, 45, 6, -92],
  shingle: [-30, 1.7, -62, -10, 4, -88],
  debris:  [60, 1.7, -50, 72, 0.5, -64],
  debris2: [-70, 1.6, -58, -90, 0.6, -63],
  toe:     [52, 1.7, -55, 64, 1.5, -68],
  slope:   [55, 1.7, -78, 85, 3, -95],
  bunker:  [38, 2, -80, 34.4, 2, -93.4],
  crest:   [10, 1.7, -100, 20, -2, -60],
  wide:    [-60, 30, -20, 10, 0, -95],
  face:    [95, 1.7, -58, 105, 8, -88],
  climb:   [-20, 1.7, -72, -30, 6, -92],
  bunkerW: [-30, 2, -84, -34.4, 1.5, -102.6],
  bunkerE: [95, 2, -86, 92.1, 1.5, -101.7],
  bunkerTop: [-28, 10, -92, -34.4, 0, -103],
  embrasure: [-47, 2.2, -97, -34.4, 2, -102.6],
  rear: [-30, 2.2, -116, -34.4, 1.5, -102.6],
  side2: [74, 3, -96, 92.1, 2, -101.7],
  wire: [112, 1.7, -66, 122, 1, -76],
  wire2: [40, 6, -60, 60, 2, -80],
  port: [41.2, 2.2, -87.0, 36.3, 1.8, -90.3],
  portIn: [38.0, 2.4, -89.8, 33.4, 1.5, -95.1],
  front2: [97, 2, -72, 92.1, 3, -101.7],
}
const browser = await chromium.launch({ headless: false, args: ['--enable-unsafe-webgpu', '--enable-features=Vulkan', '--disable-gpu-sandbox', '--ignore-gpu-blocklist', '--ozone-platform=x11'] })
try {
  const page = await browser.newPage({ viewport: { width: 1440, height: 810 } })
  page.on('pageerror', e => console.log('pageerror', e.message))
  page.on('console', m => { if (m.type() === 'error') console.log('console', m.text().slice(0, 300)) })
  await page.goto('http://127.0.0.1:5319/')
  console.log(await page.evaluate(async () => (await navigator.gpu.requestAdapter())?.info.description))
  const start = page.locator('button:enabled', { hasText: 'Begin landing' })
  await start.waitFor({ timeout: 120000 })
  await start.evaluate((b) => b.click())
  for (const [name, pose] of Object.entries(poses)) {
    if (only && !only.split(',').includes(name)) continue
    await page.evaluate(p => { globalThis.tnPose = p }, pose)
    await page.waitForTimeout(name === Object.keys(poses)[0] ? 9000 : 4500)
    await page.screenshot({ path: `${process.env.HOME}/Downloads/Omaha/bluff/${label}-${name}.png` })
  }
} finally { await browser.close() }
