import { expect, test } from 'vitest'
import { findLine, findPassage } from '../src/lessons/locate'
import { parseMidi, secondsAt } from '../src/lessons/midi'
import { ensembleFile, soloLine } from './music-example'
const song = parseMidi(ensembleFile(true, true).buffer)
test('find the same short solo later in the score regardless of tempo and starting key', () => {
  const notes = [64, 60, 57, 57, 62, 64, 67, 62]
  const pcm = soloLine(notes.map((n) => n + 3))
  const hits = findPassage(song, pcm)
  expect(hits[0]).toMatchObject({ track: 0, first: 2, bars: 2, basis: 'line', shift: -3 })
  expect(hits.map((x) => x.first)).toEqual([2, 4, 8])
  const bass = song.parts[2].notes.slice(8, 16)
  expect(
    findLine(
      song,
      bass.map((n) => ({ pitch: n.note + 12, seconds: n.beat * 0.74, end: (n.beat + 0.65) * 0.74 })),
    )[0],
  ).toMatchObject({ track: 2, first: 2, bars: 2 })
})
test('never report silence, a drone, noise or an empty score as a match', () => {
  expect(findPassage(song, new Float32Array(24000 * 4))).toEqual([])
  expect(findPassage(song, soloLine([60, 60, 60, 60]))).toEqual([])
  let r = 321
  const noise = Float32Array.from({ length: 144000 }, () => {
    r = (r * 16807) % 2147483647
    return r / 2147483647 - 0.5
  })
  expect(findPassage(song, noise)).toEqual([])
  expect(findPassage({ ...song, parts: [] }, soloLine())).toEqual([])
  expect(findPassage(song, soloLine())).toEqual([])
})

function render(score: typeof song, start: number, beats: number, slow: number) {
  const sample = 24000
  const duration = (beat: number) =>
    Math.round((secondsAt(score.tempo, beat) - secondsAt(score.tempo, start)) * slow * sample)
  const pcm = new Float32Array(duration(start + beats))
  score.parts.forEach((p, part) => {
    if (p.drum) return
    for (const n of p.notes) {
      if (n.beat < start || n.beat >= start + beats) continue
      const i = duration(n.beat)
      const hz = 440 * 2 ** ((n.note - 69) / 12)
      const limit = Math.min(duration(n.beat + n.length), pcm.length)
      const volume = part === 0 ? 0.17 : 0.125
      for (let k = i; k < limit; k++) {
        const angle = (2 * Math.PI * hz * (k - i)) / sample
        pcm[k] +=
          volume *
          (Math.sin(angle) + 0.22 * Math.sin(3 * angle)) *
          Math.min(1, (k - i) / 420, (limit - k) / 260)
      }
    }
  })
  return pcm
}
test('locate mixed audio among many different bars without claiming individual notes', () => {
  const mixed = structuredClone(song)
  for (const [i, part] of mixed.parts.entries()) {
    for (const n of part.notes) n.note += n.beat >= 24 && n.beat < 32 ? [3, 0, 2, 4, 0][i] : 0
  }
  for (const speed of [1, 0.92, 1.1]) {
    const matching = findPassage(mixed, render(mixed, 24, 8, speed))
    expect(matching[0]).toMatchObject({ basis: 'sound', first: 6, bars: 2 })
    expect(matching[0].track).toBeUndefined()
  }
})
test('sharing the same scale, meter, rhythm and instrument ranges alone does not make another piece a match', () => {
  let seed = 4211
  const note = () => {
    seed = (seed * 16807) % 2147483647
    return [0, 2, 3, 5, 7, 9, 10, 12][Math.floor((seed * 8) / 2147483647)]
  }
  const piece = () => {
    const out = structuredClone(song)
    for (const [index, p] of out.parts.entries())
      if (!p.drum) {
        p.notes.forEach((n) => (n.note = [60, 0, 36, 52, 50][index] + note()))
      }
    return out
  }
  const a = piece(),
    b = piece()
  const excerpt = render(a, 16, 16, 1.04)
  expect(findPassage(a, excerpt).some((h) => h.first === 4)).toBe(true)
  expect(findPassage(b, excerpt)).toEqual([])
})
