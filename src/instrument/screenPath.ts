import { inputNames, inputPosition, inputAt } from './inputSources'
import type { Grip, Move } from '../course/recipes'
import { clamp, keyIndex } from '../lib/music'
import { blankScreen } from './exampleScreen'
import { screenMovie, type ScreenSpec, type Movie } from './movie'
import { controls, type BrowserMenu, type DisplayState } from './machine'
import { drumEngines, engines, lfos, effects, patches } from './patches'
import { seqNames, directions, rateNames } from './sequencers'
import { demonstrate, span } from './demonstration'

export type PathPart = {
  from: number
  until: number
  grip: Grip
  label: string
  hint: string
  change?: { start: number; end: number }
  state: (position: number) => DisplayState
}
const titles: Record<BrowserMenu['type'], string> = {
  engine: 'engines',
  sequence: 'sequencers',
  fx: 'effects',
  lfo: 'LFOs',
  preset: 'sounds',
}

/** An isolated set of screen snapshots for locating a feature. Do not run
 * the real press handlers here. They can arm Tape, open a mic or change a slot.
 * The opening patch and menu position are illustrative, so all instructions
 * refer to a displayed name, never a hardcoded number of clicks. */
export function screenPath(
  spec: ScreenSpec,
  sequence?: { before?: DisplayState; ready: DisplayState },
): Movie {
  const original = screenMovie({ ...spec, find: false, enter: false })
  if (spec.recipe) return original
  const screen = spec.screen
  const m = sequence?.ready ?? original.sample(0).state
  const { kind } = m
  const modeLabel = kind === 'synth' ? 'Synth' : 'Drum'
  const destination: DisplayState = {
    ...m,
    shift: false,
    keys: new Map(),
    running: false,
    seqIndex: -1,
    fingerTick: -1,
    fingerTriggers: [],
    fingerPlayers: [],
    tapeArmed: false,
    albumRecording: false,
    tape: {
      ...m.tape,
      track: spec.screen === 'Tape' ? (spec.track ?? 2) - 1 : m.tape.track,
      playing: false,
      recording: false,
      reverse: false,
      break: false,
      stutter: false,
    },
    seq: { ...m.seq, balls: [], hold: false },
  }
  const home =
    sequence?.before?.kind === kind
      ? blankScreen(kind, sequence.before.current, sequence.before.patch)
      : blankScreen(kind)
  const path: PathPart[] = []
  let duration = 0,
    prior: DisplayState = sequence?.before ?? blankScreen(kind === 'synth' ? 'drum' : 'synth')
  const append = (
    grip: Grip,
    label: string,
    hint: string,
    state: PathPart['state'],
    change?: PathPart['change'],
  ) => {
    const from = duration
    duration += span(grip)
    const part = { from, until: duration, grip, label, hint, state, change }
    path.push(part)
    prior = state(change ? change.end : 1)
  }
  const tap = (key: string, label: string, hint: string, after: DisplayState) => {
    const before = prior
    const keys = key.split('+')
    append({ keys, choice: false }, label, hint, (n) => (n ? after : before))
  }
  const turn = (
    key: string,
    label: string,
    hint: string,
    start: number,
    end: number,
    state: PathPart['state'],
  ) =>
    append({ keys: key.split('+'), choice: false, direction: end >= start ? 1 : -1 }, label, hint, state, {
      start,
      end,
    })
  const mode = () =>
    tap(kind, modeLabel, kind === 'synth' ? 'Press the blue wave.' : 'Press the green drum.', home)

  const open = (type: BrowserMenu['type'], value?: string, after: DisplayState = destination) => {
    const [button, items]: [string, readonly string[]] =
      type === 'sequence'
        ? ['seq', seqNames]
        : type === 'engine'
          ? ['t1', kind === 'synth' ? engines : drumEngines]
          : type === 'fx'
            ? ['t3', effects]
            : type === 'lfo'
              ? ['t4', lfos]
              : ['s1', patches[kind].map((p) => p.name)]
    const base = prior
    const target = value ? items.indexOf(value) : -1
    const visible =
      type === 'engine'
        ? base.patch.engine
        : type === 'fx'
          ? base.patch.effect
          : type === 'lfo'
            ? base.patch.lfo
            : type === 'sequence'
              ? base.seq.name
              : ''
    const current = items.indexOf(visible)
    const first =
      sequence?.before && current >= 0 && current !== target
        ? current
        : target === 0
          ? Math.min(items.length - 1, 2)
          : Math.max(0, target - 3)
    const menu = (index: number): DisplayState => ({ ...base, browser: { type, items, index, button } })
    const key = controls[button]
    tap(
      'shift+' + button,
      'Shift + ' + key,
      'Hold Shift. Tap ' + key + ' to see ' + titles[type] + '.',
      menu(first),
    )
    if (target < 0) return
    turn(
      'k0',
      'Blue → ' + value,
      'Release Shift. Turn blue until ' + value + ' is highlighted.',
      first,
      target,
      menu,
    )
    tap(button, key, 'Press ' + key + ' again to select ' + value + '.', after)
  }
  const holdShift = (label: string, after = destination) =>
    tap('shift', 'Hold Shift', label, { ...after, shift: true })
  const seq = m.page === 'seq'
  const engine = ([...engines, ...drumEngines] as string[]).includes(screen)
  const input = inputNames.indexOf(screen)
  if (seq || m.browser || m.page === kind) {
    if (!sequence?.before || prior.page !== kind || prior.browser) mode()
    if (m.browser) open(m.browser.type)
    else if (seq) {
      const changeMode =
        (spec.mode !== undefined || screen === 'Finger') &&
        ['Finger', 'Endless', 'Pattern'].includes(screen)
      const end = destination.seq.direction,
        start = end ? 0 : 1
      const initial = screen === 'Endless' ? 4 : screen === 'Arpeggio' ? 2 : destination.seq.rate
      const select = (direction: number, rate = initial): DisplayState => ({
        ...destination,
        seq: { ...destination.seq, direction, rate },
      })
      open('sequence', screen, select(changeMode ? start : end))
      if (changeMode) {
        const name = directions(m.seq)[end]
        turn(
          'shift+k3',
          'Shift + orange',
          'Hold Shift and turn orange to ' + name + '.',
          start,
          end,
          (n) => ({ ...select(n), shift: true }),
        )
      }
      if (initial !== destination.seq.rate) {
        const rate = destination.seq.rate
        turn(
          'k0',
          'Blue → ' + rateNames[rate],
          'Release Shift. Turn blue to ' + rateNames[rate] + ' for the step length.',
          initial,
          rate,
          (n) => select(end, n),
        )
      }
    } else if (engine) {
      open('engine', screen)
      if (screen === 'Drum')
        tap(
          'n' + keyIndex(m.current),
          'Choose a key',
          'Tap the key whose slice you want to edit.',
          destination,
        )
      if (m.shift) holdShift('Hold Shift for the second set of controls.')
    } else if (m.tab === 1) {
      tap('t2', 'T2', 'Press T2 below the display for the envelope.', destination)
      if (screen === 'Play mode') holdShift('Keep Shift down to see play mode and glide.')
    } else if (screen.endsWith(' off')) {
      const key = m.tab === 3 ? 't4' : 't3'
      const active = {
        ...destination,
        patch: { ...destination.patch, ...(m.tab === 3 ? { modOn: true } : { fxOn: true }) },
      }
      tap(key, controls[key], 'Start with the module on.', active)
      tap(key, controls[key] + ' again', 'Tap again to bypass the module.', destination)
    } else {
      if (spec.engine && prior.patch.engine !== spec.engine)
        open('engine', spec.engine, { ...destination, tab: 0 })
      if (m.tab === 3 && spec.effect && !(prior.patch.fxOn && prior.patch.effect === spec.effect))
        open('fx', spec.effect, { ...destination, tab: 2 })
      open(m.tab === 3 ? 'lfo' : 'fx', screen)
      if (m.shift) holdShift('Hold Shift for the secondary settings.')
    }
  } else if (m.page === 'mixer') {
    tap('mixer', 'Mixer', 'Open the mixer for the entire Tape.', { ...destination, tab: 0 })
    if (screen === 'Master effect') open('fx', destination.settings.mix.effect)
    else {
      const key = 't' + (m.tab + 1)
      tap(
        key,
        key,
        'Tap ' + controls[key] + ' for ' + (screen === 'Pan' ? 'track levels' : screen) + '.',
        destination,
      )
      if (screen === 'Pan') holdShift('Hold Shift to see the four pan controls.')
      if (screen === 'Drive' && m.shift)
        holdShift('Hold Shift while turning blue or green to change both output levels.')
    }
  } else if (m.page === 'signal')
    tap('shift+mixer', 'Shift + Mixer', 'Hold Shift. Tap Mixer to see the sound path.', destination)
  else if (input >= 0) {
    const goal = inputPosition(input)
    const first = goal === 0 ? 1 : 0
    const at = (position: number): DisplayState => ({
      ...destination,
      lineIn: false,
      settings: {
        ...destination.settings,
        input: [inputAt(position), ...destination.settings.input.slice(1)] as [
          number,
          number,
          number,
          number,
        ],
      },
    })
    tap('shift+mic', 'Shift + Mic', 'Hold Shift and press the mic key for inputs.', at(first))
    turn(
      'k0',
      'Blue → ' + (input === 1 ? 'Mic' : screen),
      'Release Shift. Turn blue to ' +
        (input === 1 ? 'the microphone' : screen === 'Ear' ? 'the ear for resampling' : screen) +
        '.',
      first,
      goal,
      at,
    )
    if (input === 1)
      tap(
        'line',
        'Plug in line cable',
        'Plug a 3.5 mm cable into the red jack. The mic icon changes to line.',
        destination,
      )
  } else if (m.page === 'com') {
    tap('shift+album', 'Shift + Album', 'Hold Shift and tap Album to enter COM.', {
      ...destination,
      tab: 0,
    })
    if (screen === 'MIDI controller') {
      tap('t2', 'T2', 'Choose CTRL with T2. This changes the keyboard into a controller.', destination)
      holdShift('Hold Shift to see the controller options.')
    }
    if (screen === 'MIDI channel') holdShift('Hold Shift on the OP-1 page. Blue sets the MIDI channel.')
    if (screen === 'USB charging') tap('t4', 'T4', 'Choose OPT with T4 to check USB charging.', destination)
  } else if (m.page === 'tape') {
    tap('tape', 'Tape', 'Press the Tape key. Leave recording off.', {
      ...destination,
      tape: { ...destination.tape, track: (destination.tape.track + 1) % 4 },
    })
    const key = 't' + (destination.tape.track + 1)
    tap(
      key,
      controls[key],
      'Press ' + controls[key] + ' for track ' + (destination.tape.track + 1) + '.',
      destination,
    )
  } else if (m.page === 'album')
    tap('album', 'Album', 'Press Album once. Leave recording off.', destination)
  else if (m.page === 'tempo') tap('tempo', 'Tempo', 'Tap Tempo once to see the clock.', destination)
  else if (m.page === 'tools')
    tap('shift+help', 'Shift + Help', 'Hold Shift. Tap Help for the date and time.', destination)
  else if (m.page === 'help') {
    mode()
    tap(
      'help+n' + keyIndex(m.current),
      'Help + key',
      'Hold Help and play one key to check its name.',
      destination,
    )
  } else if (m.page === 'erase') {
    prior = destination
    tap('stop', 'Cancel with Stop', 'If the erase prompt is open, press Stop to leave it.', {
      ...destination,
      page: 'tape',
    })
  }

  const move: Move = {
    grips: path.map((p) => p.grip),
    keys: path.flatMap((p) => p.grip.keys),
    text: screen,
  }
  return {
    title: screen === 'Erase' ? 'Leave the erase prompt' : 'Find ' + screen,
    setup: path.map((part) => part.label).join(' · '),
    duration: duration + 0.52,
    path,
    sample(seconds) {
      const t = clamp(seconds, 0, duration - 0.00001)
      const gesture = demonstrate(move, t)
      const i = gesture.index
      const step = path[i],
        change = step.change
      const last = step.grip.keys.at(-1)!
      const moving = gesture.dial
      const raw = moving ? clamp(Math.abs(moving.angle) / 1.02) : gesture.progress
      const twist = gesture.phase > 0.7 ? 1 : raw
      const pos = change
        ? Math.round(change.start + (change.end - change.start) * twist)
        : Number(gesture.pressed.includes(last) || gesture.phase > 0.59)
      const state = step.state(last === 'line' ? Number(gesture.progress >= 0.84) : pos)
      return {
        state,
        gesture,
        dial: moving ? Number(moving.id.slice(1)) : undefined,
        cue: i + 1 + '/' + path.length + ' · ' + step.hint,
      }
    },
  }
}

export const pathFrame = (part: PathPart) =>
  part.from +
  (part.until - part.from) * (part.grip.keys.includes('line') ? 0.88 : part.change ? 0.78 : 0.61)
export function pathIndex(steps: PathPart[], t: number) {
  return Math.max(
    0,
    steps.findLastIndex((s) => s.from <= t),
  )
}
