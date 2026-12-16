import { describe, it, expect } from 'vitest'
import { canRehearseDial, DialPractice } from '../src/instrument/dialPractice'
import { screenMovie } from '../src/instrument/movie'
import { screenDials } from '../src/instrument/machine'
import { screenScore } from '../src/instrument/screenScore'
import { encoderColors, screenNames } from '../src/instrument/displayProtocol.mjs'

describe('Match one dial on a private copy', () => {
  it('can reach the demonstrated change using actual dial increments in each lesson', () => {
    const problems: string[] = []
    let count = 0
    for (const screen of screenNames) {
      for (const shift of [false, true]) {
        if (
          shift &&
          !['Drum', 'Sampler', 'D-Box', 'D-Synth', 'Tremolo', 'Value', 'Bender', 'Drive'].includes(screen)
        )
          continue
        for (const turn of encoderColors) {
          const movie = screenMovie({ screen, turn, shift })
          if (!canRehearseDial(movie)) continue
          const f = movie.sample(3)
          if (encoderColors[f.dial!] !== turn) continue
          const p = new DialPractice(movie)
          const initial = p.reading
          if (p.shiftNeeded) p.input({ source: 'kbd', key: 'shift', down: true })
          const sign = Math.sign(p.want - p.start)
          for (let i = 0; i < 101 && !p.done; i++) p.turn(p.index, sign)
          const str =
            screen +
            ' ' +
            turn +
            (shift ? ' Shift' : '') +
            ' ' +
            initial +
            ' to ' +
            p.desired +
            ' ended ' +
            p.reading
          if (!p.name || !p.done || p.desired === initial) problems.push(str)
          count++
        }
      }
    }
    expect(problems).toEqual([])
    expect(count).toBeGreaterThan(130)
  })
  it('guards secondary controls and does not mutate the posted scene', () => {
    const movie = screenMovie({ screen: 'Pan', turn: 'green', values: [50, 72, 28, 40], from: 22 })
    const p = new DialPractice(movie)
    p.input({ dial: 1, delta: 50 })
    expect(p.hint).toMatch(/Shift/)
    expect(p.value).toEqual(22)
    p.input({ key: 'shift', source: 'kbd', down: true })
    p.input({ dial: 3, delta: 50 })
    expect(p.hint).toContain('green')
    p.input({ dial: 1, delta: 50 })
    expect(p.done).toBe(true)
    expect(p.reading).toBe(0.44)
    p.reset(true)
    expect(p.done).toBe(false)
    expect(p.hints).toBe(false)
    expect(screenDials(movie.sample(0).state).values[1]).toBe(-0.56)
  })
  it('distinguishes bypass from a low send', () => {
    const p = new DialPractice(screenMovie({ screen: 'Master effect', effect: 'Spring', bypass: true }))
    p.slide(p.want)
    expect(p.waitingForBypass).toBe(true)
    p.input({ source: 'mouse', key: 't3', down: true })
    expect(p.done).toBe(true)
    expect(p.pose(true, false, 0).preview!.settings.mix.fxOn).toBe(false)
    expect(p.goal.sample(0).state.settings.mix.fxOn).toBe(true)
  })
  it('keeps the portamento audible and a single continuous attack in Legato', () => {
    const score = screenScore(
      screenMovie({ screen: 'Play mode', values: [2, 61, 0, 0], turn: 'green', from: 61 }),
    )
    expect(score[1]).toMatchObject({ legato: true, fromNote: 60, note: 67 })
    expect(score[0].gate).toBeGreaterThan(score[1].at)
  })
})
