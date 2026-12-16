import { test, expect, btn, tab, instrumentKey } from './academy'

test('@portable play the virtual OP-1, record and replay a local take', async ({ ready: p }) => {
  await btn(p, 'Notes · Toggle note names').click()
  await btn(p, 'Hear demo').click()
  await expect(btn(p, 'Stop demo')).toBeVisible()
  await btn(p, 'Stop demo').click()
  await tab(p, 'Jam')
  await btn(p, 'Record').click()
  await expect(p.locator('.jam-tools .recording-bar')).toContainText('Recording')
  await instrumentKey(p, 'z')
  await instrumentKey(p, 'x')
  await instrumentKey(p, 'v')
  await p.waitForTimeout(650)
  await p.locator('.jam-tools').getByRole('button', { name: 'Stop take', exact: true }).click()
  await expect(p.locator('.take-preview')).toContainText('3 key presses')
  await p.getByLabel('Name this take').fill('Down the steps')
  await btn(p, 'Save take').click()
  await expect(p.locator('.take-preview')).toHaveCount(0)
  await tab(p, 'My takes')
  await p.reload()
  await p.locator('.expand-take').click()
  const clip = p.locator('.take-body audio')
  await expect(clip).toHaveCount(1)
  const measured = await clip.evaluate(async (v: HTMLAudioElement) => {
    const audio = new AudioContext()
    try {
      const buffer = await audio.decodeAudioData(await (await fetch(v.src)).arrayBuffer())
      const data = buffer.getChannelData(0)
      return { channels: buffer.numberOfChannels, peak: data.reduce((m, x) => Math.max(m, Math.abs(x)), 0) }
    } finally {
      await audio.close()
    }
  })
  expect(measured.channels).toBe(2)
  expect(measured.peak).toBeGreaterThan(0.015)
  await clip.evaluate((v: HTMLAudioElement) => v.play())
  await expect.poll(() => clip.evaluate((v: HTMLAudioElement) => v.currentTime)).toBeGreaterThan(0.1)
})
