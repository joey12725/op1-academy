import { readFile } from 'node:fs/promises'
import { test, expect, btn, tab, tool, noOverflow } from './academy'
import { wave, decodeAIFF } from '../src/audio/files'
import { readPositions, readSynth, aiff } from '../src/audio/aiff'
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
test('load a loop once and sample it on the Drum panel after reload, with no dialog or mic', async ({
  ready: p,
}) => {
  await p.addInitScript(() => {
    navigator.mediaDevices.getUserMedia = async () => {
      document.documentElement.dataset.unexpectedMic = 'yes'
      throw Error('No microphone allowed in this test')
    }
  })
  await tab(p, 'Jam')
  await btn(p, 'Settings').click()
  await btn(p, 'Sampler').click()
  const pcm = Float32Array.from({ length: 8000 }, (_, i) => 0.35 * Math.sin((2 * Math.PI * 440 * i) / 8000))
  await p.getByLabel('Load line-in audio file').setInputFiles({
    name: 'Kitchen bell.wav',
    mimeType: 'audio/wav',
    buffer: Buffer.from(await wave([pcm], 8000).arrayBuffer()),
  })
  await btn(p, 'Use loop').click()
  await expect(p.locator('.line-source .success')).toContainText('Connected')
  await p.keyboard.press('Escape')
  await p.reload()
  const tap = (id: string) => btn(p, 'Instrument ' + id).evaluate((b) => (b as HTMLButtonElement).click())
  await tap('Drum')
  await tap('Mic / input')
  await expect(p.locator('.scene-info')).toContainText('Hold a key to sample')
  await expect(p.locator('dialog[open]')).toHaveCount(0)
  await p.waitForTimeout(1200)
  await p.keyboard.down('z')
  await expect(p.locator('.scene-info')).toContainText('Recording')
  await p.waitForTimeout(370)
  await p.keyboard.up('z')
  await expect(btn(p, 'Unplug line cable')).toHaveCount(0)
  await tap('Mic / input')
  await expect(p.locator('.scene-info')).toContainText('Kitchen bell')
  await tap('Mic / input')
  await expect(p.locator('dialog[open]')).toHaveCount(0)
  await expect(p.locator('html')).not.toHaveAttribute('data-unexpected-mic', 'yes')
  await tool(p, 'Sample')
  await expect(p.locator('.sample-editor')).toContainText('Kitchen bell')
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
  await btn(p, 'Settings').click()
  await btn(p, 'Sampler').click()
  await p.getByRole('combobox', { name: 'Input source', exact: true }).selectOption('0')
  await p.keyboard.press('Escape')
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
test('@portable animated sample marker edits copy only to the intended kit key and can be undone', async ({
  ready: p,
}) => {
  await tab(p, 'Jam')
  await tool(p, 'Sample')
  await btn(p, 'Drum · 12 s').click()
  await p.getByLabel('Destination sound slot').selectOption('0')
  await btn(p, 'Edit this kit').click()
  const view = p.locator('.sample-editor')
  await view.locator('.sample-bank button').nth(2).click()
  const left = view.getByLabel('In point', { exact: true })
  const before = await left.inputValue()
  await btn(p, 'Animate this sample').click()
  const box = p.locator('dialog').last()
  await box.getByText('My sample · 12.00 s · this tab').click()
  const hit = box.getByRole('group', { name: 'Detected attacks' }).locator('button').nth(6)
  await hit.click()
  const apply = box.getByRole('button', { name: /Use on virtual G3/ })
  await expect(apply).toBeEnabled()
  await noOverflow(p, 'animated kit')
  await apply.click()
  await expect(apply).toBeDisabled()
  await expect(left).not.toHaveValue(before)
  await p.keyboard.press('Escape')
  await view.locator('.sample-bank button').nth(0).click()
  await expect(left).toHaveValue('0')
  await view.locator('.sample-bank button').nth(2).click()
  await btn(p, 'Animate this sample').click()
  await box.getByText('My sample · 12.00 s · this tab').click()
  await box.getByRole('button', { name: 'Undo sample change' }).click()
  await expect(left).toHaveValue(before)
})
test('@portable keep an A4 sample in tune and restore its sustain loop across a file round trip', async ({
  ready: p,
}) => {
  const pcm = Float32Array.from({ length: 44100 }, (_, i) => 0.4 * Math.sin((2 * Math.PI * i) / 100))
  const knobs = [0, 1365, 4096, 32767, 12000, 10923, 0, 8192]
  const blob = aiff(pcm, { type: 'sampler', base_freq: 440, synth_version: 2, knobs })
  await tab(p, 'Jam')
  await tool(p, 'Sample')
  await btn(p, 'Synth · 6 s').click()
  await p.getByLabel('Choose sample file').setInputFiles({
    name: 'Bowl.aif',
    mimeType: 'audio/aiff',
    buffer: Buffer.from(await blob.arrayBuffer()),
  })
  const editor = p.locator('.sample-editor')
  await expect(editor).toContainText('A4 plays the original pitch')
  await btn(p, 'Hear note').click()
  await editor.getByText('Take this sound to my OP-1').click()
  const [file] = await Promise.all([p.waitForEvent('download'), btn(p, 'Export trimmed sample').click()])
  const bytes = new Uint8Array(await readFile(await file.path())).buffer
  const settings = readSynth(bytes, 1)
  expect(settings?.sampleRoot).toBeCloseTo(69, 4)
  expect(settings?.sampleWindow[1]).toBeCloseTo(0.25, 5)
  expect(settings?.sampleWindow[2]).toBeCloseTo(0.75, 5)
  expect(decodeAIFF(bytes).mono).toHaveLength(44100)
  await p.reload()
  await tab(p, 'Jam')
  await tool(p, 'Sample')
  await btn(p, 'Synth · 6 s').click()
  await expect(editor).toContainText('A4 plays the original pitch')
})
