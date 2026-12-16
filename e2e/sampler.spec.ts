import { readFile } from 'node:fs/promises'
import { test, expect, btn, tab, tool, noOverflow } from './academy'
import { wave, decodeAIFF } from '../src/audio/files'
import { readPositions } from '../src/audio/aiff'
test('trim a long take, export an edited kit and restore every slice boundary', async ({ ready: p }) => {
  await tab(p, 'Jam')
  await tool(p, 'Sample')
  await btn(p, 'Drum · 12 s').click()
  const pcm = Float32Array.from({ length: 22050 * 19 }, (_, i) =>
    i > 22050 * 16 ? 0.24 * Math.sin((2 * Math.PI * i * 211) / 22050) : 0,
  )
  const initial = Buffer.from(await wave([pcm], 22050).arrayBuffer())
  const upload = p.getByLabel('Choose sample file')
  await upload.setInputFiles({ name: 'Tap on a can.wav', mimeType: 'audio/wav', buffer: initial })
  await p.getByLabel('Move selection').fill('7')
  const start = p.getByLabel('Excerpt start in seconds')
  await start.fill('17')
  await start.blur()
  await btn(p, 'Hear 2.0 s').click()
  await btn(p, 'Use selection').click()
  await expect(p.locator('.sample-editor')).toContainText('2.00 s')
  await p.getByText('Re-slice the kit').click()
  await p.getByLabel('Number of slices').selectOption('8')
  await btn(p, 'Split evenly').click()
  await p.getByRole('slider', { name: 'Pitch', exact: true }).fill('12')
  await btn(p, 'Reverse').click()
  await p.getByText('Take this sound to my OP-1').click()
  const event = p.waitForEvent('download')
  await btn(p, 'Print edited hits').click()
  const download = await event
  expect(download.suggestedFilename()).toBe('Taponacan.aif')
  const file = await readFile(await download.path())
  const bytes = new Uint8Array(file).buffer
  const { mono, rate } = decodeAIFF(bytes)
  expect(rate).toBe(44100)
  expect(mono.some((x) => x > 0.03)).toBeTruthy()
  const pos = readPositions(bytes, mono.length / rate)!
  expect(pos[0].end).toBeCloseTo(0.125 / 2.125, 3)
  expect(pos[1]).toEqual(pos[9])
  await upload.setInputFiles({ name: 'test.aif', mimeType: 'audio/aiff', buffer: file })
  await expect(p.locator('.sample-editor')).toContainText('test')
  await expect(p.locator('.sample-bank button')).toHaveCount(24)
  expect(Number(await p.getByLabel('Out point', { exact: true }).inputValue())).toBeCloseTo(pos[0].end, 3)
  await btn(p, 'Hear slice').click()
  await p.setViewportSize({ width: 375, height: 800 })
  await noOverflow(p, 'kit')
})
test('seek a practice station, hold Z to sample audio, release and play the new sound', async ({
  ready: p,
}) => {
  await p.addInitScript(() => {
    window.navigator.mediaDevices.getUserMedia = async () => {
      throw Error('No microphone allowed in this test')
    }
  })
  await p.reload()
  await tab(p, 'Jam')
  await tool(p, 'Sample')
  await p.getByRole('combobox', { name: 'Record from', exact: true }).selectOption('practice-radio')
  await btn(p, 'Tune in').click()
  await btn(p, 'Seek next').click()
  await expect(p.locator('.radio-tuner')).toContainText('Metal shop')
  await btn(p, 'Arm for key hold').click()
  await expect(btn(p, 'Start now')).toBeVisible()
  await p.keyboard.down('z')
  await expect(btn(p, 'Stop & load')).toBeVisible()
  await p.waitForTimeout(670)
  await p.keyboard.up('z')
  await expect(p.locator('.sample-editor')).toContainText('Metal shop')
  await expect(btn(p, 'Tune in')).toBeVisible()
  const event = p.waitForEvent('download')
  await btn(p, 'Download sample').click()
  const file = await readFile(await (await event).path())
  expect(file.length).toBeGreaterThan(20_000)
  expect(file.subarray(5000).some((v) => v !== 0)).toBeTruthy()
})
test('arming and cancelling the sampler closes the test microphone without saving a sound', async ({
  ready: p,
}) => {
  await p.evaluate(() => {
    const open = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices)
    navigator.mediaDevices.getUserMedia = async (constraints) => {
      const s = await open(constraints)
      Object.assign(window, { tracks: s.getTracks() })
      return s
    }
  })
  const state = () =>
    p.evaluate(() => (window as unknown as { tracks: MediaStreamTrack[] }).tracks?.[0].readyState)
  await tab(p, 'Jam')
  await tool(p, 'Sample')
  await btn(p, 'Arm for key hold').click()
  await expect(btn(p, 'Start now')).toBeVisible()
  await expect.poll(state).toBe('live')
  await p.locator('.sampler').getByRole('button', { name: 'Cancel', exact: true }).click()
  await expect.poll(state).toBe('ended')
  await expect(p.locator('.sample-editor')).toHaveCount(0)
  await btn(p, 'Record sample').click()
  await expect(btn(p, 'Stop & load')).toBeVisible()
  await p.waitForTimeout(470)
  await btn(p, 'Stop & load').click()
  await expect(p.locator('.sample-editor')).toContainText('Found sound')
  await expect.poll(state).toBe('ended')
})
test('@portable copy a virtual tape recording into a drum kit and pitch it without clearing the tape', async ({
  ready: p,
}) => {
  await tab(p, 'Jam')
  await tool(p, 'Tape')
  const pcm = Float32Array.from(
    { length: 44100 },
    (_, i) => 0.24 * Math.sin((2 * Math.PI * i * 330) / 44100),
  )
  const buffer = Buffer.from(await wave([pcm], 44100).arrayBuffer())
  await btn(p, 'Files & backup').click()
  await p.getByLabel('Import audio at').setInputFiles({ name: 'Shelf.wav', mimeType: 'audio/wav', buffer })
  await p.getByRole('dialog').getByRole('button', { name: 'Confirm' }).click()
  await expect(p.getByRole('dialog')).toContainText('Imported to track 1')
  await p.keyboard.press('Escape')
  await expect(p.locator('.take-region')).toHaveCount(1)
  await p.getByText('Turn Tape into a sample').click()
  await btn(p, 'Copy to Drum · 12 s').click()
  await expect(p.locator('.sample-editor')).toContainText('1.00 s')
  await p.getByRole('slider', { name: 'Pitch', exact: true }).fill('-4')
  await tool(p, 'Tape')
  await expect(p.locator('.take-region')).toHaveCount(1)
  await p.getByText('Turn Tape into a sample').click()
  await btn(p, 'Copy to Synth · 6 s').click()
  await expect(p.locator('.sample-editor')).toContainText('1.00 s')
  await tool(p, 'Tape')
  await btn(p, 'Crank record').click()
  await expect(p.locator('.tape-editor')).toContainText('CRANK')
  await btn(p, 'Slow turn').click()
  await expect(p.locator('.tape-position')).toHaveText('00:00.10')
  await btn(p, 'Crank record').click()
  await expect(p.locator('.tape-editor')).not.toContainText('CRANK')
})
test('@portable the starter kit is an editable recording even before importing a sound', async ({
  ready: p,
}) => {
  await tab(p, 'Jam')
  await tool(p, 'Sample')
  await btn(p, 'Drum · 12 s').click()
  await p.getByLabel('Destination sound slot').selectOption('0')
  await btn(p, 'Edit this kit').click()
  const view = p.locator('.sample-editor')
  await expect(view).toContainText('Studio kit')
  await expect(view).toContainText('12.00 s')
  await expect(view.locator('.sample-bank button')).toHaveCount(24)
  await view.locator('.sample-bank button').nth(2).click()
  await expect(view).toContainText('slice 3')
  await btn(p, 'Reverse').click()
  await btn(p, 'Hear slice').click()
  await btn(p, 'Save sound').click()
  await noOverflow(p, 'starter kit')
})
