// Render every frame, then join picture and song. Finished frames are kept, so
// an interrupted run continues. Pass a range in seconds to redo part of it.
import { chromium } from '@playwright/test'
import { execFileSync } from 'node:child_process'
import { existsSync, rmSync, statSync } from 'node:fs'
import { resolve } from 'node:path'
const work = process.env.TRAILER_WORK ?? resolve(import.meta.dirname, '.work')
const quality = process.env.TRAILER_QUALITY ?? '1'
const workers = Number(process.env.TRAILER_WORKERS ?? 3)
const [from, until] = process.argv.slice(2).map(Number)
const path = process.env.CHROMIUM_PATH ?? '/opt/pw-browsers/chromium'
const file = (i) => resolve(work, 'frames', String(i).padStart(5, '0') + '.jpg')
const launch = async () => {
  const browser = await chromium.launch({
    executablePath: existsSync(path) ? path : undefined,
    args: ['--enable-unsafe-swiftshader', '--use-angle=swiftshader'],
  })
  const page = await browser.newPage({ viewport: { width: 1920, height: 1080 } })
  page.on('pageerror', (e) => console.error(e.message))
  await page.goto('http://127.0.0.1:4390/trailer/index.html?quality=' + quality)
  await page.waitForFunction('window.ready')
  return { browser, page }
}
const crew = await Promise.all(Array.from({ length: workers }, launch))
const { shots, fps, frames } = await crew[0].page.evaluate(() => ({
  shots: window.shots,
  fps: window.fps,
  frames: window.frames,
}))
const redo = Number.isFinite(from)
// A worker takes one whole shot at a time: loading a room once is enough.
const queue = shots
  .flatMap((s) => {
    const a = Math.ceil(s.from * fps - 1e-6),
      b = Math.min(frames, Math.ceil(s.to * fps - 1e-6))
    const list = Array.from({ length: b - a }, (_, i) => a + i)
    const parts = []
    for (let i = 0; i < list.length; i += 48) parts.push(list.slice(i, i + 48))
    return parts
  })
  .map((list) =>
    list.filter((i) =>
      redo ? i >= from * fps && i < until * fps : !existsSync(file(i)) || !statSync(file(i)).size,
    ),
  )
  .filter((list) => list.length)
let done = 0
const total = queue.reduce((n, l) => n + l.length, 0),
  start = Date.now()
await Promise.all(
  crew.map(async ({ page, browser }) => {
    for (let list; (list = queue.shift());) {
      for (const i of list) {
        try {
          await page.evaluate(
            ([i, name]) => window.film(i, name),
            [i, 'frames/' + String(i).padStart(5, '0') + '.jpg'],
          )
        } catch (e) {
          rmSync(file(i), { force: true })
          throw e
        }
        if (++done % 100 === 0)
          console.log(done + '/' + total, Math.round((Date.now() - start) / 1000) + 's')
      }
    }
    await browser.close()
  }),
)
console.log('rendered ' + done + ' frames in ' + Math.round((Date.now() - start) / 1000) + 's')
