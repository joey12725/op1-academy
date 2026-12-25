// A contact sheet: one frame from each shot, or the seconds given.
import { chromium } from '@playwright/test'
import { execFileSync } from 'node:child_process'
import { existsSync, rmSync } from 'node:fs'
import { resolve } from 'node:path'
const work = process.env.TRAILER_WORK ?? resolve(import.meta.dirname, '.work')
const path = process.env.CHROMIUM_PATH ?? '/opt/pw-browsers/chromium'
const browser = await chromium.launch({
  executablePath: existsSync(path) ? path : undefined,
  args: ['--enable-unsafe-swiftshader', '--use-angle=swiftshader'],
})
const open = async () => {
  const page = await browser.newPage({ viewport: { width: 1920, height: 1080 } })
  page.on('pageerror', (e) => console.error(e.message))
  await page.goto('http://127.0.0.1:4390/trailer/index.html?quality=0.5')
  await page.waitForFunction('window.ready')
  return page
}
const pages = await Promise.all([open(), open(), open()])
const { shots, fps } = await pages[0].evaluate(() => ({ shots: window.shots, fps: window.fps }))
const args = process.argv.slice(2).map(Number)
const times = args.length ? args : shots.map((s) => s.from + (s.to - s.from) * 0.62)
const log = []
let next = 0
await Promise.all(
  pages.map(async (page) => {
    while (next < times.length) {
      const i = next++
      const r = await page
        .evaluate(
          ([f, n]) => window.film(f, n, 0.9),
          [Math.round(times[i] * fps), 'stills/' + String(i).padStart(3, '0') + '.jpg'],
        )
        .catch((e) => ({ error: e.message.slice(0, 300) }))
      log[i] = i + ' ' + times[i].toFixed(2) + ' ' + JSON.stringify(r)
    }
  }),
)
await browser.close()
console.log(log.join('\n'))
const size = 15
for (let i = 0; i * size < times.length; i++) {
  rmSync(resolve(work, 'sheet' + i + '.jpg'), { force: true })
  execFileSync('ffmpeg', [
    '-y',
    '-loglevel',
    'error',
    '-start_number',
    String(i * size),
    '-i',
    resolve(work, 'stills/%03d.jpg'),
    '-frames:v',
    '1',
    '-vf',
    'trim=end_frame=' + Math.min(size, times.length - i * size) + ',scale=640:-1,tile=3x5',
    resolve(work, 'sheet' + i + '.jpg'),
  ])
}
