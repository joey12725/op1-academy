import { expect, it, vi } from 'vitest'
import {
  walkFor,
  recentDisplays,
  viewedStep,
  tabLabel,
  validNextScreens,
} from '../src/instrument/walkthrough'
import { machine as m } from '../src/instrument/machine'
import { engine } from '../src/audio/engine'
import { seatFingerPlayers, seqBank } from '../src/instrument/sequencers'
import { fingerDisplayState } from '../src/instrument/fingerScreen'
import { screenMovie } from '../src/instrument/movie'

it('preserves the current comparison without sending a draft, crossing chat boundaries, or changing the example', () => {
  const comparison = {
    visual: { screen: 'Finger' },
    nextScreens: [
      { screen: 'Finger', mode: 'replace' },
      { screen: 'Finger', mode: 'fill in' },
    ],
  }
  const { steps } = walkFor(comparison)
  expect(steps.map((s) => tabLabel(steps, s))).toEqual(['Join', 'Replace', 'Fill in'])
  viewedStep(comparison, 1)
  const view = recentDisplays([comparison])
  expect(view.previousScreens).toEqual([{ screen: 'Finger', mode: 'replace' }])
  expect(view.screenWalkthrough?.step).toBe(2)
  expect(view.screenWalkthrough?.settings).toHaveLength(3)
  expect(recentDisplays([structuredClone(comparison)]).screenWalkthrough?.step).toBe(1)
  expect(walkFor({ visual: { screen: 'Guide', recipe: 'tape', step: 2 } }).first).toBe(1)
  expect(walkFor({ visual: { screen: 'Guide', recipe: 'tape', step: 2 } }, true).steps).toHaveLength(1)
})
it('keeps an invalid or oversized chain from silently skipping an instruction', () => {
  expect(
    validNextScreens([{ screen: 'Tape' }, { screen: 'Bogus' }, { screen: 'Lift and drop' }]),
  ).toBeUndefined()
  expect(validNextScreens(Array(5).fill({ screen: 'Tape' }))).toBeUndefined()
  expect(validNextScreens([{ screen: 'Tape', blob: 'private', action: { type: 'practice' } }])).toEqual([
    { screen: 'Tape' },
  ])
})
it('keeps each Finger performer seated across cue, handoff, retrigger and rewind', () => {
  expect(seatFingerPlayers([3, 4], [4])).toEqual([-1, 4])
  expect(seatFingerPlayers([-1, 4], [4, 5])).toEqual([5, 4])
  for (const mode of ['replace', 'join', 'fill in']) {
    const a = screenMovie({ screen: 'Finger', bpm: 60, mode })
    const players = (t: number) => fingerDisplayState(a.sample(t).state).players
    expect(players(1)).toEqual([0, -1])
    expect(players(4)).toEqual([0, 1])
    expect(players(7)).toEqual(mode === 'replace' ? [-1, 1] : [0, -1])
    expect(players(1)).toEqual([0, -1])
  }
})
it('Finger arrows change the octave of the next entry while blue moves the cursor and the same white key triggers its bank', () => {
  vi.useFakeTimers()
  vi.spyOn(engine, 'start').mockReturnValue({} as AudioContext)
  vi.spyOn(engine, 'play').mockReturnValue({} as ReturnType<typeof engine.play>)
  vi.spyOn(engine, 'release').mockImplementation(() => {})
  try {
    m.mode('synth', true)
    m.pickSeq('Finger')
    m.clearSequence()
    m.tap('right')
    expect(m.octave).toBe(1)
    expect(m.seq.cursor).toBe(0)
    m.press('shift')
    m.key(60, 'a', true)
    m.key(60, 'a', false)
    m.release('shift')
    expect(seqBank(m.seq)[0].notes).toEqual([72])
    m.key(53, 'first', true)
    expect(m.seq.finger).toBe(0)
    m.key(55, 'other', true)
    expect(m.fingerPlayers).toEqual([0, 1])
    m.key(53, 'first', false)
    expect(m.fingerPlayers).toEqual([-1, 1])
    expect(m.playingKeyIndex('other', m.keys.get('other')!)).toBe(2)
    m.key(55, 'other', false)
    m.tap('left')
    expect(m.seq.steps[0][0].notes).toEqual([72])
  } finally {
    m.endSeq()
    vi.restoreAllMocks()
    vi.useRealTimers()
  }
})
