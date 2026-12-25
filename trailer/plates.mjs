// Film the hands without titles, as the camera feed for `capture-ui.mjs camera`.
import { chromium } from '@playwright/test'
import { existsSync } from 'node:fs'
const path = process.env.CHROMIUM_PATH ?? '/opt/pw-browsers/chromium'
const browser = await chromium.launch({
  executablePath: existsSync(path) ? path : undefined,
  args: ['--enable-unsafe-swiftshader', '--use-angle=swiftshader'],
})
await Promise.all(
  [0, 1].map(async (k) => {
    const page = await browser.newPage({ viewport: { width: 1920, height: 1080 } })
    page.on('pageerror', (e) => console.error(e.message))
    await page.goto('http://127.0.0.1:4390/trailer/index.html?quality=0.7')
    await page.waitForFunction('window.ready')
    for (let i = k; i < 40; i += 2)
      await page.evaluate(
        ([i, name]) => window.plate(i, name),
        [i, 'ui/plate-' + String(i).padStart(3, '0') + '.jpg'],
      )
  }),
)
await browser.close()
