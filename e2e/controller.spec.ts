import { test, expect, btn, instrumentKey } from './academy'
import type { Page } from '@playwright/test'

type Ports = Window & { packets: number[][]; receive: (data: number[][]) => void; detach: () => void }
async function setup(p: Page) {
  await p.addInitScript(() => {
    const packets: number[][] = []
    const input = {
      id: 'in',
      name: 'OP-1',
      state: 'connected',
      onmidimessage: null as null | ((e: object) => void),
    }
    const output = {
      id: 'out',
      name: 'OP-1',
      state: 'connected',
      send: (b: number[]) => packets.push(b),
      clear: () => {},
    }
    const access = {
      inputs: new Map([['in', input]]),
      outputs: new Map([['out', output]]),
      onstatechange: null as null | ((event: { port: typeof output }) => void),
    }
    Object.assign(window, {
      packets,
      receive: (frames: number[][]) =>
        frames.forEach((data) => input.onmidimessage?.({ data, timeStamp: performance.now() })),
      detach: () => {
        output.state = input.state = 'disconnected'
        access.onstatechange?.({ port: output })
      },
    })
    Object.defineProperty(navigator, 'requestMIDIAccess', { value: async () => access })
  })
  await p.reload()
  await btn(p, 'Connect OP-1').click()
  await btn(p, 'Enable MIDI').click()
  await p.getByText('OP-1 buttons and live MIDI', { exact: true }).click()
  return {
    hardware: (...frames: number[][]) =>
      p.evaluate((frames) => (window as unknown as Ports).receive(frames), frames),
    traffic: () => p.evaluate(() => (window as unknown as Ports).packets),
    detach: () => p.evaluate(() => (window as unknown as Ports).detach()),
    button: (name: string) => btn(p, 'Instrument ' + name).evaluate((el: HTMLElement) => el.click()),
    close: () => p.locator('dialog').getByRole('button', { name: 'Close', exact: true }).click(),
  }
}

test('OP-1 CTRL mode drives the local panel until unplug, with no MIDI echo', async ({ ready: p }) => {
  const { hardware, traffic, detach, button, close } = await setup(p)
  await hardware([176, 1, 127])
  await expect(p.getByLabel('Latest MIDI control')).toContainText('CC 1 = 127 · Blue')
  await p.getByLabel('Drive the simulator from CTRL').selectOption('relative')
  await close()
  await hardware([176, 9, 127], [176, 9, 0])
  await expect(btn(p, 'Instrument Track 2')).toBeAttached()
  await hardware([176, 4, 1], [176, 4, 1])
  await button('Enlarge display')
  const d = p.getByRole('dialog')
  const level = await d.locator('.encoder-value output').last().innerText()
  await close()
  await hardware([176, 4, 127], [176, 4, 127])
  await button('Enlarge display')
  await expect(d.locator('.encoder-value output').last()).toHaveText(String(+level - 2))
  await close()
  await hardware([176, 43, 127], [176, 10, 127], [176, 10, 0], [176, 43, 0])
  await hardware([176, 7, 127], [176, 7, 0], [144, 60, 100], [128, 60, 0])
  await expect(btn(p, 'Instrument Envelope')).toBeAttached()
  expect(await traffic()).toEqual([])
  await hardware([176, 43, 127])
  await detach()
  await expect(btn(p, 'Connect OP-1')).toBeVisible()
  await button('Tape')
  await expect(btn(p, 'Instrument Track 2')).toBeAttached()
  expect(await traffic()).toEqual([])
})

test('virtual CTRL sends notes and control edges only on an explicit live route', async ({ ready: p }) => {
  const { hardware, traffic, detach, button, close } = await setup(p)
  const live = p.getByRole('switch', { name: /Send live virtual keys/ })
  await expect(live).toHaveAttribute('aria-checked', 'false')
  await live.click()
  await close()
  await hardware([144, 66, 76], [128, 66, 0])
  expect(await traffic()).toEqual([])
  await button('Synth')
  await instrumentKey(p, 'a')
  expect((await traffic()).slice(-2).map((m) => m.slice(0, 2))).toEqual([
    [144, 60],
    [128, 60],
  ])
  await button('Shift')
  await button('Album / COM')
  await button('Controller')
  await expect(btn(p, 'CTRL · Shift + COM to leave')).toBeVisible()
  await button('Blue · CC 64')
  expect((await traffic()).slice(-2)).toEqual([
    [176, 64, 127],
    [176, 64, 0],
  ])
  await button('Enlarge display')
  await btn(p, 'Increase CC 1').click()
  expect((await traffic()).at(-1)).toEqual([176, 1, 65])
  const d = p.getByRole('dialog')
  const shift = d.getByRole('button', { name: 'Shift', exact: true })
  await shift.click()
  await btn(p, 'Increase Knobs').click()
  await btn(p, 'Increase Arrows').click()
  await btn(p, 'Increase Channel').click()
  await shift.click()
  await btn(p, 'Decrease CC 2').click()
  expect((await traffic()).at(-1)).toEqual([177, 2, 127])
  await close()
  await instrumentKey(p, 'ArrowRight')
  expect((await traffic()).slice(-2)).toEqual([
    [177, 42, 127],
    [177, 42, 0],
  ])
  await btn(p, 'CTRL · Shift + COM to leave').click()
  await button('OP-1 standalone')
  await p.keyboard.down('a')
  await detach()
  await p.keyboard.up('a')
  await expect(btn(p, 'Connect OP-1')).toBeVisible()
  expect((await traffic()).at(-1)).toEqual([129, 60, 0])
})
test('rehearsal receives notes and CTRL, never echoes or edits live Jam, and releases on unplug', async ({
  ready: p,
}) => {
  const { hardware, traffic, detach, close } = await setup(p)
  await p.getByLabel('Drive the simulator from CTRL').selectOption('relative')
  await close()
  await btn(p, 'Show an OP-1 screen in chat').click()
  await p.getByLabel('Choose an OP-1 screen').selectOption('Pattern')
  await btn(p, 'Try these moves').click()
  const d = p.getByRole('dialog', { name: 'Practice Pattern' })
  const prompt = d.locator('.rehearsal-prompt')
  await expect(prompt).toContainText('Shift + Kick')
  await hardware([176, 43, 127], [144, 53, 127], [128, 53, 0], [176, 1, 1])
  await expect(prompt).toContainText('erase')
  await hardware([176, 43, 0], [176, 1, 1])
  await expect(prompt).toContainText('Shift + Closed hat')
  await hardware([176, 43, 127], [144, 61, 127])
  await expect(d.locator('.entry-held')).toContainText('Closed hat')
  await detach()
  await expect(d.locator('.entry-held')).toContainText('All keys up')
  await expect(prompt).toContainText('Shift + Closed hat')
  await p.keyboard.press('Shift+KeyW')
  await expect(prompt).toContainText('Turn blue to step 5')
  await btn(p, 'Back to example').click()
  await btn(p, 'Close screen viewer').click()
  await expect(btn(p, 'Connect OP-1')).toBeVisible()
  expect(await traffic()).toEqual([])
})
