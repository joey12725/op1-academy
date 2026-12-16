import { fitOctave, keyHits } from './register'
import { stopPoints } from './signalFlow'
import { inputNames } from './inputSources'
import { midiPositions, midiRows } from '../audio/targets'
import { sketchPoints } from './sketch'
import { validVisual, type ScreenSpec } from './movie'
import type { DisplayState } from './machine'
import { playModes, type Quad } from './patches'
import { directions, fingerTiming, type Grid } from './sequencers'
import { clamp, LOW, keyIndex } from '../lib/music'

/** Rebuild only an illustrative configuration. No audio, file names, tape
 * contents or actual patch objects are ever part of a chat attachment. */
export function screenSettings(m: DisplayState): { spec: ScreenSpec; detail: string } | undefined {
  const bpm = Math.round(m.tempo)
  const quad = (xs: readonly number[]) => xs.map((n) => clamp(Math.round(n), 0, 99)) as Quad
  const patch = m.patch
  const shown = (data: ScreenSpec, detail = 'The example uses these virtual settings.') => {
    const spec = validVisual(data)
    return spec ? { spec, detail } : undefined
  }
  const voice = m.kind
  const shift = m.shift
  const register = voice === 'synth' ? (fitOctave([m.current], m.octave) ?? 0) : 0
  const key = LOW + keyIndex(m.current - register * 12)
  const position = { key, ...(register ? { octave: register } : {}) }
  const module = (screen: string, params: readonly number[], alt = false, explanation?: string) =>
    shown({ screen, voice, ...position, values: quad(params), shift: alt }, explanation)
  if (m.browser) {
    const screen = {
      engine: 'Engine list',
      preset: 'Sounds',
      fx: 'Effects list',
      sequence: 'Sequencer list',
      lfo: 'LFO list',
    }[m.browser.type]
    return shown({ screen, voice }, 'This demonstrates scrolling through the same menu.')
  }
  if (m.page === m.kind) {
    if (m.tab === 1) {
      if (shift && m.kind === 'synth')
        return module('Play mode', [playModes.indexOf(patch.play), patch.glide, 0, 0], true)
      return module('Envelope', patch.adsr)
    }
    if (m.tab === 2) return module(patch.fxOn ? patch.effect : 'FX off', patch.fx)
    if (m.tab === 3) {
      const mod = patch.lfo === 'MIDI' ? midiPositions(patch) : [...patch.mod]
      if (shift && patch.lfo === 'Bender') mod[3] = patch.flipBend ? 99 : 0
      if (shift && ['Tremolo', 'Value'].includes(patch.lfo)) mod[3] = patch.shape
      if (!patch.modOn) return module('LFO off', mod, shift)
      return shown(
        {
          screen: patch.lfo,
          values: quad(mod),
          voice,
          ...position,
          bpm,
          shift,
          engine: patch.engine,
          effect: patch.fxOn ? patch.effect : undefined,
          cycle: patch.cycle,
          free: patch.freeLfo,
          shape: patch.shape,
          cc:
            patch.lfo === 'MIDI'
              ? midiRows(patch).map((row) => [Math.round(row[0]), Math.round(row[1])])
              : undefined,
        },
        'The example uses your modulation settings with a practice patch and simulated controller input.',
      )
    }
    if (patch.engine === 'D-Box' || patch.engine === 'D-Synth') {
      const first = patch.engine === 'D-Box' ? m.dbox.main : patch.params
      const second = patch.engine === 'D-Box' ? m.dbox.second : patch.alt
      return shown({
        screen: patch.engine,
        voice,
        ...position,
        shift,
        values: quad(shift ? second : first),
        otherRow: quad(shift ? first : second),
      })
    }
    if (patch.engine === 'Drum' || patch.engine === 'Sampler') {
      const sl = m.slice
      const drum = patch.engine === 'Drum'
      const edges = (a: number, b: number): [number, number] => [+a.toFixed(6), +b.toFixed(6)]
      const normal = drum ? edges(50 + sl.pitch / 0.48, sl.mode) : edges(patch.params[0], patch.params[3])
      const alt = drum ? edges(sl.reverse ? 99 : 0, sl.gain * 66) : edges(patch.alt[0], patch.alt[3])
      const middle = drum ? edges(sl.start * 100, sl.end * 100) : edges(patch.params[1], patch.params[2])
      const [first, last] = shift ? alt : normal
      return shown(
        {
          screen: patch.engine,
          voice,
          ...position,
          values: [first, ...middle, last],
          otherPair: shift ? normal : alt,
          shift,
        },
        'These are your virtual markers. Your local sound is available in this tab when loaded.',
      )
    }
    if (patch.engine === 'FM') {
      const values = quad(patch.params)
      values[1] = patch.params[1]
      return shown({ screen: 'FM', voice, ...position, values })
    }
    return module(patch.engine, patch.params)
  }
  if (m.page === 'seq') {
    const s = m.seq
    const octave = voice === 'synth' && s.name !== 'Sketch' ? (m.octave ?? 0) : 0
    const base = { screen: s.name, bpm, voice, hold: s.hold, ...(octave ? { octave } : {}) }
    const steps = (grid: Grid, length: number, start = 0) =>
      grid
        .slice(start, start + length)
        .flatMap((row, i) => keyHits(row.notes, start + i + 1, voice, octave))
    const mode = directions(s)[s.direction].toLowerCase()
    const swing = s.swing
    const rate = s.rate
    const rhythm = s.pattern
    const rotation = s.rotation
    if (s.name === 'Finger') {
      const i = s.finger,
        j = (i + 1) % s.steps.length
      const other = fingerTiming(s, j)
      return shown(
        {
          ...base,
          swing,
          mode,
          length: s.size,
          hits: steps(s.steps[i], s.size),
          second: { length: other.size, swing: other.swing, hits: steps(s.steps[j], other.size) },
        },
        'Your patterns ' +
          (i + 1) +
          ' and ' +
          (j + 1) +
          ' play on the first two white keys in the example.',
      )
    }
    if (s.name === 'Pattern')
      return shown(
        {
          ...base,
          swing,
          mode,
          start: s.start + 1,
          length: s.size,
          hits: steps(s.steps[0], s.size, s.start),
        },
        'The active steps use your notes, direction and swing.',
      )
    if (s.name === 'Endless') {
      const grid = s.steps[0]
      if (!grid.length) return
      return shown(
        {
          ...base,
          swing,
          mode,
          rate,
          rhythm,
          rotation,
          length: grid.length,
          lengths: grid.map((step) => step.length),
          hits: steps(grid, grid.length),
        },
        'Your steps include rests and ties. The example uses a practice sound.',
      )
    }
    if (s.name === 'Arpeggio') {
      const held = Array.from(m.keys.values()).slice(0, 8)
      const offset = voice === 'synth' ? fitOctave(held, octave) : 0
      if (offset === undefined) return
      const hits = held.length ? held.map((n, i) => keyHits([n], i + 1, voice, offset)[0]) : undefined
      return shown(
        {
          ...base,
          swing,
          rate,
          rhythm,
          rotation,
          octave: offset || undefined,
          trigger: s.arpTrig,
          arpType: s.arpType,
          skip: s.skip,
          gate: s.gate,
          hits,
        },
        hits ? 'Your held notes and arpeggiator settings.' : 'Your settings with a C major chord.',
      )
    }
    if (s.name === 'Sketch')
      return shown(
        { ...base, ink: sketchPoints(s), rate, grid: s.grid },
        'This example redraws your strokes and plays the result with a practice sound.',
      )
    if (s.name === 'Tombola')
      return shown({ ...base, values: [...s.physics] }, 'Your tumbler settings with three example notes.')
    return
  }
  if (m.page === 'mixer') {
    const { mix } = m.settings
    const screen = [shift ? 'Pan' : 'Levels', 'Equalizer', 'Master effect', 'Drive'][m.tab]
    const params = [
      shift ? m.tape.pans.map((n) => (n + 1) * 50) : m.tape.volumes,
      mix.eq,
      mix.fx,
      mix.master,
    ][m.tab]
    return shown(
      {
        screen,
        bpm,
        values: quad(params),
        track: m.tape.track + 1,
        effect: m.tab === 2 ? mix.effect : undefined,
        shift: m.tab === 3 && shift ? true : undefined,
      },
      'Four practice tracks stand in for your recording.',
    )
  }
  if (m.page === 'tape') {
    const t = m.tape
    const screen = t.break ? 'Break' : t.stutter ? 'Chop' : t.reverse ? 'Reverse' : t.loop ? 'Loop' : 'Tape'
    return shown(
      {
        screen,
        track: t.track + 1,
        bpm,
        values: [0, 0, 0, Math.round(t.level)],
        mode:
          screen === 'Loop' && t.queued
            ? t.queued.start > t.inPoint
              ? 'queue next'
              : 'queue back'
            : screen === 'Break' && t.loop
              ? 'loop'
              : t.manual && screen === 'Tape'
                ? 'crank'
                : undefined,
      },
      'Your tempo and selected track with example audio. No tape contents are attached.',
    )
  }
  if (m.page === 'tempo') return shown({ screen: 'Tempo', bpm, clock: m.settings.clock })
  if (m.page === 'input')
    return shown(
      {
        screen: inputNames[m.settings.input[0]],
        values: quad(m.settings.input),
      },
      'This shows the input settings. No audio is attached.',
    )
  if (m.page === 'album')
    return shown(
      { screen: 'Album', side: m.settings.album, bpm, mode: m.albumPlaying ? 'listen' : undefined },
      'The selected side with a practice recording.',
    )
  if (m.page === 'signal') {
    const point = stopPoints(m)[0]
    return shown(
      { screen: 'Signal flow', silent: point },
      point
        ? 'The example walks through the first zero level in this virtual signal path.'
        : 'Follow the virtual signal path.',
    )
  }
  if (m.page === 'tools') {
    const t = m.time
    return shown(
      { screen: 'Clock', values: [t.getMonth() + 1, t.getDate(), t.getHours(), t.getMinutes()] },
      'The example clock uses a fixed practice year.',
    )
  }
  if (m.page === 'com') {
    if (m.controller) {
      const { channel, relative, octaveKeys, charging } = m.controller
      if (m.tab === 1)
        return shown(
          { screen: 'MIDI controller', channel, relative, octaveKeys },
          'Your controller options without port names or MIDI traffic.',
        )
      if (m.tab === 3)
        return shown({ screen: 'USB charging', charging }, 'This is only the virtual power option.')
      if (m.shift && m.tab === 0) return shown({ screen: 'MIDI channel', channel })
    }
    return shown({ screen: 'COM' }, 'This shows the four communication options.')
  }
  if (m.page === 'help') return shown({ screen: 'Help', key, voice })
}
