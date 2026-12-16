import { describe, it, expect } from 'vitest'
import { demoTracks } from '../src/audio/screenDeck'
import { screenMovie, validVisual } from '../src/instrument/movie'
import { tapeBeat } from '../src/instrument/deckMovie'
import { movieActor } from '../src/instrument/movieActor'
import { PathPractice } from '../src/instrument/pathPractice'
import { playChoices, screenGroups } from '../src/instrument/displayProtocol.mjs'
import { machine } from '../src/instrument/machine'

describe('Tape, loop switching and Album in chat', () => {
  it('keeps the physical controls, display and rehearsal in sync while scrubbing every procedure', () => {
    const live = JSON.stringify([machine.settings, machine.tape])
    for (const screen of screenGroups.Recording)
      for (const mode of playChoices[screen as keyof typeof playChoices] ?? [undefined]) {
        const spec = validVisual({ screen, mode, bpm: 75, track: 3 })
        expect(spec?.mode).toBe(mode)
        const movie = screenMovie(spec!)
        const p = new PathPractice(spec!, true)
        const before = JSON.stringify(movie.sample(0).state)
        for (const action of movie.deck!) {
          const time = (action.at + action.lift) / 2
          const snap = movieActor(movie, time, true, false)
          const name = screen + ' ' + mode + ' ' + action.label
          for (const key of action.grip.keys) {
            if (key.startsWith('k')) {
              expect(snap.dial?.id, name).toBe(key)
              p.input({ dial: +key.at(-1)!, delta: action.grip.direction! })
            } else {
              expect(snap.pressed.has(key), name).toBe(true)
              p.tap(key)
            }
          }
          expect(p.notice, name).toBe('')
        }
        expect(p.done).toBe(true)
        movie.sample(movie.duration - 0.0001)
        expect(JSON.stringify(movie.sample(0).state), screen + ' ' + mode).toBe(before)
      }
    expect(JSON.stringify([machine.settings, machine.tape])).toBe(live)
  })
  it('returns after one sparse bar and previews a mid-bar leap in place', () => {
    const m = screenMovie({ screen: 'Loop', mode: 'leave and return', bpm: 60 })
    const tape = (b: number) => m.sample(b).state.tape
    expect(tape(2).queued?.start).toBe(4)
    expect(tape(3).position).toBe(3)
    expect(tape(4).inPoint).toBe(4)
    expect(tape(6).queued?.start).toBe(0)
    expect(tape(8).position).toBe(0)
    const { tracks, rate } = demoTracks(m, 60, 1)
    for (const j of [0, 1, 2, 3]) {
      const audible = (index: number) =>
        tracks[j].subarray(index * rate, (index + 1) * rate).some((x) => Math.abs(x) > 0.01)
      expect(audible(0)).toBe(true)
      expect(audible(4)).toBe(j === 1 || j === 3)
      expect(audible(8)).toBe(true)
    }
    expect(tapeBeat('Loop', 2, true, 'jump now')).toBe(6)
    expect(tapeBeat('Loop', 2, true, 'queue next')).toBe(2)
  })
  it('keeps time during a looped break, holds the position for a free one, and integrates a speed change', () => {
    expect(tapeBeat('Break', 5, false, 'loop')).toBe(1)
    expect(tapeBeat('Break', 5, false, 'free')).toBe(3)
    expect(tapeBeat('Tape', 5, true, 'speed') - tapeBeat('Tape', 4, true, 'speed')).toBe(0.5)
    expect(tapeBeat('Tape', 9, true, 'speed') - tapeBeat('Tape', 8, true, 'speed')).toBe(1)
  })
  it('opens the record-a-layer guide on a real, empty track and points at that same track', () => {
    for (const step of [1, 2, 3]) {
      const movie = screenMovie({ screen: 'Guide', recipe: 'tape', step })
      const state = movie.sample(movie.duration * 0.5).state
      expect(state.tape.track).toBe(3)
      expect(state.tape.regions[state.tape.track]).toEqual([])
      if (step === 2)
        expect(movieActor(movie, movie.duration * 0.5, true, false).pressed.has('t4')).toBe(true)
    }
  })
  it('flips Album only at T4, then keeps the label flat during playback and rewind', () => {
    const m = screenMovie({ screen: 'Album', mode: 'listen', bpm: 60, side: 1 })
    expect(m.sample(0).state.settings.album).toBe(0)
    expect(m.sample(0.725).state.albumFlip).toBeCloseTo(0.5)
    expect(m.sample(3).state).toMatchObject({ albumFlip: 1, albumPlaying: true, settings: { album: 1 } })
    expect(m.sample(7).state.albumFlip).toBe(1)
    expect(m.sample(0.725).state.albumFlip).toBeCloseTo(0.5)
  })
  it('records after the chord lifts and stops Tape separately from Album', () => {
    const m = screenMovie({ screen: 'Tape', bpm: 60, track: 4 })
    const pose = movieActor(m, 3.3, true, false)
    expect(pose.pressed.size).toBe(0)
    expect(pose.preview?.tape.recording).toBe(true)
    expect(m.sample(6.1).state.tape.playing).toBe(false)
    const album = screenMovie({ screen: 'Album', bpm: 60, side: 1 })
    expect(album.sample(3.4).state.page).toBe('tape')
    expect(album.sample(4).state.albumRecording).toBe(true)
    expect(album.sample(8.6).state.tape.playing).toBe(true)
    expect(album.sample(8.6).state.albumRecording).toBe(false)
    expect(album.sample(10).state.tape.playing).toBe(false)
  })
  it('removes the original take and plays each drop of that audio twice', () => {
    const m = screenMovie({ screen: 'Lift and drop', mode: 'repeat drop', track: 1, bpm: 60 })
    const { tracks, rate } = demoTracks(m, 60, 0)
    expect(tracks[0].subarray(11 * rate, 13 * rate).every((n) => n === 0)).toBe(true)
    expect(tracks[0].subarray(14 * rate, 16 * rate).some((n) => n > 0.1)).toBe(true)
    expect(tracks[0][14 * rate + 123]).toBe(tracks[0][16 * rate + 123])
    expect(m.sample(7).state.tape.regions[0]).toEqual([
      { start: 5, end: 7 },
      { start: 7, end: 9 },
    ])
  })
})
