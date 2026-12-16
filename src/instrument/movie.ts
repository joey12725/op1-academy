import { samplePath } from '../audio/readHead'
import { fitOctave, pitchOf, registerName } from './register'
import { tapeScene, type DeckMove } from './deckMovie'
export { tapeBeat } from './deckMovie'
import { signalMovie } from './signalFlow'
import { inputAt, inputNames, inputPosition } from './inputSources'
import { traceAt, traceStrikes } from './dialTrace'
import { midiPositions, setMidiPosition } from '../audio/targets'
import { dialTargets, dialValue, isSampler, otherLayer, otherPosition } from './dialLimits'
import { newController } from '../lib/controller'
import { entryMovie, type EntryAction } from './entryMovie'
import { setSketch, type InkPoint } from './sketch'
import { recipes, type RecipeId } from '../course/recipes'
import { clockAxis } from './toolClock'
import { clamp, mod, noteName, type Voice } from '../lib/music'
import { currentNames } from './noteNames'
import { demonstrate, span } from './demonstration'
import { screenGroups, readVisual, encoderColors } from './displayProtocol.mjs'
import { blankScreen, exampleScreen } from './exampleScreen'
import { screenDials, controls, type DisplayState, type BrowserMenu } from './machine'
import {
  effects,
  engines,
  drumEngines,
  lfos,
  playModes,
  fxDefaults,
  lfoDefaults,
  defaultMidiRoutes,
  patches,
  patchFor,
  type Patch,
  type Quad,
} from './patches'
import {
  seqNames,
  emptyStep,
  moveBalls,
  seqTick,
  selectFinger,
  arpOrder,
  rotationSpeed,
  type SeqTick,
} from './sequencers'

export type ScreenSpec = NonNullable<ReturnType<typeof readVisual>>
export type ScreenFrame = {
  state: DisplayState
  cue: string
  dial?: number
  direction?: number
  dialFraction?: number
  entry?: EntryAction
  gesture?: ReturnType<typeof demonstrate>
}
export type Movie = {
  contacts?: import('./gripPlan').Contact[]
  // An isolated copy of the previous setup. The audio and graphics clocks
  // each construct their own mutable scene from this same starting point.
  startingPatch?: Patch
  openingValues?: Quad
  performance?: import('./screenScore').ScreenNote[]
  sampleAudio?: AudioBuffer
  title: string
  setup: string
  duration: number
  guide?: RecipeId
  step?: number
  targets?: Quad
  startValue?: number
  strikes?: { at: number; gate: number }[]
  deck?: DeckMove[]
  entryIssue?: string
  entry?: EntryAction[]
  playAt?: number
  run?: Movie
  request?: ScreenSpec
  path?: import('./screenPath').PathPart[]
  drops?: number[]
  fingerKeys?: { key: number; from: number; until: number }[]
  pulses?: { at: number; event: SeqTick }[]
  sample: (seconds: number, audioRate?: number) => ScreenFrame
}
type State = ReturnType<typeof blankScreen>
const ids = Object.keys(recipes) as RecipeId[]
export const validVisual = (value: unknown) => readVisual(value, ids)
export const guideIds = ids
const names = ['Blue', 'Green', 'White', 'Orange']
const smooth = (v: number) => {
  const p = clamp(v)
  return p * p * (3 - 2 * p)
}
const pad = (v: number) => String(v).padStart(2, '0')
const position = (i: number) => 'Step ' + pad(i + 1)
const clean = (text: string) => text.replace(/\s+/g, ' ').trim()
const groups = screenGroups

function guideMovie(id: RecipeId, step: number): Movie {
  const recipe = recipes[id]
  const index = clamp(step - 1, 0, recipe.moves.length - 1)
  const move = recipe.moves[index]
  const duration = move.grips.reduce((n, g) => n + span(g), 0)
  return {
    title: recipe.title,
    setup: move.text,
    duration,
    guide: id,
    step: index,
    sample(seconds) {
      const gesture = demonstrate(move, seconds)
      const state = exampleScreen({ move, gesture, seconds })!
      const cue = gesture.lit
        .map(
          (key) =>
            controls[key] ??
            (key.startsWith('n') ? currentNames().label(53 + Number(key.slice(1)), state.kind) : key),
        )
        .join(move.grips[gesture.index].choice ? ' or ' : ' + ')
      return { state, cue, dial: gesture.dial ? Number(gesture.dial.id[1]) : undefined }
    },
  }
}

function setKeys(m: State, notes: number[]) {
  m.keys.clear()
  notes.forEach((n, i) => m.keys.set(String(i), n))
}
function sketchGrips(ink: InkPoint[], lead: number): import('./gripPlan').Contact[] {
  const point = (t: number) => ink[clamp(Math.floor((t / lead) * ink.length), 0, ink.length - 1)]
  const turns: import('./gripPlan').Contact[] = [
    { key: 'k0', from: 0, until: lead, hand: 'L', turn: (t) => point(t)[0] / 60 - 0.5 },
    { key: 'shift', from: lead - 0.02, until: lead + 0.71 },
    { key: 'k3', from: lead, until: lead + 0.52, turn: (t) => t - lead - 0.26 },
  ]
  let from = 0
  for (const [i, p] of ink.entries()) {
    if (i === 0 || !p[2]) continue
    const at = (i * lead) / ink.length
    if (at - 0.14 > from)
      turns.push({ key: 'k1', from, until: at - 0.14, hand: 'R', turn: (t) => (point(t)[1] - 64) * 0.05 })
    if (at > from + 0.1)
      turns.push({ key: 'k2', from: at - 0.05, until: at + 0.08, hand: 'R', turn: (t) => (t - at) * 2 })
    from = at + 0.2
  }
  if (from < lead - 0.1)
    turns.push({ key: 'k1', from, until: lead - 0.1, hand: 'R', turn: (t) => (point(t)[1] - 64) * 0.05 })
  return turns
}

