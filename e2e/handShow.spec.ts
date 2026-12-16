import { test, expect, btn, tab, noOverflow } from './academy'
import type { Page } from '@playwright/test'

const phrase = {
  kind: 'synth',
  beats: 8,
  hits: [61, 61, 64, 66, 69, 66, 61].map((note, i) => ({
    note,
    beat: [0, 1, 1.5, 2.5, 4, 4.5, 6][i],
    length: 0.33,
  })),
}
const hardware = {
  title: 'A bouncing pluck',
  bpm: 80,
  steps: [
    { screen: 'String', turn: 'green', values: [51, 20, 54, 68] },
    { phrase },
    {
      screen: 'Endless',
      rate: 4,
      length: 16,
      hits: phrase.hits.map((h) => ({ note: h.note, step: h.beat * 2 + 1 })),
    },
    { screen: 'Tape', track: 3, bars: 2 },
    { screen: 'Loop', mode: 'loop a take' },
    {
      screen: 'Pattern',
      voice: 'drum',
      length: 16,
      hits: [53, 61, 55, 61, 53, 61, 55, 61].map((note, i) => ({ note, step: i * 2 + 1 })),
    },
    { screen: 'Tape', track: 4, bars: 2 },
  ],
}
const question = 'you do it I want to watch you do it on the op1'
const jump = async (p: Page, part: string, occurrence = 0) => {
  const menu = p.getByLabel('Jump to step')
  const name = menu.locator('option').filter({ hasText: part }).nth(occurrence)
  const value = await name.getAttribute('value')
  await menu.selectOption(value!)
}
const stage = (p: Page) => p.locator('.watch-card h4')

test('one request sets up, plays, records two layers and lets me study any step from the same Jam', async ({
  ready: p,
}) => {
  test.slow()
  const requests: Array<{ context: { previousHardware?: typeof hardware } }> = []
  await p.route('**/api/status', (r) =>
    r.fulfill({ json: { teacher: true, audio: true, mode: 'api', model: 'test' } }),
  )
  await p.route('**/api/teacher', (r) => {
    requests.push(r.request().postDataJSON())
    return r.fulfill({
      json:
        requests.length === 1
          ? {
              reply: 'Listen to the attack.',
              hardware,
              showHands: true,
              action: { type: 'demo', phrase, label: 'Separate demo' },
              visual: { screen: 'String' },
            }
          : { reply: 'The bass comes in later.' },
    })
  })
  await p.reload()
  await tab(p, 'Jam')
  const ask = p.getByLabel('Ask Astra', { exact: true })
  await ask.fill(question)
  await ask.press('Enter')
  const dialog = p.getByRole('dialog', { name: hardware.title })
  await expect(dialog).toBeVisible()
  await btn(p, 'Pause demonstration').click()
  await expect(dialog.getByText(/Simulated Tape · T3 Endless \+ T4 Pattern/)).toBeVisible()
  const canvas = dialog.locator('.screen-instrument > canvas')
  await expect(canvas).toHaveCount(1)
  await canvas.evaluate((el) => el.setAttribute('data-qa', 'original'))
  await dialog.getByRole('button', { name: 'Choose environment' }).click()
  await dialog.getByRole('button', { name: 'Sunset flight' }).click()
  await expect(canvas.locator('..')).toHaveAttribute('data-place', 'flight')
  await dialog.getByRole('button', { name: 'Choose environment' }).click()
  await p.keyboard.press('Escape')
  await expect(dialog).toBeVisible()
  await expect(dialog.locator('.place-popover')).not.toBeVisible()
  const area = await canvas.boundingBox()
  const x = area!.x + area!.width * 0.4,
    y = area!.y + area!.height * 0.6
  await p.mouse.move(x, y)
  await p.mouse.down()
  await p.mouse.move(x + 72, y + 42, { steps: 3 })
  await p.mouse.up()
  await expect(btn(p, 'Reset demonstration angle')).toBeVisible()
  await jump(p, 'Blue → String')
  await btn(p, 'Reset demonstration angle').click()
  await expect(stage(p)).toHaveText('Blue → String')
  await jump(p, 'Impulse decay')
  await expect(stage(p)).toContainText('green')
  await jump(p, 'Record + Play', 1)
  await expect(stage(p)).toHaveText('Record + Play')
  await btn(p, 'Previous step').click()
  await expect(stage(p)).toHaveText('T4')
  await btn(p, 'Next step').click()
  await expect(stage(p)).toHaveText('Record + Play')
  await btn(p, 'Repeat step').click()
  await expect(btn(p, 'Repeat step')).toHaveAttribute('aria-pressed', 'true')
  await p.getByLabel('Demonstration speed').selectOption('0.5')
  await btn(p, 'Mute demonstration').click()
  await btn(p, 'Play demonstration').click()
  await expect(dialog.locator('.watch-now')).toContainText('T4 · beat')
  await btn(p, 'Pause demonstration').click()
  await expect(canvas).toHaveAttribute('data-qa', 'original')
  await btn(p, 'Repeat step').click()
  await jump(p, 'Play the mix')
  await expect(stage(p)).toHaveText('Play the mix')
  await p.setViewportSize({ width: 385, height: 800 })
  await noOverflow(p, 'narrow full instrument player')
  await expect(dialog.evaluate((el) => el.scrollWidth - el.clientWidth)).resolves.toBeLessThanOrEqual(1)
  await p.keyboard.press('Escape')
  await p.setViewportSize({ width: 1440, height: 960 })
  await expect(dialog).not.toBeVisible()
  await expect(p.locator('.message-coach .inline-screen')).toHaveCount(0)
  await expect(btn(p, 'Separate demo')).toHaveCount(0)
  await expect(btn(p, 'Watch the whole sequence')).toHaveCount(1)
  await p.reload()
  await tab(p, 'Jam')
  await btn(p, 'Watch the whole sequence').click()
  await expect(dialog).toBeVisible()
  await p.keyboard.press('Escape')
  await ask.fill('What changes in the second half?')
  await ask.press('Enter')
  await expect(p.getByText('The bass comes in later.')).toBeVisible()
  expect(requests).toHaveLength(2)
  expect(requests[1].context.previousHardware?.steps).toHaveLength(7)
})

