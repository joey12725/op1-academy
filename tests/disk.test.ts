import { test, expect } from 'vitest'
import { aiff } from '../src/audio/aiff'
import {
  diskGroups,
  diskMix,
  diskRange,
  diskStem,
  diskStems,
  inspectDiskPart,
  soundIslands,
} from '../src/audio/disk'
import { decodeAIFF } from '../src/audio/files'

const entry = (path: string, blob: Blob = new Blob(['no'])) => {
  const file = new File([blob], path.split('/').at(-1)!)
  if (path.includes('/')) Object.defineProperty(file, 'webkitRelativePath', { value: path })
  return file
}

test('open only OP-1 media and sort Tape by original track, skipping metadata and hidden files', () => {
  const files = [
    'Tape/track_4.AIF',
    'album/SideB.aif',
    'synth/user/lead.aif',
    'tape/track_2.aif',
    'tape/._track_1.aif',
    'drum/user/can.aif',
    'album/SideA.aif',
    'private/random.aif',
    'private/photo.jpg',
    '.Trash/drum/kit.aif',
    'tape/data.bin',
    'tape/track_6.aif',
  ].map((x) => entry('my copy/' + x))
  const groups = diskGroups(files)
  expect(groups.map((g) => g.name)).toEqual(['Tape', 'Album · side A', 'Album · side B', 'can', 'lead'])
  expect(groups[0].items.map((x) => x.track)).toEqual([2, 4])
})
test('never silently merge unrelated backups or duplicate direct files', () => {
  expect(() => diskGroups(['A/tape/track_1.aif', 'B/tape/track_2.aif'].map((x) => entry(x)))).toThrow(
    /several backups/,
  )
  expect(() => diskGroups([entry('track_1.aif'), entry('track_1.aif')])).toThrow(/Two copies/)
  expect(() => diskGroups([entry('mydata.bin')])).toThrow(/No OP-1/)
  expect(diskGroups([entry('SideA.aif'), entry('lead.aif')]).map((g) => g.kind)).toEqual(['album', 'sound'])
})

const part = async (name: string, seconds: number, starts: number[], level: number) => {
  const pcm = new Float32Array(44100 * seconds)
  for (const start of starts) pcm.fill(level, start * 44100, start * 44100 + 4410)
  const file = entry(name + '.aif', aiff(pcm))
  return { file, name, ...(await inspectDiskPart(file)) }
}
test('find sound after silence, preserve alignment and pad the end of shorter tracks', async () => {
  const one = await part('T1', 6, [0.5, 4], 0.6)
  const two = await part('T2', 4.5, [0.75, 4.25], -0.4)
  const silent = await part('T4', 5, [], 0)
  expect(silent.first).toBeLessThan(0)
  expect(soundIslands([one, two, silent])).toEqual([
    { start: 0.5, end: 0.85 },
    { start: 4, end: 4.35 },
  ])
  const stems = await diskStems([one, two], diskRange(4, 2, 6))
  expect(stems[0].mono.length).toBe(88200)
  expect(stems[1].mono.length).toBe(88200)
  const mix = diskMix(stems)
  expect(mix.mono[0]).toBeCloseTo(0.3, 4)
  expect(mix.mono[11025]).toBeCloseTo(-0.2, 4)
  expect(mix.mono[54001]).toBe(0)
  expect(diskRange(5, 2, 6)).toEqual({ start: 4, end: 6 })
  expect(diskRange(-1, 8, 6)).toEqual({ start: 0, end: 6 })
  expect((await diskStem(two, { start: 5, end: 6 })).mono.every((v) => !v)).toBe(true)
})
test('read just the selected PCM frames and reject malformed or missing payloads', async () => {
  const x = await part('single', 5, [1], 0.058)
  const raw = await x.file.arrayBuffer()
  const first = 231,
    last = 71298
  const selection = await diskStem(x, { start: first / 44100, end: last / 44100 })
  expect(
    Buffer.compare(
      Buffer.from(selection.mono.buffer),
      Buffer.from(decodeAIFF(raw).mono.slice(first, last).buffer),
    ),
  ).toBe(0)
  await expect(inspectDiskPart(x.file.slice(0, x.file.size - 22))).rejects.toThrow()
  await expect(inspectDiskPart(new Blob(['x']))).rejects.toThrow(/AIFF/)
  await expect(diskStem(x, { start: 0, end: Infinity })).rejects.toThrow()
})