function prepareSequence(v: ScreenSpec, m: State): Movie {
  const s = m.seq
  const quarter = 60 / m.tempo
  s.on = true
  m.page = 'seq'
  m.running = true
  s.hold =
    v.hold ?? (s.name === 'Endless' && v.enter ? false : ['Pattern', 'Sketch', 'Endless'].includes(s.name))
  s.swing = v.swing ?? 50
  const drum = m.kind === 'drum'
  const name = s.name
  const octave = drum ? 0 : (v.octave ?? 0)
  const setup =
    (drum
      ? 'Drum'
      : octave && (name === 'Arpeggio' || name === 'Tombola')
        ? 'Synth · ' + registerName(octave)
        : 'Synth') +
    ' · Shift + Sequencer · blue to ' +
    name +
    ' · Sequencer'
  const common = { setup, title: name, guide: name.toLowerCase() as RecipeId }
  s.rate = v.rate ?? s.rate
  s.pattern = v.rhythm ?? 0
  s.rotation = v.rotation ?? 0
  s.arpTrig = v.trigger ?? 0
  s.arpType = v.arpType ?? 0
  s.skip = !!v.skip
  s.gate = v.gate ?? s.gate
  const timed = (count: number, held: number[]) => {
    const pulses: { at: number; event: SeqTick }[] = []
    let duration = 0
    do {
      for (let i = 0; i < count; i++) {
        const event = seqTick(s, name === 'Arpeggio' ? pulses.length : i, held, () =>
          mod(0.4 + i * 0.618, 1),
        )
        pulses.push({ at: duration, event })
        duration += event.beats * quarter
      }
    } while (duration < 3)
    const locate = (seconds: number) => {
      const tick = Math.max(
        0,
        pulses.findLastIndex((p) => p.at <= seconds),
      )
      const { at, event } = pulses[tick]
      m.fingerTick = tick + (seconds - at) / Math.max(0.001, event.beats * quarter)
      m.seqIndex = event.index
      return event
    }
    return { duration, pulses, locate }
  }
  if (name === 'Finger' || name === 'Pattern' || name === 'Endless') {
    const endless = name === 'Endless'
    const length = clamp(
      v.length ?? (endless ? Math.max(4, ...(v.hits ?? []).map((h) => h.step)) : 16),
      1,
      name === 'Pattern' ? 16 : endless ? 128 : 32,
    )
    s.size = length
    if (name === 'Pattern') s.start = clamp((v.start ?? 1) - 1, 0, 16 - length)
    s.direction =
      name === 'Finger'
        ? v.mode === 'replace'
          ? 1
          : v.mode === 'fill in'
            ? 2
            : 0
        : v.mode === 'reverse'
          ? 1
          : ['random', 'cycle'].includes(v.mode ?? '')
            ? 2
            : 0
    if (endless)
      s.steps[0] = Array.from({ length }, (_, i) => ({ ...emptyStep(), length: v.lengths?.[i] ?? 1 }))
    const defaultHits = drum
      ? [53, 61, 55, 61, 53, 61, 55, 61]
      : endless
        ? [60, 64, 67, 0]
        : [60, 64, 67, 64, 60, 62, 64, 0]
    if (v.hits || name !== 'Finger') {
      const source = v.hits ?? defaultHits.map((note, j) => ({ note, step: 1 + j * (endless ? 1 : 2) }))
      s.steps[0].forEach((step) => {
        step.notes = []
      })
      for (const hit of source) {
        const { step } = hit
        if (!hit.note) continue
        const note = drum ? hit.note : pitchOf(hit, octave)
        if (s.steps[0][step - 1] && !s.steps[0][step - 1].notes.includes(note))
          s.steps[0][step - 1].notes.push(note)
      }
    } else if (octave) for (const row of s.steps[0]) row.notes = row.notes.map((n) => n + 12 * octave)
    if (endless) for (const step of s.steps[0]) if (!step.notes.length) step.length = 1
    if (name === 'Finger') {
      // Keep this demonstration repeatable when the timeline is scrubbed backwards.
      s.fingerSettings = {
        0: { size: length, swing: s.swing },
        1: { size: v.second?.length ?? 16, swing: v.second?.swing ?? 50 },
      }
      if (v.second) {
        s.steps[1].forEach((step) => {
          step.notes = []
        })
        for (const hit of v.second.hits) {
          const { step } = hit
          const note = drum ? hit.note : pitchOf(hit, octave)
          if (!s.steps[1][step - 1].notes.includes(note)) s.steps[1][step - 1].notes.push(note)
        }
      } else if (octave) for (const row of s.steps[1]) row.notes = row.notes.map((n) => n + 12 * octave)
      const mode = ['Join', 'Replace', 'Fill in'][s.direction]
      // One event sheet drives the players, the grid, the 3D fingertips
      // and the sound. Times are sixteenth counts, including short fills.
      const [before, both, after] = v.phases ?? [12, 10, 10]
      const start = (before * quarter) / 4,
        leave = ((before + both) * quarter) / 4
      const key = v.solo
      const loop = key ? s.fingerSettings[key - 1].size : 0
      const duration = ((key ? loop * Math.ceil(16 / loop) : before + both + after) * quarter) / 4
      const fingerKeys = key
        ? [{ key: key === 1 ? 53 : 55, from: 0, until: duration }]
        : [
            { key: 53, from: 0, until: s.direction === 1 ? leave : duration },
            { key: 55, from: start, until: s.direction === 1 ? duration : leave },
          ]
      return {
        ...common,
        setup: setup + ' · Shift + orange to ' + mode,
        title: 'Finger · ' + (key ? 'White key ' + key : mode),
        duration,
        fingerKeys,
        sample(seconds) {
          const beat = seconds / quarter,
            first = seconds < start,
            second = seconds >= start && seconds < leave
          const notes = fingerKeys
            .filter((event) => seconds >= event.from && seconds < event.until)
            .map((e) => e.key)
          selectFinger(s, notes.at(-1) === 55 ? 1 : 0)
          m.fingerTriggers = notes
          m.fingerPlayers = key ? [key - 1, -1] : [notes.includes(53) ? 0 : -1, notes.includes(55) ? 1 : -1]
          m.fingerTick = beat * 4
          m.seqIndex = Math.floor(m.fingerTick) % s.size
          setKeys(m, notes)
          const cue = key
            ? 'Hold white key ' + key + ' · hear its pattern alone'
            : first
              ? 'Hold the first white key'
              : second
                ? [
                    'Add the second key · both play',
                    'Add the second key · it waits',
                    'Add the second key · fill plays',
                  ][s.direction]
                : [
                    'Lift the second · first plays alone',
                    'Lift the first · second takes over',
                    'Lift the second · first returns',
                  ][s.direction]
          return { state: m, cue }
        },
      }
    }
    const count = s.direction === 2 && !endless ? Math.max(1, 2 * length - 2) : length
    const { duration, pulses, locate } = timed(count, [60])
    return {
      ...common,
      duration,
      pulses,
      sample(seconds) {
        const event = locate(seconds)
        const index = (s.cursor = event.index)
        setKeys(m, event.notes)
        m.current = event.notes[0] ?? (drum ? 53 : 60 + 12 * octave)
        return {
          state: m,
          cue:
            position(index) +
            ' · ' +
            (event.notes.length
              ? event.notes.map((n) => currentNames().label(n, m.kind, true)).join(' + ')
              : 'Rest'),
        }
      },
    }
  }
  if (name === 'Arpeggio') {
    const notes = [...new Set(v.hits?.map((h) => h.note) ?? [60, 64, 67])]
      .slice(0, 8)
      .map((n) => n + 12 * octave)
    if (!notes.length) notes.push(60 + 12 * octave)
    setKeys(m, notes)
    const { duration, pulses, locate } = timed(
      Math.min(64, Math.max(8, arpOrder(notes, s).length * 2)),
      notes,
    )
    return {
      ...common,
      duration,
      pulses,
      sample(seconds) {
        const { notes: now } = locate(seconds)
        return {
          state: m,
          cue:
            'Hold ' +
            notes.map((n) => currentNames().label(n, m.kind, true)).join(' + ') +
            ' · ' +
            (now.length ? currentNames().label(now[0], m.kind, true) : 'Rest'),
        }
      },
    }
  }
  if (name === 'Sketch') {
    s.grid = v.grid ?? true
    s.rate = v.rate ?? 3
    const ink: InkPoint[] =
      v.ink ??
      Array.from({ length: 63 }, (_, i): InkPoint => [
        i,
        i < 14
          ? 61 + Math.round(11 * (i / 14) ** 2)
          : i < 26
            ? 58 + Math.min(i - 14, 4)
            : i < 35
              ? 60 + Math.max(0, i - 29)
              : i < 52
                ? 62
                : 57 + (i - 54) * 0.83,
        i === 0 || i === 42 || i === 55 ? 1 : 0,
      ]).filter(([x]) => x < 35 || (x >= 42 && x < 51) || x >= 55)
    if (!v.ink) ink.splice(14, 0, [13, 57, 0])
    const lead = 3.6
    const period = quarter / 2 ** s.rate
    const duration = lead + period * 64
    let seen = -1
    return {
      ...common,
      duration,
      // One hand on each axis. Lift to reach white between strokes.
      contacts: sketchGrips(ink, lead),
      sample(seconds) {
        const count = Math.min(ink.length, 1 + Math.floor((seconds / lead) * ink.length))
        const point = ink[count - 1],
          prior = ink[count - 2]
        if (count !== seen) {
          setSketch(s, ink.slice(0, count))
          seen = count
        }
        const play = seconds >= lead
        const pick = point?.[2] && prior ? 2 : point?.[1] === prior?.[1] ? 0 : 1
        m.fingerTick = play ? (seconds - lead) / period : -1
        m.seqIndex = Math.floor(m.fingerTick) % 64
        s.hold = play
        m.shift = play
        return {
          state: m,
          cue: play
            ? 'Shift + orange · play the line'
            : pick === 2
              ? 'White · move without drawing'
              : 'Blue and green · draw the pitches',
          dial: play ? 3 : pick,
        }
      },
    }
  }
  // A deterministic simulation with the same collisions as the instrument.
  const notes = (v.hits?.length ? v.hits.map((h) => h.note).slice(0, 7) : [60, 64, 67]).map(
    (n) => n + 12 * octave,
  )
  const targetValues: Quad = [...(v.values ?? s.physics)]
  s.physics = [...targetValues]
  const dial = encoderColors.indexOf(v.turn ?? '')
  const to = targetValues[dial]
  const from = dial < 0 ? 0 : (v.from ?? (dial === 0 ? (to > 50 ? 33 : 67) : to >= 50 ? 0 : 90))
  const start = notes.length * 0.32 + 0.36
  const travel = 4.45 - start
  const turnAt = (t: number) => (t - start) / travel
  const turns = dial >= 0 && to !== from
  const action = ['spin', 'gravity', 'opening', 'bounce'][dial]
  const showValue = (n: number) => (dial === 0 ? rotationSpeed(n) : n)
  let frame = 0
  return {
    ...common,
    drops: notes,
    duration: 6,
    sample(seconds) {
      const target = Math.floor(seconds * 100) + 1
      if (frame > target) {
        frame = 0
        s.balls = []
        m.angle = 0
      }
      while (frame < target) {
        if (turns) s.physics[dial] = Math.round(from + (to - from) * smooth(turnAt(frame / 100)))
        if (frame % 32 === 0 && frame / 32 < notes.length) {
          const j = frame / 32
          s.balls.push({
            note: notes[j],
            x: 0.15 * Math.sin(j),
            y: -0.45,
            vx: 1.15 * Math.cos(j * 2),
            vy: 0.08,
            flash: 0,
          })
        }
        m.angle = moveBalls(s, m.angle, 0.01, () => {})
        frame++
      }
      const phase = turnAt(seconds)
      const dropping = seconds < notes.length * 0.32
      const move = turns && phase >= -0.15 && phase <= 1.35
      return {
        state: m,
        dial: move ? dial : undefined,
        dialFraction: move ? 0.09 + phase * 0.51 : undefined,
        direction: to > from ? 1 : -1,
        cue: dropping
          ? 'Play ' +
            currentNames().label(notes[Math.floor(seconds / 0.32)], m.kind, true) +
            ' into the tumbler'
          : move
            ? names[dial] + ' · ' + action + ' ' + showValue(s.physics[dial]) + ' → ' + showValue(to)
            : s.balls.length
              ? 'Harder bounces sound louder'
              : 'The notes have escaped',
      }
    },
  }
}