test('a historic Jam keeps the saved melody, compact screens and a one-click full instrument option after reload', async ({
  ready: p,
}) => {
  const history = [
    { role: 'student', text: 'Play a bouncy pluck.' },
    {
      role: 'coach',
      text: 'Here is one.',
      action: { type: 'demo', phrase, label: 'Hear the melody', bpm: 80 },
    },
    { role: 'student', text: question },
    {
      role: 'coach',
      text: 'Watch String, the melody go into Endless, the recording onto Tape T3, the two-bar loop and finally the Pattern drums on T4 at 80 BPM.',
      visual: { screen: 'String', find: true },
      nextScreens: [
        { screen: 'String', turn: 'green', values: [51, 20, 54, 68] },
        { screen: 'Endless' },
        { screen: 'Tape', track: 3 },
        { screen: 'Loop' },
      ],
      action: { type: 'demo', label: 'The melody', phrase, bpm: 80 },
    },
  ]
  await p.evaluate(
    (history) => localStorage.setItem('op1.academy.dialogue', JSON.stringify({ jam: history })),
    history,
  )
  await p.reload()
  await tab(p, 'Jam')
  await expect(p.locator('.inline-screen')).toHaveCount(1)
  await btn(p, 'Watch the whole sequence').click()
  await btn(p, 'Pause demonstration').click()
  await expect(p.locator('.watch-steps')).toContainText(/T3 Endless \+ T4 Pattern/)
  await jump(p, 'Play loop')
  await expect(stage(p)).toHaveText('Play loop')
  const pos = p.getByLabel('Demonstration position')
  await pos.fill('0')
  await expect(stage(p)).toHaveText('First listen')
  const end = Number(await pos.getAttribute('max'))
  expect(end).toBeGreaterThan(70)
  await pos.fill(String(Math.floor(end - 1)))
  await btn(p, 'Play demonstration').click()
  await expect(btn(p, 'Replay demonstration')).toBeVisible()
  await btn(p, 'Replay demonstration').click()
  await expect(btn(p, 'Pause demonstration')).toBeVisible()
  await p.keyboard.press('Escape')
  await expect(p.locator('.inline-screen')).toBeVisible()
})
