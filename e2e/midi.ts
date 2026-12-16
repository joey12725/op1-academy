import { btn } from './academy'
import type { Page } from '@playwright/test'

type Ports = Window & { packets: number[][]; receive: (data: number[][]) => void; detach: () => void }
export async function fakeMidi(p: Page) {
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