// Tape travel in beats, independent of drawing refresh and playback rate.
// Break freezes free tape. Chop repeats the audio under a moving playhead.
function chooser(v: ScreenSpec, m: State): Movie {
  const title = v.screen
  const [type, button, items, guide]: [BrowserMenu['type'], string, readonly string[], RecipeId] =
    title === 'Sequencer list'
      ? ['sequence', 'seq', seqNames, 'pattern']
      : title === 'Effects list'
        ? ['fx', 't3', effects, 'effect']
        : title === 'LFO list'
          ? ['lfo', 't4', lfos, 'lfo']
          : title === 'Sounds'
            ? ['preset', 's1', patches[m.kind].map((p) => p.name), 'snapshot']
            : ['engine', 't1', m.kind === 'drum' ? drumEngines : engines, 'synth']
  const menu = (m.browser = { type, button, items, index: 0 })
  return {
    title,
    duration: 6,
    guide,
    setup: 'Shift + ' + controls[button],
    sample(seconds) {
      menu.index = Math.floor((seconds / 6) * items.length) % items.length
      return {
        state: m,
        cue: (type === 'preset' ? 'Green · ' : 'Blue · ') + items[menu.index],
        dial: type === 'preset' ? 1 : 0,
      }
    },
  }
}

function comScene(v: ScreenSpec, m: State): Movie {
  m.page = 'com'
  const title = v.screen
  const ctrl = title === 'MIDI controller'
  const power = title === 'USB charging'
  const options = ctrl ? ['Relative or absolute', 'Channel', 'Arrows'] : []
  const dial = ctrl
    ? clamp(encoderColors.indexOf(v.turn ?? (v.channel !== undefined ? 'green' : 'blue')), 0, 2)
    : 0
  const goal = v.channel ?? 4
  const channel = !ctrl || dial === 1
  const duration = 4.8
  m.tab = power ? 3 : ctrl ? 1 : 0
  const setup =
    'Shift + COM · ' +
    (ctrl
      ? 'T2 · hold Shift and turn ' + encoderColors[dial]
      : power
        ? 'T4 · blue · no USB power changes here'
        : 'OP-1 mode · Shift + blue')
  return {
    title,
    setup,
    duration,
    request: v,
    sample(seconds) {
      const view = newController()
      const progress = smooth((seconds / duration - 0.09) / 0.51)
      const end = progress >= 0.5
      const toggle = (flag: boolean, active: boolean) => (!active || end ? flag : !flag)
      view.charging = toggle(v.charging ?? false, power)
      view.channel = channel
        ? Math.round((goal === 1 ? 4 : 1) * (1 - progress) + goal * progress)
        : (v.channel ?? 1)
      view.relative = toggle(v.relative ?? true, ctrl && dial === 0)
      view.octaveKeys = toggle(v.octaveKeys ?? false, ctrl && dial === 2)
      m.controller = view
      m.shift = !power
      const status = power
        ? 'USB charge ' + (view.charging ? 'on' : 'off')
        : channel
          ? 'MIDI channel ' + view.channel
          : options[dial] +
            ' · ' +
            (dial === 0 ? (view.relative ? 'REL' : 'ABS') : view.octaveKeys ? 'Octave' : 'CC')
      const positive = power
        ? (v.charging ?? false)
        : channel
          ? goal > 1
          : dial === 0
            ? (v.relative ?? true)
            : !(v.octaveKeys ?? false)
      return {
        state: m,
        cue: (power ? '' : 'Shift + ') + names[dial] + ' · ' + status,
        dial,
        direction: positive ? 1 : -1,
      }
    },
  }
}

