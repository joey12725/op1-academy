import { test, expect, btn, noOverflow, instrumentKey, tab } from './academy'
import type { Page } from '@playwright/test'
import { wave } from '../src/audio/files'
import type { RequestForAnswer } from '../src/course/trade'
type Sent = {
  audio?: string
  frames?: unknown
  context: {
    trade?: RequestForAnswer
    take?: { band?: { backing: string }; includesBacking?: boolean }
    previousExamples?: { phrase: { hits: unknown[] } }[]
  }
}
async function setup(p: Page, audio = true) {
  const requests: Sent[] = []
  let speech = 0
  await p.route('**/api/status', (r) =>
    r.fulfill({
      json: { teacher: true, audio, mode: audio ? 'api' : 'chatgpt', speech: true, model: 'test' },
    }),
  )
  await p.route('**/api/speech', (r) => {
    speech++
    return r.fulfill({ body: '' })
  })
  await p.route('**/api/teacher', (r) => {
    const body: Sent = r.request().postDataJSON()
    requests.push(body)
    const trade = body.context.trade
    const synth = {
      kind: trade?.kind ?? 'synth',
      beats: 4,
      hits: [
        { note: 60, beat: 0, length: 0.5 },
        { note: 62, beat: 2, length: 0.6 },
      ],
    }
    return r.fulfill({
      json: trade
        ? {
            reply: 'Pick your own ending.',
            grounding: 'Your bar',
            turn: trade.opening ? { change: trade.choices![0].change } : { answer: synth },
          }
        : {
            reply: 'Let the second note hang.',
            grounding: 'Coaching',
            action: { type: 'demo', label: 'Try this idea', phrase: synth, bpm: 140 },
          },
    })
  })
  await p.reload()
  await expect(p.locator('.teacher-name .online')).toBeVisible()
  return { requests, speech: () => speech }
}
test('Astra replies in place, then trades two bars and saves both takes without automatic uploads', async ({
  ready: p,
}) => {
  test.setTimeout(75_000)
  const { requests, speech } = await setup(p)
  await tab(p, 'Course')
  await p.getByLabel('Search lessons').fill('What makes a melody?')
  await p.locator('.lesson-item').filter({ hasText: 'What makes a melody?' }).click()
  await p.locator('.stages button').nth(2).click()
  const tempo = p.getByLabel('Tempo in BPM')
  await tempo.fill('168')
  await tempo.blur()
  await p.getByLabel('Backing part').selectOption('chords')
  const chat = p.getByLabel('Ask Astra', { exact: true })
  await chat.fill('Play me an example.')
  await chat.press('Enter')
  await btn(p, 'Try this idea').click()
  await expect(btn(p, 'Stop reply')).toBeVisible()
  await expect(p.locator('.stages button').nth(2)).toHaveAttribute('aria-current', 'step')
  await expect(p.locator('.chord-strip .sounding')).toHaveCount(1)
  await btn(p, 'Stop reply').click()
  await expect(tempo).toHaveValue('168')
  await expect(p.getByLabel('Backing part')).toHaveValue('chords')
  await btn(p, 'Record take').click()
  await expect(p.locator('.recording-bar')).toContainText('Recording')
  for (const key of ['a', 's', 'd']) await instrumentKey(p, key)
  await p.waitForTimeout(1340)
  await p.locator('.practice-controls').getByRole('button', { name: 'Stop take', exact: true }).click()
  await btn(p, 'Trade two bars').click()
  const stage = p.locator('#trade-bars')
  await expect(stage).toContainText('168 BPM · chords')
  await expect(btn(p, 'Send my bar to Astra')).toBeEnabled()
  expect(requests).toHaveLength(1)
  await btn(p, 'Send my bar to Astra').click()
  await expect(stage).toContainText('Pick your own ending.')
  expect(requests[1].context.previousExamples?.[0].phrase.hits).toHaveLength(2)
  expect(requests[1].context.trade?.evidence).toBe('keys and audio')
  expect(requests[1].context.trade?.opening?.length).toBeGreaterThan(0)
  expect(requests[1].context.take?.includesBacking).toBe(true)
  expect(requests[1].context.take?.band?.backing).toBe('chords')
  expect(requests[1].audio?.startsWith('data:audio/wav')).toBe(true)
  expect(requests[1].frames).toBeUndefined()
  await noOverflow(p, 'trade')
  await btn(p, 'Save first take & record my reply').click()
  await expect(stage.getByText('Play your answer')).toBeVisible({ timeout: 12_000 })
  await instrumentKey(p, 'a')
  await instrumentKey(p, 'd')
  await expect(btn(p, 'Hear all four bars')).toBeVisible({ timeout: 10_000 })
  await expect(stage.locator('.take-player')).toContainText('key press')
  await btn(p, 'Hear all four bars').click()
  await expect(btn(p, 'Stop exchange')).toBeVisible()
  await btn(p, 'Stop exchange').click()
  await btn(p, 'Save my reply').click()
  await btn(p, 'Blind A/B · last two takes').click()
  await expect(p.getByLabel('Blind comparison')).toBeVisible()
  expect(requests).toHaveLength(2)
  expect(speech()).toBe(0)
  await btn(p, 'Close exchange').click()
  await expect(tempo).toHaveValue('168')
  await expect(p.getByLabel('Backing part')).toHaveValue('chords')
  await chat.fill('What did you change?')
  await chat.press('Enter')
  await expect.poll(() => requests.length).toBe(3)
  expect(requests[2].context.previousExamples?.at(-1)?.phrase.hits.length).toBeGreaterThan(0)
  expect(requests[2].audio).toBeUndefined()
})
test('audio-only exchange asks for downbeat and tempo, then auditions a one-bar answer in Jam @portable', async ({
  ready: p,
}) => {
  test.setTimeout(60_000)
  const { requests } = await setup(p)
  await tab(p, 'Jam')
  await btn(p, 'Attach a take or use camera').click()
  await btn(p, 'Import an audio file').click()
  const samples = Float32Array.from({ length: 48000 }, (_, i) => 0.2 * Math.sin(i / 20))
  const data = Buffer.from(await wave([samples], 8000).arrayBuffer())
  await p
    .locator('dialog input[type=file]')
    .setInputFiles({ name: 'Bass.wav', mimeType: 'audio/wav', buffer: data })
  await p.locator('dialog').getByRole('button', { name: 'Trade two bars' }).click()
  const send = btn(p, 'Send my bar to Astra')
  await expect(send).toBeDisabled()
  const confirm = p.getByText('I’ve checked the tempo and first beat')
  await confirm.click()
  await p.getByLabel('Exchange tempo').fill('140')
  await p.getByLabel('Exchange tempo').blur()
  await expect(send).toBeDisabled()
  await p.getByLabel('First beat in seconds').fill('1')
  await confirm.click()
  expect(requests).toHaveLength(0)
  await send.click()
  await expect(p.locator('#trade-bars')).toContainText('An answer by ear')
  expect(requests[0].context.trade?.evidence).toBe('audio')
  expect(requests[0].context.trade?.opening).toBeUndefined()
  expect(requests[0].context.trade?.bpm).toBe(140)
  expect(requests[0].audio?.startsWith('data:audio/wav')).toBe(true)
  await btn(p, 'Hear both bars').click()
  await expect(btn(p, 'Stop exchange')).toBeVisible()
  await btn(p, 'Stop exchange').click()
  await p.setViewportSize({ width: 375, height: 812 })
  await noOverflow(p, 'mobile exchange')
  await btn(p, 'Close exchange').click()
  expect(requests).toHaveLength(1)
})
test('trading from recent keys works without a music upload', async ({ ready: p }) => {
  const { requests } = await setup(p, false)
  await instrumentKey(p, 'z')
  await instrumentKey(p, 'x')
  await btn(p, 'Attach a take or use camera').click()
  await btn(p, 'Attach recent keys').click()
  await btn(p, 'Trade two bars').click()
  await btn(p, 'Send my keys to Astra').click()
  await expect(p.locator('#trade-bars')).toContainText('Pick your own ending.')
  expect(requests[0].audio).toBeUndefined()
  expect(requests[0].context.trade?.evidence).toBe('keys')
  expect(requests[0].context.trade?.opening).toHaveLength(2)
})
