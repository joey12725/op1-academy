// Pose every filmed frame and report hands, fingers or skin that cut through
// each other. Pass a range in seconds to check part of the film.
import { chromium } from '@playwright/test'
import { existsSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
const work = process.env.TRAILER_WORK ?? resolve(import.meta.dirname, '.work')
const path = process.env.CHROMIUM_PATH ?? '/opt/pw-browsers/chromium'
const step = Number(process.env.STEP ?? 1)
const [from = 0, until = Infinity] = process.argv.slice(2).map(Number)
const browser = await chromium.launch({
  executablePath: existsSync(path) ? path : undefined,
  args: ['--enable-unsafe-swiftshader', '--use-angle=swiftshader'],
})
const pages = await Promise.all(
  [0, 1, 2, 3].map(async () => {
    const page = await browser.newPage({ viewport: { width: 640, height: 360 } })
    page.on('pageerror', (e) => console.error(e.message))
    await page.goto('http://127.0.0.1:4390/trailer/index.html?quality=0.1')
    await page.waitForFunction('window.ready')
    return page
  }),
)
const { frames, fps } = await pages[0].evaluate(() => ({ frames: window.frames, fps: window.fps }))
const queue = []
for (let i = Math.ceil(from * fps); i < Math.min(frames, until * fps); i += step) queue.push(i)
const rows = []
await Promise.all(
  pages.map(async (page) => {
    while (queue.length) {
      const list = queue.splice(0, 12)
      rows.push(
        ...(await page.evaluate(async (list) => {
          const out = []
          for (const i of list) out.push(await window.check(i))
          return out
        }, list)),
      )
    }
  }),
)
await browser.close()
rows.sort((a, b) => a.i - b.i)
writeFileSync(resolve(work, 'hands.json'), JSON.stringify(rows))
// A soft fingertip may press 1.5 mm into its neighbour, as real ones do. Up to
// 90 square mm of skin turns over in ordinary creases. A tear you can see has 300.
const limit = { hands: 0.5, fingers: 1.5, fold: 90, bend: 105 }
const shots = new Map()
for (const r of rows) {
  if (!r.count) continue
  const k = r.shot
  const s = shots.get(k) ?? {
    from: r.i / fps,
    n: 0,
    two: 0,
    hands: 0,
    fingers: 0,
    pair: '',
    fold: 0,
    bend: 0,
    joint: '',
    bad: 0,
  }
  s.n++
  s.two += r.count === 2
  if (r.fingers > s.fingers) s.pair = r.pair
  if (r.bend > s.bend) s.joint = r.joint
  for (const m of ['hands', 'fingers', 'fold', 'bend']) s[m] = Math.max(s[m], r[m])
  s.bad += r.hands > limit.hands || r.fingers > limit.fingers || r.fold > limit.fold || r.bend > limit.bend
  shots.set(k, s)
}
console.log(
  'shot                from  frames  both  hand mm  finger mm        fold mm2  joint deg        bad',
)
for (const [k, s] of shots)
  console.log(
    k.padEnd(18),
    s.from.toFixed(1).padStart(5),
    String(s.n).padStart(6),
    String(s.two).padStart(6),
    s.hands.toFixed(1).padStart(8),
    (s.fingers.toFixed(1) + ' ' + s.pair).padStart(12),
    s.fold.toFixed(0).padStart(12),
    (s.bend.toFixed(0) + ' ' + s.joint).padStart(12),
    String(s.bad).padStart(6),
  )
const bad = [...shots.values()].reduce((n, s) => n + s.bad, 0)
console.log(bad ? bad + ' frames with clipping' : 'No clipping')
process.exitCode = bad ? 1 : 0