function parameterScene(v: ScreenSpec, m: State): Movie {
  const p = m.patch,
    t = m.tape,
    settings = m.settings,
    mix = settings.mix,
    name = v.screen
  let guide: RecipeId = 'synth',
    setup = 'Synth · T1',
    index = encoderColors.indexOf(v.turn ?? ''),
    dial = index >= 0 ? index : 0
  let target: Quad | number[] = p.params
  let defaultValues: number[] | undefined
  const input = inputNames.indexOf(name)
  const effect = effects.find((f) => f === name)
  const lfo = lfos.find((f) => f === name)
  if (groups.Mixer.includes(name)) {
    m.page = name === 'Signal flow' ? 'signal' : 'mixer'
    m.tab = name === 'Equalizer' ? 1 : name === 'Master effect' ? 2 : name === 'Drive' ? 3 : 0
    guide = 'mix'
    setup = name === 'Signal flow' ? 'Shift + Mixer' : 'Mixer · T' + (m.tab + 1)
    m.shift = name === 'Pan' || (name === 'Drive' && !!v.shift && index < 2)
    t.playing = true
    mix.effect = effects.find((n) => n === v.effect) ?? 'Punch'
    mix.fx = [...fxDefaults[mix.effect]]
    mix.fxOn = true
    target = m.tab === 1 ? mix.eq : m.tab === 2 ? mix.fx : m.tab === 3 ? mix.master : t.volumes
    defaultValues =
      name === 'Pan'
        ? [46, 78, 32, 50]
        : m.tab === 0
          ? [74, 42, 51, 65]
          : m.tab === 1
            ? [31, 63, 51, 81]
            : m.tab === 3
              ? [65, 65, 28, 68]
              : undefined
    if (index < 0) dial = !m.tab ? (v.track ?? 2) - 1 : m.tab === 3 ? (m.shift ? 0 : 2) : 1
    if (m.shift) setup += ' · hold Shift'
  } else if (input >= 0) {
    m.page = 'input'
    settings.input = [input, 54, 0, 76]
    target = settings.input
    guide = input === 3 ? 'radio' : input === 4 ? 'resample' : input === 2 ? 'usbTape' : 'sample'
    setup =
      input === 1
        ? 'Shift + Mic · blue to Mic · connect the red input'
        : 'Shift + Mic · blue to ' + (input === 4 ? 'the ear' : name)
    m.lineIn = input === 1
    if (dial === 1 && input !== 3) dial = 2
    if (index < 0) dial = input === 3 ? 1 : 2
  } else if (name === 'Tempo') {
    m.page = 'tempo'
    guide = 'tempo'
    if (index < 0 && v.clock !== undefined) dial = 1
    setup = dial === 1 ? 'Tempo · green selects sync mode' : 'Tempo · blue sets BPM'
    target = [settings.tempo, v.clock ?? 1, 1, 40]
  } else if (effect || name === 'FX off') {
    m.tab = 2
    p.effect = effect ?? 'Delay'
    p.fxOn = !!effect
    p.fx = [...fxDefaults[p.effect]]
    target = p.fx
    guide = 'effect'
    setup = effect ? 'Shift + T3 · ' + effect + ' · T3' : 'T3 again · bypass'
  } else if (lfo || name === 'LFO off') {
    m.tab = 3
    p.lfo = lfo ?? 'Tremolo'
    p.modOn = !!lfo
    p.mod = [...lfoDefaults[p.lfo]]
    if (v.effect && effects.some((x) => x === v.effect) && !(p.fxOn && p.effect === v.effect)) {
      p.effect = effects.find((x) => x === v.effect)!
      p.fxOn = true
      p.fx = [...fxDefaults[p.effect]]
    }
    if (
      lfo &&
      v.values &&
      ['Value', 'Element', 'Crank', 'Random', 'Bender'].includes(lfo) &&
      Math.round(v.values[lfo === 'Bender' ? 0 : 2] / 33) === 2
    )
      p.fxOn = true
    p.cycle = v.cycle
    p.freeLfo = v.free
    p.shape = v.shape ?? 0
    if (p.lfo === 'MIDI') {
      const rows = defaultMidiRoutes().slice(0, v.cc?.length ?? 4)
      v.cc?.forEach(([cc, amount], i) => {
        rows[i][0] = cc
        rows[i][1] = amount
      })
      p.mod = rows[0]
      p.extraCC = rows.slice(1)
      target = midiPositions(p)
    } else {
      target = [...p.mod]
      if (m.shift && p.lfo === 'Bender') target[3] = 0
      if (m.shift && ['Tremolo', 'Value'].includes(p.lfo)) target[3] = p.shape
    }
    guide = 'lfo'
    setup = lfo ? 'Shift + T4 · ' + lfo + ' · T4' : 'T4 again · bypass'
    if (index < 0) dial = m.shift || p.lfo === 'Bender' ? 3 : ['Crank', 'MIDI'].includes(p.lfo) ? 0 : 1
  } else if (name === 'Envelope' || name === 'Play mode') {
    guide = m.kind === 'drum' ? 'drumEnvelope' : 'envelope'
    m.tab = 1
    m.shift = name === 'Play mode'
    setup = m.shift ? 'T2 · hold Shift' : 'T2 · hold a key'
    target = m.shift ? [0, 37, 0, 0] : p.adsr
    if (m.kind === 'drum') {
      setup = 'Drum · T2 · tap one key several times'
      defaultValues = [78, 50, 18, 22]
    } else if (!m.shift) defaultValues = [37, 44, 47, 38]
    if (index < 0 && m.shift) dial = 1
  } else if (name === 'D-Box' || name === 'D-Synth') {
    setup = (name === 'D-Box' ? 'Drum' : 'Synth') + ' · Shift + T1 · ' + name
    const first = name === 'D-Box' ? m.dbox.main : p.params
    const second = name === 'D-Box' ? m.dbox.second : p.alt
    if (name === 'D-Box') guide = 'welcome'
    target = m.shift ? second : first
    if (v.otherRow) (m.shift ? first : second).splice(0, 4, ...v.otherRow)
    if (m.shift) setup += ' · hold Shift for row 2'
  } else if (name === 'Drum' || name === 'Sampler') {
    const drum = name === 'Drum'
    setup = drum ? 'Drum · T1 · pick a key' : 'Synth · Sampler · T1'
    if (m.shift) setup += ' · hold Shift'
    guide = drum ? 'sample' : 'melodicSample'
    defaultValues = drum
      ? m.shift
        ? [99, 20, 72, 65]
        : [50, 20, 72, 0]
      : m.shift
        ? [99, 25, 55, 60]
        : [8, 25, 55, 88]
    if (!drum && m.shift) target = [...defaultValues]
    if (index < 0) dial = drum ? 1 : 0
  } else if (groups.Controls.includes(name)) {
    m.page = name === 'Clock' ? 'tools' : name === 'COM' ? 'com' : name === 'Help' ? 'help' : 'erase'
    setup =
      name === 'COM'
        ? 'Shift + Album'
        : name === 'Clock'
          ? 'Shift + Help'
          : name === 'Help'
            ? 'Hold Help · tap a key'
            : 'Example only · keep your recordings safe'
    if (name === 'Clock') {
      target = [1, 1, 12, 4]
      if (index < 0) dial = 3
    }
    guide = name === 'COM' ? 'album' : name === 'Help' ? 'pitch' : 'welcome'
  } else setup = 'Synth · Shift + T1 · ' + name + ' · T1'
  const spring = name === 'Spring' || (name === 'Master effect' && mix.effect === 'Spring')
  if (spring && index < 0) dial = 3
  if (spring && !v.values) defaultValues = [65, 53, 62, 70]
  const adjust =
    !m.browser && ['synth', 'drum', 'mixer', 'tools'].includes(m.page) && !name.endsWith(' off')
  const raw = v.values ?? defaultValues ?? target
  const values = adjust ? dialTargets(v, raw) : [...raw]
  if (adjust && !screenDials(m).labels[dial]) dial = 0
  if (name === 'Tempo') {
    values[0] = m.tempo
    values[1] = v.clock ?? 1
  }
  if (input >= 0) values[0] = inputPosition(input)
  const goal = values[dial]
  const from =
    input >= 0 && dial === 0
      ? clamp(v.from ?? (goal ? 0 : 1), 0, 3)
      : adjust
        ? dialValue(v, dial, values, v.from ?? otherPosition(v, dial, values))
        : (v.from ??
          (name === 'Tempo' && dial === 1
            ? goal === 0
              ? 1
              : 0
            : name === 'Tempo' && dial === 0
              ? Math.max(35, goal - 22)
              : goal > 40
                ? goal - 35
                : goal + 36))
  const release = name === 'Master effect' && v.bypass
  if (name === 'Master effect')
    setup = 'Mixer · Shift + T3 · ' + mix.effect + ' · T3' + (release ? ' · tap T3 on the next one' : '')
  const duration = groups.Mixer.includes(name)
    ? (8 * 60) / m.tempo
    : Math.max(4.8, (v.trace?.at(-1)?.[0] ?? 0) / 1000 + 0.95)
  const strikes =
    v.trace && adjust && ['Drum', 'Sampler', 'D-Box', 'Envelope'].includes(v.screen)
      ? traceStrikes(v.trace, duration)
      : m.kind === 'drum' && name === 'Envelope'
        ? Array.from({ length: 8 }, (_, i) => ({ at: (i * duration) / 8, gate: 0.19 }))
        : undefined
  const updateDial = (seconds: number) => {
    const progress = smooth((seconds / duration - 0.09) / (release ? 0.33 : 0.51))
    if (release) mix.fxOn = seconds < duration / 2
    const value =
      adjust && v.trace
        ? dialValue(v, dial, values, traceAt(v.trace, seconds, duration))
        : isSampler(v) || (v.screen === 'FM' && dial === 1)
          ? dialValue(v, dial, values, from + (goal - from) * progress)
          : Math.round(from + (goal - from) * progress)
    m.activeDial = dial
    for (let j = 0; j < 4; j++) target[j] = j === dial ? value : values[j]
    if (name === 'Drum') {
      m.slice.start = clamp(target[1] / 100, 0, 0.9999)
      m.slice.end = clamp(target[2] / 100, m.slice.start + 0.0001, 1)
      const other = otherLayer(v)
      const [pitch, mode] = m.shift ? other : [target[0], target[3]]
      const [reverse, level] = m.shift ? [target[0], target[3]] : other
      m.slice.mode = clamp(Math.round(mode), 0, 2)
      m.slice.pitch = Math.round((pitch - 50) * 0.48)
      m.slice.reverse = reverse > 49
      m.slice.gain = clamp(level / 66, 0, 1.5)
    }
    if (name === 'Sampler') {
      const other = otherLayer(v)
      p.alt[0] = m.shift ? target[0] : other[0]
      p.alt[3] = m.shift ? target[3] : other[1]
      if (m.shift) p.params = [other[0], target[1], target[2], other[1]]
      const a = p.params
      a[3] = Math.max(0.1, a[3])
      a[0] = clamp(a[0], 0, a[3] - 0.1)
      a[1] = clamp(a[1], a[0], a[3])
      a[2] = clamp(a[2], a[1], a[3])
    }

    return value
  }
  const openingValues: Quad = [target[0], target[1], target[2], target[3]]
  const readings =
    name === 'Drum' || name === 'Sampler'
      ? (strikes ?? [0, 1.6, 3.2].map((at) => ({ at, gate: 1.02 }))).map((hit) => {
          updateDial(hit.at)
          return { ...hit, path: samplePath(p, m.current) }
        })
      : undefined
  return {
    title: name,
    duration,
    guide,
    setup,
    openingValues: adjust ? openingValues : undefined,
    targets: adjust ? (values as Quad) : undefined,
    startValue: adjust ? from : undefined,
    strikes,
    sample(seconds, audioRate = 1) {
      const value = updateDial(seconds)
      if (readings) {
        const last = readings.findLast((note) => note.at <= seconds)
        // Slowing the demonstration spaces out strikes without repitching
        // the sample. While listening, its read head follows wall time.
        m.sampleRead = last
          ? { ...last, elapsed: (seconds - last.at) / audioRate, gate: last.gate / audioRate }
          : undefined
      }
      if (m.tab === 3 && m.page === m.kind) {
        if (p.lfo === 'MIDI') target.forEach((v, i) => setMidiPosition(p, i, v))
        else {
          const n = m.shift && ['Bender', 'Tremolo', 'Value'].includes(p.lfo) ? 3 : 4
          for (let i = 0; i < n; i++) p.mod[i] = target[i]
        }
      }
      if (m.shift && m.tab === 3 && m.page === m.kind) {
        if (p.lfo === 'Bender') p.flipBend = target[3] > 49
        if (p.lfo === 'Tremolo' || p.lfo === 'Value') p.shape = clamp(target[3], 0, 4)
      }
      if (m.page === 'input') settings.input[0] = inputAt(target[0], m.lineIn)
      if (name === 'Drive' && m.shift && dial < 2)
        target[1 - dial] = clamp(values[1 - dial] + value - goal, 0, 99)
      if (name === 'Pan') {
        t.pans = target.map((x) => clamp((x - 50) / 50, -1, 1))
        t.volumes = [71, 58, 83, 42]
      }
      if (name === 'Play mode') {
        p.play = playModes[clamp(target[0], 0, 3)]
        p.glide = target[1]
      }
      if (name === 'Tempo') {
        m.tempo = settings.tempo = clamp(target[0], 35, 260)
        settings.metronome = target[3]
        settings.clock = clamp(target[1], 0, 6)
      }
      const key = m.current
      const pressed = strikes
        ? strikes.some((s) => seconds >= s.at && seconds < s.at + s.gate)
        : mod(seconds, 1.6) < 1.02
      setKeys(m, pressed ? [key] : [])
      if (name === 'Play mode') {
        const t = mod(seconds, 1.6)
        const fifth = key - 12 * (m.octave ?? 0) > 69 ? key - 5 : key + 7
        setKeys(m, t < 0.56 ? [key] : t < 0.85 ? [key, fifth] : t < 1.22 ? [fifth] : [])
      }
      if (m.page === 'help') {
        m.current = (pressed ? (v.key ?? 60) : 64) + 12 * (m.octave ?? 0)
        m.tip = noteName(m.current, true)
        setKeys(m, [m.current])
      }
      t.peaks = [0.79, 0.54, 0.24, 0.64].map((level, i) => level * (1 - mod(seconds * 1.5 + i * 0.4, 1)))
      if (m.page === 'tools') {
        const [month, day, hour, minute] = target
        m.time = new Date(
          2026,
          month - 1,
          Math.min(day, clockAxis(1, month)[1]),
          hour,
          minute,
          Math.floor(seconds),
        )
        setKeys(m, [])
      }
      if (m.page === 'com') m.tab = Math.floor((seconds * 4) / duration)
      if (name === 'Erase') {
        setKeys(m, [])
        if (seconds >= duration * 0.55)
          return { state: { ...m, page: 'tape' }, cue: 'Back on Tape · nothing erased' }
        return { state: m, cue: 'Cancel with Stop · leave the track keys alone' }
      }
      const readout = screenDials(m)
      if (name.endsWith(' off')) {
        const on = seconds / duration < 0.23 || seconds / duration >= 0.8
        p.fxOn = p.modOn = on
        const key = name === 'FX off' ? 'T3' : 'T4'
        return { state: m, cue: on ? 'Tap ' + key + ' to bypass' : 'Tap ' + key + ' again to enable' }
      }
      const fixed: Record<string, string> = {
        Help: 'Hold Help · ' + m.tip,
        COM: ['OP-1', 'CTRL', 'DISK', 'OPT'][m.tab],
        'Signal flow': 'Follow the signal from left to right',
      }
      if (fixed[name]) return { state: m, cue: fixed[name] }
      if (release && !mix.fxOn)
        return {
          state: m,
          cue: seconds < duration * 0.6 ? 'T3 · switch off on one' : 'Bar 2 · hear the dry loop',
        }
      if (name === 'Drive' && m.shift && dial < 2)
        return {
          state: m,
          dial,
          cue: 'Shift + ' + names[dial].toLowerCase() + ' · L ' + target[0] + ' · R ' + target[1],
          direction: Math.sign(goal - from),
        }
      const content = [names[dial], readout.labels[dial], readout.values[dial]]
        .filter((x) => x !== '' && x !== undefined)
        .join(' · ')
      return { state: m, dial, cue: clean(content), direction: Math.sign(goal - from) }
    },
  }
}

