import { readFile } from 'node:fs/promises'
import { unzipSync } from 'fflate'
import { test, expect, tab, btn, tool, instrumentKey, noOverflow } from './academy'
import { decodePcmWave, wave } from '../src/audio/files'
import { hookFrames } from '../src/audio/hookStem'

test('@portable hook saves skip the temporary player and keep the audio recoverable on a failed write', async ({
  ready: p,
}) => {
  test.setTimeout(55_000)
  await tab(p, 'Jam')
  await tool(p, 'Scales')
  await p.getByLabel('Tempo in BPM').fill('220')
  await p.getByLabel('Tempo in BPM').blur()
  await btn(p, 'Make a hook').click()
  const lab = p.locator('.two-homes')
  const monitor = await p.evaluateHandle(() => {
    let exposed = false
    const watcher = new MutationObserver(() => {
      if (document.querySelector('.jam-preview')) exposed = true
    })
    watcher.observe(document.body, { subtree: true, childList: true })
    return () => {
      watcher.disconnect()
      return exposed
    }
  })
  const record = async () => {
    await btn(p, 'Record & save 4 bars').click()
    await expect(lab.locator('.home-bars .now')).toHaveText('Bar 1Hook')
    await instrumentKey(p, 'c')
  }
  await record()
  await expect(btn(p, 'Hear over A then D')).toBeVisible({ timeout: 11_000 })
  expect(await monitor.evaluate((finished) => finished())).toBe(false)
  await p.evaluate(() => {
    const put = IDBObjectStore.prototype.put
    IDBObjectStore.prototype.put = function (value, key) {
      if (typeof key === 'string' && key.startsWith('take:')) {
        IDBObjectStore.prototype.put = put
        throw new DOMException('Test storage limit', 'QuotaExceededError')
      }
      return put.call(this, value, key)
    }
  })
  await record()
  await expect(p.getByText(/No space for this take/).first()).toBeVisible({ timeout: 11_000 })
  const preview = p.locator('.jam-preview')
  await expect(preview.locator('audio')).toHaveAttribute('src', /^blob:/)
  await preview.getByLabel('Name this take').fill('The recovered answer')
  await preview.getByRole('button', { name: 'Save take' }).click()
  await expect(preview).toHaveCount(0)
  await p.reload()
  await tab(p, 'My takes')
  await expect(p.getByText('The recovered answer', { exact: true })).toBeVisible()
})

