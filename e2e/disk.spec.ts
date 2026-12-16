import { test, expect, btn, tab, tool } from './academy'
import { aiff, drumAIFF } from '../src/audio/aiff'
import { readFile } from 'node:fs/promises'

async function file(name: string, content: Blob) {
  return { name, mimeType: 'audio/aiff', buffer: Buffer.from(await content.arrayBuffer()) }
}

test('Disk finds and solos original tracks, keeps aligned cuts through Arrange, and never sends audio on review @portable', async ({
  ready: p,
}) => {
  const posts: string[] = []
  p.on('request', (r) => {
    if (r.method() === 'POST') posts.push(r.url())
  })
  await btn(p, 'I have a loop').click()
  await btn(p, 'Open OP-1 folder').click()
  const disk = p.locator('dialog.op-disk')
  const pick = disk.getByLabel('Choose OP-1 files')
  const files = await Promise.all(
    [4, 3, 1].map((i) => {
      const mono = new Float32Array(44100 * 20)
      mono.fill(i * 0.15, 44100, 88200)
      mono.fill(i * 0.2, 44100 * 5, 44100 * 6)
      return file('track_' + i + '.aif', aiff(mono))
    }),
  )
  await pick.setInputFiles(files)
  await expect(disk.getByLabel('Start (s)')).toHaveValue('1')
  await btn(p, 'Next sound').click()
  await expect(disk.getByLabel('Start (s)')).toHaveValue('5')
  await btn(p, 'Loop selection').click()
  await expect(disk.locator('.disk-head')).toBeVisible()
  await btn(p, 'Solo Tape 3').click()
  await expect(btn(p, 'Enable Tape 4')).toBeVisible()
  await expect(btn(p, 'Mute Tape 3')).toBeVisible()
  const event = p.waitForEvent('download')
  await disk.getByRole('button', { name: 'WAV', exact: true }).click()
  const bytes = await readFile(await (await event).path())
  expect(bytes.length).toEqual(44 + 44100 * 2 * 12)
  expect(bytes.readInt16LE(44) / 32768).toBeCloseTo(0.6, 3)
  const hits = Buffer.alloc(44100 * 2)
  for (let frame = 0; frame < 44100; frame++) hits.writeInt16LE(Math.round(0.6 * 32767) - 1, frame * 2)
  expect(bytes.subarray(44, 44 + hits.length).equals(hits)).toBe(true)
  expect(bytes.subarray(44 + hits.length).every((x) => x === 0)).toBe(true)
  await btn(p, 'Enable Tape 4').click()
  await btn(p, 'Zoom').click()
  await p.setViewportSize({ width: 390, height: 844 })
  expect(await disk.evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThan(2)
  await btn(p, 'Arrange 2 tracks').click()
  await expect(p.locator('.lab-panel')).toContainText('2 separate layers')
  await expect(p.locator('.lab-panel')).toContainText('Tape 3')
  await expect(p.locator('.lab-panel')).toContainText('Tape 4')
  await expect(p.locator('.lab-panel')).not.toContainText('Tape 1')
  await p.setViewportSize({ width: 1360, height: 900 })
  await btn(p, 'Open OP-1 folder').click()
  await pick.setInputFiles(files.slice(-1))
  await btn(p, 'Review for Astra').click()
  await expect(p.getByText('Listen together', { exact: true })).toBeVisible()
  expect(posts.filter((s) => s.includes('/api/teacher'))).toEqual([])
})

test('a whole Disk kit keeps original slice metadata and waits for a destination before replacing a patch', async ({
  ready: p,
}) => {
  await tab(p, 'Jam')
  await tool(p, 'Tape')
  await btn(p, 'Open OP-1 folder').click()
  const pcm = Float32Array.from({ length: 44100 }, (_, i) => Math.sin(i / 30) * 0.3)
  const slices = Array.from({ length: 24 }, (_, i) => ({ start: i / 28, end: (i + 1) / 28 }))
  slices[0].end = 0.63
  const kit = await file('can.aif', drumAIFF(pcm, 'can', slices))
  await p.getByLabel('Choose OP-1 files').setInputFiles(kit)
  await btn(p, 'To sampler').click()
  await btn(p, 'Drum · 12 s').click()
  await p.getByLabel('Destination sound slot').selectOption('5')
  await expect(p.locator('.sample-editor')).toHaveCount(0)
  await btn(p, 'Use in Drum slot 6').click()
  await expect(p.locator('.sample-bank button')).toHaveCount(24)
  expect(Number(await p.getByLabel('Out point', { exact: true }).inputValue())).toBeCloseTo(0.63, 3)
})
test('a disk excerpt goes to an empty area of virtual Tape as one undoable loop @portable', async ({
  ready: p,
}) => {
  await btn(p, 'I have a loop').click()
  await btn(p, 'Open OP-1 folder').click()
  const track = aiff(new Float32Array(44100 * 3).fill(0.2))
  await p
    .getByLabel('Choose OP-1 files')
    .setInputFiles([await file('track_1.aif', track), await file('track_3.aif', track)])
  await btn(p, 'Append to Tape').click()
  await expect(p.getByText(/Loop added after/)).toBeVisible()
  await expect(p.locator('.lab-panel')).toContainText('Out · 00:03')
  await btn(p, 'Undo edit').click()
  await expect(p.locator('.lab-panel')).not.toContainText('Out · 00:03')
})
