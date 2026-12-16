import { describe, expect, it } from 'vitest'
import { mappedKeys, partPhrase } from '../src/course/transfer'
import { gridPhrase, makeGrid } from '../src/course/patterns'
import { MidiBridge } from '../src/lib/midi'

describe('one part to hardware', () => {
  const grid = makeGrid(0)
  grid.rows[1].fill(false)
  grid.swing = 70
  grid.rows[0][3] = true
  const drums = gridPhrase(grid)
  it('repeats only the audible grid with swing intact', () => {
    const notes = partPhrase('drums', 4, drums, 0)
    expect(notes.beats).toBe(16)
    expect(notes.hits).toHaveLength(drums.hits.length * 4)
    expect(notes.hits.some((n) => n.note === 55)).toBe(false)
    expect(notes.hits).toContainEqual(expect.objectContaining({ beat: 12.85, note: 53 }))
  })
  it('keeps bass and harmony in separate pitched passes', () => {
    const chords = partPhrase('chords', 2, drums, 0)
    expect(chords.hits.map((h) => h.note)).toEqual([60, 64, 67, 60, 64, 69, 60, 65, 69, 59, 62, 67])
    const bass = partPhrase('bass', 2, drums, 0)
    expect(bass.kind).toBe('synth')
    expect(bass.hits.every((h) => h.note < 53)).toBe(true)
  })
  it('shows overlapping default and learned notes, including hardware MIDI note zero', () => {
    const prefs = { ...new MidiBridge().prefs, drumMap: [61] }
    expect(
      mappedKeys(drums, prefs)
        .filter((k) => k.collision)
        .map((k) => k.note),
    ).toEqual([53, 61])
    prefs.drumMap = [0]
    expect(mappedKeys(drums, prefs)[0].output).toBe(0)
  })
})