test('@portable an odd drum sound follows the recorded hook through backup, a different bass and a change on the white dial', async ({
  ready: p,
}) => {
  test.setTimeout(105000)
  await btn(p, 'I have a loop').click()
  await p.getByLabel('Sketch name').fill('Under the kettle')
  await p.getByLabel('Sketch name').blur()
  await tool(p, 'Sample')
  await btn(p, 'Drum · 12 s').click()
  const rate = 24000
  const bell = Float32Array.from(
    { length: rate * 3 },
    (_, i) => 0.68 * Math.sin((2 * Math.PI * 971 * i) / rate) * Math.exp((-12 * (i % 3000)) / rate),
  )
  await p.getByLabel('Choose sample file').setInputFiles({
    name: 'Dishes.wav',
    mimeType: 'audio/wav',
    buffer: Buffer.from(await wave([bell], rate).arrayBuffer()),
  })
  await expect(p.locator('.sample-editor')).toContainText('Dishes')
  await tool(p, 'Beats')
  await p.getByLabel(/Use my drum slot · Dishes/).check()
  await tool(p, 'Scales')
  await p.getByLabel('Tempo in BPM').fill('192')
  await p.getByLabel('Tempo in BPM').blur()
  await btn(p, 'Make a hook').click()
  const lab = p.locator('.two-homes')
  await expect(lab).toContainText('Dishes')
  await btn(p, 'Record & save 4 bars').click()
  await expect(lab.locator('.home-bars .now')).toHaveText('Bar 1Hook', { timeout: 12000 })
  for (const key of ['c', 'c', 'a', 's']) await instrumentKey(p, key)
  await expect(btn(p, 'Hear over A then D')).toBeVisible({ timeout: 11000 })
  await tab(p, 'My takes')
  await p.getByText('Back up or restore', { exact: true }).click()
  const [zip] = await Promise.all([p.waitForEvent('download'), btn(p, 'Download backup').click()])
  const file = await zip.path()
  const packed = unzipSync(new Uint8Array(await readFile(file)))
  const beats = decodePcmWave(new Uint8Array(packed['drums/00001.wav']).buffer)!
  expect(beats.mono).toHaveLength(hookFrames(192))
  expect(Object.keys(packed)).toHaveLength(4)
  const dry = decodePcmWave(new Uint8Array(packed['takes/00001.wav']).buffer)!
  const tone = (sound: typeof dry, frequency = 971) => {
    let peak = 0
    for (let j = 0; j < sound.mono.length - sound.rate / 20; j += sound.rate / 20) {
      let a = 0,
        b = 0
      for (let k = 0; k < sound.rate / 20; k++) {
        const angle = (2 * Math.PI * frequency * k) / sound.rate
        a += Math.sin(angle) * sound.mono[j + k]
        b += Math.cos(angle) * sound.mono[j + k]
      }
      peak = Math.max(peak, (Math.hypot(a, b) * 40) / sound.rate)
    }
    return peak
  }
  expect(tone(beats)).toBeGreaterThan(0.01)
  expect(tone(dry)).toBeLessThan(tone(beats) / 2)
  await btn(p, 'Expand take').click()
  await btn(p, 'Delete take').click()
  await btn(p, 'Delete').click()
  await expect(p.locator('.expand-take')).toHaveCount(0)
  await p.getByLabel('Choose an OP1 Academy backup').setInputFiles(file)
  await btn(p, 'Add to my library').click()
  await p.locator('.expand-take').click()
  await btn(p, 'Hear with band').click()
  const mix = p.locator('.take-player audio').first()
  await expect(mix).toHaveAccessibleName('Your hook with the bass and beat')
  const mixed = await mix.evaluate(async (el: HTMLAudioElement) => {
    const clip = await (await fetch(el.src)).arrayBuffer()
    const window = new OfflineAudioContext(1, 1, 32000)
    const data = await window.decodeAudioData(clip)
    return Array.from(data.getChannelData(0)).slice(0, 32000)
  })
  expect(tone({ mono: new Float32Array(mixed), rate: 32000 })).toBeGreaterThan(0.005)
  await tab(p, 'Jam')
  await tool(p, 'Beats')
  await p.getByLabel(/Use my drum slot/).uncheck()
  await tool(p, 'Scales')
  await btn(p, 'Make a hook').click()
  await btn(p, 'Hear over A then D').click()
  await expect(lab.locator('.home-bars')).toContainText('Low D', { timeout: 13000 })
  await expect(lab.locator('.home-bars')).toBeHidden({ timeout: 9000 })
  await lab.getByRole('button', { name: 'Low A', exact: true }).click()
  await expect(lab.locator('.hook-shape')).toContainText('Under the kettle')
  await btn(p, 'Shape with low D').click()
  const arrange = p.locator('.arrange-lab')
  await expect(arrange).toContainText('Which part leaves at bar 5?')
  await expect(arrange).toContainText('4 bars · 192 BPM')
  await expect(btn(p, 'Low D')).toBeVisible()
  await btn(p, 'Hear all parts').click()
  await btn(p, 'My beat').click()
  await btn(p, 'Play the return').click()
  const rehearsal = p.getByRole('dialog')
  await expect(rehearsal.getByLabel('Take away').locator('option:checked')).toHaveText('My beat')
  await expect(rehearsal).toContainText('bar 9')
  await expect(rehearsal.locator('.return-beats i')).toHaveCount(48)
  await p.keyboard.press('Escape')
  await btn(p, 'Make room for my ending').click()
  await p.locator('.arrange-stages button').nth(2).click()
  await p.getByLabel('Backing location').selectOption('hardware')
  await expect(p.getByLabel('Leave action')).toHaveValue(/white down/)
  await expect(p.getByLabel('Return action')).toHaveValue(/restore white/)
  await expect(arrange.locator('.hook-tape')).toContainText('T3 · My beat · white')
  await p.getByText('Show the white dial in Mixer').click()
  await expect(arrange.locator('.hook-tape canvas').first()).toBeVisible()
  await p.setViewportSize({ width: 360, height: 840 })
  await noOverflow(p, 'hook with mixer guidance')
  await expect
    .poll(() => p.evaluate(() => localStorage.getItem('op1.academy.arrangementIndex')))
    .toContain('Under the kettle')
  await expect(p.getByLabel('End bar')).toHaveValue('13')
  await expect(p.getByLabel('End action')).toHaveValue(/new ending/)
  await p.setViewportSize({ width: 1340, height: 900 })
  await p.getByLabel('Backing location').selectOption('sketch')
  await p.locator('.section-transfer summary').click()
  await expect(p.getByLabel('After adding it')).toHaveValue('all')
  await btn(p, 'Add sketch to virtual Tape').click()
  await expect(btn(p, 'Whole sketch')).toHaveAttribute('aria-pressed', 'true')
  await expect(btn(p, 'Loop section 4 · Ending')).toContainText('4 bars')
  // A second tone, unrelated to the sample, represents a line-in OP-1.
  await p.evaluate(() => {
    navigator.mediaDevices.getUserMedia = async () => {
      const ctx = new AudioContext()
      const osc = ctx.createOscillator()
      const out = ctx.createMediaStreamDestination()
      const g = ctx.createGain()
      g.gain.value = 0.16
      osc.frequency.value = 1403
      osc.connect(g).connect(out)
      osc.start()
      await ctx.resume()
      return out.stream
    }
  })
  await btn(p, 'Connect OP-1').click()
  await btn(p, 'Audio & camera').click()
  await p.getByLabel('Music and sampling').selectOption('default')
  await btn(p, 'Done').click()
  await expect(btn(p, 'Audio input + Tape')).toBeVisible()
  await btn(p, 'Record performance').click()
  const current = arrange.locator('.live-cue')
  await expect(current).toContainText('Bar 1 ·', { timeout: 9000 })
  await expect(current).toContainText('Bar 13 ·', { timeout: 20000 })
  await expect(current).toContainText('Play the hook with a new ending')
  await expect(arrange.locator('.performance-preview')).toBeVisible({ timeout: 12000 })
  await p.getByLabel('Name this take').fill('Saucers')
  await btn(p, 'Log my attempt').click()
  await expect(arrange.locator('.performance-preview .take-preview')).toHaveCount(0)
  await expect
    .poll(() =>
      p.evaluate(
        () => JSON.parse(localStorage.getItem('op1.academy.arrange:active')!).plan.attempts.at(-1)?.takeId,
      ),
    )
    .toBeTruthy()
  const preview = arrange.locator('.performance-preview audio').first()
  await expect(preview).toBeAttached()
  const saved = await preview.evaluate(async (el: HTMLAudioElement) => {
    const raw = await (await fetch(el.src)).arrayBuffer()
    const c = new OfflineAudioContext(1, 1, 32000)
    const data = await c.decodeAudioData(raw)
    return { seconds: data.duration, pcm: Array.from(data.getChannelData(0).slice(0, 32000)) }
  })
  expect(saved.seconds).toBeGreaterThan(19)
  expect(saved.seconds).toBeLessThan(21)
  const combined = { mono: new Float32Array(saved.pcm), rate: 32000 }
  expect(tone(combined)).toBeGreaterThan(0.002)
  expect(tone(combined, 1403)).toBeGreaterThan(0.02)
  await tab(p, 'My takes')
  await expect(p.getByText('Saucers', { exact: true }).first()).toBeVisible()
  await p.locator('.expand-take').last().click()
  await btn(p, 'Arrange').click()
  await expect(arrange).toContainText('Which part leaves at bar 5?')
  await expect(btn(p, 'Low A')).toBeVisible()
  await expect(btn(p, 'My beat')).toBeVisible()
})
