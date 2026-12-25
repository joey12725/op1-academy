// Print every stem through the app's own synths, effects and master bus.
import { chromium } from '@playwright/test'
import { execFileSync, spawnSync } from 'node:child_process'
import { resolve } from 'node:path'
import { existsSync } from 'node:fs'
const work = process.env.TRAILER_WORK ?? resolve(import.meta.dirname, '.work')
const path = process.env.CHROMIUM_PATH ?? '/opt/pw-browsers/chromium'
const browser = await chromium.launch({ executablePath: existsSync(path) ? path : undefined })
const open = async () => {
  const page = await browser.newPage()
  page.on('pageerror', (e) => console.error(e.message))
  page.on('console', (m) => m.type() === 'error' && console.error(m.text()))
  await page.goto('http://127.0.0.1:4390/trailer/song.html')
  await page.waitForFunction('window.ready')
  return page
}
const first = await open()
const stems = await first.evaluate('window.stems')
const only = process.argv.slice(2)
await Promise.all(
  stems
    .filter((s) => !only.length || only.includes(s))
    .map(async (s) => {
      const page = await open()
      await page.evaluate((s) => window.renderStem(s), s)
      console.log(s, Math.round(performance.now() / 1000) + 's')
      await page.close()
    }),
)
await first.evaluate((s) => window.renderMaster(s), stems)
await browser.close()
const raw = ['-f', 'f32le', '-ar', '48000', '-ac', '2', '-i', resolve(work, 'mix.f32')]
// One fixed gain to reach streaming loudness, then a peak limiter. Dynamic
// normalization would flatten the quiet scenes against the drops.
const { stderr } = spawnSync('ffmpeg', ['-hide_banner', ...raw, '-af', 'ebur128', '-f', 'null', '-'])
const loudness = Number([...String(stderr).matchAll(/I:\s+(-?[\d.]+) LUFS/g)].at(-1)[1])
const gain = -13.6 - loudness
console.log('mix ' + loudness + ' LUFS, gain ' + gain.toFixed(1) + ' dB')
execFileSync('ffmpeg', [
  '-y',
  '-loglevel',
  'error',
  ...raw,
  '-af',
  'highpass=f=28,volume=' + gain + 'dB,alimiter=limit=0.76:attack=4:release=90:level=0',
  '-ar',
  '48000',
  resolve(work, 'song.wav'),
])
