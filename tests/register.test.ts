import { describe, expect, it } from 'vitest'
import { fitOctave, keyHits, pitchOf, transposeExample } from '../src/instrument/register'
import { previewTime } from '../src/instrument/entryMovie'
import { EntryPractice } from '../src/instrument/entryPractice'
import { screenMovie, validVisual } from '../src/instrument/movie'
import { screenScore } from '../src/instrument/screenScore'
import { screenSettings } from '../src/instrument/screenSettings'
import { movieActor } from '../src/instrument/movieActor'
import { draftPattern, savePattern } from '../src/instrument/exampleDraft'
import { blankScreen } from '../src/instrument/exampleScreen'
import { putStep } from '../src/instrument/sequencers'

describe('the sounding register travels with a synth example', () => {
  it('keeps all physical positions at every octave, including alternate fingerings', () => {
    for (let octave = -4; octave <= 4; octave++)
      for (let key = 53; key <= 76; key++) {
        const pitch = key + octave * 12
        const hit = keyHits([pitch], 1, 'synth', octave)[0]
        expect(hit.note).toBe(key)
        expect(pitchOf(hit, octave)).toBe(pitch)
      }
    expect(fitOctave([48, 60])).toBe(-1)
    expect(fitOctave([48, 72])).toBeUndefined()
    expect(fitOctave([4])).toBeUndefined()
    expect(fitOctave([125])).toBeUndefined()
    expect(validVisual({ screen: 'Finger', voice: 'synth', octave: 5 })).toBeUndefined()
    expect(
      validVisual({
        screen: 'Finger',
        voice: 'synth',
        second: { hits: [{ step: 1, note: 59, octave: -5 }] },
      }),
    ).toBeUndefined()
    expect(
      validVisual({ screen: 'Endless', voice: 'synth', hits: [{ step: 1, note: 60, octave: 1.3 }] }),
    ).toBeUndefined()
  })
  it('moves both phrases together while retaining deliberate changes of position', () => {
    const spec = {
      screen: 'Finger',
      voice: 'synth' as const,
      octave: -1,
      hits: [{ step: 1, note: 60 }],
      second: { length: 4, swing: 50, hits: [{ step: 1, note: 60, octave: 0 }] },
    }
    const copy = savePattern(draftPattern(spec))
    expect(copy.second?.hits).toEqual(spec.second.hits)
    expect(transposeExample(copy, 4)).toBeUndefined()
    expect(transposeExample(copy, 0)?.second?.hits[0]).toEqual({ step: 1, note: 60, octave: 1 })
    expect(spec.second.hits[0].octave).toBe(0)
  })
  it('does not octave-shift the kit or its key selectors', () => {
    const m = screenMovie({
      screen: 'Finger',
      voice: 'drum',
      octave: -2,
      hits: [{ step: 1, note: 53, octave: 1 }],
    })
    expect(m.sample(0).state.seq.steps[0][0].notes).toEqual([53])
    expect(m.fingerKeys?.[0].key).toBe(53)
  })
  for (const screen of ['Pattern', 'Endless', 'Finger'] as const)
    it(screen + ' survives editing, rehearsal and rewinding without folding C3 onto C5', () => {
      const instrument = blankScreen('synth', 48, undefined, screen)
      instrument.page = 'seq'
      const grid = instrument.seq.steps[0]
      if (screen === 'Endless') grid.length = 0
      for (const step of grid) step.notes = []
      instrument.seq.cursor = 0
      putStep(instrument.seq, 48)
      putStep(instrument.seq, 60, true)
      putStep(instrument.seq, 72)
      if (screen === 'Finger') for (const row of instrument.seq.steps[1]) row.notes = []
      const source = screenSettings(instrument)!.spec
      const spec = { ...savePattern(draftPattern(source)), enter: true }
      const film = screenMovie(spec)
      const moves = film.entry!
      const first = movieActor(film, previewTime(moves.find((a) => a.kind === 'keys')!), true, true)
      expect(first.preview!.octave).toBe(-1)
      expect(first.pressed.has('n7')).toBe(true)
      expect(first.pressed.has('n19')).toBe(true)
      expect(first.marks.get(7)?.label).toBe('C3')
      expect(first.marks.get(19)?.label).toBe('C4')
      const down = moves.find((a) => a.button === 'left')!
      const state = film.sample(previewTime(down)).state
      expect(state.page).toBe(screen === 'Pattern' ? 'synth' : 'seq')
      expect(state.octave).toBe(-1)
      expect(state.shift).toBe(false)
      expect(film.sample(down.at).state.octave).toBe(0)
      expect(film.sample(film.playAt!).state.octave).toBe(0)
      expect(
        screenScore(film)
          .slice(0, 6)
          .map((e) => e.note),
      ).toEqual([48, 60, 72, 48, 60, 72])
      const practice = new EntryPractice(spec)
      let count = 0
      while (practice.action && ++count < 40) {
        const a = practice.action
        const shift = a.kind === 'keys' || a.kind === 'rest'
        if (shift !== practice.shift) practice.tap('shift')
        if (a.button) practice.tap(a.button)
        if (a.kind === 'bank' || a.kind === 'keys')
          for (const n of a.notes) practice.tap('n' + (n - 53 - 12 * practice.octave))
        expect(practice.error).toBe('')
      }
      expect(practice.done).toBe(true)
      expect(practice.octave).toBe(0)
      const result = draftPattern(practice.result()!)
      expect(result.banks[0].steps.slice(0, 2).map((x) => x.notes)).toEqual([[48, 60], [72]])
    })
  it('plays an imported wide chord without proposing a physically impossible key grip', () => {
    const spec = {
      screen: 'Endless',
      voice: 'synth' as const,
      octave: -1,
      length: 1,
      hits: [
        { step: 1, note: 60 },
        { step: 1, note: 72, octave: 0 },
      ],
    }
    for (const enter of [true, false]) {
      const film = screenMovie({ ...spec, enter })
      expect(film.entryIssue).toContain('reaches beyond')
      expect(film.entry).toBeUndefined()
      expect(
        screenScore(film)
          .slice(0, 2)
          .map((e) => e.note),
      ).toEqual([48, 72])
    }
  })
  it('preserves a held bass chord and a test note on the synth page', () => {
    const instrument = blankScreen('synth', 48, undefined, 'Arpeggio')
    instrument.page = 'seq'
    instrument.keys.set('low', 48)
    instrument.keys.set('fifth', 55)
    const film = screenMovie(screenSettings(instrument)!.spec)
    const frame = movieActor(film, 0, true, true)
    expect([...frame.preview!.keys.values()]).toEqual([48, 55])
    expect(frame.pressed.has('n7')).toBe(true)
    expect(frame.pressed.has('n14')).toBe(true)
    instrument.page = 'synth'
    const voice = screenMovie(screenSettings(instrument)!.spec)
    expect(screenScore(voice)[0].note).toBe(48)
  })
})