/** Compile a clip once and animate a private display state. Scrubbing has
 * no dependency on the live machine, browser clock, capture or transport. */
export function screenMovie(request: ScreenSpec, startingPatch?: Patch): Movie {
  const scene = createMovie(request, startingPatch)
  if (startingPatch) {
    scene.startingPatch = startingPatch
    if (scene.run) scene.run.startingPatch = startingPatch
  }
  return scene
}
function createMovie(request: ScreenSpec, startingPatch?: Patch): Movie {
  const v = validVisual(request) ?? { screen: 'Finger' }
  if (v.recipe) return guideMovie(v.recipe as RecipeId, v.step ?? 1)
  const screen = v.screen
  const base = v.engine ?? screen
  const synth = screen === 'Play mode' || engines.some((e) => e === base)
  const voice: Voice = synth
    ? 'synth'
    : ['Drum', 'D-Box'].includes(base)
      ? 'drum'
      : (v.voice ?? (['Finger', 'Pattern'].includes(screen) ? 'drum' : 'synth'))
  const seq = seqNames.find((s) => s === screen)
  const patch = startingPatch
    ? structuredClone(startingPatch)
    : patchFor(
        voice,
        Math.max(
          0,
          patches[voice].findIndex((p) => p.engine === base),
        ),
      )
  const octave = voice === 'drum' ? 0 : (v.octave ?? 0)
  const m = blankScreen(voice, (v.key ?? (voice === 'drum' ? 53 : 60)) + 12 * octave, patch, seq)
  // A held C4 triggers a stored phrase at its written pitch. Arpeggio
  // and Tombola play the pressed keys directly instead.
  m.octave = seq && !['Arpeggio', 'Tombola'].includes(seq) ? 0 : octave
  m.tempo = m.settings.tempo = v.bpm ?? 88
  m.shift = v.shift ?? false
  if (seq) {
    const run = { ...prepareSequence(v, m), request: v.enter ? { ...v, enter: false } : v }
    if (v.enter) return entryMovie(run, v)
    // A chord from an external MIDI keyboard can span several registers.
    // Play all pitches, but do not invite an impossible single grip.
    if (
      v.voice === 'synth' &&
      ['Endless', 'Pattern', 'Finger'].includes(screen) &&
      m.seq.steps.some((grid) =>
        grid.some((row) => row.notes.length > 1 && fitOctave(row.notes) === undefined),
      )
    ) {
      return {
        ...run,
        entryIssue: 'A chord reaches beyond the keys. Split it across steps to practice it.',
      }
    }
    return run
  }
  if (['MIDI controller', 'MIDI channel', 'USB charging'].includes(screen)) return comScene(v, m)
  if (screen === 'Signal flow' && v.silent) return signalMovie(v, v.silent)
  if (groups.Recording.includes(screen)) return { ...tapeScene(v, m), request: v }
  if (screen.endsWith(' list') || screen === 'Sounds') return chooser(v, m)
  return { ...parameterScene(v, m), request: v }
}
