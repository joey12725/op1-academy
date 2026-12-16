import { it, expect, vi } from 'vitest'
import { machine as m } from '../src/instrument/machine'
import { engine } from '../src/audio/engine'
import { turnToolClock } from '../src/instrument/toolClock'
import { screenMovie } from '../src/instrument/movie'
import { canHear } from '../src/instrument/screenScore'
import { movieActor } from '../src/instrument/movieActor'

it('explains the source page without operating the transport or changing a knob', () => {
  vi.useFakeTimers()
  vi.spyOn(engine, 'start').mockReturnValue({} as AudioContext)
  try {
    for (const [view, key, meaning] of [
      ['tape', 's4', 'Break'],
      ['tape', 't2', 'Track 2'],
      ['mixer', 't3', 'Master effect'],
      ['album', 't4', 'Switch album side'],
      ['com', 't3', 'Disk'],
    ] as const) {
      m.page = view
      const original = m.dials.labels[0]
      const sound = structuredClone(m.settings)
      m.press('help')
      m.tap(key)
      expect(m.page).toBe('help')
      expect(m.tip).toBe(meaning)
      m.turn(0, 1)
      expect(m.tip).toBe(original || 'Unused')
      expect(m.settings).toEqual(sound)
      m.release('help')
      expect(m.page).toBe(view)
    }
  } finally {
    m.release('help')
    m.mode('synth', true)
    vi.restoreAllMocks()
    vi.useRealTimers()
  }
})
it('the Tools clock keeps ticking through the end of a month, year and a second visit', () => {
  expect(turnToolClock(new Date(2024, 0, 31), 0, 1)).toEqual(new Date(2024, 1, 29))
  expect(turnToolClock(new Date(2026, 2, 31), 0, -1)).toEqual(new Date(2026, 1, 28))
  expect(turnToolClock(new Date(2026, 11, 31, 23, 59), 3, 1)).toEqual(new Date(2027, 0, 1))
  vi.useFakeTimers()
  vi.setSystemTime(new Date(2026, 11, 31, 23, 59, 58))
  vi.spyOn(engine, 'start').mockReturnValue({} as AudioContext)
  try {
    m.tap('help', true)
    expect(m.page).toBe('tools')
    m.turn(2, 2)
    vi.advanceTimersByTime(3100)
    m.mode('synth', true)
    m.tap('help', true)
    expect(m.time).toEqual(new Date(2027, 0, 1, 2, 0, 1, 100))
    expect(m.dials.values).toEqual([1, 1, 2, 0])
    expect(new Date()).toEqual(new Date(2027, 0, 1, 0, 0, 1, 100))
  } finally {
    m.mode('synth', true)
    vi.restoreAllMocks()
    vi.useRealTimers()
  }
})
it('shows the same key and octave in the Help bubble and on the instrument', () => {
  const demo = screenMovie({ screen: 'Help', key: 71, octave: 1 })
  for (const s of [0, 1.3, 2, 3, 4.7]) {
    const state = demo.sample(s).state
    expect([...state.keys.values()]).toEqual([state.current])
    expect(state.tip).toBe(state.current === 83 ? 'B5' : 'E5')
    expect(movieActor(demo, s, true, true).pressed.has('n' + (state.current - 65))).toBe(true)
  }
})
it('a Clock example turns the requested encoder and constrains day to month', () => {
  const movie = screenMovie({ screen: 'Clock', values: [2, 31, 13, 23], turn: 'white', from: 0 })
  expect(canHear(movie)).toBe(false)
  expect(movie.targets).toEqual([2, 28, 13, 23])
  expect(movie.sample(0).state.time.getHours()).toBe(0)
  const end = movie.sample(4)
  expect(end.state.time.getHours()).toBe(13)
  expect(end.state.time.getDate()).toBe(28)
  expect(end.dial).toBe(2)
})
it('the Erase lesson shows a safe exit and never rehearses confirming', () => {
  const movie = screenMovie({ screen: 'Erase' })
  expect(movie.sample(0).state.page).toBe('erase')
  expect(movieActor(movie, movie.duration * 0.55, true, true).pressed.has('stop')).toBe(true)
  for (let i = 0; i < 24; i++) {
    const t = (movie.duration * i) / 24
    const frame = movie.sample(t)
    expect(frame.state.confirmed ?? []).toHaveLength(0)
    expect([...movieActor(movie, t, true, true).pressed].some((k) => /^t[1-4]$/.test(k))).toBe(false)
  }
  expect(movie.sample(movie.duration * 0.84).state.page).toBe('tape')
  expect(movie.sample(0.5).state.page).toBe('erase')
})
