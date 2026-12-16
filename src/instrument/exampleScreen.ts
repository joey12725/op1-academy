import { type Move, type RecipeId, recipes, recipeVoice } from '../course/recipes'
import { clamp, keyIndex, LOW, mod, type Voice } from '../lib/music'
import { tapeState } from '../audio/tape'
import { defaultMix } from '../audio/engine'
import { boxPreset, effects, engines, lfos, patches, patchFor, type Quad } from './patches'
import { editSeq, newSeq, seqNames } from './sequencers'
import type { DisplayState, BrowserMenu } from './machine'
import type { demonstrate } from './demonstration'

const guideIndex = new Map<Move, { id: RecipeId; step: number }>()
for (const id of Object.keys(recipes) as RecipeId[]) {
  recipes[id].moves.forEach((move, step) => guideIndex.set(move, { id, step }))
}
export type ScreenCue = { move: Move; gesture: ReturnType<typeof demonstrate>; seconds: number }
const initialPatch = (kind: Voice, sample: boolean) => patchFor(kind, kind === 'synth' && sample ? 10 : 0)
const choose = (
  type: BrowserMenu['type'],
  button: string,
  items: readonly string[],
  index: number,
): BrowserMenu => ({ type, button, items, index })

/** Only illustrative state. Walkthroughs use the same renderer and parameter
 * names as the playable instrument without dispatching a button, reading a
 * microphone, changing the selected patch or editing the learner's tape. */
