import { describe, it, expect } from 'vitest'
import { EntryPractice } from '../src/instrument/entryPractice'
import { draftPattern, savePattern } from '../src/instrument/exampleDraft'
import type { ScreenSpec } from '../src/instrument/movie'
import { MidiBridge } from '../src/lib/midi'
import { LOW } from '../src/lib/music'
const endless = {
  screen: 'Endless',
  length: 3,
  lengths: [2, 1, 1],
  hits: [
    { step: 1, note: 60 },
    { step: 1, note: 64 },
    { step: 3, note: 67 },
  ],
}
function physical(p: EntryPractice) {
  return (key: string, down = true) => p.input({ source: 'ctrl:' + key, key, down })
}
function play(spec: ScreenSpec) {
  const p = new EntryPractice(spec)
  for (let i = 0; i < 512 && p.action; i++) {
    const a = p.action
    const shift = a.kind === 'keys' || a.kind === 'rest'
    if (shift !== p.shift) p.tap('shift')
    if (a.kind === 'move') p.input({ dial: 0, delta: a.step - p.seq.cursor })
    if (a.kind === 'keys' || a.kind === 'bank') for (const n of a.notes) p.tap('n' + (n - LOW))
    for (let t = 0; t < a.extra; t++) p.tap('right')
    if (a.kind === 'rest') p.tap('right')
    expect(p.error).toBe('')
    expect(p.index).toBeGreaterThan(i)
  }
  expect(p.result()).toEqual({ ...savePattern(draftPattern(spec)), enter: false })
}
describe('enter an example on a disposable panel', () => {
  it('uses real edit operations for all three sequencers, held notes, cropped loops and empty banks', () => {
    for (const screen of ['Pattern', 'Finger', 'Endless']) {
      for (const voice of ['drum', 'synth'] as const) play({ screen, voice })
      play({ screen, hits: [], length: 4 })
    }
    play(endless)
    play({
      screen: 'Pattern',
      start: 4,
      length: 8,
      hits: [
        { step: 6, note: 53 },
        { step: 6, note: 61 },
        { step: 11, note: 55 },
      ],
    })
    play({
      screen: 'Finger',
      length: 29,
      solo: 2,
      swing: 59,
      hits: [{ step: 26, note: 53 }],
      second: { length: 7, swing: 63, hits: [{ step: 4, note: 63 }] },
    })
  })
  it('keeps prior work after a near miss, blocks Shift + blue and allows overshooting the cursor', () => {
    const p = new EntryPractice({
      screen: 'Pattern',
      hits: [
        { step: 1, note: 53 },
        { step: 5, note: 55 },
      ],
    })
    p.tap('n0')
    expect(p.error).toMatch(/Shift/)
    p.tap('shift')
    p.tap('n2')
    expect(p.error).toMatch(/Snare/)
    p.tap('n0')
    p.input({ dial: 0, delta: 3 })
    expect(p.error).toMatch(/erase/)
    expect(p.seq.cursor).toBe(1)
    p.tap('shift')
    p.input({ dial: 0, delta: 5 })
    expect(p.seq.cursor).toBe(6)
    p.input({ dial: 0, delta: -2 })
    p.tap('shift')
    p.tap('n2')
    expect(p.done).toBe(false)
    p.tap('shift')
    expect(p.result()?.hits).toEqual([
      { step: 1, note: 53 },
      { step: 5, note: 55 },
    ])
  })
  it('rolls back partial grips and accepts another note order, releasing in either order', () => {
    const p = new EntryPractice(endless)
    const k = physical(p)
    k('shift')
    k('n7')
    k('n7', false)
    expect(p.error).toMatch(/chord/)
    expect(p.seq.steps[0]).toHaveLength(0)
    k('n11')
    k('n7')
    expect(p.needsTie).toBe(true)
    k('n7', false)
    k('n11', false)
    expect(p.error).toMatch(/arrow/)
    expect(p.seq.steps[0]).toHaveLength(0)
    k('n11')
    k('n7')
    k('right')
    k('right', false)
    k('n11', false)
    k('n7', false)
    expect(p.action?.kind).toBe('rest')
    k('right')
    k('right', false)
    k('n14')
    p.input({ reset: true })
    expect(p.seq.steps[0]).toHaveLength(2)
    expect(p.notes).toEqual([])
    expect(p.shift).toBe(false)
    k('shift')
    k('n14')
    k('shift', false)
    k('n14', false)
    expect(p.done).toBe(true)
    expect(p.result()?.lengths).toEqual([2, 1, 1])
    expect(p.result()?.hits?.map((h) => h.note)).toEqual([64, 60, 67])
  })
})
it('routes MIDI to the private exercise, drops CC outside CTRL, releases grips and restores the original route', () => {
  const b = new MidiBridge()
  const seen: string[] = []
  b.onNote = (_, __, id, down) => seen.push(id + ' ' + down)
  b.onRemote = () => seen.push('panel')
  b.onCC = () => seen.push('cc')
  const p = new EntryPractice({
    screen: 'Pattern',
    hits: [
      { step: 1, note: 53 },
      { step: 4, note: 55 },
    ],
  })
  const send = (...data: number[]) =>
    b.receive({ data, timeStamp: performance.now() } as unknown as MIDIMessageEvent)
  const stop = b.rehearse(
    () => p.kind,
    (e) => p.input(e),
  )
  send(176, 43, 127)
  expect(p.shift).toBe(false)
  b.setRemote('relative')
  send(176, 43, 127)
  send(144, 53, 108)
  expect(p.notes).toEqual([53])
  send(128, 53, 0)
  send(176, 43, 0)
  send(176, 1, 2)
  expect(p.seq.cursor).toBe(3)
  send(176, 43, 127)
  send(144, 55, 110)
  b.disconnect()
  expect(p.shift).toBe(false)
  expect(p.notes).toEqual([])
  expect(p.seq.cursor).toBe(3)
  expect(p.seq.steps[0][0].notes).toEqual([53])
  expect(seen).toEqual([])
  stop()
  send(144, 64, 95)
  send(144, 64, 0)
  expect(seen).toEqual(['midi:1-64 true', 'midi:1-64 false'])
})
