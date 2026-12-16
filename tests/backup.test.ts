import { expect, test } from 'vitest'
import { unzipSync, zipSync } from 'fflate'
import { inspectBackup, packageTakes } from '../src/lib/backup'
import type { TakeMeta } from '../src/lib/progress'
import { getBook, setBook } from '../src/lib/progress'
const take: TakeMeta = {
  id: crypto.randomUUID(),
  source: 'input',
  date: Date.now(),
  lesson: 'p2-2',
  project: 1,
  seconds: 15,
  kind: 'synth',
  guide: 'Free take',
  patch: 'Unknown',
  intent: 'Return on one',
  name: 'Lid',
  kit: [53, 55],
  bpm: 80,
  notes: [{ note: 56, length: 0.2, time: 1, velocity: 0.8, origin: 'midi' }],
  device: 'Secret recording device',
  type: 'audio/webm;codecs=opus',
}
const payload = new Uint8Array(2071100).fill(12)
const audio = async () => new Blob([payload], { type: take.type })
test('a standard ZIP round trip keeps MIDI and media, excluding preferences and device names', async () => {
  setBook({
    drafts: { 'p2-2': 'Move the gap' },
    preferences: { ...getBook().preferences, audioId: 'private-input-id' },
  })
  const zip = await packageTakes([take], undefined, audio)
  const contents = unzipSync(new Uint8Array(await zip.arrayBuffer()))
  const json = new TextDecoder().decode(contents['academy.json'])
  expect(json).not.toContain(take.device)
  expect(json).not.toContain('private-input-id')
  const { book, audio: restored } = await inspectBackup(zip)
  expect(book.journal.drafts).toMatchObject({ 'p2-2': 'Move the gap' })
  expect(book.recordings[0].meta.notes).toEqual(take.notes)
  expect(restored.get(take.id)?.size).toBe(payload.length)
  expect(restored.get(take.id)?.type).toBe(take.type)
  expect(contents['takes/00001.webm'][0]).toBe(12)
})
test('truncation, damaged audio, extra paths and compressed data never reach the library', async () => {
  const zip = await packageTakes([take], undefined, audio)
  const files = unzipSync(new Uint8Array(await zip.arrayBuffer()))
  await expect(inspectBackup(zip.slice(0, -5))).rejects.toThrow('complete')
  const copy = (store: boolean) => new Blob([new Uint8Array(zipSync(files, { level: store ? 0 : 6 }))])
  await expect(inspectBackup(copy(false))).rejects.toThrow('complete')
  files['takes/00001.webm'][1] = 1
  await expect(inspectBackup(copy(true))).rejects.toThrow('complete')
  files['takes/00001.webm'][1] = 12
  files['../settings'] = new Uint8Array(2)
  await expect(inspectBackup(copy(true))).rejects.toThrow('complete')
})
test('missing audio is reported instead of being silently omitted', async () => {
  await expect(packageTakes([take], undefined, async () => undefined)).rejects.toThrow('Lid')
  const { book } = await inspectBackup(await packageTakes([]))
  expect(book.recordings).toEqual([])
})