export function exampleScreen(cue?: ScreenCue): DisplayState | undefined {
  if (!cue) return
  const { move, gesture: g, seconds } = cue
  const ref = guideIndex.get(move)
  if (!ref) return
  const { id, step } = ref
  const at = (grip = 0) => (g.index > grip ? 1 : g.index < grip ? 0 : g.progress)
  const reached = (grip = 0) => at(grip) > 0.17
  const amount = (from: number, to: number, grip = 0) => Math.round(from + (to - from) * at(grip))
  const seqName = seqNames.find((name) => name.toLowerCase() === id)
  const kind = recipeVoice(id)
  const selected = g.pressed.find((v) => /^n\d+$/.test(v))
  const current = selected
    ? LOW + Number(selected.slice(1))
    : kind === 'synth'
      ? 60
      : id === 'welcome' && step === 2 && g.index === 1
        ? 55
        : 53
  const patch = initialPatch(kind, ['melodicSample', 'resample', 'layerSample'].includes(id))
  const m = blankScreen(kind, current, patch, seqName, g.pressed)
  const { seq, tape, settings } = m
  if (seqName) {
    if (step < 2 || (step === 2 && !reached())) {
      const target = seqNames.indexOf(seqName)
      const start = target === 0 ? 1 : target - 1
      m.browser = choose(
        'sequence',
        'seq',
        seqNames,
        step === 0 ? start : step === 1 ? amount(start, target) : target,
      )
      return m
    }
    m.page = 'seq'
    seq.on = true
    const notes = [60, 62, 64]
    if (id === 'endless') {
      const count = step === 2 ? 0 : step === 3 ? g.index + Number(reached(g.index)) : 3
      seq.steps[0] = notes.slice(0, count).map((n) => ({ notes: [n], length: 1 }))
      if (step > 4 || (step === 4 && reached())) seq.steps[0].push({ notes: [], length: 1 })
      if (step >= 5) {
        m.seqIndex = Math.floor((seconds * 8) / 3) % 4
        m.running = true
      }
    }
    if (id === 'pattern') {
      seq.cursor = step === 3 ? amount(0, 8) : 0
      if (step > 4 || (step === 4 && reached())) seq.steps[0][0].notes = [53]
      if (step >= 5) {
        for (const [i, n] of [
          [4, 55],
          [8, 53],
          [12, 55],
        ])
          seq.steps[0][i].notes = [n]
        m.seqIndex = Math.floor((seconds * 16) / 3) % 16
        m.running = true
      }
    }
    if (id === 'finger') {
      seq.finger = step === 3 && g.pressed.includes('n2') ? 1 : 0
      m.running = step >= 3
      m.fingerTick = m.running ? (seconds * 16) / 3 : -1
      m.fingerTriggers = m.running ? [seq.finger === 0 ? 53 : 55] : []
      m.seqIndex = m.running ? Math.floor(m.fingerTick) % 16 : -1
    }
    if (id === 'arpeggio' && step >= 3) {
      m.keys = new Map([60, 64, 67].map((n) => [String(n), n]))
      m.seqIndex = Math.floor((seconds * 16) / 3) % 3
      m.running = true
    }
    if (id === 'sketch' && step >= 3) {
      const through = step === 3 ? amount(2, 45) : 45
      for (let i = 0; i <= through; i++) seq.steps[0][i].notes = [57 + Math.floor(i / 7) * 2]
      seq.xy = [through, seq.steps[0][through].notes[0]]
      if (step >= 5) m.seqIndex = Math.floor(seconds * 16) % 46
    }
    if (id === 'tombola' && step >= 3) {
      m.angle = seconds * 0.52
      seq.balls = [60, 64, 67]
        .slice(0, step === 3 ? g.index + Number(reached(g.index)) : 3)
        .map((note, i) => {
          const phase = seconds * (2 + i * 0.8) + i * 1.4
          return {
            note,
            x: 0.55 * Math.sin(phase * 0.9),
            y: 0.62 - 0.97 * Math.abs(Math.cos(phase)),
            flash: 1 - Math.abs(Math.cos(phase)),
            vx: 0,
            vy: 0,
          }
        })
    }
    if (g.dial) {
      const index = Number(g.dial.id[1])
      if (!(id === 'pattern' && step === 3) && !(id === 'sketch' && step === 3))
        editSeq(seq, index, Math.round(g.progress * (index === 1 ? 16 : 3)), m.shift)
    }
    return m
  }
  const input = (source: number, first = 0) => {
    m.page = 'input'
    settings.input[0] = source
    const control = g.dial?.id
    if (control === 'k1') settings.input[1] = amount(30, 76, first)
    if (control === 'k2') settings.input[2] = amount(8, 44, g.index)
    if (control === 'k3') settings.input[3] = amount(53, 82, g.index)
  }
  // Four seconds of example material. Positions are independent of the user's real deck.
  const reel = () => {
    m.page = 'tape'
    tape.regions = [[{ start: 0, end: 4 }], [{ start: 0, end: 2 }], [{ start: 1, end: 4 }], []]
    tape.position = 1
  }
  switch (id) {
    case 'pitch':
      if (step === 2) {
        m.page = 'help'
        m.tip = 'C4'
      }
      if (step === 3) m.message = g.index ? 'Octave 0' : 'Octave -1'
      break
    case 'welcome':
      if (step === 3) m.message = 'Volume ' + amount(45, 72)
      break
    case 'tempo':
      m.page = 'tempo'
      m.tempo = settings.tempo = step === 1 ? amount(72, 80) : 80
      settings.metronome = step >= 2 ? (step === 2 ? amount(0, 48) : 48) : 0
      break
    case 'tape':
    case 'loop':
    case 'edit':
    case 'tricks':
    case 'crank':
    case 'layerSample':
    case 'speed':
      reel()
      if (id === 'tape' || id === 'crank') {
        // Tape opens to the free lane. Only an actual T1–T4 gesture
        // selects a track. The Tape button is a mode key.
        const choice = g.cues.find(({ key }) => /^t[1-4]$/.test(key))?.key
        tape.track = choice ? Number(choice[1]) - 1 : 3
        if (tape.track !== 3) {
          tape.regions[3] = tape.regions[tape.track]
          tape.regions[tape.track] = []
        }
        tape.position = 0
        if (id === 'tape') {
          if (step === 2) {
            tape.position = 2 * at()
            tape.level = amount(50, 80, 1)
          }
          if (step >= 3) {
            tape.playing = step === 3 || step === 5
            tape.recording = step === 3 && reached()
            tape.position = tape.playing ? mod(seconds, 3) : 0
            tape.regions[3] = [{ start: 0, end: step === 3 ? tape.position : 3 }]
          }
        } else {
          tape.manual = step === 1 || step === 2
          tape.recording = tape.manual
          tape.position = step === 2 ? at() * 2 : step === 4 ? mod(seconds, 2) : 0
          if (step >= 2) tape.regions[3] = [{ start: 0, end: step === 2 ? tape.position : 2 }]
        }
      }
      if (id === 'loop' || id === 'layerSample') {
        if (step === 1) tape.position = 0.3 + 2.4 * at()
        tape.loop = step >= 2
        if (id === 'loop' && step === 3) {
          tape.playing = true
          tape.position = mod(seconds, 4)
        }
        if (id === 'layerSample' && step === 2 && reached()) tape.regions = [[], [], [], []]
        if (id === 'layerSample' && step > 3) m.page = 'synth'
      }
      if (id === 'edit') {
        if (step === 1) tape.position = 1 + at()
        if ((step === 1 && reached(1)) || (step >= 2 && step < 4))
          tape.regions[0] = [
            { start: 0, end: 2 },
            { start: 2, end: 4 },
          ]
        if (step === 2 && reached()) {
          tape.regions[0].pop()
          tape.position = 2
        }
        if (step === 3) tape.position = 4
      }
      if (id === 'tricks' || id === 'speed') {
        tape.loop = true
        tape.playing = true
        tape.position = mod(seconds, 4)
        if (id === 'tricks') {
          tape.break = g.pressed.includes('s4')
          tape.stutter = g.pressed.includes('s6')
          tape.reverse = g.pressed.includes('s5')
          if (tape.reverse) tape.position = 4 - tape.position
        } else {
          tape.speed =
            step === 1 ? 1 + at() * 0.5 : step === 2 ? 1.5 * 2 ** (-Math.round(7 * at()) / 12) : 1
          tape.loop = false
          tape.position = mod(seconds * tape.speed, 4)
        }
      }
      break
    case 'sample':
    case 'radio':
    case 'resample':
    case 'melodicSample':
    case 'usbTape':
      if (id === 'usbTape' && step >= 2) {
        reel()
        tape.position = step === 2 ? 4 + at(2) : 5
        tape.recording = tape.playing = step === 4
        break
      }
      if (id === 'usbTape' || (step > 0 && step <= (id === 'radio' ? 4 : 2))) {
        input(id === 'usbTape' ? 2 : id === 'radio' ? 3 : id === 'resample' ? 4 : 0, id === 'radio' ? 0 : 1)
      } else if (step === 0 && g.index === 1) {
        m.browser = choose(
          'preset',
          g.lit.find((key) => /^s[1-8]$/.test(key)) ?? 's8',
          patches[kind].map((p) => p.name),
          kind === 'drum' ? 0 : 10,
        )
      } else if (kind === 'drum') {
        m.slice.start = 0.05 + at() * 0.14
        m.slice.end = 0.53 - at(1) * 0.24
        if (step === 5 && id === 'sample') m.slice.pitch = amount(0, 7)
      } else {
        patch.params =
          step === 3
            ? [amount(0, 20), 25, 72, amount(99, 80, 2)]
            : [10, amount(10, 34), amount(89, 69, 1), 90]
      }
      break
    case 'snapshot':
      patch.params[0] = step === 1 ? amount(22, 54) : step === 3 && !reached(1) ? amount(54, 75) : 54
      if (step === 2 && g.phase > 0.91) m.message = 'Saved to slot 1'
      if (step === 3 && reached(1)) m.message = 'Sound restored'
      break
    case 'synth':
      if (step === 1 || (step === 2 && !reached(1)))
        m.browser = choose('engine', 't1', engines, step === 1 ? 0 : amount(0, 4))
      if (step >= 2) patch.engine = 'String'
      if (step === 3) patch.params = patch.params.map((v, i) => clamp(v + amount(0, 30, i), 0, 99)) as Quad
      break
    case 'drumEnvelope':
      m.tab = step === 0 && !reached(1) ? 0 : 1
      patch.adsr = [
        step === 1 ? amount(50, 78) : step > 1 ? 78 : 50,
        step === 4 ? amount(50, 38) : 50,
        step === 2 ? amount(50, 23) : step > 2 ? 23 : 50,
        step === 3 ? amount(12, 80) : step > 3 ? 80 : 12,
      ]
      break
    case 'envelope':
      m.tab = 1
      patch.adsr = [
        step === 1 ? amount(2, 45) : 12,
        step === 2 ? amount(17, 65) : 36,
        step === 2 ? amount(24, 80, 1) : 62,
        step === 3 ? amount(8, 63) : 23,
      ]
      break
    case 'effect':
    case 'lfo': {
      const fx = id === 'effect'
      m.tab = fx ? 2 : 3
      if (step === 0 || (step === 1 && !reached(1)))
        m.browser = choose(
          fx ? 'fx' : 'lfo',
          fx ? 't3' : 't4',
          fx ? effects : lfos,
          step === 0 ? 1 : amount(1, fx ? 0 : 2),
        )
      patch.effect = 'Delay'
      patch.lfo = 'Tremolo'
      patch.fxOn = patch.modOn = step < 3 || !reached()
      if (step === 2) {
        patch.fx[3] = amount(62, 28)
        patch.fx[2] = amount(8, 32, 1)
        patch.mod[0] = amount(4, 35)
        patch.mod[2] = amount(50, 86, 1)
      }
      break
    }
    case 'mix':
    case 'memo':
      m.page = 'mixer'
      if (id === 'mix') {
        m.tab = step === 3 ? 1 : step === 4 ? 3 : 0
        if (step === 1) tape.volumes = tape.volumes.map((_, i) => amount(8, 83 - i * 9, i))
        if (step === 2) tape.pans[1] = at() * 0.6
      } else {
        if (step === 1) tape.volumes[1] = amount(80, 12)
        if (step === 2) tape.volumes[0] = amount(80, 17)
        if (step === 3) tape.volumes = [48, 46, 80, 80]
      }
      break
    case 'album':
      m.page = 'album'
      m.albumRecording = step === 1 || step === 2 || (step === 3 && !reached(1))
      if (step === 2) {
        reel()
        tape.position = mod(seconds, 4)
        tape.playing = true
      }
      if (step === 4) {
        m.page = 'com'
        m.tab = g.index ? 2 : 0
      }
      break
    case 'arpeggio':
    case 'endless':
    case 'finger':
    case 'pattern':
    case 'sketch':
    case 'tombola':
      break
    default: {
      const absent: never = id
      return absent
    }
  }
  return m
}

export function blankScreen(
  kind: Voice,
  current = kind === 'synth' ? 60 : 53,
  patch = patchFor(kind, 0),
  seqName?: (typeof seqNames)[number],
  pressed: string[] = [],
) {
  const tape = tapeState()
  const seq = newSeq(seqName ?? 'Endless', kind)
  const settings = {
    mix: defaultMix(),
    tempo: 80,
    input: [0, 41, 20, 70] as Quad,
    album: 0,
    metronome: 0,
    clock: 0,
  }
  const m: { -readonly [K in keyof DisplayState]: DisplayState[K] } = {
    kind,
    page: kind,
    settings,
    current,
    tape,
    patch,
    shift: pressed.includes('shift'),
    tip: '',
    message: '',
    tab: 0,
    slice: patch.slices[keyIndex(current)],
    dbox: boxPreset(keyIndex(current)),
    seq,
    seqIndex: -1,
    keys: new Map(pressed.filter((k) => /^n\d+$/.test(k)).map((k) => [k, LOW + Number(k.slice(1))])),
    running: false,
    tapeArmed: false,
    albumRecording: false,
    angle: 0,
    tempo: 80,
    time: new Date(),
  }
  return m
}
