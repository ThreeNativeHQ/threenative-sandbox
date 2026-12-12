import { chromium } from 'playwright'
const browser = await chromium.launch({
  headless: false,
  args: [
    '--enable-unsafe-webgpu',
    '--enable-features=Vulkan',
    '--disable-gpu-sandbox',
    '--ignore-gpu-blocklist',
    '--ozone-platform=x11',
  ],
})
try {
  const page = await browser.newPage({ viewport: { width: 1440, height: 810 } })
  page.on('console', (m) => {
    if (m.type() === 'error' || m.type() === 'warning') console.log(m.text().slice(0, 450))
  })
  page.on('pageerror', (e) => console.log(e.stack))
  await page.goto('http://127.0.0.1:5319/')
  console.log(await page.evaluate(async () => (await navigator.gpu.requestAdapter())?.info.description))
  const shot = async (name) => {
    await page.waitForTimeout(1300)
    await page.screenshot({ path: process.env.HOME + '/Downloads/Omaha/' + process.argv[2] + name + '.png' })
  }
  await page.waitForSelector('button:enabled', { timeout: 20000 })
  await shot('-brief')
  await page.click('button')
  await shot('-surf')
  await page.keyboard.press('m')
  await shot('-map')
} finally {
  await browser.close()
}
