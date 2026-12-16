import type { Page } from '@playwright/test'
import { test, expect, btn, tab, noOverflow, instrumentKey } from './academy'
import { fakeMidi } from './midi'
import { ensembleFile, scoreFile, invented, soloLine } from '../tests/music-example'
import { wave } from '../src/audio/files'

const sheet = (p: Page) => p.locator('dialog.lesson-sheet')
const choose = (p: Page, name: string) => sheet(p).getByRole('button', { name, exact: true })
const click = (p: Page, name: string) => choose(p, name).click()
const stage = (p: Page, index: number) => p.locator('nav.stages button').nth(index).click()
async function ask(p: Page, text: string) {
  const input = p.getByLabel('Ask Astra', { exact: true })
  await input.fill(text)
  await input.press('Enter')
  await expect(sheet(p)).toBeVisible()
}
async function teacher(p: Page, audio = true) {
  const calls: Record<string, unknown>[] = []
  await p.route('**/api/status', (r) =>
    r.fulfill({ json: { teacher: true, audio, mode: audio ? 'api' : 'chatgpt', model: 'test' } }),
  )
  await p.route('**/api/lesson', (r) => {
    const input = r.request().postDataJSON()
    calls.push(input)
    return r.fulfill({
      json:
        input.action === 'listen'
          ? {
              focuses: [
                { role: 'Melody', idea: 'Catch the last two low notes.', from: 3, to: 4, basis: 'heard' },
                { role: 'Drums', idea: 'One second, two attacks.', from: 1, to: 2, basis: 'both' },
              ],
            }
          : {
              ...invented,
              ...(input.target ? { phrase: undefined } : {}),
              ...(input.action === 'revise'
                ? { outline: { ...invented.outline, listen: 'Tap once at the end.' } }
                : {}),
            },
    })
  })
  await p.reload()
  await expect(p.locator('.loading-device')).toHaveCount(0)
  return calls
}

test('@portable create from an idea, listen first, play slowly and reopen a saved revision', async ({
  ready: p,
}) => {
  const requests = await teacher(p)
  await ask(p, 'Make a lesson about a bass line with silence before the drop')
  const d = sheet(p)
  await expect(choose(p, 'Bass')).toHaveAttribute('aria-pressed', 'true')
  expect(requests.length).toBe(0)
  await click(p, 'Create & save with Astra')
  await expect(choose(p, 'Start lesson')).toBeVisible()
  expect(requests).toMatchObject([{ action: 'create', role: 'Bass' }])
  await expect(d).toContainText('Original exercise')
  await click(p, 'Start lesson')
  await expect(p.locator('h1')).toContainText(invented.outline.title)
  await expect(p.locator('.lane')).toHaveCount(0)
  await btn(p, 'Hear full phrase').click()
  await expect(p.locator('.listen-first progress')).not.toHaveAttribute('value', '0')
  await btn(p, 'Tap along').click()
  await btn(p, 'Find the keys').click()
  await expect(p.locator('.lane')).toBeVisible()
  await expect(btn(p, 'Practice speed · 68')).toHaveAttribute('aria-pressed', 'true')
  await btn(p, 'Song speed · 95').click()
  await stage(p, 1)
  await expect(btn(p, 'Song speed · 95')).toHaveAttribute('aria-pressed', 'true')
  await btn(p, 'See the OP-1 steps').click()
  await btn(p, 'Enter the notes').click()
  await expect(p.locator('.my-panel canvas').first()).toBeVisible()
  await btn(p, 'Listen & edit').click()
  await click(p, 'Edit notes')
  await d.getByLabel('OP-1 key', { exact: true }).selectOption('62')
  await click(p, 'Save revision')
  await expect(d).toContainText('v2')
  await click(p, 'Start lesson')
  await p.reload()
  await expect(p.locator('h1')).toContainText('Answer with a gap')
  await btn(p, 'Find the keys').click()
  await btn(p, 'Listen & edit').click()
  await click(p, 'Edit notes')
  await expect(d.getByLabel('OP-1 key', { exact: true })).toHaveValue('62')
  await d.getByText('Rename, revise or copy', { exact: true }).click()
  await d.getByLabel('Lesson name').fill('My first answer')
  await click(p, 'Save revision')
  await expect(d).toContainText('My first answer')
  await expect(d).toContainText('v2')
  await d.getByText('Rename, revise or copy', { exact: true }).click()
  await click(p, 'Undo last edit')
  await expect(d).toContainText(invented.outline.title)
  expect(requests).toHaveLength(1)
})
test('@portable song search opens a ranked MIDI file, preserves the bar across roles, switches to drums and restores on another device', async ({
  ready: p,
}) => {
  const d = sheet(p),
    searches: unknown[] = []
  await p.route('**/api/find-midi', (r) => {
    searches.push(r.request().postDataJSON())
    return r.fulfill({
      json: { matches: [{ id: 23, name: 'X · Glass Train', page: 'glass-train', match: 'title' }] },
    })
  })
  await p.route('**/api/midi-file', (r) =>
    r.fulfill({ body: Buffer.from(scoreFile()), contentType: 'audio/midi' }),
  )
  await ask(p, 'I want to learn how to play Glass Train by Surprise')
  await expect(d.getByLabel('Song title')).toHaveValue('Glass Train')
  expect(searches).toHaveLength(0)
  await click(p, 'Find arrangements')
  await d.getByRole('button', { name: /X · Glass Train/ }).click()
  expect(searches).toEqual([{ title: 'Glass Train', artist: 'Surprise' }])
  const track = d.getByLabel('Instrument part')
  await expect(track).toHaveValue('0')
  await click(p, 'Hear score part')
  await click(p, 'Hear OP-1 study')
  await expect(choose(p, 'Hear score part')).toHaveAttribute('aria-pressed', 'false')
  await expect(choose(p, 'Hear OP-1 study')).toHaveAttribute('aria-pressed', 'true')
  await click(p, 'Hear OP-1 study')
  await d.getByLabel('Bars to practice').selectOption('1')
  await d.getByLabel('Start bar').fill('2')
  await d.getByLabel('Start bar').blur()
  await click(p, 'Sound')
  await expect(track).toHaveValue('0')
  await expect(d.getByLabel('Start bar')).toHaveValue('2')
  await click(p, 'Drums')
  await expect(track).toHaveValue('1')
  await expect(d.getByLabel('Start bar')).toHaveValue('2')
  await expect(d.getByRole('alert')).toContainText('No notes')
  await click(p, 'First notes · bar 1')
  await click(p, 'Save locally without AI')
  await expect(d).toContainText('MIDI arrangement')
  await click(p, 'Start lesson')
  await expect(p.locator('h1')).toContainText('Drums')
  await tab(p, 'My takes')
  await p.getByText('Back up or restore', { exact: true }).click()
  const [download] = await Promise.all([p.waitForEvent('download'), btn(p, 'Download backup').click()])
  const other = await p.context().browser()!.newPage()
  try {
    const origin = new URL(p.url()).origin
    await other.route('**/*', (r) =>
      r
        .request()
        .url()
        .startsWith(origin + '/') || r.request().url().startsWith('blob:')
        ? r.continue()
        : r.abort(),
    )
    await other.goto(origin)
    await tab(other, 'My takes')
    await other.getByText('Back up or restore', { exact: true }).click()
    await other.getByLabel('Choose an OP1 Academy backup').setInputFiles(await download.path())
    await expect(other.locator('.backup-panel')).toContainText('1 personal lesson')
    await btn(other, 'Add to my library').click()
    await expect(other.locator('.backup-panel')).toContainText('Restored')
    await tab(other, 'Course')
    await other.getByRole('button', { name: /My lessons · 1/ }).click()
    await sheet(other)
      .getByRole('button', { name: /Glass Train.*Drums/ })
      .click()
    await click(other, 'Start lesson')
    await expect(other.locator('h1')).toContainText('bar 1')
  } finally {
    await other.context().close()
  }
})

