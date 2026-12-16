import { describe, it, expect } from 'vitest'
import {
  modulationState,
  soundingPatch,
  parameter,
  parameters,
  routeGroup,
  midiOptions,
  midiPositions,
  midiRows,
  setMidiPosition,
  turnTarget,
  modulationAmounts,
} from '../src/audio/targets'
import {
  defaultMidiRoutes,
  newPatch,
  boxVoice,
  type Engine,
  type Quad,
  type Lfo,
} from '../src/instrument/patches'
import { followLfo } from '../src/instrument/followLfo'
import { screenMovie, validVisual } from '../src/instrument/movie'
import { screenSettings } from '../src/instrument/screenSettings'

function voice(lfo: Lfo, mod: Quad, engine: Engine = 'FM') {
  const p = newPatch(engine)
  p.lfo = lfo
  p.mod = mod
  p.modOn = true
  return p
}
describe('original LFO routing', () => {
  it('moves only the selected section and preserves the original patch on bypass', () => {
    const ctrl = modulationState()
    const v = voice('Value', [25, 60, 0, 33])
    v.cycle = 1
    ctrl.tempo = 60
    const clean = structuredClone(v)
    const changed = soundingPatch(v, ctrl, 0.25, 0, 60, 0.8)
    expect(changed.params[1]).toBeGreaterThan(clean.params[1])
    expect(changed.params[0]).toEqual(clean.params[0])
    expect(changed.fx).toBe(v.fx)
    expect(v).toEqual(clean)
    turnTarget(v, 2, 2)
    const wet = soundingPatch(v, ctrl, 0.75, 0, 60, 0.8)
    expect(wet.fx[1]).toBeLessThan(clean.fx[1])
    expect(wet.params).toBe(v.params)
    turnTarget(v, 2, 1)
    const struck = soundingPatch(v, ctrl, 0.25, 0, 60, 0.8)
    expect(struck.adsr[1]).toBeGreaterThan(v.adsr[1])
    expect(struck.params).toBe(v.params)
    v.modOn = false
    expect(soundingPatch(v, ctrl, 0.25, 0, 60, 0.8)).toBe(v)
  })
  it('resets phase per note or keeps the shared clock', () => {
    const p = voice('Value', [28, 66, 0, 0])
    p.cycle = 1
    const ctrl = modulationState()
    ctrl.tempo = 60
    const first = soundingPatch(p, ctrl, 1.25, 1, 60, 0.7)
    expect(soundingPatch(p, ctrl, 1.25, 1.25, 60, 0.7)).toEqual(p)
    p.freeLfo = true
    expect(soundingPatch(p, ctrl, 1.25, 1.25, 60, 0.7).params).toEqual(first.params)
  })
  it('distinguishes dim dots and updates only the active D-Box key', () => {
    const ctrl = modulationState()
    ctrl.tilt = 0.7
    const p = voice('Element', [0, 60, 0, 0], 'D-Box')
    boxVoice(p, 0)
    const clean = structuredClone(p)
    turnTarget(p, 3, 7)
    expect(parameter(p).label).toBe('Shift + Orange · Cutoff')
    const struck = soundingPatch(p, ctrl, 0.4, 0, 60, 0.8)
    expect(struck.box![7].second[3]).toBeGreaterThan(clean.box![7].second[3])
    expect(struck.box![7].main).toEqual(clean.box![7].main)
    expect(struck.box![1]).toBe(p.box![1])
    expect(p.box).toEqual(clean.box)
  })
  it('maps the pitch/level icon separately from the timbre wheel and inverts a bend', () => {
    const p = voice('Bender', [33, 0, 75, 89])
    const ctrl = modulationState()
    expect(parameter(p).name).toBe('Pitch')
    expect(modulationAmounts(p, p.mod)[0]).toBeGreaterThan(0)
    turnTarget(p, 1, 1)
    expect(parameter(p).name).toBe('Volume')
    expect(modulationAmounts(p, p.mod)[0]).toBe(0)
    turnTarget(p, 0, -1)
    const bent = soundingPatch(p, ctrl, 0.1, 0, 60, 0.8)
    p.flipBend = true
    const flipped = soundingPatch(p, ctrl, 0.1, 0, 60, 0.8)
    expect(bent.params[3]).toBeGreaterThan(p.params[3])
    expect(flipped.params[3]).toBeLessThan(p.params[3])
  })
  it('holds distinct reproducible random values for the selected group', () => {
    const p = voice('Random', [60, 50, 0, 0]),
      ctrl = modulationState()
    const a = soundingPatch(p, ctrl, 0.1, 0, 60, 0.7)
    const b = soundingPatch(p, ctrl, 0.1001, 0, 60, 0.7)
    expect(a.params).toEqual(b.params)
    expect(a.params.every((v, i) => v !== p.params[i])).toBe(true)
    expect(a.fx).toBe(p.fx)
    expect(soundingPatch(p, ctrl, 1, 0, 60, 0.7).params).not.toEqual(a.params)
  })
  it('turns the crank through the wrap and uses only its three dials', () => {
    const v = voice('Crank', [99, 50, 0, 0])
    turnTarget(v, 0, 1)
    turnTarget(v, 3, 40)
    expect(v.mod).toEqual([0, 50, 0, 0])
  })
  it('keeps 4 simultaneous CC routes independent and lossless through the screen protocol', () => {
    const p = voice('MIDI', [121, 66, 0, 14], 'D-Synth')
    p.extraCC = defaultMidiRoutes().slice(1)
    const ctrl = modulationState()
    ctrl.cc[121] = 0.8
    ctrl.cc[2] = 0.4
    ctrl.cc[3] = 0.5
    const playing = soundingPatch(p, ctrl, 0.3, 0, 60, 0.8)
    expect(playing.alt[0]).toBeGreaterThan(p.alt[0])
    expect(playing.adsr[0]).toBeGreaterThan(p.adsr[0])
    expect(playing.fx[0]).toBeGreaterThan(p.fx[0])
    expect(playing.params).toBe(p.params)
    expect(modulationAmounts(p, p.extraCC[2])[1]).toBeGreaterThan(0)
    for (const option of midiOptions(p)) {
      p.mod[2] = option.group * 33
      p.mod[3] = option.position
      const v = midiPositions(p)[0]
      setMidiPosition(p, 0, v)
      expect(routeGroup(p)).toBe(option.group)
      expect(parameter(p).slot).toBe(option.slot)
    }
    const m = screenMovie({
      screen: 'MIDI',
      engine: 'D-Synth',
      cc: [
        [121, 66],
        [2, 77],
        [3, 77],
        [4, 77],
      ],
      values: midiPositions(p),
    })
    const state = m.sample(4).state
    const spec = screenSettings(state)!.spec
    expect(spec.cc?.[0]).toEqual([121, 66])
    const again = screenMovie(spec).sample(4).state.patch
    expect(midiRows(again)).toEqual(midiRows(p))
    expect(validVisual({ screen: 'MIDI', cc: [[128, 50]] })).toBeUndefined()
    expect(validVisual({ screen: 'MIDI', cc: [[30, -1]] })).toBeUndefined()
  })
  it('shows the moving target without editing the routing diagram', () => {
    const m = screenMovie({
      screen: 'Value',
      effect: 'Nitro',
      values: [28, 45, 66, 0],
      from: 45,
      cycle: 1,
      bpm: 60,
    })
    const state = m.sample(0.25).state
    const high = followLfo(state, 0.25)!
    const low = followLfo(state, 0.75)!
    expect(state.tab).toBe(3)
    expect(high.display.tab).toBe(2)
    expect(high.label).toContain('Nitro · Blue · Frequency')
    expect(high.display.patch.fx[0]).toBeGreaterThan(state.patch.fx[0])
    expect(low.display.patch.fx[0]).toBeLessThan(state.patch.fx[0])
    expect(followLfo(state, 0.25)!.display.patch.fx).toEqual(high.display.patch.fx)
    expect(parameters(state.patch).map((x) => x.slot)).toEqual([0, 2, 4, 6])
  })
})
