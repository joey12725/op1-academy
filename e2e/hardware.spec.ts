import { readFile } from 'node:fs/promises'
import { test, expect, btn, tab, tool } from './academy'
import { wave } from '../src/audio/files'
import type { Page } from '@playwright/test'
async function tone(seconds = 65, frequency = 331) {
  const rate = 8000
  const pcm = Float32Array.from(
    { length: rate * seconds },
    (_, i) => 0.21 * Math.sin((2 * Math.PI * frequency * i) / rate),
  )
  return {
    name: 'My album side.wav',
    mimeType: 'audio/wav',
    buffer: Buffer.from(await wave([pcm], rate).arrayBuffer()),
  }
}
async function freshLoop(p: Page) {
  await btn(p, 'I have a loop').click()
  await p.getByLabel('Arrangement mission').selectOption('5')
  await btn(p, 'I have a fresh loop on my OP-1').click()
  await p.locator('.arrange-stages button').nth(2).click()
  await p.getByLabel('Tempo in BPM').fill('112')
  await p.getByLabel('Tempo in BPM').press('Enter')
  await expect(p.locator('.arrange-lab')).toContainText('Count-in at 112 BPM')
}
test('@portable an imported Album pass stays with the fresh OP-1 mission and is logged at its own tempo', async ({
  ready: p,
}) => {
  await freshLoop(p)
  await p.locator('input[aria-label="Import arrangement performance"]').setInputFiles(await tone())
  await expect(p.locator('.performance-preview')).toContainText('Your performance')
  await expect(p.locator('.performance-preview')).toContainText('112 BPM')
  await p.locator('.performance-preview').getByRole('button', { name: 'Save take', exact: true }).click()
  await expect(p.locator('.performance-preview audio')).toHaveCount(1)
  await expect(p.locator('.performance-preview')).toContainText('Your performance')
  await p.getByLabel('When did the music turn?').fill('At 0:34')
  await p.getByLabel('What did you do with your hands?').fill('Brought the low part back in.')
  await btn(p, 'Log my attempt').click()
  const book = await p.evaluate(() => JSON.parse(localStorage.getItem('op1.academy.notebook.2')!))
  const pass = await p.evaluate(
    () =>
      new Promise<{ arrangement: string }>((resolve, reject) => {
        const open = indexedDB.open('op1-academy', 1)
        open.onsuccess = () => {
          const req = open.result.transaction('media').objectStore('media').get('recordings.index')
          req.onsuccess = () => {
            resolve(req.result[0])
            open.result.close()
          }
          req.onerror = () => reject(req.error)
        }
      }),
  )
  expect(pass).toMatchObject({ source: 'file', guide: 'OP-1 Album', bpm: 112 })
  expect(pass.arrangement).toMatch(/^hardware:/)
  expect(book.history['p6-9'].transfer).toBeGreaterThan(0)
})
test('a cue peek stays a guided visit even if an Album pass is imported after hiding hints', async ({
  ready: p,
}) => {
  await freshLoop(p)
  await btn(p, 'Show four cues').click()
  await btn(p, 'Hide cues').click()
  await p.locator('input[aria-label="Import arrangement performance"]').setInputFiles(await tone())
  await p.getByLabel('When did the music turn?').fill('Second half')
  await p.getByLabel('What did you do with your hands?').fill('Stopped.')
  await btn(p, 'Log my attempt').click()
  expect(
    await p.evaluate(
      () => JSON.parse(localStorage.getItem('op1.academy.notebook.2')!).history['p6-9']?.transfer,
    ),
  ).toBeFalsy()
})
test('combine a recorded tape loop onto a free track and stop with the new layer muted', async ({
  ready: p,
}) => {
  await tab(p, 'Jam')
  await tool(p, 'Tape')
  await btn(p, 'Files & backup').click()
  await p.getByLabel('Import audio at').setInputFiles(await tone(0.88))
  await p.getByRole('dialog').getByRole('button', { name: 'Confirm' }).click()
  await expect(p.getByRole('dialog')).toContainText('Imported to track 1')
  await p.keyboard.press('Escape')
  await p.getByLabel('Loop length').selectOption('1')
  await btn(p, 'Loop from this bar').click()
  await p.locator('.tape-bounce summary').click()
  await expect(btn(p, 'Combine onto T1')).toBeDisabled()
  await btn(p, 'T3 · Record to track 3').click()
  await btn(p, 'Combine onto T3').click()
  await expect(btn(p, 'Stop this pass')).toBeVisible()
  await expect(btn(p, 'Mute track 3')).toHaveAttribute('aria-pressed', 'true', { timeout: 9000 })
  await expect(p.locator('.take-region')).toHaveCount(2)
  await expect(btn(p, 'Combine onto T3')).toBeDisabled()
})
test('the arrangement answer is available beside the sketch and the earlier version stays audible', async ({
  ready: p,
}) => {
  await btn(p, 'I have a loop').click()
  await p.getByLabel('Arrangement mission').selectOption('2')
  await p.locator('.arrange-stages button').nth(1).click()
  await btn(p, 'Leave out Question').click()
  await expect(btn(p, 'Record answer')).toBeVisible()
  await expect(p.getByLabel('Answer section')).toHaveValue('2')
  const [select] = await Promise.all([p.waitForEvent('filechooser'), btn(p, 'Load part').click()])
  await select.setFiles(await tone(2, 880))
  await expect(p.locator('.answer-layer')).toContainText('Answer added')
  await btn(p, 'A').click()
  await expect(p.locator('.arrange-lab')).toContainText('your earlier sketch')
  await btn(p, 'B').click()
  await btn(p, 'Rehearse & perform').click()
  await expect(p.getByText('One live pass')).toBeVisible()
})
test('record and export an audible radio track with microphone access blocked', async ({ ready: p }) => {
  await p.evaluate(() => {
    Object.assign(window, { micAttempts: 0 })
    navigator.mediaDevices.getUserMedia = async () => {
      Reflect.set(window, 'micAttempts', Reflect.get(window, 'micAttempts') + 1)
      throw new Error('Mic is blocked in this test')
    }
  })
  const stations = ['Station A', 'Station B'].map((name) => ({
    id: crypto.randomUUID(),
    name,
    codec: 'OGG',
    area: 'local',
    region: '',
    tags: '',
  }))
  await p.route('**/api/radio-dial', (r) =>
    r.fulfill({ json: { place: r.request().postDataJSON().place, stations } }),
  )
  await p.route('**/api/radio-tune', (r) => r.fulfill({ json: { ticket: r.request().postDataJSON().id } }))
  const signal = await tone(45)
  await p.route('**/radio/stream/*', (r) => r.fulfill({ contentType: 'audio/wav', body: signal.buffer }))
  await btn(p, 'Settings').click()
  await btn(p, 'Radio').click()
  await btn(p, 'Tokyo').click()
  await expect(p.locator('.radio-location')).toContainText('2 stations')
  await p.keyboard.press('Escape')
  await tab(p, 'Jam')
  await tool(p, 'Tape')
  await btn(p, 'Route radio to Tape').click()
  await expect(p.locator('.radio-tuner')).toContainText('Station A')
  await btn(p, 'Show input dials').click()
  await btn(p, 'Seek next').click()
  await expect(p.locator('.radio-tuner')).toContainText('Station B')
  await expect(p.locator('.radio-signal')).toContainText('Live')
  await btn(p, 'Overdub T1').click()
  await expect(btn(p, 'End overdub')).toBeVisible()
  await p.waitForTimeout(1210)
  await btn(p, 'End overdub').click()
  await btn(p, 'Stop world radio').click()
  await expect(p.locator('.tape-input-live')).toHaveCount(0)
  await expect(p.locator('.take-region')).toHaveCount(1)
  await btn(p, 'Files & backup').click()
  const get = p.waitForEvent('download')
  await btn(p, 'Download track as WAV').click()
  const bytes = await readFile(await (await get).path())
  expect(bytes.toString('ascii', 0, 4)).toEqual('RIFF')
  let energy = 0
  for (let i = 44; i < bytes.length; i += 2) energy += Math.abs(bytes.readInt16LE(i))
  expect((energy / (bytes.length - 44)) * 2).toBeGreaterThan(25)
  expect(await p.evaluate(() => Reflect.get(window, 'micAttempts'))).toBe(0)
})
test('a six-bar Memo performance follows the player, replays a new ending and saves a real take', async ({
  ready: p,
}) => {
  test.setTimeout(82000)
  await btn(p, 'I have a loop').click()
  await btn(p, 'Play the return').click()
  const d = p.getByRole('dialog')
  await expect(d.getByLabel('Keep playing').locator('option:checked')).toHaveText('Low notes')
  expect(await p.locator('iframe').count()).toBe(0)
  await btn(p, 'Hear the change').click()
  await expect(btn(p, 'Stop rehearsal')).toBeVisible()
  await btn(p, 'Stop rehearsal').click()
  await p.setViewportSize({ width: 375, height: 812 })
  await btn(p, 'My turn').click()
  const hold = d.locator('.return-hold')
  await expect(hold).toBeInViewport()
  expect(await d.evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1)
  await expect(d.locator('.return-clock')).toContainText('Hold 7 · let go on bar 5', { timeout: 17000 })
  await p.keyboard.down('7')
  await expect(hold).toHaveAttribute('aria-pressed', 'true')
  await expect(d.locator('.return-clock')).toContainText('Release · let it play', { timeout: 11000 })
  await p.keyboard.up('7')
  await expect(hold).toHaveAttribute('aria-pressed', 'false')
  await expect(d.locator('.return-advice')).toContainText(/return|brought/, { timeout: 15000 })
  await btn(p, 'Try a clean stop').click()
  await expect(d.getByLabel('Ending')).toHaveValue('-1')
  await btn(p, 'Hear my return').click()
  await btn(p, 'Stop rehearsal').click()
  await btn(p, 'Review my take').click()
  await expect(d.locator('audio')).toHaveCount(1)
  await expect
    .poll(() => d.locator('audio').evaluate((a) => (a as HTMLAudioElement).duration))
    .toBeCloseTo(18, 1)
  await d.getByRole('button', { name: 'Save take' }).click()
  await expect(d).toHaveCount(0)
  await tab(p, 'My takes')
  await expect(p.locator('.expand-take').first()).toContainText('live return')
})
test('a mixed loop uses Break and an unprompted pass hides the playhead', async ({ ready: p }) => {
  await btn(p, 'I have a loop').click()
  await p.getByLabel('Import arrangement audio').setInputFiles(await tone(6))
  await expect(p.locator('.arrange-lab')).toContainText('One mixed recording')
  await btn(p, 'Play the return').click()
  const d = p.getByRole('dialog')
  await expect(d.getByLabel('Keep playing')).toHaveCount(0)
  await d.getByLabel('Show timing cues on my turn').uncheck()
  await btn(p, 'My turn').click()
  await expect(d.locator('.return-beats')).toHaveCount(0)
  await expect(d.locator('.return-hold')).toContainText('4 · Break')
  await expect(d.locator('.return-clock')).toContainText('Play by ear', { timeout: 8000 })
  const box = await d.locator('.return-hold').boundingBox()
  await p.mouse.move(box!.x + 20, box!.y + 15)
  await p.mouse.down()
  await expect(d.locator('.return-hold')).toHaveAttribute('aria-pressed', 'true')
  await p.mouse.move(0, 0)
  await p.mouse.up()
  await expect(d.locator('.return-hold')).toHaveAttribute('aria-pressed', 'false')
  await p.keyboard.press('Escape')
  await expect(d).toHaveCount(0)
  await btn(p, 'Play the return').click()
  await expect(btn(p, 'Hear my return')).toHaveCount(0)
})
test('production master worklet keeps a hard-left hit out of the right and the muted side silent', async ({
  ready: p,
}) => {
  const { readdir } = await import('node:fs/promises')
  const file = (await readdir('dist/assets')).find((s) => /^master\.worklet-.+\.js$/.test(s))
  expect(file).toBeTruthy()
  const samples = await p.evaluate(async (path) => {
    async function example(left: number, right: number, source: number[]) {
      const c = new OfflineAudioContext(2, 4800, 48000)
      await c.audioWorklet.addModule(path)
      const node = new AudioWorkletNode(c, 'academy-master', {
        channelCount: 2,
        channelCountMode: 'explicit',
        outputChannelCount: [2],
        processorOptions: { settings: [left, right, 0, 80] },
      })
      const buf = c.createBuffer(2, 4800, 48000)
      for (const [i, n] of source.entries()) buf.getChannelData(i).fill(n)
      const sound = c.createBufferSource()
      sound.buffer = buf
      sound.connect(node)
      node.connect(c.destination)
      sound.start()
      const mix = await c.startRendering()
      return [0, 1].map((i) => Math.round(mix.getChannelData(i)[4000] * 100000) / 100000)
    }
    return Promise.all([example(75, 25, [0.2, -0.2]), example(79, 49, [0.4, 0]), example(0, 99, [0.8, 0])])
  }, '/assets/' + file)
  expect(samples).toEqual([
    [0.15, -0.05],
    [0.316, 0],
    [0, 0],
  ])
})
test('@portable trace a missing sound without overwriting a patch, a level or a track', async ({
  ready: p,
}) => {
  const before = async () => p.evaluate(() => localStorage.getItem('op1.academy.instrument.2'))
  await btn(p, 'Controls').click()
  await btn(p, 'No sound?').click()
  const d = p.getByRole('dialog', { name: 'Find the sound' })
  await expect(d.getByText(/No zero-level/)).toBeVisible()
  const unchanged = await before()
  await btn(p, 'Master outputs').click()
  await expect(d.getByText(/Example — Both output/)).toBeVisible()
  const clip = d.getByRole('group', { name: 'Signal flow animation' })
  await clip.getByLabel('Scrub screen loop').fill('590')
  await expect(clip).toContainText(/left and right|both sides/)
  await btn(p, 'Test browser audio').click()
  await expect(btn(p, 'Test browser audio')).toBeVisible()
  await p.setViewportSize({ width: 390, height: 860 })
  await btn(p, 'New recordings').click()
  await expect(d.getByText(/Old recordings can still play/)).toBeVisible()
  await expect(clip).toBeVisible()
  expect(await before()).toBe(unchanged)
  await btn(p, 'Volume knob').click()
  await d.getByLabel('Virtual volume', { exact: true }).fill('0')
  await expect(d.getByRole('status')).toContainText('Volume knob at zero')
  await btn(p, 'Test browser audio').click()
  await expect(btn(p, 'Test browser audio')).toBeVisible()
  await expect(d.getByLabel('Virtual volume', { exact: true })).toHaveValue('0')
})
test('@portable queue another section from the live tape, cancel, then jump in time', async ({
  ready: p,
}) => {
  await tab(p, 'Jam')
  await tool(p, 'Tape')
  await p.getByLabel('Loop length').selectOption('4')
  await btn(p, 'Loop from this bar').click()
  await btn(p, 'Play tape').click()
  await btn(p, 'Queue next loop').click()
  await expect(p.locator('.tape-loop.next')).toHaveCount(4)
  await expect(p.locator('.tape-cue')).toContainText('Up next')
  // Measure the actual styling across a change in digit count without
  // having to wait for a long loop or edit the running transport.
  const positions = await p.locator('.tape-cue').evaluate((row) => {
    const probe = row.cloneNode(true) as HTMLElement
    probe.style.cssText = 'visibility:hidden;position:absolute;width:' + row.clientWidth + 'px'
    row.after(probe)
    try {
      return ['In 120.0 s', 'In 10.9 s', 'In 9.9 s', 'In 1.1 s'].map((time) => {
        probe.querySelector('.micro')!.textContent = time
        const { x, y } = probe.querySelector('button')!.getBoundingClientRect()
        return [x, y].join(',')
      })
    } finally {
      probe.remove()
    }
  })
  expect(new Set(positions).size).toBe(1)
  await btn(p, 'Stay here').click()
  await expect(p.locator('.tape-loop.next')).toHaveCount(0)
  await btn(p, 'Queue next loop').click()
  await btn(p, 'Jump now').click()
  await expect(btn(p, 'Queue previous loop')).toBeEnabled()
  await expect(p.locator('.tape-loop.next')).toHaveCount(0)
  await btn(p, 'Queue previous loop').click()
  await expect(p.locator('.tape-loop.next')).toHaveCount(4)
  await p.locator('.stack .btn.ink').filter({ hasText: 'Stop' }).first().click()
  await expect(p.locator('.tape-loop.next')).toHaveCount(0)
})
