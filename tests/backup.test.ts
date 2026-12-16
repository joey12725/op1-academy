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
test('a performance keeps its actual band and section order in a ZIP even without the original score', async () => {
  const { recordedBand } = await import('../src/lessons/remix')
  const id = 'my-' + crypto.randomUUID()
  const performance: NonNullable<TakeMeta['performance']> = {
    transpose: 3,
    bar: 4,
    level: 0.51,
    beats: 48,
    gap: 1,
    sections: [
      { lesson: 'my-' + crypto.randomUUID(), at: 0, source: 1, bars: 4 },
      { lesson: 'my-' + crypto.randomUUID(), at: 16, source: 9, bars: 4 },
      { lesson: id, at: 32, source: 5, bars: 4 },
    ],
    parts: [
      {
        role: 'Drums',
        program: 0,
        hits: [
          [36, 0, 0.15, 0.7],
          [38, 4, 0.2, 0.9],
        ],
      },
      {
        role: 'Bass',
        program: 35,
        hits: [
          [37, 3, 0.25, 0.8],
          [42, 32, 1, 0.5],
        ],
      },
    ],
  }
  const original = {
    ...take,
    guide: 'Song performance',
    lesson: id,
    downbeat: 0.01,
    seconds: 36,
    performance,
  }
  const { book } = await inspectBackup(await packageTakes([original], undefined, audio))
  const restored = book.recordings[0].meta
  expect(restored.performance).toEqual(performance)
  const band = recordedBand({ ...original, ...restored })
  expect(band).toEqual(recordedBand(original))
  expect(band?.voices[1].hits.at(-1)).toMatchObject({ note: 45, beat: 32 })
})
import { hookFrames, recordedDrums, hookRate } from '../src/audio/hookStem'
import { wave } from '../src/audio/files'
test('a custom kit is preserved as the audible four bars alone and checked independently from the melody', async () => {
  const hook: TakeMeta = {
    ...take,
    guide: 'Three notes',
    band: { home: 45, genre: 0, backing: 'drums' },
    downbeat: 0.2,
    drumStem: true,
  }
  const data = new Float32Array(hookFrames(hook.bpm))
  data[92] = 0.75
  const render = wave([data], hookRate)
  const get = async (id: string) => (id === 'drums:' + hook.id ? render : audio())
  const zip = await packageTakes([hook], undefined, get)
  const checked = await inspectBackup(zip)
  expect(checked.book.recordings[0].meta.drumStem).toBe(true)
  expect(checked.book.recordings[0].drums?.file).toBe('drums/00001.wav')
  const samples = await recordedDrums({ meta: hook, audio: await audio() }, async (id) =>
    checked.audio.get(id),
  )
  expect(new DataView(samples!).getInt16(44 + 92 * 2, true)).toBe(24575)
  const files = unzipSync(new Uint8Array(await zip.arrayBuffer()))
  const edit = () => new Blob([new Uint8Array(zipSync(files, { level: 0 }))])
  files['drums/00001.wav'][182]++
  await expect(inspectBackup(edit())).rejects.toThrow('complete')
  delete files['drums/00001.wav']
  await expect(inspectBackup(edit())).rejects.toThrow('complete')
  await expect(packageTakes([{ ...hook, bpm: 112 }], undefined, get)).rejects.toThrow('drum part')
  await expect(recordedDrums({ meta: hook, audio: await audio() }, async () => undefined)).rejects.toThrow(
    'missing',
  )
})
test('live performances retain their exact sketch and recorded backing when restored', async () => {
  const meta = {
    ...take,
    guide: 'Live arrangement',
    arrangement: 'hook:' + crypto.randomUUID() + ':50',
    includesBacking: true,
  }
  const checked = await inspectBackup(await packageTakes([meta], undefined, audio))
  expect(checked.book.recordings[0].meta).toMatchObject({
    arrangement: meta.arrangement,
    includesBacking: true,
  })
})