test('@portable time-linked video lesson reviews an excerpt locally before the explicit send and ear check', async ({
  ready: p,
}) => {
  test.setTimeout(55000)
  const calls = await teacher(p)
  const d = sheet(p)
  await ask(p, 'Teach me this melody https://youtu.be/abc12345678?t=1m20s')
  await expect(d.getByLabel('YouTube time')).toHaveValue(/^(?:80|1:20)$/)
  await d.getByLabel('Video or audio file').setInputFiles({
    name: 'bell.wav',
    mimeType: 'audio/wav',
    buffer: Buffer.from(await wave([soloLine()], 24000).arrayBuffer()),
  })
  await expect(d).toContainText('Possible solo line')
  await expect(d.getByLabel(/Use these notes/)).not.toBeChecked()
  await d.getByLabel(/Use these notes/).check()
  await d.getByLabel('Keep this audio excerpt', { exact: false }).check()
  expect(calls).toHaveLength(0)
  await click(p, 'Create & save with Astra')
  await expect(d).toContainText('Heard audio')
  expect(calls).toHaveLength(1)
  expect(calls[0].audio).toMatch(/^data:audio\/wav;base64,/)
  expect(JSON.stringify(calls[0])).not.toContain('abc12345678')
  expect((calls[0].target as typeof invented.phrase).hits.map((n) => n.note)).toEqual([
    60, 64, 67, 72, 67, 64, 62, 60,
  ])
  await expect(choose(p, 'Sounds close')).toBeDisabled()
  await click(p, 'Hear clip')
  await expect(choose(p, 'Hear clip')).toHaveAttribute('aria-pressed', 'false', { timeout: 11000 })
  await expect(choose(p, 'Sounds close')).toBeDisabled()
  await click(p, 'Hear OP-1 study')
  await expect(choose(p, 'Sounds close')).toBeEnabled({ timeout: 10000 })
  await click(p, 'Sounds close')
  await expect(d).toContainText('You marked this version')
  await click(p, 'Start lesson')
  await p.reload()
  await expect(btn(p, 'Hear clip')).toBeVisible()
  await btn(p, 'Find the keys').click()
  await expect(btn(p, 'Check by ear')).toHaveCount(0)
  expect(calls).toHaveLength(1)
})
test('@portable sound compares one control in place. Arrangement plays the same lesson loop in Jam', async ({
  ready: p,
}) => {
  const calls = await teacher(p)
  await ask(p, 'Create a lesson on designing a pluck')
  await click(p, 'Sound')
  await click(p, 'Create & save with Astra')
  await click(p, 'Start lesson')
  await stage(p, 1)
  const attack = p.locator('.my-dial input')
  await expect(p.locator('.lane')).toHaveCount(0)
  const initial = await attack.inputValue()
  await attack.fill('39')
  await expect(attack).toHaveValue('39')
  await btn(p, 'A · Original sound').click()
  await btn(p, 'B · My sound').click()
  await expect(btn(p, 'A · Original sound')).toBeVisible()
  await btn(p, 'Practice the notes').click()
  await btn(p, 'Start practice').click()
  await p.locator('.practice-controls').getByRole('button', { name: 'Stop', exact: true }).first().click()
  await btn(p, 'Back to Sound').click()
  await expect(attack).toHaveValue('39')
  await btn(p, 'Reset sound').click()
  await expect(attack).toHaveValue(initial)
  await stage(p, 2)
  await ask(p, 'Create a lesson on arrangement')
  await click(p, 'Arrangement')
  await click(p, 'Create & save with Astra')
  await click(p, 'Start lesson')
  await stage(p, 1)
  await expect(p.locator('.lane')).toHaveCount(0)
  await btn(p, 'B · Leave and return').click()
  await expect(p.locator('.study-sections [aria-current]')).toHaveText('Groove')
  await btn(p, 'Shape this loop').click()
  await expect(p).toHaveURL(/#jam$/)
  await expect(p.getByText(/Part of Answer with a gap/)).toBeVisible()
  expect(calls).toHaveLength(2)
})
test('narrow layout, tab-audio failure and an opt-in recording of the learner’s own played keys', async ({
  ready: p,
}) => {
  test.setTimeout(65000)
  await p.evaluate(() => {
    const canvas = document.createElement('canvas')
    const stream = canvas.captureStream()
    Object.assign(window, { fakeTab: stream })
    Object.defineProperty(navigator.mediaDevices, 'getDisplayMedia', {
      configurable: true,
      value: async () => stream,
    })
  })
  await ask(p, 'Make a lesson on this video https://youtu.be/abcdefghijk')
  await click(p, 'Record a tab')
  await expect(sheet(p)).toContainText('no audio track')
  expect(await p.evaluate(() => Reflect.get(window, 'fakeTab').getVideoTracks()[0].readyState)).toBe(
    'ended',
  )
  await p.setViewportSize({ width: 390, height: 844 })
  await noOverflow(p, 'Video picker')
  await click(p, 'Song or MIDI')
  await sheet(p)
    .getByLabel('MIDI or score file')
    .setInputFiles({ name: 'melody.mid', mimeType: 'audio/midi', buffer: Buffer.from(scoreFile()) })
  await noOverflow(p, 'MIDI picker')
  await click(p, 'Save locally without AI')
  await expect(choose(p, 'Start lesson')).toBeVisible()
  await noOverflow(p, 'Personal lesson')
  await click(p, 'Start lesson')
  await noOverflow(p, 'Ear warm-up')
  await p.setViewportSize({ width: 1440, height: 960 })
  await stage(p, 2)
  await p
    .locator('.practice-controls')
    .getByRole('button', { name: /Record (A|take)/i })
    .first()
    .click()
  await expect(p.locator('.recording-bar')).toContainText('Recording', { timeout: 11000 })
  await instrumentKey(p, 'z')
  await instrumentKey(p, 'x')
  await btn(p, 'Stop').first().click()
  await expect(p.locator('.take-preview')).toBeVisible()
  await btn(p, 'Build a lesson from this take').click()
  await expect(sheet(p)).toContainText('Your key presses')
  await expect(sheet(p)).toContainText('2 notes')
  await click(p, 'Save locally without AI')
  await expect(sheet(p)).toContainText('Your key presses')
})
test('a captured music tab stops after review and only selected media goes to the request', async ({
  ready: p,
}) => {
  test.setTimeout(48000)
  const calls = await teacher(p)
  const d = sheet(p)
  await mockMusicTab(p)
  await ask(p, 'Teach me this sound https://youtu.be/abcd1234def?t=39')
  await click(p, 'Record a tab')
  await expect(choose(p, 'Stop & review')).toBeVisible()
  await p.waitForTimeout(2100)
  await click(p, 'Stop & review')
  const frames = d.locator('.my-frames button')
  await expect(frames.nth(2)).toBeVisible({ timeout: 11000 })
  const length = await frames.count()
  // The marker moves at 1 px per 15ms. Check the actual image contents
  // against the intervals in the visible timestamp strip.
  const points = await frames.evaluateAll(async (buttons) =>
    Promise.all(
      buttons.map(async (button) => {
        const img = button.querySelector('img')!
        await img.decode()
        const canvas = document.createElement('canvas')
        canvas.width = 480
        canvas.height = 240
        const ctx = canvas.getContext('2d')!
        ctx.drawImage(img, 0, 0, 480, 240)
        const pixels = ctx.getImageData(0, 125, 480, 1).data
        let x = 0
        while (x < 480 && pixels[x * 4] < 180) x++
        return { x, time: parseFloat(button.textContent!) }
      }),
    ),
  )
  for (const [i, pt] of points.entries()) {
    expect(pt.x).toBeLessThan(480)
    if (i) expect(pt.x).toBeGreaterThan(points[i - 1].x)
    expect(Math.abs((pt.x - points[0].x) * 0.015 - (pt.time - points[0].time))).toBeLessThan(0.26)
  }
  expect(await p.evaluate(() => Reflect.get(window, 'testStream').active)).toBe(false)
  await frames.first().click()
  const first = await frames.first().locator('img').getAttribute('src')
  await d.getByLabel('YouTube time').fill('1:')
  await expect(choose(p, 'Create & save with Astra')).toBeDisabled()
  await d.getByLabel('YouTube time').fill('1:14')
  await expect(frames.first()).toHaveAttribute('aria-pressed', 'false')
  await expect(choose(p, 'Create & save with Astra')).toBeEnabled()
  expect(calls).toHaveLength(0)
  await click(p, 'Create & save with Astra')
  await expect(choose(p, 'Start lesson')).toBeVisible()
  expect(calls).toHaveLength(1)
  const input = calls[0]
  expect(input.audio).toMatch(/^data:audio\/wav;base64,/)
  expect(input.frames).toHaveLength(length - 1)
  expect(JSON.stringify(input)).not.toContain(first)
  expect(JSON.stringify(input)).not.toContain('abcd1234def')
  expect(JSON.stringify(input)).not.toContain('data:video')
  await d.getByText('Rename, revise or copy', { exact: true }).click()
  await d.getByLabel('Revise with Astra').fill('Ask me to tap on the last sound.')
  await click(p, 'Preview new instructions')
  await expect(choose(p, 'Save revision')).toBeVisible()
  expect(calls).toHaveLength(2)
  expect(calls[1]).toMatchObject({ action: 'revise', role: 'Sound' })
  expect(calls[1].audio).toBeUndefined()
  expect(calls[1].frames).toBeUndefined()
  await click(p, 'Save revision')
  await expect(d).toContainText('v1')
  await click(p, 'Start lesson')
  await expect(p.locator('.listen-first')).toContainText('Tap once at the end')
  await p.reload()
  await expect(btn(p, 'Hear full phrase')).toBeVisible()
  await expect(btn(p, 'Hear clip')).toHaveCount(0)
})
test('@portable ChatGPT setup uses local note evidence without uploading audio', async ({ ready: p }) => {
  const calls = await teacher(p, false)
  await ask(p, 'Create a lesson from this video https://youtu.be/abc12345678')
  const d = sheet(p)
  await d.getByLabel('Video or audio file').setInputFiles({
    name: 'notes.wav',
    mimeType: 'audio/wav',
    buffer: Buffer.from(await wave([soloLine()], 24000).arrayBuffer()),
  })
  await expect(d).toContainText('Possible solo line')
  await expect(d).toContainText('This connection cannot send music')
  await expect(d.getByLabel('Share the selected audio with Astra')).toHaveCount(0)
  await click(p, 'Create & save with Astra')
  await expect(d).toContainText('Local pitch estimate')
  expect(calls).toHaveLength(1)
  expect(calls[0].audio).toBeUndefined()
  expect(calls[0].observations).toBeUndefined()
  await click(p, 'Start lesson')
  await btn(p, 'Tap along').click()
  await p.waitForTimeout(275)
  await btn(p, 'Tap along').click()
  await btn(p, 'Hear my taps').click()
  await expect(p.locator('.listen-first')).toContainText('Did the spaces sound', { timeout: 7500 })
  await btn(p, 'Find the keys').click()
  await expect(btn(p, 'Check by ear')).toBeVisible()
  await stage(p, 1)
  await expect(btn(p, 'Check by ear')).toBeVisible()
  expect(calls).toHaveLength(1)
})
test('a completed visit can return by ear, keep a new take and name a reused detail', async ({
  ready: p,
}) => {
  test.setTimeout(63000)
  const calls = await teacher(p)
  await ask(p, 'Make a lesson on playing a simple three-note melody')
  await click(p, 'Create & save with Astra')
  await click(p, 'Start lesson')
  await stage(p, 3)
  await btn(p, 'Finish session').click()
  await p.locator('.finish-card').getByRole('button', { name: 'My lessons' }).click()
  const saved = sheet(p).getByRole('button', { name: /Answer with a gap/ })
  await expect(saved).toContainText('Visited')
  await saved.click()
  await click(p, 'Try it from memory')
  await expect(p.locator('.lane')).toContainText('Follow by ear')
  await btn(p, 'Use it in a new idea').click()
  await expect(btn(p, 'Used it in new music')).toHaveCount(0)
  await btn(p, 'Try a different sound').click()
  await btn(p, 'Record eight bars').click()
  await expect(p.getByRole('button', { name: /Stop · bar/ })).toBeVisible({ timeout: 10500 })
  await instrumentKey(p, 'z')
  await instrumentKey(p, 'x')
  await p.waitForTimeout(280)
  await p.getByRole('button', { name: /Stop · bar/ }).click()
  await p.locator('.take-preview').getByLabel('Name this take').fill('Different ending')
  await btn(p, 'Save take').click()
  await expect(btn(p, 'Used it in new music')).toBeDisabled()
  await p.getByPlaceholder(/I kept the rhythm/).fill('Kept the space between the last two sounds.')
  await btn(p, 'Used it in new music').click()
  await tab(p, 'Course')
  await p.getByRole('button', { name: /My lessons · 1/ }).click()
  await expect(saved).toContainText('Used in new music')
  await saved.click()
  await click(p, 'Start over')
  await stage(p, 3)
  await expect(p.locator('.expand-take')).toContainText('Different ending')
  expect(calls).toHaveLength(1)
})
test('@portable hear a song in context, take out the lead and keep three other instruments on this device', async ({
  ready: p,
}) => {
  const calls = await teacher(p)
  await ask(p, 'Teach me Turn by Our Band')
  const d = sheet(p)
  await d
    .getByLabel('MIDI or score file')
    .setInputFiles({ name: 'Turns.mid', mimeType: 'audio/midi', buffer: Buffer.from(ensembleFile()) })
  await expect(d.getByLabel('Instrument part')).toHaveValue('0')
  await expect(d.locator('.listen-band')).toContainText('drums and bass')
  await click(p, 'Everyone')
  await expect(choose(p, 'Everyone')).toHaveAttribute('aria-pressed', 'true')
  await click(p, 'Just my part')
  await click(p, 'Without me')
  await expect(choose(p, 'Without me')).toHaveAttribute('aria-pressed', 'true')
  await click(p, 'Stop song preview')
  await d.getByText('Choose other parts', { exact: false }).first().click()
  await d.getByRole('checkbox', { name: /Chords/ }).check()
  await expect(d.getByRole('checkbox', { name: /Double/ })).toBeDisabled()
  await p.setViewportSize({ width: 390, height: 820 })
  await noOverflow(p, 'Choosing parts')
  await click(p, 'Create & save with Astra')
  await expect(choose(p, 'Start lesson')).toBeVisible()
  expect(calls).toHaveLength(1)
  expect(JSON.stringify(calls)).not.toMatch(/companions|Bounce|Pocket|Double|\bChords\b/)
  await click(p, 'Start lesson')
  await expect(p.locator('.listen-first')).toContainText('drums, bass, and chords')
  await noOverflow(p, 'Listen with a band')
  await p.reload()
  await expect(p.locator('.listen-first')).toContainText('drums, bass, and chords')
  await stage(p, 1)
  await expect(btn(p, 'Song tracks on')).toBeVisible()
  await p.getByText('Band level & parts').click()
  await p.getByLabel('Band level', { exact: true }).fill('35')
  const bass = p.locator('.band-practice').getByRole('button', { name: /Bounce/ })
  await bass.click()
  await expect(bass).toHaveAttribute('aria-pressed', 'false')
  await btn(p, 'Song tracks on').click()
  await noOverflow(p, 'Play with the band')
  await stage(p, 2)
  await btn(p, 'Song tracks off').click()
  await p.getByText('Band level & parts').click()
  await expect(bass).toHaveAttribute('aria-pressed', 'false')
  await expect(p.getByLabel('Band level', { exact: true })).toHaveValue('35')
  await expect(p.getByLabel('Record the backing too')).not.toBeChecked()
  await expect(p.getByLabel('Recording length')).toHaveValue('2')
  await noOverflow(p, 'Make a variation')
  await btn(p, 'Listen & edit').click()
  await d.getByText('Learn one of the other parts').click()
  await d.getByRole('button', { name: /Drums · Pocket/ }).click()
  await expect(d).toContainText('Your saved passage')
  await expect(choose(p, 'Drums')).toHaveAttribute('aria-pressed', 'true')
  await expect(d.locator('.listen-band')).toContainText('bass, chords, and melody')
  await click(p, 'Save locally without AI')
  await expect(d).toContainText('From your saved bars')
  expect(calls).toHaveLength(1)
})
test('the missing part is played by the student and becomes track one of a four-layer arrangement', async ({
  ready: p,
}) => {
  test.setTimeout(65000)
  const midi = await fakeMidi(p)
  await p.getByRole('switch', { name: /Send backing notes to hardware/ }).click()
  await midi.close()
  await btn(p, 'I have a loop').click()
  await p.getByLabel('My prediction').fill('Keep the kitchen drum loop.')
  await tab(p, 'Practice')
  await ask(p, 'Teach me Turn by Our Band')
  const d = sheet(p)
  await d
    .getByLabel('MIDI or score file')
    .setInputFiles({ name: 'Turn.mid', mimeType: 'audio/midi', buffer: Buffer.from(ensembleFile()) })
  await d.getByText('Choose other parts', { exact: false }).first().click()
  await d.getByRole('checkbox', { name: /Chords/ }).check()
  await click(p, 'Save locally without AI')
  await click(p, 'Start lesson')
  await stage(p, 1)
  await expect(btn(p, 'Practice speed · 108')).toHaveAttribute('aria-pressed', 'true')
  await btn(p, 'Hear demo').click()
  await expect(btn(p, 'Stop demo')).toBeVisible()
  await p.waitForTimeout(550)
  await btn(p, 'Stop demo').click()
  await stage(p, 2)
  await expect(p.getByLabel('Record the backing too')).not.toBeChecked()
  await p
    .locator('.practice-controls')
    .getByRole('button', { name: /Record (A|take)/i })
    .first()
    .click()
  await expect(p.locator('.recording-bar')).toContainText('Recording', { timeout: 11000 })
  for (const key of ['z', 'x', 'c', 'v', 'b', 'v', 'x', 'z']) await instrumentKey(p, key)
  await expect(p.getByLabel('Name this take')).toBeVisible({ timeout: 10500 })
  await p.getByLabel('Name this take').fill('My own answer')
  await btn(p, 'Save take').click()
  expect((await midi.traffic()).filter((m) => (m[0] & 240) === 144 && m[2] > 0)).toEqual([])
  await stage(p, 3)
  await expect(p.getByLabel('First layer in Arrange')).toContainText('My own answer')
  await expect(p.locator('.song-arrange')).toContainText('saved sketches')
  await btn(p, 'Arrange these parts').click()
  await expect(p.getByText('Which part leaves at bar 3?')).toBeVisible({ timeout: 12000 })
  await expect(btn(p, 'You')).toBeVisible()
  await btn(p, 'Bass').click()
  expect(
    await p.evaluate(() => JSON.parse(localStorage.getItem('op1.academy.arrangementIndex') ?? '[]').length),
  ).toBe(1)
  await p.locator('.arrange-stages button').nth(2).click()
  await p.locator('.section-transfer summary').click()
  await btn(p, 'Add sketch to virtual Tape').click()
  await expect(p.locator('.section-labels')).toContainText('T1 You')
  await expect(p.locator('.section-labels')).toContainText('T4 Chords')
  await btn(p, 'Open Tape').click()
  await expect(p.locator('.take-region')).toHaveCount(11)
})
test('@portable find score parts from a YouTube title, keeping the listening bookmark independent of the MIDI clock', async ({
  ready: p,
}) => {
  const sent: Record<string, unknown>[] = []
  await p.route('**/api/video-title', (route) => {
    sent.push(route.request().postDataJSON())
    return route.fulfill({ json: { title: 'Surprise - Glass Train (Official Video)' } })
  })
  await p.route('**/api/find-midi', (route) => {
    sent.push(route.request().postDataJSON())
    return route.fulfill({
      json: {
        matches: [{ name: 'Glass Train · bass and drums', id: 2, page: 'glass-train', match: 'title' }],
      },
    })
  })
  await p.route('**/api/midi-file', (r) =>
    r.fulfill({ body: Buffer.from(ensembleFile()), contentType: 'audio/midi' }),
  )
  await ask(p, 'Make a lesson about the drums in https://youtu.be/abc12345678?t=1m14s')
  const d = sheet(p)
  await click(p, 'Find MIDI by title')
  await expect(d.getByLabel('Song title')).toHaveValue('Glass Train')
  await expect(d.getByPlaceholder('Artist or composer')).toHaveValue('Surprise')
  expect(sent).toEqual([{ video: 'abc12345678' }])
  await expect(d.locator('iframe')).toHaveCount(0)
  await click(p, 'Find arrangements')
  await d.getByRole('button', { name: /Glass Train · bass/ }).click()
  expect(sent[1]).toEqual({ title: 'Glass Train', artist: 'Surprise' })
  await expect(choose(p, 'Drums')).toHaveAttribute('aria-pressed', 'true')
  await expect(d.getByLabel('Start bar')).toHaveValue('1')
  await click(p, 'Save locally without AI')
  await expect(d.getByRole('link', { name: 'Open on YouTube' })).toHaveAttribute(
    'href',
    /abc12345678&t=74s$/,
  )
  await expect(d.getByRole('link', { name: 'Source', exact: true })).toHaveAttribute(
    'href',
    'https://bitmidi.com/glass-train',
  )
  await click(p, 'Start lesson')
  await p.reload()
  await btn(p, 'Find the keys').click()
  await btn(p, 'Listen & edit').click()
  await expect(d.getByRole('link', { name: 'Open on YouTube' })).toHaveAttribute(
    'href',
    /abc12345678&t=74s$/,
  )
  await expect(d.locator('iframe')).toHaveCount(0)
  expect(sent.length).toBe(2)
})
test('an explicit score link opens after confirmation without a separate catalog search', async ({
  ready: p,
}) => {
  const sent: Record<string, unknown>[] = []
  await p.route('**/api/linked-score', (r) => {
    sent.push(r.request().postDataJSON())
    return r.fulfill({ json: { name: 'Porch Light', page: 'porch-light-mid', match: 'title', id: 12 } })
  })
  await p.route('**/api/midi-file', (r) => {
    sent.push(r.request().postDataJSON())
    return r.fulfill({ body: Buffer.from(ensembleFile()), contentType: 'audio/midi' })
  })
  await ask(p, 'Teach me the bass in https://bitmidi.com/porch-light-mid?ref=test')
  expect(sent).toEqual([])
  await click(p, 'Open this score')
  await expect(sheet(p).getByLabel('Instrument part')).toHaveValue('2')
  expect(sent).toEqual([{ kind: 'bitmidi', page: 'porch-light-mid' }, { number: 12 }])
  await click(p, 'Save locally without AI')
  await expect(sheet(p)).toContainText('Porch Light')
  await expect(sheet(p).getByRole('link', { name: 'Source' })).toHaveAttribute(
    'href',
    'https://bitmidi.com/porch-light-mid',
  )
})
test('@portable combine a reviewed sound with exact score notes and keep the two sources distinct', async ({
  ready: p,
}) => {
  const calls = await teacher(p)
  const d = sheet(p)
  await ask(p, 'Make me a melody lesson from this clip https://youtu.be/abc12345678?t=42')
  await d.getByLabel('Video or audio file').setInputFiles({
    name: 'tone.wav',
    mimeType: 'audio/wav',
    buffer: Buffer.from(await wave([soloLine()], 24000).arrayBuffer()),
  })
  await expect(d).toContainText('Possible solo line')
  await click(p, 'Keep excerpt & use MIDI for notes')
  await expect(d).toContainText('Sound reference')
  await click(p, 'Hear excerpt')
  await d
    .getByLabel('MIDI or score file')
    .setInputFiles({ name: 'Porch.mid', mimeType: 'audio/midi', buffer: Buffer.from(ensembleFile()) })
  await expect(choose(p, 'Hear OP-1 study')).toBeVisible()
  await expect(d.locator('.my-summary')).toContainText('8 selected notes · selected audio')
  expect(calls).toEqual([])
  await click(p, 'Create & save with Astra')
  await expect(d).toContainText('MIDI arrangement · Heard audio')
  await expect(choose(p, 'Hear clip')).toBeVisible()
  await expect(choose(p, 'Hear score part')).toBeVisible()
  await expect(choose(p, 'Hear OP-1 study')).toBeVisible()
  await expect(d.getByRole('link', { name: 'Open on YouTube' })).toHaveAttribute('href', /t=42s$/)
  expect(calls).toHaveLength(1)
  const req = calls[0]
  expect(req.audio).toMatch(/^data:audio\/wav;base64,/)
  expect((req.target as typeof invented.phrase).hits.map((h) => h.note)).toEqual([
    53, 60, 65, 76, 72, 67, 60, 65,
  ])
  expect(req).not.toHaveProperty('observations')
  expect(JSON.stringify(req)).not.toMatch(/abc12345678|companions|Bounce|Pocket|Double/)
})
test('@portable connect two sections, isolate the join and reopen the original score only when needed', async ({
  ready: p,
}) => {
  test.setTimeout(60000)
  const calls = await teacher(p)
  const d = sheet(p)
  const file = { name: 'Porchlight.mid', mimeType: 'audio/midi', buffer: Buffer.from(ensembleFile(true)) }
  await ask(p, 'Teach me Porchlight by Home')
  await d.getByLabel('MIDI or score file').setInputFiles(file)
  await expect(choose(p, 'Everyone')).toBeVisible()
  await click(p, 'Save locally without AI')
  await click(p, 'Connect another section')
  await expect(d.locator('.join-cards')).toContainText('Bars 1–2')
  await expect(d.locator('.join-cards')).toContainText('Bars 3–4')
  await click(p, 'Everyone')
  await click(p, 'Without me')
  await click(p, 'Stop song preview')
  await p.setViewportSize({ width: 390, height: 840 })
  await noOverflow(p, 'Two sections')
  await click(p, 'Save & practice')
  await expect(btn(p, 'B alone')).toHaveAttribute('aria-pressed', 'true')
  await btn(p, 'Loop the join').click()
  await expect(btn(p, 'Loop practice')).toHaveAttribute('aria-pressed', 'true')
  await noOverflow(p, 'Transition rehearsal')
  await btn(p, 'Hear demo').click()
  await expect(btn(p, 'Stop demo')).toBeVisible()
  await btn(p, 'Stop demo').click()
  await btn(p, 'Play A into B').click()
  await expect(btn(p, 'Loop practice')).toHaveAttribute('aria-pressed', 'false')
  await stage(p, 2)
  await expect(p.getByLabel('Recording length')).toHaveValue('16')
  await expect(p.locator('.song-road > div')).toHaveCount(16)
  await noOverflow(p, 'Perform the sections')
  await p.reload()
  await expect(p.locator('.song-run')).toContainText('16 bars')
  await btn(p, 'Listen & edit').click()
  await click(p, 'Connect another section')
  const input = d.getByLabel('Original score file')
  await input.setInputFiles({ ...file, buffer: Buffer.from(ensembleFile()) })
  await expect(d.getByRole('alert')).toContainText('different version')
  await input.setInputFiles(file)
  await expect(d).toContainText('You know this part. It repeats.')
  await click(p, 'Find the next change')
  await expect(d.locator('.join-cards')).toContainText('Bars 7–8')
  await d.getByText('Choose a different section').click()
  await d.getByLabel('Start B at bar').fill('1')
  await expect(d.locator('.join-cards')).toContainText('Your own jump')
  await expect(d).toContainText('skips or reorders')
  await click(p, 'Back to the first lesson')
  await click(p, 'My lessons')
  await expect(d.locator('.earlier-bars > summary')).toHaveText('Earlier sections · 1')
  await expect(d.locator('.earlier-bars button')).toBeHidden()
  await d.locator('.earlier-bars > summary').click()
  await expect(d.locator('.earlier-bars button')).toBeVisible()
  await expect(d).toContainText('Porchlight · Melody · bar 1')
  await expect(d).toContainText('Porchlight · Melody · Bars 1–2 → 3–4')
  expect(calls).toHaveLength(0)
})
test('count across a four-bar transition, record a 16-bar take and keep it with both parts through reload', async ({
  ready: p,
}) => {
  test.setTimeout(92000)
  const calls = await teacher(p)
  await p.route('**/api/teacher', (r) => {
    calls.push(r.request().postDataJSON())
    return r.abort()
  })
  const d = sheet(p)
  await ask(p, 'Teach me Porchlight by Home')
  await d.getByLabel('MIDI or score file').setInputFiles({
    name: 'Porchlight.mid',
    mimeType: 'audio/midi',
    buffer: Buffer.from(ensembleFile(true)),
  })
  await click(p, 'Save locally without AI')
  await click(p, 'Connect another section')
  await click(p, 'Save & practice')
  await btn(p, 'Song speed · 150').click()
  await btn(p, 'Play A into B').click()
  await expect(btn(p, 'Loop practice')).toHaveAttribute('aria-pressed', 'false')
  await stage(p, 2)
  await expect(p.getByLabel('Record the backing too')).not.toBeChecked()
  await p
    .locator('.practice-controls')
    .getByRole('button', { name: /Record (A|take)/i })
    .first()
    .click()
  await expect(p.locator('.song-run')).toContainText('Count in')
  await expect(p.locator('.song-run')).toContainText('A · Bar 1 of 16', { timeout: 9000 })
  for (const key of ['z', 'v', 'x']) await instrumentKey(p, key)
  await expect(p.locator('.song-run')).toContainText('B · Bar 3 of 16', { timeout: 9000 })
  for (const key of ['c', 'b', 'z']) await instrumentKey(p, key)
  await expect(p.locator('.song-run')).toContainText('B · Bar 15 of 16', { timeout: 28000 })
  await instrumentKey(p, 'x')
  await expect(p.getByLabel('Name this take')).toBeVisible({ timeout: 8500 })
  await btn(p, 'Hear with band').click()
  const player = p.locator('.take-player audio')
  await expect(player).toHaveAccessibleName('Your recording with song tracks')
  await expect.poll(() => player.evaluate((a: HTMLAudioElement) => a.currentTime)).toBeGreaterThan(0.1)
  await player.evaluate((a: HTMLAudioElement) => {
    a.currentTime = 21
  })
  const downloading = p.waitForEvent('download')
  await btn(p, 'Mix WAV').click()
  const wavFile = await downloading
  expect(wavFile.suggestedFilename()).toMatch(/with band\.wav$/)
  const awaitedPath = await wavFile.path()
  const mix = await import('node:fs/promises').then((f) => f.readFile(awaitedPath))
  expect(mix.toString('ascii', 0, 4)).toBe('RIFF')
  const rate = mix.readUInt32LE(24),
    channels = mix.readUInt16LE(22)
  expect((mix.length - 44) / (2 * channels * rate)).toBeCloseTo(25.6, 0)
  // No key presses in bars 9–12. This must be the backing on the third pass.
  expect(
    mix.subarray(44 + 14 * channels * 2 * rate, 44 + 16 * channels * 2 * rate).some((x) => x !== 0),
  ).toBe(true)
  await btn(p, 'Hear just me').click()
  await expect(player).toHaveAccessibleName('Your recording alone')
  await expect.poll(() => player.evaluate((a: HTMLAudioElement) => a.currentTime)).toBeGreaterThan(20)
  await p.getByLabel('Name this take').fill('Porchlight all the way')
  await btn(p, 'Save take').click()
  await stage(p, 3)
  await p.reload()
  await expect(p.getByLabel('First layer in Arrange')).toContainText('Porchlight all the way')
  const pass = p.getByLabel('Pass to arrange')
  await expect(pass.locator('option')).toHaveCount(4)
  await pass.selectOption('3')
  await expect(p.locator('.song-arrange')).toContainText('Use bars 13–16')
  await btn(p, 'Arrange these parts').click()
  await expect(p.getByText('Which part leaves at bar 5?')).toBeVisible({ timeout: 12000 })
  expect(calls).toHaveLength(0)
})
test('grow an eight-bar tune, count between join attempts and play the whole song window once', async ({
  ready: p,
}) => {
  test.setTimeout(95000)
  const d = sheet(p)
  await ask(p, 'Teach me Porchlight by Home')
  await d.getByLabel('MIDI or score file').setInputFiles({
    name: 'Porchlight.mid',
    mimeType: 'audio/midi',
    buffer: Buffer.from(ensembleFile(true)),
  })
  await click(p, 'Save locally without AI')
  for (const i of [2, 4, 6]) {
    await click(p, 'Connect another section')
    const cards = d.locator('.join-cards')
    await expect(cards).toContainText('Bars 1–' + i)
    await expect(cards).toContainText('Bars ' + (i + 1) + '–' + (i + 2))
    if (i === 4) {
      await expect(d).toContainText('You know this part. It repeats.')
      await click(p, 'Start fresh from B')
      await expect(cards).toContainText('Bars 3–4')
      await click(p, 'Include the earlier bars')
    }
    await click(p, 'Save & practice')
    await expect(btn(p, 'Loop the join')).toBeVisible()
    if (i !== 6) await btn(p, 'Listen & edit').click()
  }
  await btn(p, 'Song speed · 150').click()
  await btn(p, 'Loop the join').click()
  await btn(p, 'Start practice').click()
  const countdown = p.locator('.count-in').first()
  await expect(countdown).toBeVisible()
  await expect(countdown).toBeHidden()
  await expect(countdown).toBeVisible({ timeout: 6200 })
  await expect(p.locator('.loop-note')).toContainText('Pass 2')
  await btn(p, 'Stop').click()
  await btn(p, 'Play A into B').click()
  await expect(btn(p, 'Loop practice')).toHaveAttribute('aria-pressed', 'false')
  await btn(p, 'Start practice').click()
  await expect(btn(p, 'Stop')).toBeVisible()
  await expect(btn(p, 'Start practice')).toBeVisible({ timeout: 21000 })
  await stage(p, 2)
  await expect(p.locator('.song-road')).toHaveText('ABAB')
  await expect(p.getByLabel('Recording length')).toHaveValue('16')
})
test('@portable put song tracks back under the recorded part and share only the mix approved in review', async ({
  ready: p,
}) => {
  test.setTimeout(48000)
  const calls = await teacher(p)
  await p.route('**/api/teacher', (r) => {
    calls.push(r.request().postDataJSON())
    return r.fulfill({
      json: { reply: 'The line sits over the bass.', tone: 'warmly', grounding: 'Audio review' },
    })
  })
  await ask(p, 'Teach me Turn by Our Band')
  const d = sheet(p)
  await d
    .getByLabel('MIDI or score file')
    .setInputFiles({ name: 'Turn.mid', mimeType: 'audio/midi', buffer: Buffer.from(ensembleFile()) })
  await click(p, 'Save locally without AI')
  await click(p, 'Start lesson')
  await stage(p, 1)
  await btn(p, 'Song speed · 150').click()
  await stage(p, 2)
  await p.getByText('Band level & parts').click()
  await p
    .locator('.band-practice')
    .getByRole('button', { name: /Bounce/ })
    .click()
  await p.getByLabel('Band level', { exact: true }).fill('35')
  await p
    .locator('.practice-controls')
    .getByRole('button', { name: /Record (A|take)/i })
    .first()
    .click()
  await expect(p.locator('.recording-bar')).toContainText('Recording', { timeout: 9000 })
  for (const key of ['z', 'x', 'z']) await instrumentKey(p, key)
  await expect(p.getByLabel('Name this take')).toBeVisible({ timeout: 8500 })
  await btn(p, 'Ask Astra to listen').click()
  const review = p.locator('dialog[open]')
  await expect(review.getByText('Send audio to Astra', { exact: true })).toBeVisible()
  await review.getByRole('button', { name: 'Hear with band' }).click()
  await expect(review).toContainText('With drums ·')
  await expect(review.getByText('Send mix to Astra', { exact: true })).toBeVisible()
  await review.getByRole('button', { name: 'Hear just me' }).click()
  await expect(review.getByText('Send audio to Astra', { exact: true })).toBeVisible()
  await review.getByRole('button', { name: 'Hear with band' }).click()
  await p.setViewportSize({ width: 390, height: 820 })
  await noOverflow(p, 'Review mix')
  expect(calls).toHaveLength(0)
  await review.getByRole('button', { name: 'Send mix to Astra' }).click()
  await expect.poll(() => calls.length).toBe(1)
  expect(calls[0]).toMatchObject({
    audio: expect.any(String),
    context: { take: { includesBacking: true, band: { song: { level: 0.35, parts: [1] } } } },
  })
  expect(JSON.stringify(calls[0])).not.toContain('companions')
  await expect(btn(p, 'Save take')).toBeVisible()
  await expect(p.locator('.take-player audio').first()).toHaveAccessibleName('Your recording alone')
})
test('@portable choosing the last two sounds really trims the recording, keys and YouTube bookmark', async ({
  ready: p,
}) => {
  const calls = await teacher(p)
  await ask(p, 'Teach me the end of this melody https://youtu.be/abc12345678?t=80')
  const d = sheet(p)
  await d.getByLabel('Video or audio file').setInputFiles({
    name: 'bell.wav',
    mimeType: 'audio/wav',
    buffer: Buffer.from(await wave([soloLine()], 24000).arrayBuffer()),
  })
  await expect(d).toContainText('Possible solo line')
  await d.getByLabel('Keep this audio excerpt', { exact: false }).check()
  await click(p, 'Send excerpt to Astra for focus ideas')
  await d.getByRole('button', { name: /Catch the last two/ }).click()
  await expect(d.getByText('Is this the moment?')).toBeVisible()
  await expect(choose(p, 'Create & save with Astra')).toBeDisabled()
  expect(calls).toHaveLength(1)
  expect(calls[0].target).toBeUndefined()
  await click(p, 'Try another')
  await d.getByRole('button', { name: /Catch the last two/ }).click()
  await click(p, 'Use this moment')
  await expect(d).toContainText('2 notes')
  await expect(d.getByLabel('Excerpt start in seconds')).toHaveValue('3')
  await d.getByLabel(/Use these notes/).check()
  await click(p, 'Create & save with Astra')
  await expect(choose(p, 'Start lesson')).toBeVisible()
  await expect(d).toContainText('Your chosen moment')
  expect(calls).toHaveLength(2)
  expect(calls[1].question).toBe(calls[0].question)
  expect(calls[1].source).toMatchObject({
    focus: { idea: 'Catch the last two low notes.', basis: 'heard' },
    duration: 1,
  })
  expect(calls[1].target).toMatchObject({ hits: [{ note: 62 }, { note: 60 }] })
  expect(Buffer.from(String(calls[1].audio).split(',')[1], 'base64').length).toBe(48044)
  await click(p, 'Hear both in order')
  await click(p, 'Stop comparison')
  await expect(choose(p, 'Sounds close')).toBeDisabled()
  await click(p, 'Hear both in order')
  await expect(choose(p, 'Sounds close')).toBeEnabled({ timeout: 9000 })
  await expect(d.getByRole('link', { name: /Video bookmark/ })).toHaveAttribute('href', /t=83s?$/)
  await click(p, 'Start lesson')
  await p.reload()
  await btn(p, 'Find the keys').click()
  await btn(p, 'Listen & edit').click()
  await expect(d).toContainText('Catch the last two low notes.')
  await expect(choose(p, 'Hear clip')).toBeVisible()
})

async function mockMusicTab(p: Page) {
  await p.evaluate(() => {
    const canvas = document.createElement('canvas')
    canvas.width = 480
    canvas.height = 240
    const c = canvas.getContext('2d')!
    const context = new AudioContext()
    const dest = context.createMediaStreamDestination()
    const osc = context.createOscillator()
    osc.frequency.value = 440
    osc.connect(dest)
    const s = new MediaStream([...canvas.captureStream(15).getTracks(), ...dest.stream.getTracks()])
    Object.assign(window, { testStream: s, shareCount: 0 })
    Object.defineProperty(navigator.mediaDevices, 'getDisplayMedia', {
      configurable: true,
      value: async () => {
        Reflect.set(window, 'shareCount', Reflect.get(window, 'shareCount') + 1)
        await context.resume()
        osc.start()
        const start = performance.now()
        const update = setInterval(() => {
          if (!s.active) {
            clearInterval(update)
            void context.close()
            return
          }
          c.fillStyle = '#202124'
          c.fillRect(0, 0, 480, 240)
          c.fillStyle = '#fe772b'
          c.fillRect(((performance.now() - start) / 15) % 430, 100, 50, 50)
        }, 36)
        return s
      },
    })
  })
}
test('crop one capture, check a gesture in more detail and reopen just three private stills', async ({
  ready: p,
}) => {
  test.setTimeout(56000)
  const calls = await teacher(p)
  await mockMusicTab(p)
  await ask(p, 'Teach me this sound https://youtu.be/abcd1234def?t=39')
  const d = sheet(p)
  await click(p, 'Record a tab')
  await expect(choose(p, 'Stop & review')).toBeVisible()
  await p.waitForTimeout(3800)
  await click(p, 'Stop & review')
  await d.locator('.my-lens summary').first().click()
  await d.getByLabel('Scrub local recording').fill('0.40')
  await click(p, 'Start here')
  const frames = d.locator('.my-frames button')
  await expect(frames.nth(1)).toBeVisible()
  const full = await frames.first().locator('img').getAttribute('src')
  await click(p, 'Crop to center')
  await expect(frames.first().locator('img')).not.toHaveAttribute('src', full!)
  await expect
    .poll(() =>
      frames
        .first()
        .locator('img')
        .evaluate((img: HTMLImageElement) => img.naturalWidth),
    )
    .toBe(288)
  expect(calls).toHaveLength(0)
  await click(p, 'Send excerpt to Astra for focus ideas')
  await d.getByRole('button', { name: /One second, two attacks/ }).click()
  const stills = d.locator('.my-moment img')
  await expect(stills.nth(3)).toBeVisible({ timeout: 7000 })
  await expect(stills.first()).toHaveAttribute('alt', /Still at/)
  const cropWidth = await stills.first().evaluate((img: HTMLImageElement) => img.naturalWidth)
  expect(cropWidth).toBe(288)
  await click(p, 'Use this moment')
  await d.getByLabel(/Keep this audio/).check()
  await d.getByLabel(/Also keep up to/).check()
  await frames.last().click()
  const hidden = await frames.last().locator('img').getAttribute('src')
  expect(calls).toHaveLength(1)
  expect(await p.evaluate(() => Reflect.get(window, 'shareCount'))).toBe(1)
  await click(p, 'Create & save with Astra')
  await expect(d.locator('.saved-stills img')).toHaveCount(3)
  expect(calls).toHaveLength(2)
  expect(JSON.stringify(calls[1])).not.toContain(full)
  expect(JSON.stringify(calls[1])).not.toContain(hidden)
  expect(calls[1].role).toBe('Drums')
  expect((calls[1].frames as { seconds: number }[]).every((f) => f.seconds >= 0 && f.seconds <= 1)).toBe(
    true,
  )
  await click(p, 'Start lesson')
  await p.reload()
  await stage(p, 1)
  await btn(p, 'Listen & edit').click()
  await expect(d.locator('.saved-stills img')).toHaveCount(3)
  await click(p, 'Remove stills from all versions')
  await expect(d.locator('.saved-stills img')).toHaveCount(0)
  await expect(choose(p, 'Hear clip')).toBeVisible()
  expect(calls).toHaveLength(2)
})
test('@portable a sampling lesson carries the chosen sound into a recorded take', async ({ ready: p }) => {
  await teacher(p)
  const requests: unknown[] = []
  await p.route('**/api/lesson', (r) => {
    requests.push(r.request().postDataJSON())
    return r.fulfill({
      json: {
        ...invented,
        outline: {
          ...invented.outline,
          recipe: 'melodicSample',
          skill: 'Trim a bell',
          tryIt: 'Trim down to a single hit.',
        },
      },
    })
  })
  await ask(p, 'Make a sound lesson from a bell sample https://youtu.be/abc12345678')
  const d = sheet(p)
  await click(p, 'Sound')
  await d.getByLabel('Reference title').fill('Bell from the hall')
  await d.getByLabel('Video or audio file').setInputFiles({
    name: 'bell.wav',
    mimeType: 'audio/wav',
    buffer: Buffer.from(await wave([soloLine()], 24000).arrayBuffer()),
  })
  await expect(d).toContainText('Possible solo line')
  await d.getByLabel('Keep this audio excerpt', { exact: false }).check()
  await click(p, 'Create & save with Astra')
  await expect(choose(p, 'Use excerpt in Sampler')).toBeVisible()
  await click(p, 'Start lesson')
  await p.reload()
  await stage(p, 1)
  await expect(p.locator('.section-brief')).toContainText('Trim a bell')
  await btn(p, 'Use excerpt in Sampler').click()
  await expect(p.locator('.sampler')).toContainText('Bell from the hall')
  await expect(p.locator('.sample-editor')).toHaveCount(0)
  await btn(p, 'Use in Synth slot 8').click()
  await expect(p.locator('.sample-editor')).toContainText('Synth sampler')
  await btn(p, 'Use this sound in my take').click()
  await expect(p.locator('.personal-study')).toContainText('Bell from the hall')
  await expect(p.getByLabel('Recording length')).toBeVisible()
  await btn(p, 'Song speed · 95').click()
  await p
    .locator('.practice-controls')
    .getByRole('button', { name: /Record (A|take)/i })
    .first()
    .click()
  await expect(p.locator('.recording-bar')).toContainText('Recording', { timeout: 11000 })
  for (const key of ['z', 'x', 'b', 'v']) await instrumentKey(p, key)
  await btn(p, 'Stop').first().click()
  await expect(p.getByLabel('Name this take')).toBeVisible({ timeout: 10000 })
  await p.getByLabel('Name this take').fill('Bell bounce')
  await btn(p, 'Save take').click()
  await expect(p.locator('.personal-study')).toContainText('Bell from the hall')
  await btn(p, 'Reset sound').click()
  await expect(p.locator('.personal-study')).not.toContainText('Bell from the hall')
  expect(requests).toHaveLength(1)
})
test('catch the last ten seconds while watching and preserve the relative bookmark', async ({
  ready: p,
}) => {
  test.setTimeout(60000)
  const calls = await teacher(p)
  await mockMusicTab(p)
  await ask(p, 'Make a lesson from this jam https://youtu.be/abcd1234def?t=60')
  const d = sheet(p)
  await d.getByLabel(/Keep only the last 10 seconds/).check()
  await click(p, 'Record a tab')
  await expect(choose(p, 'Keep last 10 s')).toBeVisible()
  await p.waitForTimeout(12200)
  await click(p, 'Keep last 10 s')
  await expect(d).toContainText('Kept the last 10.0 s')
  await expect(d.locator('.my-frames img').nth(5)).toBeVisible()
  expect(await p.evaluate(() => Reflect.get(window, 'testStream').active)).toBe(false)
  const time = (await d.getByLabel('YouTube time').inputValue()).split(':').map(Number)
  const bookmark = time[0] * 60 + time[1]
  expect(bookmark).toBeGreaterThan(61)
  expect(bookmark).toBeLessThan(71)
  expect(calls).toHaveLength(0)
  await click(p, 'Create & save with Astra')
  await expect(choose(p, 'Start lesson')).toBeVisible()
  expect(calls).toHaveLength(1)
  const req = calls[0]
  expect(Buffer.from(String(req.audio).split(',')[1], 'base64').length).toBe(480044)
  const frames = req.frames as { seconds: number }[]
  expect(frames.length).toBeGreaterThanOrEqual(6)
  expect(frames[0].seconds).toBeLessThan(1.05)
  expect(frames.at(-1)!.seconds).toBeGreaterThan(8.9)
  expect(frames.at(-1)!.seconds).toBeLessThan(10)
  expect(frames.every((v, i) => v.seconds >= 0 && (i === 0 || v.seconds > frames[i - 1].seconds))).toBe(
    true,
  )
  const link = await d.getByRole('link', { name: /Video bookmark/ }).getAttribute('href')
  expect(Math.abs(parseInt(link!.split('t=').at(-1)!) - bookmark)).toBeLessThan(1)
})
test('perform twelve different bars from memory, drop out, keep a dry take and rejoin from a later lesson', async ({
  ready: p,
}) => {
  test.setTimeout(135000)
  const calls = await teacher(p)
  const d = sheet(p)
  await ask(p, 'Teach me Porchlight by Home')
  await d.getByLabel('MIDI or score file').setInputFiles({
    name: 'Porchlight.mid',
    mimeType: 'audio/midi',
    buffer: Buffer.from(ensembleFile(true, true)),
  })
  await click(p, 'Save locally without AI')
  for (const i of [3, 5, 7, 9, 11]) {
    await click(p, 'Connect another section')
    await expect(d.locator('.join-cards')).toContainText('Bars ' + i + '–' + (i + 1))
    await click(p, 'Save & practice')
    await expect(btn(p, 'Loop the join')).toBeVisible()
    if (i !== 11) await btn(p, 'Listen & edit').click()
  }
  await stage(p, 2)
  await p.reload()
  const run = p.locator('.performance')
  await btn(p, 'Play your version so far · 12 bars').click()
  await btn(p, 'Song speed · 150').click()
  await expect(p.locator('h1')).toContainText('12 bars')
  await expect(run.locator('.song-road > div')).toHaveCount(6)
  await p.setViewportSize({ width: 390, height: 840 })
  await noOverflow(p, 'Twelve bar performance')
  await p.setViewportSize({ width: 1440, height: 960 })
  await p.getByLabel('Leave my part out').selectOption('2')
  await expect(run).toContainText('bars 5–6')
  await run.getByText('Take the backing to my OP-1').click()
  const file = p.waitForEvent('download')
  await btn(p, 'Backing AIFF').click()
  const path = await (await file).path()
  const bytes = await import('node:fs/promises').then((f) => f.readFile(path))
  expect(bytes.toString('ascii', 8, 12)).toBe('AIFF')
  expect(bytes.readUInt32BE(22)).toBe(44100 * 19.2)
  await btn(p, 'Record performance').click()
  await expect(p.locator('.recording-bar')).toContainText('Recording', { timeout: 9000 })
  await instrumentKey(p, 'x')
  await expect(run).toContainText('Rest · Bar 5', { timeout: 11200 })
  await expect(run).toContainText('Come back in')
  await expect(run).toContainText('Play · Bar 7', { timeout: 6500 })
  await instrumentKey(p, 'b')
  await expect(run).toContainText('Play · Bar 12', { timeout: 14000 })
  await expect(p.getByLabel('Name this take')).toBeVisible({ timeout: 6000 })
  await p.getByLabel('Name this take').fill('Twelve changes')
  await btn(p, 'Save take').click()
  await p.getByLabel('Where did you lose your place?').selectOption('4')
  await btn(p, 'Practice this change').click()
  await expect(btn(p, 'Loop the join')).toHaveAttribute('aria-pressed', 'true')
  await btn(p, 'Back to the performance').click()
  await expect(run).toContainText('12 bars')
  await expect(run.getByLabel('Tempo in BPM')).toHaveValue('150')
  await expect(run.getByLabel('Leave my part out')).toHaveValue('2')
  await p.getByLabel('Start at section').selectOption('4')
  await expect(run).toContainText('4 bars')
  await expect(run.locator('.song-road > div')).toHaveCount(2)
  await btn(p, 'Play through once').click()
  await expect(run).toContainText('Play · Bar 1', { timeout: 8000 })
  await expect(run).toContainText('Score bar 9')
  await btn(p, 'Stop performance').click()
  await expect(p.getByLabel('Where did you lose your place?')).toHaveValue('4')
  await expect(run).not.toContainText('Which return felt bigger')
  await stage(p, 3)
  await expect(btn(p, 'Arrange')).toHaveCount(0)
  await stage(p, 2)
  await expect(run.getByLabel('Start at section')).toHaveValue('4')
  // A new visit can begin with the old rehearsal still open in the browser.
  await run.getByLabel('Performance click').click()
  await expect(run.getByLabel('Performance click')).toHaveAttribute('aria-pressed', 'false')
  await p.evaluate(() => {
    const real = Date.now
    Date.now = () => real() + 4 * 86400000
    try {
      window.dispatchEvent(new Event('focus'))
    } finally {
      Date.now = real
    }
  })
  await p
    .getByLabel('Pick up where you left off')
    .getByRole('button', { name: 'Play this version again' })
    .click()
  await expect(run.getByLabel('Start at section')).toHaveValue('0')
  await expect(run.getByLabel('Leave my part out')).toHaveValue('2')
  await expect(run.getByLabel('Performance click')).toHaveAttribute('aria-pressed', 'true')
  await stage(p, 3)
  await p.evaluate(() => {
    const key = 'op1.academy.notebook.2'
    const data = JSON.parse(localStorage.getItem(key)!)
    localStorage.setItem(key, JSON.stringify({ ...data, lastVisit: Date.now() - 4 * 86400000 }))
  })
  await p.reload()
  await p
    .getByLabel('Pick up where you left off')
    .getByRole('button', { name: 'Play this version again' })
    .click()
  await expect(run.getByLabel('Tempo in BPM')).toHaveValue('150')
  await expect(run.getByLabel('Start at section')).toHaveValue('0')
  await expect(run.getByLabel('Leave my part out')).toHaveValue('2')
  await stage(p, 3)
  await p.reload()
  await expect(p.locator('.finish-card')).toContainText('Twelve changes')
  await expect(p.getByLabel('Pass to arrange')).toHaveCount(0)
  await btn(p, 'Hear with band').first().click()
  await expect(p.locator('.take-player audio').first()).toHaveAccessibleName(
    'Your recording with song tracks',
  )
  expect(calls).toHaveLength(0)
})
test('hear both versions of a return over the same band, then try the gap on an original loop', async ({
  ready: p,
}) => {
  test.setTimeout(106000)
  const calls = await teacher(p)
  const d = sheet(p)
  await ask(p, 'Teach me Porchlight by Home')
  await d.getByLabel('MIDI or score file').setInputFiles({
    name: 'House.mid',
    mimeType: 'audio/midi',
    buffer: Buffer.from(ensembleFile(true, true)),
  })
  await click(p, 'Save locally without AI')
  for (const bar of [3, 5]) {
    await click(p, 'Connect another section')
    await click(p, 'Save & practice')
    if (bar === 3) await btn(p, 'Listen & edit').click()
  }
  await stage(p, 2)
  await btn(p, 'Play your version so far · 6 bars').click()
  const run = p.locator('.performance')
  await btn(p, 'Song speed · 150').click()
  await btn(p, 'Play through once').click()
  await expect(run).toContainText('Play · Bar 1', { timeout: 8000 })
  await btn(p, 'Stop performance').click()
  await expect(run.getByLabel('Where did you lose your place?')).toHaveValue('0')
  await btn(p, 'Practice this change').click()
  await btn(p, 'Back to the performance').click()
  for (const pass of [0, 1]) {
    if (pass) await run.getByLabel('Leave my part out').selectOption('1')
    await btn(p, 'Record performance').click()
    await expect(run).toContainText('Play · Bar 2', { timeout: 6500 })
    await instrumentKey(p, 'x')
    await expect(run).toContainText((pass ? 'Rest' : 'Play') + ' · Bar 3', { timeout: 4000 })
    if (!pass) await instrumentKey(p, 's')
    await expect(run).toContainText('Play · Bar 5', { timeout: 5700 })
    await instrumentKey(p, 'b')
    await expect(p.getByLabel('Name this take')).toBeVisible({ timeout: 5500 })
    await p.getByLabel('Name this take').fill(pass ? 'Return' : 'Full')
    await btn(p, 'Save take').click()
    if (!pass) await expect(run).not.toContainText('Compare the return')
  }
  await btn(p, 'Compare the return · A/B').click()
  await expect(run).toContainText('Which return feels bigger?')
  await p.evaluate(() => {
    const heard: { duration: number; middle: number; start: number }[] = []
    Object.assign(window, { heard })
    const begin = AudioBufferSourceNode.prototype.start
    AudioBufferSourceNode.prototype.start = function (...args: Parameters<typeof begin>) {
      if (this.buffer && Math.abs(this.buffer.duration - 6.4) < 0.01) {
        const x = this.buffer.getChannelData(0)
        let energy = 0
        for (const s of x.subarray(
          Math.floor(this.buffer.sampleRate * 3.7),
          Math.floor(this.buffer.sampleRate * 4.7),
        ))
          energy += s * s
        heard.push({ duration: this.buffer.duration, middle: energy, start: args[1] ?? 0 })
      }
      return begin.apply(this, args)
    }
  })
  await btn(p, 'Hear A').click()
  await expect(btn(p, 'I prefer A')).toBeDisabled()
  await btn(p, 'Hear B').click()
  await expect(btn(p, 'I prefer A')).toBeEnabled()
  const clips = await p.evaluate(
    () => (window as unknown as { heard: { duration: number; middle: number; start: number }[] }).heard,
  )
  expect(clips).toHaveLength(2)
  expect(clips[0].middle).toBeGreaterThan(0.001)
  expect(clips[0].middle).toBeCloseTo(clips[1].middle, 1)
  expect(clips[0].start).toBe(0)
  await btn(p, 'I prefer A').click()
  await stage(p, 3)
  await btn(p, 'Try this gap on my own loop').click()
  await expect(p.locator('.arrange-lab')).toContainText('Choose your own loop')
  await expect(p.getByLabel('Arrangement source').locator('optgroup[label="My takes"]')).toHaveCount(0)
  const pcm = Float32Array.from({ length: 32000 }, (_, i) => Math.sin(i * 0.08) * 0.2)
  await p.getByLabel('Import arrangement audio').setInputFiles({
    name: 'Flask.wav',
    mimeType: 'audio/wav',
    buffer: Buffer.from(await wave([pcm], 8000).arrayBuffer()),
  })
  await expect(p.getByLabel('Sketch name')).toHaveValue('Flask')
  await expect(p.getByLabel('Where do I want the high point?')).toHaveValue(/two beats of space/)
  await expect
    .poll(() =>
      p.evaluate(
        () =>
          JSON.parse(localStorage.getItem('op1.academy.arrange:active') ?? '{}').plan?.sections[1]?.move,
      ),
    )
    .toBe('gap')
  expect(calls).toHaveLength(0)
})
test('@portable find a played phrase inside a score by ear without changing the lesson until chosen', async ({
  ready: p,
}) => {
  const calls = await teacher(p)
  const d = sheet(p)
  await ask(p, 'Teach me a melody lesson from this jam https://youtu.be/abc12345678?t=36')
  const line = soloLine([67, 63, 60, 60, 65, 67, 70, 65])
  await d.getByLabel('Video or audio file').setInputFiles({
    name: 'lead.wav',
    mimeType: 'audio/wav',
    buffer: Buffer.from(await wave([line], 24000).arrayBuffer()),
  })
  await expect(d).toContainText('Possible solo line')
  await click(p, 'Keep excerpt & use MIDI for notes')
  await d.getByLabel('MIDI or score file').setInputFiles({
    name: 'Sidewalk.mid',
    mimeType: 'audio/midi',
    buffer: Buffer.from(ensembleFile(true, true)),
  })
  const finder = d.getByLabel('Find the excerpt in this score')
  await expect(finder).toContainText('Similar melody')
  await expect(finder).toContainText('bars 3–4')
  await expect(d.getByLabel('Start bar')).toHaveValue('1')
  await click(p, 'Hear excerpt then score')
  await expect(choose(p, 'Stop comparison')).toBeVisible()
  await click(p, 'Stop comparison')
  await finder.getByRole('button', { name: 'Bar 5', exact: true }).click()
  await expect(d.getByLabel('Start bar')).toHaveValue('1')
  await p.setViewportSize({ width: 390, height: 840 })
  await noOverflow(p, 'excerpt suggestions')
  await click(p, 'Use bars 5–6')
  await expect(d.getByLabel('Start bar')).toHaveValue('5')
  expect(calls).toEqual([])
  await click(p, 'Create & save with Astra')
  await expect(d).toContainText('MIDI arrangement · Heard audio')
  expect(calls).toHaveLength(1)
  expect(calls[0].source).toMatchObject({ bar: 5, bars: 2 })
  expect(calls[0]).not.toHaveProperty('observations')
  expect(JSON.stringify(calls[0])).not.toMatch(/"shift":|"basis":"line"|abc12345678|companions/)
})
test('@portable one wrong key can be heard in context, corrected locally and checked again', async ({
  ready: p,
}) => {
  test.setTimeout(50000)
  const calls = await teacher(p)
  const d = sheet(p)
  await ask(p, 'Teach me this melody https://youtu.be/abc12345678?t=12')
  await d.getByLabel('Video or audio file').setInputFiles({
    name: 'solo.wav',
    mimeType: 'audio/wav',
    buffer: Buffer.from(await wave([soloLine([60, 64, 65, 69])], 24000).arrayBuffer()),
  })
  await expect(d).toContainText('Possible solo line')
  await d.getByLabel('Keep this audio excerpt', { exact: false }).check()
  await click(p, 'Create & save with Astra')
  await expect(d).toContainText('Heard audio')
  await click(p, 'One note is off')
  await expect(choose(p, 'Try this edit')).toHaveCount(0)
  await click(p, 'Done editing')
  await click(p, 'Hear both in order')
  await expect(choose(p, 'Sounds close')).toBeEnabled({ timeout: 13000 })
  await click(p, 'One note is off')
  await expect(d).toContainText('Note 3 of 4')
  await expect(d.getByLabel('OP-1 key', { exact: true })).toHaveValue('67')
  await click(p, 'Clip → current')
  await click(p, 'Clip → suggestion')
  await expect(choose(p, 'Stop suggestion')).toBeVisible()
  await expect(d.getByRole('status').filter({ hasText: 'Suggestion' })).toBeVisible({ timeout: 6000 })
  await p.setViewportSize({ width: 390, height: 840 })
  await noOverflow(p, 'Check one key')
  await click(p, 'Try this edit')
  await expect(d.getByLabel('OP-1 key', { exact: true })).toHaveValue('65')
  await click(p, 'Save revision')
  await expect(d).toContainText('v2')
  await expect(choose(p, 'Sounds close')).toBeDisabled()
  await click(p, 'Hear both in order')
  await expect(choose(p, 'Sounds close')).toBeEnabled({ timeout: 13000 })
  await click(p, 'Sounds close')
  await expect(d).toContainText('You marked this version')
  await click(p, 'Start lesson')
  await p.reload()
  await expect(btn(p, 'Hear clip')).toBeVisible()
  await btn(p, 'Find the keys').click()
  await btn(p, 'Listen & edit').click()
  await expect(d).toContainText('You marked this version')
  await click(p, 'Edit notes')
  await click(p, 'Next')
  await click(p, 'Next')
  await expect(d.getByLabel('OP-1 key', { exact: true })).toHaveValue('65')
  expect(calls).toHaveLength(1)
})
test('@portable save the exact chat example with its screens without sharing the previous recording', async ({
  ready: p,
}) => {
  const requests = await teacher(p, false)
  const hits = [
    { beat: 0, note: 62, length: 0.45 },
    { beat: 1.5, note: 65, length: 0.4 },
    { beat: 3, note: 60, length: 0.3 },
  ]
  const visual = { screen: 'Nitro', from: 10, turn: 'blue', values: [55, 12, 40, 0] }
  const answer = 'Keep the offbeat note. Give the last one a short tail.'
  const question = 'Can you demonstrate a line that leaves space for the drums?'
  await p.route('**/api/teacher', (r) =>
    r.fulfill({
      json: {
        reply: answer,
        visual,
        action: {
          type: 'demo',
          label: 'Listen for the gap',
          phrase: { kind: 'synth', beats: 4, hits },
          bpm: 102,
        },
      },
    }),
  )
  const input = p.getByLabel('Ask Astra', { exact: true })
  await input.fill(question)
  await input.press('Enter')
  const button = p.getByRole('button', { name: 'Make this a lesson', exact: true })
  await expect(button).toBeVisible()
  await button.click()
  const d = sheet(p)
  await expect(d).toContainText('3 notes · 102 BPM')
  await expect(d).toContainText('Nitro')
  await click(p, 'Hear example')
  await expect(choose(p, 'Stop example')).toBeVisible()
  await click(p, 'Drums')
  await expect(d).toContainText('Astra will write a new part')
  await expect(choose(p, 'Save locally without AI')).toHaveCount(0)
  await click(p, 'Melody')
  await click(p, 'Remove chat example')
  await expect(d).not.toContainText(answer)
  await expect(choose(p, 'Save locally without AI')).toHaveCount(0)
  await p.keyboard.press('Escape')
  await expect(d).toHaveCount(0)
  await ask(p, 'Can you turn that into a lesson?')
  await expect(d).toContainText('3 notes · 102 BPM')
  expect(requests).toEqual([])
  await click(p, 'Create & save with Astra')
  await expect(choose(p, 'Start lesson')).toBeVisible()
  expect(requests).toHaveLength(1)
  expect(requests[0]).toMatchObject({
    question: 'Can you turn that into a lesson?',
    example: { question, answer },
    target: { kind: 'synth', bpm: 102, hits },
  })
  for (const key of ['audio', 'frames', 'movement', 'history']) expect(requests[0][key]).toBeUndefined()
  await click(p, 'Start lesson')
  await expect(p.locator('h1')).toContainText(invented.outline.title)
  await p.reload()
  await expect(p.locator('h1')).toContainText(invented.outline.title)
  await expect(p.locator('.loading-device')).toHaveCount(0)
  await noOverflow(p, 'Saved chat lesson')
})

test('@portable the chat drum grid becomes a saved exercise with no lesson API call', async ({
  ready: p,
}) => {
  const requests = await teacher(p, false)
  await p.route('**/api/teacher', (r) =>
    r.fulfill({
      json: {
        reply: 'Stay with the kick at the start.',
        action: {
          type: 'groove',
          genre: 'Pocket',
          label: 'Pocket swap',
          bpm: 85,
          swing: 65,
          rows: { kick: 'x.......x.......', snare: '....x.......x...', hat: '...............x' },
        },
      },
    }),
  )
  const input = p.getByLabel('Ask Astra', { exact: true })
  await input.fill('Show me a variation of my beat.')
  await input.press('Enter')
  await btn(p, 'Make this a lesson').click()
  await expect(choose(p, 'Drums')).toHaveAttribute('aria-pressed', 'true')
  await expect(sheet(p)).toContainText('5 hits · 85 BPM')
  await click(p, 'Save locally without AI')
  await expect(choose(p, 'Start lesson')).toBeVisible()
  await click(p, 'Start lesson')
  await expect(p.locator('h1')).toContainText('Pocket swap')
  await p.reload()
  await expect(p.locator('h1')).toContainText('Pocket swap')
  expect(requests).toEqual([])
})
test('opt-in teacher movement reads stay inside one approved crop and the extra pictures leave after review', async ({
  ready: p,
}) => {
  test.setTimeout(54000)
  const firstPass = await teacher(p)
  const requests: {
    watch: { reads: { seconds: number; url: string }[][]; ticket?: string }
    audio: string
    frames: { seconds: number; url: string }[]
  }[] = []
  await p.route('**/api/lesson', (route) => {
    const input = route.request().postDataJSON()
    requests.push(input)
    const n = requests.length
    return route.fulfill({
      json: n < 3 ? { inspect: { ticket: 'demo' + n, center: n === 1 ? 0.5 : 2.9 } } : invented,
    })
  })
  await mockMusicTab(p)
  const workers: string[] = []
  p.on('worker', (w) => workers.push(w.url()))
  await ask(p, 'Teach me this video https://youtu.be/abcd1234def?t=44')
  const d = sheet(p)
  await click(p, 'Record a tab')
  await expect(choose(p, 'Stop & review')).toBeVisible()
  await p.waitForTimeout(4100)
  await click(p, 'Stop & review')
  expect(workers.some((url) => url.includes('tab.worker'))).toBe(true)
  const look = d.getByLabel('Let Astra look closer at movements')
  await expect(look).not.toBeChecked()
  await look.check()
  await d.locator('.my-lens summary').first().click()
  await d.getByLabel('Scrub local recording').fill('0.40')
  await click(p, 'Start here')
  await expect(look).not.toBeChecked()
  await look.check()
  await click(p, 'Crop to center')
  await expect(look).not.toBeChecked()
  await look.check()
  const frame = d.locator('.my-frames button').last()
  await frame.click()
  await expect(look).toHaveCount(0)
  await frame.click()
  await expect(look).not.toBeChecked()
  await look.check()
  await expect(d.locator('.my-summary')).toContainText('up to 2 closer looks')
  expect(requests).toHaveLength(0)
  await click(p, 'Create & save with Astra')
  await expect(choose(p, 'Start lesson')).toBeVisible({ timeout: 13000 })
  expect(firstPass).toHaveLength(0)
  expect(requests).toHaveLength(3)
  expect(requests[0].watch.reads).toEqual([])
  expect(requests[1].watch.ticket).toBe('demo1')
  expect(requests[1].watch.reads).toHaveLength(1)
  expect(requests[2].watch.reads).toHaveLength(2)
  expect(requests[2].audio === requests[0].audio).toBe(true)
  const [first, second] = requests[2].watch.reads
  expect(first.length).toBeGreaterThanOrEqual(6)
  expect(
    first.every((f, i) => f.seconds >= 0 && f.seconds < 2 && (!i || f.seconds > first[i - 1].seconds)),
  ).toBe(true)
  expect(second.length).toBeGreaterThanOrEqual(6)
  expect(await p.evaluate(() => Reflect.get(window, 'shareCount'))).toBe(1)
  const panel = d.locator('.my-movement')
  await panel.locator('summary').click()
  await expect(panel).toContainText('0.50 s and 2.90 s')
  await expect
    .poll(() => panel.locator('img').evaluate((el: HTMLImageElement) => el.naturalWidth))
    .toBe(288)
  await d.getByLabel('Movement frame').fill('0')
  await expect(panel.locator('img')).toHaveAttribute('src', first[0].url)
  await click(p, 'Replay movement')
  await expect(choose(p, 'Stop replay')).toBeVisible()
  await click(p, '2.90 s')
  await d.getByLabel('Movement frame').fill('0')
  await expect(panel.locator('img')).toHaveAttribute('src', second[0].url)
  await p.setViewportSize({ width: 360, height: 820 })
  await noOverflow(p, 'close movement preview')
  await choose(p, 'Start lesson').click({ timeout: 15000 })
  await p.setViewportSize({ width: 1400, height: 980 })
  await p.reload()
  await stage(p, 1)
  await btn(p, 'Listen & edit').click()
  await expect(panel.locator('summary')).toBeVisible()
  await expect(panel.locator('img')).toHaveCount(0)
  await expect(d.locator('.saved-stills')).toHaveCount(0)
  expect(requests).toHaveLength(3)
})
test('a video paired with MIDI can revoke movement review and still share only the selected frames without worker support', async ({
  ready: p,
}) => {
  test.setTimeout(50000)
  const calls = await teacher(p)
  await mockMusicTab(p)
  await p.evaluate(
    () =>
      Object.defineProperty(window, 'OffscreenCanvas', { value: undefined, configurable: true }) && true,
  )
  const d = sheet(p)
  await ask(p, 'Make a melody lesson from this jam https://youtu.be/abc12345678?t=42')
  await click(p, 'Record a tab')
  await expect(choose(p, 'Stop & review')).toBeVisible()
  await p.waitForTimeout(2600)
  await click(p, 'Stop & review')
  await expect(d.locator('.my-frames img').nth(1)).toBeVisible()
  const frames = await d.locator('.my-frames img').count()
  await d.getByLabel('Let Astra look closer at movements', { exact: true }).check()
  await click(p, 'Keep excerpt & use MIDI for notes')
  const permit = d.getByLabel('Let Astra look closer at movements in this reference')
  await expect(permit).toBeChecked()
  await d
    .getByLabel('MIDI or score file')
    .setInputFiles({ name: 'Porch.mid', mimeType: 'audio/midi', buffer: Buffer.from(ensembleFile()) })
  await expect(d.locator('.my-summary')).toContainText('up to 2 closer looks')
  await permit.uncheck()
  await expect(d.locator('.my-summary')).not.toContainText('closer looks')
  expect(calls).toEqual([])
  await click(p, 'Create & save with Astra')
  await expect(d).toContainText('MIDI arrangement · Heard audio')
  expect(calls).toHaveLength(1)
  expect(calls[0].frames).toHaveLength(frames)
  expect(calls[0]).not.toHaveProperty('watch')
  expect((calls[0].target as typeof invented.phrase).hits).toHaveLength(8)
  expect(await p.evaluate(() => Reflect.get(window, 'testStream').active)).toBe(false)
})
