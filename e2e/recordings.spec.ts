import type { Page } from '@playwright/test'
import { test, expect, btn, instrumentKey, tab } from './academy'
import { wave } from '../src/audio/files'

type RequestBody = {
  question: string
  audio: string
  frames?: Array<{ seconds: number; url: string }>
  context: { take: { notes: unknown[]; seconds: number; excerptStart?: number; device?: string } }
}
async function withTeacher(p: Page) {
  const requests: RequestBody[] = []
  await p.route('**/api/status', (route) =>
    route.fulfill({
      json: { teacher: true, mode: 'api', model: 'test', audio: true, transcription: true, speech: true },
    }),
  )
  await p.route('**/api/teacher', (route) => {
    requests.push(route.request().postDataJSON())
    return route.fulfill({
      json: {
        reply: 'Try the same groove with a gap.',
        grounding: 'Audio review',
        tone: 'warmly',
        action: {
          type: 'demo',
          label: 'Play a gap',
          phrase: {
            kind: 'drum',
            beats: 4,
            hits: [
              { note: 53, beat: 0, length: 0.25 },
              { note: 55, beat: 1, length: 0.25 },
            ],
          },
        },
      },
    })
  })
  await p.reload()
  await expect(p.locator('.teacher-name .online')).toBeVisible()
  return requests
}
test('ask about a recording with real audio and key events, then play the answer', async ({ ready: p }) => {
  const requests = await withTeacher(p)
  await p.getByLabel('Ask Astra', { exact: true }).fill('Can you hear a backbeat?')
  await btn(p, 'Record an OP-1 sample').click()
  await p.locator('dialog').getByLabel('Record from').selectOption('')
  await btn(p, 'Start recording').click()
  await expect(p.locator('.record-floating')).toContainText('Recording')
  for (const key of ['z', 'x', 'z', 'x']) await instrumentKey(p, key)
  await p.locator('.record-floating button').click()
  await expect(p.getByLabel('What should Astra listen for?')).toHaveValue('Can you hear a backbeat?')
  expect(requests).toHaveLength(0)
  await btn(p, 'Send audio to Astra').click()
  await btn(p, 'Play a gap').click()
  expect(requests).toHaveLength(1)
  const sent = requests[0]
  expect(sent.context.take.notes).toHaveLength(4)
  expect(sent.audio).toMatch(/^data:audio\/wav;base64,UklGR/)
  expect(sent.frames).toBeUndefined()
  expect(sent.context.take.device).toBeUndefined()
  await btn(p, 'Stop demo').click()
})
test('record a camera clip only after opt-in, stop tracks and explicitly share selected stills', async ({
  ready: p,
}) => {
  const requests = await withTeacher(p)
  await btn(p, 'Record a camera clip').click()
  await expect(p.locator('dialog video')).toBeHidden()
  await btn(p, 'Preview camera').click()
  const video = p.locator('dialog video')
  await expect(video).toBeVisible()
  await video.evaluate((v: HTMLVideoElement) => {
    Object.assign(window, { testStream: v.srcObject })
  })
  await btn(p, 'Start clip').click()
  await expect(p.locator('.record-floating')).toContainText('Recording')
  await instrumentKey(p, 'z')
  await p.waitForTimeout(950)
  await instrumentKey(p, 'x')
  await p.locator('.record-floating button').click()
  await expect(p.locator('dialog video')).toBeVisible()
  expect(
    await p.evaluate(() =>
      (window as unknown as { testStream: MediaStream }).testStream
        .getVideoTracks()
        .every((t) => t.readyState === 'ended'),
    ),
  ).toBeTruthy()
  const check = p.getByLabel(/Include up to 10 still frames/)
  await check.uncheck()
  await expect(btn(p, 'Send audio to Astra')).toBeVisible()
  expect(requests).toHaveLength(0)
  await check.check()
  const picked = p.locator('dialog .stills [aria-pressed=true]')
  await expect(picked.first()).toBeVisible()
  await p.getByLabel('Camera replay speed').selectOption('0.25')
  expect(await video.evaluate((v: HTMLVideoElement) => v.playbackRate)).toBe(0.25)
  await btn(p, 'Go forward 0.1 seconds').click()
  await expect.poll(() => video.evaluate((v: HTMLVideoElement) => v.currentTime)).toBeCloseTo(0.1, 1)
  await btn(p, 'Focus on this movement').click()
  await expect(picked).toHaveCount(9)
  await expect(picked.first()).toHaveAttribute('aria-label', /at 0.10 s/)
  expect(requests).toHaveLength(0)
  await btn(p, 'Spread across clip').click()
  await expect(picked.first()).toBeVisible()
  const removed = await picked.first().locator('img').getAttribute('src')
  await picked.first().click()
  await p.locator('dialog video').evaluate(async (v: HTMLVideoElement) => {
    v.pause()
    await new Promise<void>((resolve) => {
      v.addEventListener('seeked', () => resolve(), { once: true })
      v.currentTime = 0.48
    })
  })
  await btn(p, 'Pin from replay').click()
  const selected = await picked
    .locator('img')
    .evaluateAll((items) => items.map((e) => e.getAttribute('src')))
  expect(selected).not.toContain(removed)
  expect(requests).toHaveLength(0)
  await btn(p, 'Send audio + frames to Astra').click()
  await expect(btn(p, 'Play a gap')).toBeVisible({ timeout: 10_000 })
  expect(requests[0].frames?.map((f) => f.url)).toEqual(selected)
  expect(requests[0].frames?.some((f) => Math.abs(f.seconds - 0.48) < 0.012)).toBe(true)
  expect(requests[0].frames?.length).toBeGreaterThanOrEqual(2)
  expect(
    requests[0].frames?.every(
      (f) => f.url.startsWith('data:image/jpeg;base64,') && f.seconds <= requests[0].context.take.seconds,
    ),
  ).toBeTruthy()
})
test('the excerpt of a long AI review is isolated and the original remains playable', async ({
  ready: p,
}) => {
  const requests = await withTeacher(p)
  await btn(p, 'Attach a take or use camera').click()
  await btn(p, 'Import an audio file').click()
  const pcm = Float32Array.from({ length: 8000 * 135 }, (_, i) => Math.sin(i * 0.2) * 0.12)
  const data = Buffer.from(await wave([pcm], 8000).arrayBuffer())
  await p
    .locator('dialog input[type=file]')
    .setInputFiles({ name: 'Current.wav', mimeType: 'audio/wav', buffer: data })
  const start = p.getByLabel('Excerpt start in seconds')
  const end = p.getByLabel('Excerpt end in seconds')
  await start.fill('128')
  await start.blur()
  await end.fill('134')
  await end.blur()
  await btn(p, 'Hear 6.0 s').click()
  await p.locator('.excerpt').getByRole('button', { name: 'Stop', exact: true }).click()
  await btn(p, 'Send audio to Astra').click()
  await expect(btn(p, 'Play a gap')).toBeVisible()
  const sent = requests[0]
  const buffer = Buffer.from(sent.audio.split(',')[1], 'base64')
  expect(buffer.length).toBe(6 * 24000 * 2 + 44)
  expect(sent.context.take.seconds).toBe(6)
  expect(sent.context.take.excerptStart).toBe(128)
  await btn(p, 'Review your take').click()
  await expect(p.locator('dialog')).toContainText('02:15')
  await p.getByRole('dialog').getByLabel('Name this take').fill('Loop at dawn')
  await p.getByRole('dialog').getByRole('button', { name: 'Save take', exact: true }).click()
  await expect(p.locator('dialog')).toHaveCount(0)
  await p.reload()
  await tab(p, 'My takes')
  await expect(p.getByText('Loop at dawn', { exact: true }).first()).toBeVisible()
})
test('MIDI mapping changes the note sent back, and disconnect releases the device', async ({
  ready: p,
}) => {
  await p.addInitScript(() => {
    const sent: number[][] = []
    const input = {
      id: 'keys',
      name: 'OP-1',
      state: 'connected',
      onmidimessage: null as ((e: object) => void) | null,
    }
    const output = {
      id: 'synth',
      name: 'OP-1',
      state: 'connected',
      send: (b: number[]) => sent.push(b),
      clear: () => {},
    }
    Object.assign(window, {
      sent,
      testNote: (note: number) => {
        input.onmidimessage?.({ data: [144, note, 100], timeStamp: performance.now() })
        input.onmidimessage?.({ data: [128, note, 0], timeStamp: performance.now() + 20 })
      },
    })
    Object.defineProperty(navigator, 'requestMIDIAccess', {
      value: async () => ({ inputs: new Map([['keys', input]]), outputs: new Map([['synth', output]]) }),
    })
  })
  await p.reload()
  await btn(p, 'Connect OP-1').click()
  await btn(p, 'Enable MIDI').click()
  await expect(p.getByText('Listening to OP-1')).toBeVisible()
  await p.locator('dialog').getByRole('button', { name: 'Kick', exact: true }).click()
  await p.evaluate(() => (window as unknown as { testNote: (n: number) => void }).testNote(44))
  await expect(btn(p, 'Kick · 44')).toBeVisible()
  await btn(p, 'Send test note').click()
  const sent = await p.evaluate(() => (window as unknown as { sent: number[][] }).sent)
  expect(sent).toContainEqual([144, 44, 70])
  expect(sent).toContainEqual([128, 44, 0])
  await btn(p, 'Disconnect MIDI').click()
  await expect(btn(p, 'Enable MIDI')).toBeVisible()
})
test('Astra can offer a live groove, leave my beat untouched and restore an accepted edit', async ({
  ready: p,
}) => {
  const seen: { context: { studio: { beat: { rows: { kick: string } } } } }[] = []
  await p.route('**/api/status', (route) =>
    route.fulfill({ json: { teacher: true, mode: 'api', model: 'test', audio: true } }),
  )
  await p.route('**/api/teacher', (route) => {
    seen.push(route.request().postDataJSON())
    return route.fulfill({
      json: {
        reply: 'Compare the space before beat three.',
        grounding: 'Coaching',
        tone: 'warmly',
        action:
          seen.length === 1
            ? {
                type: 'groove',
                label: 'A missing kick',
                genre: 'My beat',
                rows: { kick: 'x...............' },
              }
            : { type: 'studio', tool: 'sequence', sequence: 'Finger', label: 'Try Finger now' },
      },
    })
  })
  await p.reload()
  await tab(p, 'Jam')
  const step = btn(p, 'Kick step 12')
  await step.click()
  const send = async (question: string) => {
    await p.getByLabel('Ask Astra', { exact: true }).fill(question)
    await btn(p, 'Send to Astra').click()
  }
  await send('Play my groove with just one kick')
  await btn(p, 'A missing kick').click()
  expect(seen[0].context.studio.beat.rows.kick).toBe('x.......x..x....')
  await expect(p.locator('.compare-row i.changed')).toHaveCount(2)
  await btn(p, 'A · My beat').click()
  await btn(p, 'B · Astra').click()
  await expect(btn(p, 'Stop comparison')).toBeVisible()
  await btn(p, 'Keep my beat').click()
  await expect(step).toHaveAttribute('aria-pressed', 'true')
  await btn(p, 'A missing kick').click()
  await btn(p, 'Use B and edit').click()
  await expect(step).toHaveAttribute('aria-pressed', 'false')
  await p.reload()
  await btn(p, 'Restore previous beat').click()
  await expect(step).toHaveAttribute('aria-pressed', 'true')
  await send('How do I make a fill with Finger?')
  await btn(p, 'Try Finger now').click()
  await expect(p.locator('.lab-panel')).toContainText('Finger')
})
test('Jam memory catches an unscripted phrase and asks before saving or sharing', async ({ ready: p }) => {
  const requests = await withTeacher(p)
  await tab(p, 'Jam')
  await btn(p, 'Jam memory').click()
  await btn(p, 'Enable for this jam').click()
  const catchIt = btn(p, 'Catch last 4 bars')
  await expect(catchIt).toBeEnabled()
  for (const key of ['z', 'x', 'z']) await instrumentKey(p, key)
  await p.waitForTimeout(270)
  await catchIt.click()
  const dialog = p.getByRole('dialog')
  await expect(dialog.getByLabel('Name this take')).toHaveValue('Jam idea')
  await expect(p.locator('.memory-live')).toHaveCount(0)
  expect(requests).toHaveLength(0)
  await dialog.getByRole('button', { name: 'Save take', exact: true }).click()
  await expect(dialog).not.toBeVisible()
  await p.reload()
  await tab(p, 'My takes')
  await p.locator('.expand-take').first().click()
  await expect(p.locator('.take-body').first()).toContainText('3 key')
  await expect(p.getByText('Jam idea', { exact: true }).first()).toBeVisible()
  expect(requests).toHaveLength(0)
})
test('Jam memory uses an external input only on opt-in and forgets on navigation', async ({ ready: p }) => {
  await p.evaluate(() => {
    const book = JSON.parse(localStorage.getItem('op1.academy.notebook.2')!)
    book.preferences.audioId = 'default'
    localStorage.setItem('op1.academy.notebook.2', JSON.stringify(book))
  })
  await p.reload()
  await p.evaluate(() => {
    const real = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices)
    const streams: MediaStream[] = []
    Object.assign(window, {
      memoryTracks: () => streams.flatMap((s) => s.getTracks().map((t) => t.kind + ':' + t.readyState)),
    })
    navigator.mediaDevices.getUserMedia = async (opts) => {
      const s = await real(opts)
      streams.push(s)
      return s
    }
  })
  const tracks = () =>
    p.evaluate(() => (window as Window & { memoryTracks?: () => string[] }).memoryTracks!())
  await tab(p, 'Jam')
  await btn(p, 'Jam memory').click()
  expect(await tracks()).toEqual([])
  await btn(p, 'Enable for this jam').click()
  await expect(btn(p, 'Catch last 4 bars')).toBeEnabled()
  expect(await tracks()).toEqual(['audio:live'])
  await tab(p, 'Course')
  await expect.poll(tracks).toEqual(['audio:ended'])
  await tab(p, 'Jam')
  await expect(btn(p, 'Jam memory')).toHaveAttribute('aria-expanded', 'false')
})
test('backup restores captured notes and audio, then skips duplicates and preserves a local rename', async ({
  ready: p,
}) => {
  await tab(p, 'Jam')
  await btn(p, 'Record').click()
  await expect(
    p.locator('.jam-tools').getByRole('button', { name: 'Stop take', exact: true }),
  ).toBeVisible()
  await instrumentKey(p, 'z')
  await instrumentKey(p, 'x')
  await p.waitForTimeout(250)
  await p.locator('.jam-tools').getByRole('button', { name: 'Stop take', exact: true }).click()
  await p.getByLabel('Name this take').fill('Kitchen shuffle')
  await btn(p, 'Save take').click()
  await expect(p.locator('.take-preview')).toHaveCount(0)
  await tab(p, 'My takes')
  await p.getByText('Back up or restore', { exact: true }).click()
  const [download] = await Promise.all([p.waitForEvent('download'), btn(p, 'Download backup').click()])
  expect(download.suggestedFilename()).toMatch(/\.zip$/)
  const file = await download.path()
  await btn(p, 'Expand take').click()
  await btn(p, 'Delete take').click()
  await btn(p, 'Delete').click()
  await expect(p.locator('.expand-take')).toHaveCount(0)
  const picker = p.getByLabel('Choose an OP1 Academy backup')
  await picker.setInputFiles(file)
  await expect(p.locator('.backup-panel')).toContainText('1 new, 0 already here')
  await btn(p, 'Add to my library').click()
  await p.locator('.expand-take').click()
  await expect(p.locator('.take-body')).toContainText('2 key presses')
  await btn(p, 'Rename').click()
  await p.getByLabel('New take name').fill('My variation')
  await btn(p, 'Save').click()
  await expect(p.locator('.expand-take')).toContainText('My variation')
  await picker.setInputFiles(file)
  await expect(p.locator('.backup-panel')).toContainText('0 new, 1 already here')
  await btn(p, 'Add to my library').click()
  await expect(p.locator('.backup-panel')).toContainText('Restored 0')
  await p.reload()
  await expect(p.locator('.expand-take')).toHaveCount(1)
  await expect(p.locator('.expand-take')).toContainText('My variation')
  await p.locator('.expand-take').click()
  await expect(p.locator('.take-body audio')).toHaveCount(1)
})
test('share recent key events without recording or automatic submission', async ({ ready: p }) => {
  const requests = await withTeacher(p)
  await tab(p, 'Jam')
  for (const key of ['z', 'x', 'v']) await instrumentKey(p, key)
  await btn(p, 'Attach a take or use camera').click()
  await btn(p, 'Attach recent keys').click()
  await expect(p.locator('.recent-keys')).toContainText('3 key presses · no audio')
  await p.locator('.recent-keys summary').click()
  await expect(p.locator('.recent-keys li')).toHaveCount(3)
  await btn(p, 'Remove recent keys').click()
  expect(requests).toHaveLength(0)
  await btn(p, 'Attach a take or use camera').click()
  await btn(p, 'Attach recent keys').click()
  await btn(p, 'Send to Astra').click()
  await expect(p.locator('.message-student')).toContainText('3 key presses')
  await expect.poll(() => requests.length).toBe(1)
  expect(requests[0].audio).toBeUndefined()
  expect(requests[0].context).toMatchObject({
    recentKeys: { notes: [{ origin: 'keys', time: 0 }, { origin: 'keys' }, { origin: 'keys' }] },
  })
  expect(await p.evaluate(() => localStorage.getItem('op1.academy.dialogue'))).not.toContain('recentKeys')
})
test('one MIDI drum bar uses mapped keys after a count-in, stops at its end and aborts on unplug', async ({
  ready: p,
}) => {
  await p.addInitScript(() => {
    const sent: number[][] = []
    const input = {
      id: 'keys',
      name: 'OP-1',
      state: 'connected',
      onmidimessage: null as ((e: object) => void) | null,
    }
    const output = {
      id: 'synth',
      name: 'OP-1',
      state: 'connected',
      send: (b: number[]) => sent.push(b),
      clear: () => {},
    }
    const access = {
      inputs: new Map([['keys', input]]),
      outputs: new Map([['synth', output]]),
      onstatechange: null as ((e: object) => void) | null,
    }
    Object.assign(window, {
      sent,
      unplug: () => {
        output.state = 'disconnected'
        access.onstatechange?.({ port: output })
      },
    })
    localStorage.setItem('op1.academy.midi', JSON.stringify({ drumMap: [44], channel: 3 }))
    Object.defineProperty(navigator, 'requestMIDIAccess', { value: async () => access })
  })
  await p.reload()
  await btn(p, 'Connect OP-1').click()
  await btn(p, 'Enable MIDI').click()
  await expect(p.getByText('Listening to OP-1')).toBeVisible()
  await p.keyboard.press('Escape')
  await tab(p, 'Jam')
  await btn(p, 'Play a part on my OP-1').click()
  await p.getByLabel('Length of MIDI pass').selectOption('1')
  const notes = () => p.evaluate(() => (window as unknown as { sent: number[][] }).sent)
  await btn(p, 'Count in & send notes').click()
  await expect(p.locator('.tape-pass')).toContainText('Get ready')
  expect(await notes()).toEqual([])
  await expect(p.locator('.tape-pass')).toContainText('Pass complete', { timeout: 11000 })
  const sent = await notes()
  const played = sent.filter(([status]) => status === 146).map(([, n]) => n)
  expect(played.filter((n) => n === 44)).toHaveLength(2)
  expect(played.filter((n) => n === 55)).toHaveLength(2)
  expect(played.filter((n) => n === 61)).toHaveLength(8)
  expect(sent.every(([status]) => [130, 146, 178].includes(status))).toBe(true)
  await btn(p, 'Count in & send notes').click()
  await p.evaluate(() => (window as unknown as { unplug: () => void }).unplug())
  await expect(p.locator('.tape-pass')).toContainText('Pass stopped')
  await expect(btn(p, 'Count in & send notes')).toBeDisabled()
  expect(await notes()).toEqual(sent)
})
test('a private A/B review sends the exact preview, with no names or preference', async ({ ready: p }) => {
  test.setTimeout(55_000)
  const requests = await withTeacher(p)
  await tab(p, 'Course')
  await btn(p, 'Make an independent piece').click()
  await btn(p, '4 · Perform').click()
  for (const hz of [330, 440]) {
    await btn(p, 'Import audio').click()
    const pcm = Float32Array.from(
      { length: 8000 * 9 },
      (_, i) => Math.sin((i * Math.PI * hz) / 4000) * 0.18,
    )
    const buffer = Buffer.from(await wave([pcm], 8000).arrayBuffer())
    await p
      .locator('dialog input[type=file]')
      .setInputFiles({ name: 'Secret song ' + hz + '.wav', mimeType: 'audio/wav', buffer })
    await p.getByRole('dialog').getByRole('button', { name: 'Save take', exact: true }).click()
    await expect(p.getByRole('dialog')).toHaveCount(0)
  }
  await tab(p, 'My takes')
  for (const label of [
    'Compare two takes',
    'Hide names and compare',
    'Hear A',
    'Hear B',
    'I prefer A',
    'Ask Astra to compare',
  ]) {
    await btn(p, label).click()
  }
  await p.getByLabel('Excerpt length').selectOption('5')
  await p.getByRole('slider', { name: 'Start of A in seconds' }).press('End')
  await expect(p.locator('.pair-review')).toContainText('4.0 – 9.0 s')
  const preview = p.getByLabel('Audio preview for Astra')
  const previewHash = await preview.evaluate(async (el) => {
    const bytes = await (await fetch((el as HTMLAudioElement).src)).arrayBuffer()
    return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', bytes)))
  })
  expect(requests).toHaveLength(0)
  await btn(p, 'Send A and B to Astra').click()
  await expect.poll(() => requests.length).toBe(1)
  const req = requests[0]
  expect(req.context).toMatchObject({
    comparison: {
      sections: [
        { label: 'A', start: 0, end: 5, sourceOffset: 4 },
        { label: 'B', start: 6, end: 11, sourceOffset: 0 },
      ],
      gap: 1,
      levelMatched: true,
    },
  })
  expect(JSON.stringify(req.context)).not.toMatch(/secret song|prefer|choice|keeper/i)
  expect(req).toMatchObject({ history: [] })
  expect(req.audio).toMatch(/^data:audio\/wav;base64,/)
  const bytes = Buffer.from(req.audio.split(',')[1], 'base64')
  const { createHash } = await import('node:crypto')
  expect([...createHash('sha256').update(bytes).digest()]).toEqual(previewHash)
  expect(bytes.byteLength).toBe(44 + 11 * 24000 * 2)
  expect(bytes.subarray(44 + 5 * 48000, 44 + 6 * 48000).every((v) => !v)).toBe(true)
  await expect(p.locator('.coach')).toContainText('Try the same groove with a gap.')
})
test('audio-only players can record one counted pass without any MIDI messages', async ({ ready: p }) => {
  await p.evaluate(() => {
    const key = 'op1.academy.notebook.2'
    const book = JSON.parse(localStorage.getItem(key)!)
    book.preferences.audioId = 'default'
    localStorage.setItem(key, JSON.stringify(book))
  })
  await p.reload()
  await p.getByLabel('Tempo in BPM').fill('222')
  await p.getByLabel('Tempo in BPM').blur()
  await expect(btn(p, 'Record audio pass')).toBeVisible()
  await btn(p, 'Start practice').click()
  await expect(btn(p, 'Find the keys')).toHaveCount(0)
  await expect(p.getByText(/check your timing from the audio/)).toBeVisible()
  await btn(p, 'Record audio pass').click()
  await expect(p.locator('.audio-estimate')).toContainText('Audio timing estimate', { timeout: 10000 })
  await expect(p.locator('.take-preview audio')).toHaveCount(1)
})
test('motion review can inspect one bounded gesture and replay it locally', async ({ ready: p }) => {
  const normal = await withTeacher(p)
  const reviews: Array<RequestBody & { motion: { phase: string; center?: number; duration: number } }> = []
  await p.route('**/api/teacher', (route) => {
    const req = route.request().postDataJSON()
    reviews.push(req)
    return route.fulfill({
      json:
        req.motion?.phase === 'overview'
          ? { inspect_motion: 1.55 }
          : { reply: 'Release the second key sooner.', grounding: 'Audio + motion', tone: 'warmly' },
    })
  })
  await btn(p, 'Record a camera clip').click()
  await btn(p, 'Preview camera').click()
  await btn(p, 'Start clip').click()
  await instrumentKey(p, 'z')
  await p.waitForTimeout(2400)
  await instrumentKey(p, 'x')
  await p.locator('.record-floating button').click()
  const motion = p.getByLabel(/Let Astra take a closer look/)
  await expect(motion).toBeVisible()
  await expect(motion).not.toBeChecked()
  await motion.check()
  await p.locator('dialog .stills [aria-pressed=true]').first().click()
  await expect(motion).toBeHidden()
  await expect(btn(p, 'Send audio + frames to Astra')).toBeVisible()
  const check = p.getByLabel(/Include up to 10 still frames/)
  await check.uncheck()
  await check.check()
  await expect(motion).not.toBeChecked()
  await motion.check()
  expect(reviews).toEqual([])
  await btn(p, 'Send for motion review').click()
  const play = p.getByRole('button', { name: /Replay the movement/ })
  await expect(play).toBeVisible({ timeout: 20000 })
  await expect(p.getByText('Release the second key sooner.')).toBeVisible()
  expect(reviews.map((r) => r.motion.phase)).toEqual(['overview', 'detail'])
  const [first, last] = reviews
  expect(first.frames!.length).toBeLessThanOrEqual(10)
  expect(last.frames!.length).toBe(18)
  expect(first.audio).toMatch(/^data:audio\/wav/)
  expect(last.audio === first.audio).toBeTruthy()
  expect(last.motion.center).toBe(1.55)
  const times = last.frames!.map((f) => f.seconds)
  expect(
    times.every(
      (t, i) =>
        t >= Math.min(0.55, last.motion.duration - 2) &&
        t <= last.motion.duration &&
        (!i || times[i - 1] < t),
    ),
  ).toBeTruthy()
  expect(times.at(-1)! - times[0]).toBeLessThan(2)
  expect(JSON.stringify(reviews).includes('data:video/')).toBeFalsy()
  await play.click()
  const replay = p.getByLabel('Local movement replay')
  await expect(replay).toBeVisible()
  await expect.poll(() => replay.evaluate((v: HTMLVideoElement) => v.playbackRate)).toBe(0.5)
  await p.getByLabel('Movement replay speed').selectOption('0.25')
  await expect.poll(() => replay.evaluate((v: HTMLVideoElement) => v.playbackRate)).toBe(0.25)
  await btn(p, 'Close movement replay').click()
  await expect(replay).toBeHidden()
  expect(reviews).toHaveLength(2)
  expect(normal).toEqual([])
})
