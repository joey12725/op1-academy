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
  await tab(p, 'Jam')
  await tool(p, 'Tape')
  await btn(p, 'Route radio to Tape').click()
  await expect(p.locator('.radio-tuner')).toContainText('Midnight keys')
  await btn(p, 'Show input dials').click()
  await btn(p, 'Seek next').click()
  await expect(p.locator('.radio-tuner')).toContainText('Metal shop')
  await btn(p, 'Overdub T1').click()
  await expect(btn(p, 'End overdub')).toBeVisible()
  await p.waitForTimeout(1210)
  await btn(p, 'End overdub').click()
  await btn(p, 'Stop practice radio').click()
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
