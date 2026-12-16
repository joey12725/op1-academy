import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { machine as m } from '../src/instrument/machine'
import { engine } from '../src/audio/engine'
import { effects, engines, lfos, movePreset, patches } from '../src/instrument/patches'
import { seqNames } from '../src/instrument/sequencers'
import { radioBand, useRadio, type RadioDial } from '../src/lib/radio'

const initial = structuredClone(m.settings)
beforeEach(() => {
  vi.useFakeTimers()
  vi.spyOn(engine, 'start').mockReturnValue({} as AudioContext)
  m.settings = structuredClone(initial)
  m.mode('synth', true)
})
afterEach(() => {
  m.panic()
  vi.clearAllTimers()
  vi.useRealTimers()
  vi.restoreAllMocks()
})

// Follow the panel event order. Calling turn() alone (e.g. with a mouse
// wheel) skips the press that used to dismiss the menu before a drag.
function touch(id: string) {
  m.press(id)
  m.release(id, true)
}
function drag(i: number, amount: number) {
  const menu = m.browser
  m.press('k' + i)
  expect(m.browser).toBe(menu)
  m.turn(i, amount)
  m.release('k' + i, true)
  expect(m.browser).toBe(menu)
}

describe('browsing on the instrument', () => {
  it('auditions both preset columns without changing the slot, then confirms on the same number', () => {
    const original = structuredClone(m.patch)
    touch('shift')
    touch('s1')
    expect(m.shift).toBe(false)
    drag(0, 1)
    drag(1, 1)
    expect(m.dials.values.slice(0, 2)).toEqual(['Cluster', 'Octave cloud'])
    expect(engine.playingPatch.name).toBe('Octave cloud')
    expect(m.patch).toEqual(original)
    expect(m.settings.saved.synth[0]).toEqual(original)
    m.cancelMenu()
    expect(engine.playingPatch).toBe(m.patch)
    m.tap('s1', true)
    drag(0, 1)
    drag(1, 1)
    touch('s1')
    expect(m.browser).toBeUndefined()
    expect(m.patch.name).toBe('Octave cloud')
    expect(m.settings.saved.synth[0]).toEqual(m.patch)
    expect(m.settings.bank.synth[1]).toEqual(initial.bank.synth[1])
  })

  it('lets Shift, a slot and an encoder all be held at once, including a drum kit', () => {
    m.mode('drum')
    m.press('shift')
    m.press('s1')
    drag(1, 1)
    expect(engine.playingPatch.name).toBe('Attic')
    drag(0, 1)
    drag(1, 1)
    expect(engine.playingPatch.name).toBe('Galactic')
    m.release('shift', true)
    m.release('s1', true)
    expect(m.shift).toBe(false)
    expect(m.browser?.type).toBe('preset')
    touch('s1')
    expect(m.patch.engine).toBe('D-Box')
    expect(m.patch.name).toBe('Galactic')
    expect(m.held.size).toBe(0)
  })

  it('accepts Shift and confirms a preset after a slider drag without taking over text entry or arrows', async () => {
    const field = Object.assign(new EventTarget(), {
      slider: true,
      matches: (s: string) => field.slider && s === 'input[type=range]',
      closest: (s: string) => (s.includes('input') ? field : null),
    })
    vi.stubGlobal('location', { hash: '#jam' })
    vi.stubGlobal('window', field)
    let remove: (() => void) | undefined
    const key = (code: string, value: string, up = false) => {
      const event = new Event(up ? 'keyup' : 'keydown', { cancelable: true })
      field.dispatchEvent(Object.assign(event, { code, key: value }))
      return event.defaultPrevented
    }
    try {
      const { setupGlobalKeys } = await import('../src/lib/ui')
      remove = setupGlobalKeys()
      expect(key('ArrowRight', 'ArrowRight')).toBe(false)
      expect(key('ShiftLeft', 'Shift')).toBe(true)
      expect(key('Digit1', '!')).toBe(true)
      key('Digit1', '!', true)
      key('ShiftLeft', 'Shift', true)
      expect(m.browser?.type).toBe('preset')
      expect(m.shift).toBe(false)
      drag(1, 1)
      const next = engine.playingPatch.name
      expect(key('Digit1', '1')).toBe(true)
      key('Digit1', '1', true)
      expect(m.browser).toBeUndefined()
      expect(m.patch.name).toBe(next)
      field.slider = false
      expect(key('ShiftLeft', 'Shift')).toBe(false)
      expect(key('Digit1', '!')).toBe(false)
      expect(m.held.size).toBe(0)
    } finally {
      remove?.()
      vi.unstubAllGlobals()
    }
  })

  it('keeps the sound selected at the edge of the engine list', () => {
    const index = patches.synth.findIndex((p) => p.name === 'Mallet')
    expect(movePreset('synth', index, 0, -3)).toBe(index)
  })

  it('can reach and confirm every synth, effect, LFO and sequencer using the same gestures', () => {
    const { adsr, fx, mod } = structuredClone(m.patch)
    for (const [button, items] of [
      ['t1', engines],
      ['t3', effects],
      ['t4', lfos],
      ['seq', seqNames],
    ] as const) {
      for (const [index, choice] of items.entries()) {
        m.tap(button, true)
        const offset = index - m.browser!.index
        drag(0, offset)
        expect(m.browser!.items[m.browser!.index]).toBe(choice)
        drag(2, 3)
        expect(m.dials.values[0]).toBe(choice)
        touch(button)
        expect(m.browser).toBeUndefined()
        if (button === 't1') expect(m.patch).toMatchObject({ engine: choice, adsr, fx, mod })
        if (button === 't3') expect(m.patch).toMatchObject({ effect: choice, fxOn: true })
        if (button === 't4') expect(m.patch).toMatchObject({ lfo: choice, modOn: true })
        if (button === 'seq') expect(m.seq).toMatchObject({ name: choice, on: true })
      }
    }
  })

  it('keeps the master FX selector separate and restores the prior mix on cancel', () => {
    const mix = structuredClone(m.settings.mix)
    const set = vi.spyOn(engine, 'setMix')
    touch('mixer')
    m.tap('t3', true)
    drag(0, 1)
    const effect = m.dials.values[0]
    expect(set.mock.lastCall?.[0].effect).toBe(effect)
    m.cancelMenu()
    expect(set.mock.lastCall?.[0]).toEqual(mix)
    m.tap('t3', true)
    drag(0, 1)
    touch('t3')
    expect(m.settings.mix.effect).toBe(effect)
    expect(m.patch).toEqual(initial.bank.synth[0])
  })

  it('never enters a step or starts armed Tape while sounding a menu choice', () => {
    const play = vi.spyOn(engine, 'pressKey').mockImplementation(() => {})
    m.pickSeq('Endless')
    const before = structuredClone(m.seq.steps)
    touch('rec')
    m.press('shift')
    touch('seq')
    drag(0, 1)
    m.key(60, 'ptr', true)
    expect(play).toHaveBeenCalledOnce()
    expect(m.tape.playing).toBe(false)
    expect(m.tapeArmed).toBe(true)
    expect(m.seq.steps).toEqual(before)
    touch('seq')
    m.release('shift')
    m.key(60, 'ptr', false)
    expect(m.keys.size).toBe(0)
    expect(m.running).toBe(false)
    touch('stop')
  })

  it('only stores a five-second hold and never latches Shift on pointer cancellation', () => {
    const before = structuredClone(m.patch)
    m.press('shift')
    m.release('shift', false)
    expect(m.shift).toBe(false)
    m.turn(0, 5)
    m.press('s1')
    vi.advanceTimersByTime(4900)
    m.release('s1')
    vi.advanceTimersByTime(200)
    expect(m.settings.saved.synth[0]).toEqual(before)
    m.press('s1')
    vi.advanceTimersByTime(5000)
    m.release('s1')
    expect(m.settings.saved.synth[0]).toEqual(m.patch)
    expect(m.settings.saved.synth[0]).not.toEqual(before)
  })
})
describe('Recording from the panel', () => {
  it('uses green to tune by ticks and seeks one station when pressed by keyboard or pointer', () => {
    const prev = useRadio.getState()
    const dial: RadioDial = {
      place: {
        name: 'Tokyo',
        region: 'Tokyo',
        country: 'Japan',
        code: 'JP',
        latitude: 35,
        longitude: 139,
        countryWide: false,
      },
      stations: Array.from({ length: 5 }, (_, n) => ({
        id: crypto.randomUUID(),
        name: 'Channel ' + n,
        region: '',
        tags: '',
        codec: 'OGG',
        area: 'local',
      })),
    }
    try {
      useRadio.setState({ dial, band: radioBand(dial, 0), bank: 0 })
      m.openInputPage()
      m.settings.input = [3, 20, 0, 75]
      m.turn(1, 2)
      expect(m.settings.input[1]).toBe(22)
      m.clickKnob(1)
      expect(m.settings.input[1]).toBe(25)
      m.press('k1')
      m.clickKnob(1)
      m.release('k1')
      expect(m.settings.input[1]).toBe(50)
    } finally {
      useRadio.setState(prev, true)
    }
  })
  it('keeps sampling on the panel and reserves the Tape input action for Tape and Mixer', () => {
    const media = vi.fn()
    m.onMedia = media
    try {
      for (const kind of ['drum', 'synth'] as const) {
        touch(kind)
        touch('mic')
        expect(m.page).toBe('input')
        touch('mic')
        expect(m.page).toBe(kind)
        expect(media).not.toHaveBeenCalled()
      }
      for (const page of ['tape', 'mixer']) {
        touch(page)
        touch('shift')
        touch('mic')
        expect(m.page).toBe('input')
        touch('mic')
        expect(m.page).toBe(page)
        expect(media).toHaveBeenCalledWith('audioInput')
      }
    } finally {
      m.onMedia = undefined
    }
  })
  it('leaves Tape armed until a routed station is live and always lets an overdub stop', () => {
    const previous = engine.tape
    const radio = useRadio.getState()
    try {
      engine.tape = { ...previous, loop: true, inPoint: 1, outPoint: 3 }
      touch('tape')
      m.settings.input[0] = 3
      m.inputEnabled = true
      useRadio.setState({
        band: {
          place: {
            name: 'London',
            region: 'England',
            country: 'United Kingdom',
            code: 'GB',
            latitude: 51.5,
            longitude: 0,
            countryWide: false,
          },
          stations: [
            { id: 'fm', index: 50, name: 'FM', region: '', tags: '', area: 'local', codec: 'MP3' },
          ],
        },
        state: { id: 'fm', phase: 'connecting' },
      })
      m.armOneLoop()
      touch('play')
      expect(m.tape.recording).toBe(false)
      expect(m.oneLoopArmed).toBe(true)
      useRadio.setState({ state: { id: 'fm', phase: 'live' } })
      touch('play')
      expect(m.tape.recording).toBe(true)
      useRadio.setState({ state: { id: 'fm', phase: 'failed' } })
      touch('rec')
      expect(m.tape.recording).toBe(false)
      touch('rec')
      expect(m.tape.recording).toBe(false)
      touch('stop')
    } finally {
      useRadio.setState(radio, true)
      m.inputEnabled = false
      engine.tape = previous
    }
  })
  it('disarms on Stop all, and Play starts only the next armed loop at its left marker', () => {
    const previous = engine.tape
    try {
      engine.tape = { ...previous, loop: true, inPoint: 1, outPoint: 3, position: 2 }
      touch('tape')
      m.armOneLoop()
      expect(m.tapeArmed).toBe(true)
      expect(m.tape.position).toBe(1)
      m.panic()
      expect(m.tapeArmed || m.oneLoopArmed).toBe(false)
      m.armOneLoop()
      touch('play')
      expect(m.tape).toMatchObject({ playing: true, recording: true, singlePass: true, position: 1 })
      engine.onTape!(m.tape)
      engine.tape = { ...m.tape, playing: false, recording: false, singlePass: false }
      engine.onTape!(m.tape)
      expect(m.tapeArmed || m.oneLoopArmed).toBe(false)
      touch('play')
      expect(m.tape).toMatchObject({ playing: true, recording: false, singlePass: false })
      touch('stop')
    } finally {
      engine.tape = previous
    }
  })
})
