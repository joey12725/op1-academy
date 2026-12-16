import { it, expect } from 'vitest'
import { compactBeat, proposeBeat, type BeatSource } from '../src/lib/proposals'
import { genres, makeGrid } from '../src/course/patterns'
import { cleanResponse, styles } from '../server/teacher.mjs'
const ask = (action: unknown) =>
  cleanResponse(JSON.stringify({ reply: 'Try a different snare.', action }), { context: {} }).action
it('keeps the same genre choices on both sides', () => {
  expect(styles).toEqual(['My beat', ...genres.map((g) => g.name)])
})
it('allows only valid masks and known studio tools', () => {
  const test = { type: 'groove', genre: 'My beat', label: 'Test beat', rows: { snare: '....x.......x...' } }
  expect(ask(test)).toMatchObject(test)
  for (const wrong of [
    { rows: { snare: 'x' } },
    { rows: { tom: '................' } },
    { swing: -1 },
    { genre: 'Unknown' },
  ])
    expect(ask({ ...test, ...wrong })).toBeUndefined()
  const studio = { type: 'studio', tool: 'sequence', sequence: 'Finger', label: 'Open it' }
  expect(ask(studio)).toMatchObject(studio)
  expect(ask({ ...studio, sequence: 'Evil' })).toBeUndefined()
  expect(ask({ ...studio, tool: 'file' })).toBeUndefined()
})
it('limits the proposed changes to the requested rows and preserves the beat as it was', () => {
  const source: BeatSource = { grid: makeGrid(0), tempo: 81, genre: 0, drop: 'off' }
  const change = proposeBeat({ genre: 'My beat', rows: { snare: '............x...' } }, 'Later', source)
  source.grid.rows[0].fill(false)
  expect(compactBeat(change.before).rows.kick).toBe('x.......x.......')
  expect(compactBeat(change).rows.snare).toBe('............x...')
  expect(compactBeat(change).rows.kick).toBe('x.......x.......')
  expect(compactBeat(change.before).rows.snare).toBe('....x.......x...')
  expect(compactBeat(change).bpm).toBe(81)
})
