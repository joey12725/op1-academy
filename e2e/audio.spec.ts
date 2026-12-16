import { expect, test, type Page } from '@playwright/test'
import { build } from 'vite'
import { resolve } from 'node:path'
import type { renderProbes, kitProbes, fmProbes, dualProbes, dnaProbe } from './render-sound'

async function installProbes(page: Page) {
  const output = await build({
    configFile: false,
    logLevel: 'silent',
    build: {
      write: false,
      lib: { entry: resolve('e2e/render-sound.ts'), name: 'probe', formats: ['iife'] },
    },
  })
  const bundle = Array.isArray(output) ? output[0] : output
  if (!('output' in bundle)) throw Error('Missing audio test bundle')
  const chunk = bundle.output.find((part) => part.type === 'chunk')
  if (!chunk) throw Error('Missing audio probe')
  // Match the secure loopback origin used by Academy for audio worklets.
  await page.route('**/audio-probe', (route) =>
    route.fulfill({ contentType: 'text/html', body: '<!doctype html><title>Audio test</title>' }),
  )
  await page.goto('/audio-probe')
  await page.addScriptTag({ content: chunk.code })
}

test('@portable make 144 playable slices and locate an impulse in a pitched loop in both directions', async ({
  page,
}) => {
  await installProbes(page)
  const { kits, offsets, spring, reader } = await page.evaluate(() =>
    (window as unknown as { probe: { kitProbes: typeof kitProbes } }).probe.kitProbes(),
  )
  if (process.env.ACADEMY_BROWSER === 'webkit') expect(reader).toBe(true)
  expect(spring).toBeCloseTo(1.6)
  expect(kits.length).toBe(6)
  for (const [same, duration, min, max] of kits) {
    expect(same).toBeTruthy()
    expect(duration).toBe(12)
    expect(min).toBeGreaterThan(0.005)
    expect(max).toBeLessThan(0.4)
  }
  expect(offsets).toHaveLength(6)
  for (const offset of offsets) expect(offset).toBeLessThan(0.0002)
})
test('@portable hear a clean FM base and nine distinct operator routings', async ({ page }) => {
  await installProbes(page)
  const fm = await page.evaluate(() =>
    (window as unknown as { probe: { fmProbes: typeof fmProbes } }).probe.fmProbes(),
  )
  expect(fm.finite).toBe(true)
  expect(fm.levels).toHaveLength(9)
  expect(Math.min(...fm.levels)).toBeGreaterThan(0.002)
  expect(fm.fundamental).toBeGreaterThan(0.03)
  expect(fm.second).toBeLessThan(fm.fundamental * 0.02)
  expect(fm.closest).toBeGreaterThan(0.001)
})
test('@portable hear both rows of D-Box and D-Synth', async ({ page }) => {
  await installProbes(page)
  const dual = await page.evaluate(() =>
    (window as unknown as { probe: { dualProbes: typeof dualProbes } }).probe.dualProbes(),
  )
  expect(dual).toHaveLength(16)
  for (const { engine, dial, change, peak } of dual) {
    expect(change, engine + ' dial ' + dial).toBeGreaterThan(0.0005)
    expect(peak, engine + ' dial ' + dial).toBeLessThan(1)
  }
})
test('@portable change a DNA wave and return to the same note with the noise off', async ({ page }) => {
  await installProbes(page)
  const probe = await page.evaluate(() =>
    (window as unknown as { probe: { dnaProbe: typeof dnaProbe } }).probe.dnaProbe(),
  )
  expect(probe.repeated).toBeLessThan(0.0001)
  expect(probe.near).toBeGreaterThan(0.002)
  expect(probe.modifier).toBeGreaterThan(0.002)
})
test('render every voice, drum pad, modulation and effect in Chromium', async ({ page }) => {
  await installProbes(page)
  const result = await page.evaluate(() =>
    (window as unknown as { probe: { renderProbes: typeof renderProbes } }).probe.renderProbes(),
  )
  const d = result.drums
  expect(d.neutral[0]).toBeCloseTo(d.neutral[3], 3)
  expect(d.quieter[3] / d.neutral[3]).toBeCloseTo(0.5, 2)
  expect(d.punch[0] / d.neutral[0]).toBeGreaterThan(3.5)
  expect(d.punch[1] / d.neutral[1]).toBeCloseTo(1, 1)
  expect(d.long[1] / d.neutral[1]).toBeGreaterThan(3.5)
  expect(d.cut[0]).toBeCloseTo(d.neutral[0], 3)
  expect(d.cut[2]).toBeLessThan(d.neutral[2] * 0.2)
  expect(d.cut[3]).toBeCloseTo(d.cut[2], 3)
  expect(d.long[4]).toBeLessThan(0.0001)
  expect(result.overlap.first).toBeGreaterThan(10)
  expect(result.overlap.fifth).toBeGreaterThan(10)
  expect(result.overlap.returned).toBeGreaterThan(10)
  expect(result.overlap.quiet).toBeLessThan(0.001)
  expect(result.overlap.unison).toBeGreaterThan(0.01)
  expect(result.overlap.difference).toBeGreaterThan(0.02)
  expect(result.routing.initial).toBeLessThan(0.0001)
  expect(result.routing.active).toBeGreaterThan(0.025)
  expect(result.routing.bypass).toBeLessThan(0.0002)
  const k = result.timbre
  expect(k.sweeps).toHaveLength(44)
  for (const s of k.sweeps) expect(s.change, s.name + ' dial ' + (s.index + 1)).toBeGreaterThan(0.0005)
  expect(k.pitch).toBeGreaterThan(8 * Math.max(k.flat, k.sharp))
  expect(k.lowSplit).toBeGreaterThan(0.025)
  expect(k.highSplit).toBeGreaterThan(0.025)
  expect(k.tail).toBeGreaterThan(0.03)
  expect(k.short).toBeLessThan(0.002)
  expect(k.change).toBeGreaterThan(0.03)
  expect(result.sync.edges).toBe(4)
  for (const [i, x] of [0, 0.15, 0.1, 0.2].entries()) expect(result.sync.channels[i]).toBeCloseTo(x, 4)
  for (const v of result.voices) {
    expect(v.finite, v.name).toBeTruthy()
    expect(v.level, v.name).toBeGreaterThan(0.001)
  }
  for (const fx of result.rack) {
    expect(fx.finite, fx.name).toBeTruthy()
    expect(fx.tone, fx.name).toBeGreaterThan(0.003)
    if (['Spring', 'Grid', 'Delay'].includes(fx.name)) expect(fx.tail, fx.name).toBeGreaterThan(0.0003)
  }
  expect(result.lower.down).toBeGreaterThan(result.lower.up * 25)
  expect(result.upper.up).toBeGreaterThan(result.upper.down * 25)
})
