import { turnToolClock } from './toolClock'
import { fmShape, ratioIndex, fmPosition } from '../audio/fm'
import { panelBank, useLibrary } from './factory'
import {
  externalClock,
  beatMatch,
  turnClock,
  linkClock,
  nudge,
  pulseCount,
  tapeBar,
  speedChange,
  clockLabels as modes,
} from './clock'
import {
  panelCC,
  knobMessages,
  setController,
  newController,
  type Controller,
  type RemoteAction,
} from '../lib/controller'
import { pocketRoute } from '../audio/sync'
import { useSyncExternalStore } from 'react'
import { radioFrequency } from '../audio/radio'
import { seekOnDial, selectRadio, useRadio } from '../lib/radio'
import {
  destinations,
  elementSources,
  shapeNames,
  routeGroup,
  parameter,
  midiRows,
  turnTarget,
} from '../audio/targets'
import { engine, defaultMix } from '../audio/engine'
import { adjacentBar } from '../audio/loopQueue'
import { segmentAt } from '../audio/tape'
import { wave } from '../audio/files'
import { releaseMs } from '../audio/dynamics'
import { turnInput } from './inputSources'
import { blendMemos, type Memo } from './memo'
import { read, write } from '../lib/storage'
import { midi } from '../lib/midi'
import { clamp, LOW, keyIndex, noteName, whites, timeText, type Voice, type Phrase } from '../lib/music'
import {
  boxVoice,
  defaultBank,
  drumEngines,
  engines,
  effects,
  fxDefaults,
  lfos,
  lfoDefaults,
  defaultMidiRoutes,
  knobNames,
  patches,
  patchFor,
  movePreset,
  playModes,
  type Engine,
  type Fx,
  type Lfo,
  type Patch,
  type Quad,
} from './patches'
import {
  editSeq,
  loadPhrase,
  sequenceForPhrase,
  moveBalls,
  newSequences,
  newSeq,
  putStep,
  seqArrow,
  seqBank,
  selectFinger,
  seatFingerPlayers,
  fingerLayers,
  seqLabels,
  seqNames,
  seqTick,
  crankTicks,
  seqValues,
  type SeqName,
  type SeqState,
} from './sequencers'

export const controls: Record<string, string> = {
  volume: 'Master volume',
  help: 'Help',
  tempo: 'Tempo',
  synth: 'Synth',
  drum: 'Drum',
  tape: 'Tape',
  mixer: 'Mixer',
  lift: 'Lift',
  drop: 'Drop',
  split: 'Split',
  rec: 'Record',
  play: 'Play',
  stop: 'Stop',
  left: 'Left',
  right: 'Right',
  shift: 'Shift',
  t1: 'T1',
  t2: 'T2',
  t3: 'T3',
  t4: 'T4',
  mic: 'Mic / input',
  line: 'Plug in line cable',
  album: 'Album / COM',
  seq: 'Sequencer',
  k0: 'Blue',
  k1: 'Green',
  k2: 'White',
  k3: 'Orange',
  display: 'Enlarge display',
  ...Object.fromEntries(Array.from({ length: 8 }, (_, i) => ['s' + (i + 1), 'Sound ' + (i + 1)])),
}
type BrowserType = 'engine' | 'fx' | 'lfo' | 'preset' | 'sequence'
type Page =
  | Voice
  | 'tape'
  | 'mixer'
  | 'seq'
  | 'tempo'
  | 'help'
  | 'tools'
  | 'album'
  | 'com'
  | 'input'
  | 'signal'
  | 'erase'
type MediaAction = 'audioInput' | 'album' | 'playAlbum' | 'stopAlbum' | 'display' | 'connect' | 'files'
export type PerformanceEvent = {
  duration?: number
  note: number
  velocity: number
  id: string
  at: number
  down: boolean
  origin: 'keys' | 'midi' | 'seq'
  kind: Voice
}
export type MachineAction = { id: string; shift: boolean; amount?: number; time: number }
const init = () => ({
  bank: { synth: defaultBank('synth'), drum: defaultBank('drum') },
  saved: { synth: defaultBank('synth'), drum: defaultBank('drum') },
  slot: { synth: 0, drum: 0 },
  octave: { synth: 0, drum: 0 },
  tempo: 78,
  metronome: 0,
  clock: 0,
  sequences: { synth: newSequences('synth'), drum: newSequences('drum') },
  seqName: { synth: 'Endless' as SeqName, drum: 'Pattern' as SeqName },
  mix: defaultMix(),
  input: [1, 20, 0, 75] as Quad,
  album: 0,
})
type Settings = ReturnType<typeof init>
export type BrowserMenu = {
  factory?: boolean
  type: BrowserType
  items: readonly string[]
  index: number
  button: string
}
const tricks = ['Loop in', 'Loop out', 'Loop', 'Break', 'Reverse', 'Chop', 'Memo 1', 'Memo 2']

const inputs = ['Mic', 'Line', 'USB', 'Radio', 'Resample']
const clamp99 = (n: number) => clamp(n, 0, 99)

// Use the same module defaults for listening in the browser and for loading.
// In particular, a T1 change leaves the envelope, effect and LFO alone.
function engineValues(kind: Voice, engine: Engine): Pick<Patch, 'engine' | 'params' | 'alt'> {
  const p = patches[kind].find((p) => p.engine === engine) ?? patches[kind][0]
  return { engine, params: [...p.params], alt: [...p.alt] }
}
function effectValues(effect: Fx): Pick<Patch, 'effect' | 'fx' | 'fxOn'> {
  return { effect, fx: [...fxDefaults[effect]], fxOn: true }
}
function lfoValues(lfo: Lfo): Partial<Patch> {
  return {
    lfo,
    mod: [...lfoDefaults[lfo]],
    modOn: true,
    ...(lfo === 'MIDI' ? { extraCC: defaultMidiRoutes().slice(1) } : {}),
  }
}
/** Pattern transposes from a performance page. A key in the editor
 * starts its stored pitches, including the original drum mapping. */
export function sequenceKeys(name: SeqName, page: string, notes: number[]) {
  return name === 'Pattern' && !['synth', 'drum', 'tape', 'mixer'].includes(page) ? [] : notes
}
class Machine {
  settings: Settings = read('instrument.2', init())
  page: Page = 'synth'
  kind: Voice = 'synth'
  tab = 0
  current = 60
  shift = false
  held = new Set<string>()
  keys = new Map<string, number>()
  pulses = new Map<number, number>()
  activeDial?: number
  angles = [-0.69, 0.78, 0.89, -0.07, -0.2]
  browser?: BrowserMenu
  message = ''
  // The scheduler queues notes ahead of the audio clock. Read the last
  // audible tick so a hit, a live edit and the OLED cursor agree.
  detached = false
  private displayTicks: { step: number; number: number; at: number; seconds: number }[] = []
  private get audibleTick() {
    const now = engine.time
    return this.displayTicks.findLast((t) => t.at <= now)
  }
  get seqIndex() {
    return this.audibleTick?.step ?? -1
  }
  angle = 0
  albumRecording = false
  private albumChangedAt = -Infinity
  get albumFlip() {
    return clamp((performance.now() - this.albumChangedAt) / 450)
  }
  albumPlaying = false
  albumPosition = 0
  tapeArmed = false
  oneLoopArmed = false
  private recordingLoop = false
  inputEnabled = false
  inputPending = false
  inputStatus = ''
  lineIn = this.settings.input[0] === 1 || (this.settings.input[0] > 1 && read('aux-cable.1', false))
  setJack(connected: boolean) {
    this.lineIn = connected
    write('aux-cable.1', connected)
    if (this.settings.input[0] < 2) this.settings.input[0] = Number(connected)
  }
  toggleJack() {
    this.setJack(!this.lineIn)
    this.changed()
    this.flash(this.lineIn ? 'Line in · virtual cable' : 'Cable removed · mic')
  }
  inputFromTape?: 'tape' | 'mixer'
  openInputPage() {
    if (this.page !== 'input')
      this.inputFromTape = this.page === 'tape' || this.page === 'mixer' ? this.page : undefined
    this.page = 'input'
    this.emit()
  }
  sampleTrigger?: (id: string) => void
  private sampleReleases = new Map<string, () => void>()
  onSampleRelease(id: string, finish: () => void) {
    this.sampleReleases.set(id, finish)
  }
  seek(direction: 1 | -1 = 1) {
    const radio = useRadio.getState()
    const next = seekOnDial(this.settings.input[1], direction, radio)
    if (!radio.band) {
      this.flash('Set location · Settings / Radio')
      return
    }
    this.settings.input[1] = next.index
    if (next.bank !== radio.bank) selectRadio(radio.dial, next.bank)
    this.changed()
  }
  recordingSample = false
  tip = ''
  lastAction?: MachineAction
  revision = 0
  onMedia?: (type: MediaAction) => void
  private subscribers = new Set<() => void>()
  private events = new Set<(e: PerformanceEvent) => void>()
  private controlEvents = new Set<(a: MachineAction) => void>()
  private shiftUsed = false
  private lastTap = 0
  private lastTick = 0
  private tickNo = 0
  private nextAt = -1
  private lastNotes: number[] = []
  private fromInput = false
  fingerPlayers: number[] = []
  get fingerTriggers() {
    return this.running ? this.lastNotes : []
  }
  get fingerTick() {
    const tick = this.audibleTick
    return tick ? tick.number + clamp((engine.time - tick.at) / tick.seconds, 0, 0.9999) : -1
  }
  private sequenceTimer?: ReturnType<typeof setInterval>
  private nextClick = 0
  private nextClock = 0
  private nextPulse = 0
  private pocket?: ReturnType<typeof pocketRoute>
  get splitOutput() {
    return !!this.pocket
  }
  setSplitOutput(on: boolean) {
    if (on && !this.pocket && pulseCount(this.settings.clock)) {
      const ctx = engine.start()
      this.pocket = pocketRoute(ctx, engine.listeningBus, ctx.destination)
      this.nextPulse = Math.max(this.nextClick, engine.time)
    } else if (!on) {
      this.pocket?.close()
      this.pocket = undefined
    }
    this.emit()
  }
  setClock(mode: number) {
    const old = this.settings.clock
    if (this.tape.playing && beatMatch(old) && !beatMatch(mode)) midi.clock(252)
    this.settings.clock = mode
    this.speedBase = undefined
    if (!pulseCount(mode) && this.pocket) this.setSplitOutput(false)
    if (this.tape.playing && !beatMatch(old) && beatMatch(mode)) midi.clock(251)
    this.changed()
  }
  setMidiClock(route: 'off' | 'in' | 'out') {
    if (midi.prefs.clock === 'out' && route !== 'out' && this.tape.playing) midi.clock(252)
    midi.configure({ clock: route })
    this.setClock(linkClock(this.settings.clock, route))
  }
  private clicks = 0
  private metTimer?: ReturnType<typeof setInterval>
  private clearMessage?: ReturnType<typeof setTimeout>
  private saveTimer?: ReturnType<typeof setTimeout>
  private snapshotTimer?: ReturnType<typeof setTimeout>
  private dropGeneration = 0
  private memories: (Memo | undefined)[] = []
  private beforeMemo?: Memo
  private heldMemo = -1
  private memoChanged = false
  private priorPage: Page = 'synth'
  private erase = new Set<number>()
  get confirmed() {
    return [...this.erase]
  }
  private recordHeld = false
  private helpHeld = false
  private oldReverse = false
  private tricksHeld = new Set<string>()
  private priorSequences = read<Partial<Record<string, SeqState>>>('previous-sequences', {})
  get canRestoreSequence() {
    return !!this.priorSequences[this.kind + this.seq.name]
  }
  private noteHeldForSeq = new Set<string>()
  private auditionKeys = new Set<string>()
  // Finger's unshifted keys select physical pattern slots. Its arrows affect
  // the pitch of the next Shift entry, never that bank mapping.
  private fingerInputs = new Map<string, number>()
  playingKeyIndex(id: string, note: number) {
    return keyIndex(this.fingerInputs.get(id) ?? note - this.octave * 12)
  }
  private sequenceTriggers() {
    return [...this.keys]
      .filter(([key]) => !this.noteHeldForSeq.has(key) && !this.auditionKeys.has(key))
      .map(([key, n]) => this.fingerInputs.get(key) ?? n)
  }
  private clockOffset = 0
  private controlState = newController()
  private heldCC = new Set<string>()
  private remoteKeys = new Set<string>()
  private virtualKeys = new Set<string>()
  canRemote = () => false
  get ctrl() {
    return this.page === 'com' && this.tab === 1
  }
  get controller() {
    this.controlState.channel = midi.prefs.channel
    return this.controlState
  }
  private remote(action: RemoteAction) {
    // The physical keyboard operates local controls only when a playable
    // surface is in view. Always process releases, even after a page change.
    if ('id' in action && !action.down) {
      if (this.remoteKeys.delete(action.id)) this.release(action.id)
      return
    }
    if (!this.canRemote() || this.ctrl) return
    if ('index' in action) {
      this.turn(action.index, action.delta)
      return
    }
    const id = action.id
    if (this.held.has(id)) return
    if (this.page === 'erase' && /^t[1-4]$/.test(id)) {
      this.flash('Confirm on screen')
      return
    }
    if (id === 'mic' && !this.shift) {
      this.openInputPage()
      return
    }
    this.remoteKeys.add(id)
    this.press(id)
    if (!this.browser && id === 'k1' && this.page === 'input' && this.settings.input[0] === 3) this.seek()
  }
  private switchCC(id: string, down: boolean) {
    const cc = panelCC[id]
    if (cc === undefined) return
    if (down) this.heldCC.add(id)
    else if (!this.heldCC.delete(id)) return
    this.controlState.lastCC = cc
    this.controlState.value = down ? 127 : 0
    midi.sendControl(cc, down ? 127 : 0, true)
  }
  clickKnob(i: number) {
    if (this.ctrl && i >= 0 && i < 4) {
      this.switchCC('k' + i, true)
      this.switchCC('k' + i, false)
      this.flash('CC ' + (64 + i) + '  127 / 0', 550)
    } else if (!this.browser && i === 1 && this.page === 'input' && this.settings.input[0] === 3)
      this.seek()
    else this.turn(i, 1)
  }
  leaveController() {
    if (this.ctrl) {
      for (const id of this.heldCC) this.switchCC(id, false)
      midi.panic()
      this.releaseAll()
    }
    this.tab = 0
    this.page = 'com'
    this.emit()
  }
  constructor() {
    engine.modulation.tempo = this.tempo
    engine.onTape = (s) => {
      if (this.recordingLoop && !s.playing) this.finishTapePlayback()
      this.recordingLoop = s.singlePass
      if (this.oneLoopArmed && !s.loop) this.oneLoopArmed = this.tapeArmed = false
      if (s.message) this.flash(s.message)
      this.emit()
    }
    engine.onError = (m) => this.flash(m)
    engine.onSample = () => this.emit()
    engine.setPatch(this.patch)
    engine.setMix(this.settings.mix)
    midi.studyOctave = () => this.lessonSound?.studyOctave ?? 0
    midi.onNote = (note, v, id, down, at) => this.key(note, id, down, v, at, 'midi')
    midi.onRemote = (action) => this.remote(action)
    midi.onBend = (v) => engine.bend(v)
    midi.onCC = (cc, v) => {
      engine.modulation.cc[cc] = v / 127
      if (this.patch.lfo === 'MIDI' && this.patch.modOn) engine.refreshModulation()
      if (cc >= 1 && cc <= 4 && this.ctrl) {
        const state = this.controlState
        state.lastCC = cc
        state.value = v
        state.values[cc - 1] = state.relative
          ? clamp(state.values[cc - 1] + (v < 64 ? v : v - 128), 0, 127)
          : v
        this.emit()
      }
    }
    midi.onClock = (bpm) => {
      if (!externalClock(this.settings.clock)) return
      this.settings.tempo = bpm
      this.emit()
    }
    midi.onTransport = (status) => {
      if (!externalClock(this.settings.clock)) return
      if (status === 252) this.stopTape()
      else {
        if (status === 250) engine.setTape({ position: 0 })
        this.playTape(false)
      }
    }
    for (const kind of ['synth', 'drum'] as const)
      for (const s of Object.values(this.settings.sequences[kind])) {
        s.hold = false
        if (s.name === 'Sketch') s.sketchDrum = kind === 'drum'
        s.balls = []
      }
  }
  private lessonSound?: Patch
  private lessonSession?: string
  prepareStudy(id: string, kind: Voice, patch: Patch, reset = false) {
    if (!reset && this.lessonSession === id && this.kind === kind && this.lessonSound) {
      if (this.seq.on) this.endSeq()
      this.seq.on = false
      return
    }
    this.practiceMode(kind, true, patch)
    this.lessonSession = id
  }
  get isLessonSound() {
    return !!this.lessonSound
  }
  practiceMode(kind: Voice, lessonSound = true, study?: Patch) {
    this.mode(kind, true)
    this.lessonSession = undefined
    this.lessonSound = lessonSound ? (study ? structuredClone(study) : patchFor(kind, 0)) : undefined
    engine.setPatch(this.patch)
    this.emit()
  }
  leavePractice() {
    if (!this.lessonSound) return
    this.lessonSound = undefined
    engine.setPatch(this.patch)
    this.emit()
  }
  get drumPatch() {
    return this.settings.bank.drum[this.settings.slot.drum]
  }
  get patch() {
    return this.lessonSound ?? this.settings.bank[this.kind][this.settings.slot[this.kind]]
  }
  get seq() {
    return this.settings.sequences[this.kind][this.settings.seqName[this.kind]]
  }
  get slice() {
    return this.patch.slices[keyIndex(this.current)]
  }
  get dbox() {
    return boxVoice(this.patch, keyIndex(this.current))
  }
  get tape() {
    return engine.tape
  }
  get tempo() {
    return this.settings.tempo
  }
  get octave() {
    return this.settings.octave[this.kind]
  }
  get time() {
    return new Date(Date.now() + this.clockOffset)
  }
  get helpSource() {
    return this.helpHeld ? this.priorPage : this.page
  }
  get isTape() {
    return this.page === 'tape' || this.page === 'mixer'
  }
  get running() {
    return this.nextAt >= 0 || !!this.seq.balls.length
  }
  get activeControls() {
    return [
      this.page,
      ...this.held,
      ...(this.shift ? ['shift'] : []),
      ...(this.browser ? [this.browser.button] : []),
      ...(this.seq.on ? ['seq'] : []),
      ...(this.page === 'input' || this.inputEnabled || this.recordingSample ? ['mic'] : []),
      ...(this.tape.playing ? ['play'] : []),
      ...(this.tape.recording || this.tapeArmed ? ['rec'] : []),
      ...(this.page === 'tape'
        ? ['t' + (this.tape.track + 1)]
        : this.page === 'synth' || this.page === 'drum'
          ? ['t' + (this.tab + 1), 's' + (this.settings.slot[this.kind] + 1)]
          : []),
    ]
  }
  subscribe = (fn: () => void) => {
    this.subscribers.add(fn)
    return () => {
      this.subscribers.delete(fn)
    }
  }
  listen = (fn: (e: PerformanceEvent) => void) => {
    this.events.add(fn)
    return () => {
      this.events.delete(fn)
    }
  }
  actions = (fn: (e: MachineAction) => void) => {
    this.controlEvents.add(fn)
    return () => {
      this.controlEvents.delete(fn)
    }
  }
  private action(id: string, amount?: number) {
    const a = { id, shift: this.shift, amount, time: performance.now() }
    this.lastAction = a
    this.controlEvents.forEach((fn) => fn(a))
  }
  emit = () => {
    if (engine.modulation.tempo !== this.tempo) {
      engine.modulation.tempo = this.tempo
      if (this.patch.cycle) engine.refreshModulation()
    }
    this.revision++
    this.subscribers.forEach((f) => f())
  }
  changed = () => {
    this.emit()
    clearTimeout(this.saveTimer)
    this.saveTimer = setTimeout(() => this.save(), 350)
  }
  save = () => {
    write('instrument.2', this.beforeMemo ? { ...this.settings, mix: this.beforeMemo.mix } : this.settings)
  }
  flash(text: string, ms = 2100) {
    clearTimeout(this.clearMessage)
    this.message = text
    this.emit()
    this.clearMessage = setTimeout(() => {
      this.message = ''
      this.emit()
    }, ms)
  }
  mode(kind: Voice, clean = false) {
    this.cancelMenu()
    if (this.kind !== kind || clean) this.endSeq()
    if (this.kind !== kind) {
      // Discard any MIDI events already queued for the old sound.
      if (midi.prefs.backing && midi.output) midi.panic()
      this.lessonSound = undefined
      this.current = kind === 'drum' ? 53 : 60
    }
    this.kind = kind
    midi.kind = kind
    this.page = kind
    this.tab = 0
    if (clean) {
      this.seq.on = false
      this.seq.hold = false
      this.shift = false
      this.settings.octave[kind] = 0
    }
    engine.setPatch(this.patch)
    this.emit()
  }
  chooseSound(index: number) {
    this.cancelMenu()
    this.lessonSound = undefined
    this.settings.slot[this.kind] = clamp(index, 0, 7)
    engine.setPatch(this.patch)
    this.changed()
  }
  replacePatch(p: Patch) {
    this.cancelMenu()
    this.lessonSound = undefined
    const stored = structuredClone(p)
    delete stored.studyOctave
    this.settings.bank[this.kind][this.settings.slot[this.kind]] = stored
    engine.setPatch(this.patch)
    this.changed()
  }
  savePatch() {
    if (this.lessonSound) this.replacePatch(this.lessonSound)
    this.settings.saved[this.kind][this.settings.slot[this.kind]] = structuredClone(this.patch)
    this.flash('Saved to slot ' + (this.settings.slot[this.kind] + 1))
    this.changed()
  }
  async dropToInstrument(chooseSampler = false) {
    const request = ++this.dropGeneration,
      kind = this.kind,
      slot = this.settings.slot[kind],
      patch = this.patch,
      slice = this.slice
    const stillHere = () =>
      request === this.dropGeneration &&
      this.kind === kind &&
      this.settings.slot[kind] === slot &&
      this.patch === patch
    try {
      const limit = kind === 'drum' ? 12 : 6,
        clip = await engine.lifted(limit)
      if (!stillHere()) return
      if (!clip) {
        this.flash('Lift a sound or take first')
        return
      }
      if (clip.type === 'sound') {
        if (clip.sound.kind !== kind) {
          this.flash('Choose ' + (clip.sound.kind === 'drum' ? 'Drum' : 'Synth') + ' and Drop')
          return
        }
        if (kind === 'drum' && !clip.sound.fromTape) Object.assign(slice, clip.sound.slice)
        else this.replacePatch(clip.sound.patch)
        this.syncSound()
        this.flash('Sound dropped')
        return 'sound'
      }
      if (!chooseSampler && patch.engine !== (kind === 'drum' ? 'Drum' : 'Sampler')) {
        this.flash(kind === 'drum' ? 'Select Drum sampler first' : 'Select Sampler first')
        return
      }
      if (!clip.mono.length) {
        this.flash('No audio in that take')
        return
      }
      const { prepareSample } = await import('../audio/samplePatch')
      const data = await prepareSample(wave([clip.mono], clip.rate), 'From tape', kind)
      if (!stillHere()) return
      this.replacePatch(data.patch)
      this.current = kind === 'drum' ? 53 : 60
      this.syncSound()
      this.flash(
        clip.truncated ? 'First ' + limit + ' s sampled' : 'Sampled ' + data.duration.toFixed(2) + ' s',
      )
      return 'sample'
    } catch {
      if (stillHere()) this.flash('Could not sample this take')
    }
  }
  pickSeq(name: SeqName) {
    this.cancelMenu()
    this.endSeq()
    this.settings.seqName[this.kind] = name
    this.seq.on = true
    this.seq.hold = false
    this.page = 'seq'
    this.changed()
  }
  putPhrase(phrase: Phrase) {
    this.mode(phrase.kind, true)
    const { name, division } = sequenceForPhrase(phrase)
    this.pickSeq(name)
    this.clearSequence()
    loadPhrase(this.seq, phrase.hits, phrase.beats, division)
    this.changed()
  }
  restoreSequence() {
    const key = this.kind + this.seq.name
    const old = this.priorSequences[key]
    if (!old) return
    this.endSeq()
    this.priorSequences[key] = structuredClone(this.seq)
    this.settings.sequences[this.kind][old.name] = old
    old.on = true
    write('previous-sequences', this.priorSequences)
    this.changed()
  }
  clearSequence() {
    const s = this.seq
    this.endSeq()
    if (s.steps.some((grid) => grid.some((step) => step.notes.length))) {
      this.priorSequences[this.kind + s.name] = structuredClone(s)
      write('previous-sequences', this.priorSequences)
    }
    if (s.name === 'Finger')
      seqBank(s).forEach((v) => {
        v.notes = []
        v.length = 1
        delete v.gates
      })
    else this.settings.sequences[this.kind][s.name] = newSeq(s.name, this.kind)
    this.seq.on = true
    this.changed()
  }
  chooseEngine(e: Engine) {
    this.cancelMenu()
    Object.assign(this.patch, engineValues(this.kind, e))
    engine.setPatch(this.patch)
    this.changed()
  }
  setEffect(type: Fx) {
    this.cancelMenu()
    const p = this.page === 'mixer' ? this.settings.mix : this.patch
    Object.assign(p, effectValues(type))
    this.syncSound()
  }
  setLfo(type: Lfo) {
    this.cancelMenu()
    Object.assign(this.patch, lfoValues(type))
    this.syncSound()
  }
  syncSound() {
    let patch = this.patch
    let mix = this.settings.mix
    const menu = this.browser
    if (menu) {
      // The audio engine can follow a highlighted sound while the sequencer
      // plays. Never put a preview (or its lazily created drum voices) in a slot.
      const value = menu.items[menu.index]
      if (menu.type === 'preset')
        patch = structuredClone(panelBank(this.kind, menu.factory)[menu.index] ?? patch)
      if (menu.type === 'engine' && value !== patch.engine)
        patch = { ...structuredClone(patch), ...engineValues(this.kind, value as Engine) }
      if (menu.type === 'fx') {
        if (this.page === 'mixer') mix = { ...mix, ...effectValues(value as Fx) }
        else patch = { ...structuredClone(patch), ...effectValues(value as Fx) }
      }
      if (menu.type === 'lfo') patch = { ...structuredClone(patch), ...lfoValues(value as Lfo) }
    }
    engine.setPatch(patch)
    engine.setMix(mix)
    this.changed()
  }
  private open(type: BrowserType, items: readonly string[], value: string, button: string) {
    this.browser = { type, items, index: Math.max(0, items.indexOf(value)), button }
  }
  cancelMenu() {
    if (!this.browser) return
    this.browser = undefined
    this.syncSound()
  }
  confirmMenu() {
    const menu = this.browser
    if (!menu) return
    const value = menu.items[menu.index]
    this.browser = undefined
    if (!this.held.has('shift')) this.shift = false
    switch (menu.type) {
      case 'engine':
        if (value === this.patch.engine) this.syncSound()
        else this.chooseEngine(value as Engine)
        break
      case 'fx':
        this.setEffect(value as Fx)
        break
      case 'lfo':
        this.setLfo(value as Lfo)
        break
      case 'sequence':
        this.pickSeq(value as SeqName)
        break
      case 'preset':
        this.replacePatch(panelBank(this.kind, menu.factory)[menu.index] ?? patchFor(this.kind, 0))
        this.savePatch()
        break
    }
    this.changed()
  }
  private panel(tab: number) {
    const p = this.patch
    if (this.page === 'erase') {
      this.erase.add(tab)
      if (this.erase.size === 4) {
        engine.send({ edit: 'clear' })
        this.page = 'tape'
        this.erase.clear()
      } else this.flash('Press all four • ' + this.erase.size + '/4')
      return
    }
    if (this.page === 'tape') {
      engine.setTape({ track: tab })
      return
    }
    if (this.page === 'album') {
      if (tab === 0 && !this.albumRecording) this.onMedia?.('album')
      if (tab === 1 && !this.albumRecording) this.onMedia?.('playAlbum')
      if (tab === 2) this.onMedia?.(this.albumRecording ? 'album' : 'stopAlbum')
      if (tab === 3 && !this.albumRecording) {
        this.onMedia?.('stopAlbum')
        this.albumChangedAt = performance.now()
        this.settings.album = 1 - this.settings.album
        this.albumPosition = 0
        this.changed()
      }
      return
    }
    if (this.page === 'com') {
      this.tab = tab
      if (tab === 0) this.mode(this.kind)
      if (tab === 1) {
        this.endSeq()
        this.flash('CTRL  -  Shift + COM to exit', 1700)
      }
      if (tab === 2) this.onMedia?.('files')
      if (tab === 3) this.flash('Virtual charging only', 1000)
      return
    }
    if (this.page !== 'mixer' && this.page !== this.kind) this.page = this.kind
    const same = this.tab === tab
    this.tab = tab
    const m = this.page === 'mixer'
    const fx = m ? this.settings.mix : p
    if (this.shift) {
      if (tab === 0 && !m)
        this.open('engine', this.kind === 'synth' ? engines : drumEngines, p.engine, 't1')
      if (tab === 2) this.open('fx', effects, fx.effect, 't3')
      if (tab === 3 && !m) this.open('lfo', lfos, p.lfo, 't4')
    } else if (same && tab === 2) fx.fxOn = !fx.fxOn
    else if (same && tab === 3 && !m) p.modOn = !p.modOn
    this.syncSound()
  }
  private memoSnapshot(): Memo {
    return structuredClone({ mix: this.settings.mix, volumes: this.tape.volumes, pans: this.tape.pans })
  }
  private applyMemo(memo: Memo) {
    this.settings.mix = structuredClone(memo.mix)
    engine.setTape({ volumes: [...memo.volumes], pans: [...memo.pans] })
    this.syncSound()
  }
  hasMemo(i: number) {
    return !!this.memories[i]
  }
  rememberMix(i: number) {
    this.memories[i] = this.memoSnapshot()
    this.flash('Mix stored · M' + (i + 1))
  }
  private enterMemo(i: number) {
    if (this.heldMemo === -1) this.beforeMemo = this.memoSnapshot()
    else if (this.heldMemo < 2 && this.memoChanged) this.rememberMix(this.heldMemo)
    this.memoChanged = false
    this.heldMemo = this.heldMemo === -1 ? i : 2
    const [a, b] = this.memories
    if (this.heldMemo === 2) {
      if (a && b) {
        this.applyMemo(blendMemos(a, b))
        this.flash('M1 + M2')
      } else this.flash('Store both mixes first')
    } else if (this.memories[i]) this.applyMemo(this.memories[i]!)
    else this.flash('Hold M' + (i + 1) + ' and turn a dial')
  }
  private leaveMemo(i: number) {
    if (this.heldMemo === i && this.memoChanged) this.rememberMix(i)
    this.memoChanged = false
    const other = i === 0 ? 1 : 0
    if (this.held.has('s' + (other + 7))) {
      this.heldMemo = other
      const next = this.memories[other] ?? this.beforeMemo
      if (next) this.applyMemo(next)
    } else {
      this.heldMemo = -1
      if (this.beforeMemo) this.applyMemo(this.beforeMemo)
      this.beforeMemo = undefined
    }
  }
  private number(index: number) {
    if (!this.isTape) {
      this.page = this.kind
      this.tab = 0
      this.chooseSound(index)
      if (this.shift) {
        const factory = useLibrary.getState()[this.kind].length > 0
        const library = panelBank(this.kind, factory)
        this.open(
          'preset',
          library.map((p) => p.name),
          library.find(
            (p) => p.name === (this.patch.factoryName ?? this.patch.name) && p.engine === this.patch.engine,
          )?.name ??
            library.find((p) => p.engine === this.patch.engine)?.name ??
            '',
          's' + (index + 1),
        )
        if (factory && this.browser) this.browser.factory = true
        this.syncSound()
      } else {
        clearTimeout(this.snapshotTimer)
        const kind = this.kind
        this.snapshotTimer = setTimeout(() => {
          if (
            this.held.has('s' + (index + 1)) &&
            !this.isTape &&
            this.kind === kind &&
            this.settings.slot[kind] === index
          ) {
            this.savePatch()
            this.action('s' + (index + 1), 5)
          }
        }, 5000)
      }
      return
    }
    const s = this.tape
    if (index >= 3 && index <= 5) this.tricksHeld.add('s' + (index + 1))
    switch (index) {
      case 0:
        engine.setTape({ inPoint: s.position })
        break
      case 1:
        engine.setTape({ outPoint: s.position })
        break
      case 2: {
        const region = segmentAt(s.regions[s.track], s.position)
        if (this.shift && region)
          engine.setTape({ inPoint: region.start, outPoint: region.end, loop: true })
        else engine.setTape({ loop: !s.loop })
        break
      }
      case 3:
        engine.setTape({ break: true })
        break
      case 4:
        this.oldReverse = s.reverse
        engine.setTape({ reverse: !s.reverse })
        break
      case 5:
        engine.setTape({ stutter: true, chopDuration: tapeBar(this.tempo, s.speed) / 16 })
        break
      default:
        this.enterMemo(index - 6)
    }
  }
  private arrow(d: number) {
    const s = this.tape
    if (this.held.has('stop')) {
      engine.setTape({
        position: d < 0 ? 0 : Math.max(0, ...s.regions.flatMap((r) => r.map((x) => x.end))),
      })
    } else if (this.page === 'tempo' && externalClock(this.settings.clock)) {
      const shift = (d * 60) / (24 * this.tempo)
      this.nextClick -= shift
      this.nextPulse -= shift
      if (this.running) this.nextAt -= shift
      engine.setTape({ position: clamp(nudge(s.position, d, this.tempo, s.speed), 0, s.duration) })
      this.flash(d > 0 ? '+1 clock' : '−1 clock', 480)
    } else if (
      this.page === 'seq' &&
      ['Endless', 'Pattern'].includes(this.seq.name) &&
      (this.seq.name !== 'Endless' || this.shift)
    ) {
      if (this.seq.name === 'Pattern' && this.running && this.shift && !this.detached) {
        this.detached = true
        if (this.seqIndex >= 0) this.seq.cursor = this.seqIndex
      }
      seqArrow(this.seq, d, this.shift, this.noteHeldForSeq.size > 0)
    } else if (this.isTape || this.page === 'album') {
      if (this.shift && s.loop && s.playing) {
        engine.send({ loopMove: d > 0 ? 1 : -1 })
      } else if (this.shift)
        engine.setTape({ position: adjacentBar(s.position, d, tapeBar(this.tempo, s.speed), s.duration) })
      else engine.setTape({ position: clamp(s.position + d, 0, s.duration) })
    } else if (this.shift) engine.bend(200 * d)
    else if (this.lessonSound?.studyOctave !== undefined) {
      this.flash('Octave set for lesson', 850)
    } else {
      this.settings.octave[this.kind] = clamp(this.octave + d, -4, 4)
      this.flash('Octave ' + (this.octave > 0 ? '+' : '') + this.octave, 900)
    }
  }
  armOneLoop() {
    const t = this.tape
    if (t.playing || !t.loop) return
    this.oneLoopArmed = this.tapeArmed = !this.oneLoopArmed
    if (this.oneLoopArmed) {
      if (t.position !== t.inPoint) engine.setTape({ position: t.inPoint })
      this.flash('Play a key or press Play')
    }
    this.emit()
  }
  private waitingForRadio() {
    if (this.inputPending) {
      this.flash('Waiting for audio input')
      return true
    }
    if (!this.inputEnabled || this.settings.input[0] !== 3) return false
    const { band, state } = useRadio.getState()
    if (!band || state?.phase === 'live') return false
    this.flash(state?.phase === 'failed' ? 'No signal · seek or retry' : 'Wait for a live signal')
    return true
  }
  playTape(record = false) {
    if (record && this.waitingForRadio()) return
    if (this.oneLoopArmed && !this.tape.loop) {
      this.oneLoopArmed = this.tapeArmed = false
      this.flash('Set a loop first')
      return
    }
    const t = this.tape,
      singlePass = this.oneLoopArmed && t.loop && record,
      rev = this.shift && !record
    if (record) engine.recordTape(singlePass)
    else
      engine.setTape({
        playing: true,
        manual: false,
        recording: false,
        singlePass: false,
        reverse: rev,
        position:
          rev && t.position <= 0
            ? t.loop
              ? t.outPoint
              : Math.max(0, ...t.regions.flat().map((v) => v.end))
            : t.loop && (t.position < t.inPoint || t.position >= t.outPoint)
              ? t.inPoint
              : t.position,
      })
    this.oneLoopArmed = this.tapeArmed = false
    this.nextPulse = this.nextClick = this.nextClock = engine.time
    this.clicks = 0
    clearInterval(this.metTimer)
    if (beatMatch(this.settings.clock)) midi.clock(250)
    const schedule = () => {
      if (!this.tape.playing) {
        clearInterval(this.metTimer)
        return
      }
      const now = engine.time
      if (now - this.nextClick > 0.18) this.nextClick = now
      if (now - this.nextPulse > 0.18) this.nextPulse = now
      if (now - this.nextClock > 0.18) this.nextClock = now
      const subdivision = pulseCount(this.settings.clock)
      if (subdivision && this.pocket)
        while (this.nextPulse < now + 0.09) {
          this.pocket.tick(Math.max(now, this.nextPulse))
          this.nextPulse += 60 / this.tempo / subdivision
        }
      while (this.nextClick < engine.time + 0.09) {
        if (this.settings.metronome > 0)
          engine.click(this.nextClick, this.clicks % 4 === 0, this.settings.metronome)
        this.nextClick += 60 / this.tempo
        this.clicks++
      }
      while (this.nextClock < engine.time + 0.09) {
        if (beatMatch(this.settings.clock)) midi.clock(248, this.nextClock - engine.time)
        this.nextClock += 60 / this.tempo / 24
      }
    }
    this.metTimer = setInterval(schedule, 24)
    schedule()
  }
  private finishTapePlayback() {
    this.recordingLoop = false
    this.tricksHeld.clear()
    clearInterval(this.metTimer)
    this.pocket?.cancel()
    if (beatMatch(this.settings.clock)) midi.clock(252)
    this.oneLoopArmed = this.tapeArmed = false
    if (this.seq.on) this.endSeq()
  }
  stopTape() {
    this.finishTapePlayback()
    engine.setTape({
      playing: false,
      singlePass: false,
      manual: false,
      recording: false,
      reverse: false,
      stutter: false,
      break: false,
    })
    this.emit()
  }
  press(id: string) {
    // The enlarged display is a viewer. It should preserve an open chooser,
    // a held modifier and any live patch, even before the audio context starts.
    if (id === 'line') {
      if (this.page === 'input' && !this.ctrl) this.toggleJack()
      return
    }
    if (id === 'display') {
      this.action('display')
      this.onMedia?.('display')
      return
    }
    engine.start()
    if (this.held.has(id)) return
    this.held.add(id)
    this.action(id)
    if (this.ctrl && !['display', 'volume'].includes(id)) {
      if (id === 'album' && this.shift) {
        this.leaveController()
        return
      }
      if (id.startsWith('k')) return
      if (this.controller.octaveKeys && (id === 'left' || id === 'right')) {
        this.settings.octave[this.kind] = clamp(this.octave + (id === 'left' ? -1 : 1), -4, 4)
        this.flash('Octave ' + this.octave, 600)
        return
      }
      this.switchCC(id, true)
      if (id !== 'shift') {
        if (this.shift) this.shiftUsed = true
        this.emit()
        return
      }
    }
    if (id === 'shift') {
      this.shiftUsed = this.shift
      this.shift = true
      this.emit()
      return
    }
    if (this.shift) this.shiftUsed = true
    // Capturing an encoder starts a drag. The actual turn arrives later, so
    // don't treat pointer-down as a button that exits the current chooser.
    if (id.startsWith('k') || id === 'volume') return
    if (this.browser) {
      if (id === this.browser.button || id === 'play') {
        this.confirmMenu()
        return
      }
      if (id === 'left' || id === 'right') {
        this.turn(0, id === 'left' ? -1 : 1)
        return
      }
      this.cancelMenu()
    }
    if (this.helpHeld && id !== 'help') {
      this.tip = this.describe(id)
      this.emit()
      return
    }
    if (/^t[1-4]$/.test(id)) this.panel(Number(id[1]) - 1)
    else if (/^s[1-8]$/.test(id)) this.number(Number(id[1]) - 1)
    else
      switch (id) {
        case 'synth':
        case 'drum':
          this.mode(id)
          if (this.shift) {
            this.replacePatch(this.settings.saved[id][this.settings.slot[id]])
            this.flash('Sound restored')
          }
          break
        case 'tape':
          this.page = this.shift ? 'erase' : 'tape'
          this.erase.clear()
          break
        case 'mixer':
          this.page = this.shift ? 'signal' : 'mixer'
          this.tab = 0
          break
        case 'tempo': {
          const now = performance.now(),
            gap = now - this.lastTap
          if (this.page === 'tempo' && !externalClock(this.settings.clock) && gap > 230 && gap < 1700)
            this.settings.tempo = Math.round(60000 / gap)
          this.lastTap = now
          this.page = 'tempo'
          break
        }
        case 'help':
          if (this.shift) {
            this.page = 'tools'
          } else {
            this.helpHeld = true
            this.priorPage = this.page
            this.page = 'help'
            this.tip =
              this.priorPage === 'seq'
                ? this.seq.name
                : this.priorPage === this.kind
                  ? this.patch.name
                  : this.priorPage === 'tools'
                    ? 'Clock'
                    : this.priorPage
          }
          break
        case 'album':
          this.tab = 0
          this.page = this.shift ? 'com' : 'album'
          break
        case 'mic':
          if (this.shift) this.openInputPage()
          else if (this.isTape || (this.page === 'input' && this.inputFromTape)) {
            if (this.page === 'input' && this.inputFromTape) this.page = this.inputFromTape
            this.onMedia?.('audioInput')
          } else if (this.page === 'input') {
            this.page = this.kind
            this.tab = 0
          } else this.openInputPage()
          break
        case 'seq':
          if (this.shift) this.open('sequence', seqNames, this.seq.name, 'seq')
          else if (this.page === 'seq' && this.seq.on) {
            this.endSeq()
            this.seq.on = false
            this.page = this.kind
          } else {
            this.page = 'seq'
            this.seq.on = true
          }
          break
        case 'rec':
          if (
            !this.tape.recording &&
            (this.tape.playing || (this.shift && this.isTape)) &&
            this.waitingForRadio()
          )
            break
          this.oneLoopArmed = false
          this.recordHeld = true
          if (this.shift && this.isTape) {
            if (this.tape.playing) this.stopTape()
            this.tapeArmed = false
            this.page = 'tape'
            engine.setTape({ playing: true, manual: true, recording: true, reverse: false })
            this.flash('Turn blue to record')
          } else if (this.tape.manual) this.stopTape()
          else if (this.tape.playing) engine.setTape({ recording: !this.tape.recording })
          else this.tapeArmed = !this.tapeArmed
          break
        case 'play':
          if (this.page === 'erase') this.page = 'tape'
          else if (this.tape.playing && this.tape.queued && !this.shift && !this.recordHeld)
            engine.send({ loopMove: 'jump' })
          else this.playTape(this.recordHeld || this.tapeArmed)
          break
        case 'stop':
          if (this.page === 'album') this.onMedia?.(this.albumRecording ? 'album' : 'stopAlbum')
          if (this.isTape && !this.tape.playing && !this.tapeArmed)
            engine.setTape({ position: this.tape.inPoint })
          this.stopTape()
          if (this.page === 'erase') this.page = 'tape'
          break
        case 'left':
        case 'right':
          this.arrow(id === 'left' ? -1 : 1)
          break
        case 'lift':
        case 'drop':
        case 'split': {
          if (this.isTape)
            engine.send({
              edit: id === 'lift' && this.shift ? 'liftAll' : id === 'split' && this.shift ? 'join' : id,
            })
          else if (id === 'lift') {
            engine.send({
              sound: { kind: this.kind, patch: structuredClone(this.patch), slice: { ...this.slice } },
            })
            this.flash(this.kind === 'drum' ? 'Slice lifted' : 'Sound lifted')
          } else if (id === 'drop') void this.dropToInstrument()
          else this.flash('Select Tape to edit a take')
          break
        }
      }
    this.changed()
  }
  release(id: string, latch = false) {
    if (!this.held.delete(id)) return
    if (this.heldCC.has(id)) this.switchCC(id, false)
    if (id === 'shift') {
      this.shift = latch && !this.shiftUsed
      this.shiftUsed = false
    }
    if (id === 'rec') this.recordHeld = false
    if (/^s[1-8]$/.test(id)) clearTimeout(this.snapshotTimer)
    if (id === 'help' && this.helpHeld) {
      this.page = this.priorPage
      this.helpHeld = false
      this.flash(this.tip, 1600)
      this.tip = ''
    }
    if (id === 'left' || id === 'right') engine.bend(0)
    if (this.tricksHeld.delete(id)) {
      if (id === 's4') engine.setTape({ break: false })
      if (id === 's5') engine.setTape({ reverse: this.oldReverse })
      if (id === 's6') engine.setTape({ stutter: false })
    }
    if ((id === 's7' || id === 's8') && this.heldMemo !== -1) this.leaveMemo(id === 's7' ? 0 : 1)
    if (this.shift && !this.held.has('shift') && this.shiftUsed && id !== 'shift') this.shift = false
    this.changed()
  }
  tap(id: string, shift = false) {
    if (shift) this.press('shift')
    this.press(id)
    this.release(id)
    if (shift) this.release('shift')
  }
  describe(id: string) {
    if (this.ctrl && id === 'album') return 'Shift + COM to leave CTRL'
    if (this.ctrl && (id === 'left' || id === 'right') && this.controller.octaveKeys)
      return 'Octave ' + (id === 'left' ? 'down' : 'up')
    if (this.ctrl && panelCC[id] !== undefined) return (controls[id] ?? id) + ' · CC ' + panelCC[id]
    const page = this.helpSource
    if ((page === 'tape' || page === 'mixer') && /^s[1-8]/.test(id)) return tricks[Number(id[1]) - 1]
    if (/^t[1-4]/.test(id)) {
      const i = Number(id[1]) - 1
      if (page === 'album') return ['Record album', 'Play album', 'Stop album', 'Switch album side'][i]
      if (page === 'com') return ['OP-1 standalone', 'Controller', 'Disk', 'Options'][i]
      if (page === 'erase') return 'Erase confirmation ' + (i + 1)
      return page === 'mixer'
        ? ['Levels / pan', 'EQ', 'Master effect', 'Master out'][i]
        : page === 'tape'
          ? 'Track ' + (i + 1)
          : ['Engine', 'Envelope', 'Effect', 'LFO'][i]
    }
    if (/^k[0-3]/.test(id)) return this.dials.labels[Number(id[1])] || 'Unused'
    return controls[id] ?? id
  }
  private speedBase?: { bpm: number; speed: number }
  setTapeSpeed(speed: number) {
    if (!Number.isFinite(speed)) return
    const current = { bpm: this.tempo, speed: this.tape.speed }
    // A blue turn, tap tempo, external clock or source change establishes a new reference.
    if (
      !this.speedBase ||
      !beatMatch(this.settings.clock) ||
      speedChange(this.speedBase, current.speed, this.settings.clock).bpm !== current.bpm
    )
      this.speedBase = current
    const next = speedChange(this.speedBase, speed, this.settings.clock)
    this.settings.tempo = next.bpm
    engine.setTape(
      this.tape.stutter
        ? { speed: next.speed, chopDuration: tapeBar(next.bpm, next.speed) / 16 }
        : { speed: next.speed },
    )
    this.changed()
  }
  setBpm(n: number) {
    if (Number.isFinite(n)) {
      this.speedBase = undefined
      this.settings.tempo = clamp(Math.round(n * 10) / 10, 35, 260)
      this.changed()
    }
  }
  turn(i: number, delta: number) {
    const d = Math.round(delta)
    if (!d || i < 0 || i > 4) return
    if (i < 4 && this.helpHeld) {
      this.tip = this.describe('k' + i)
      this.emit()
      return
    }
    if (i < 4) this.activeDial = i
    this.angles[i] += d * 0.118
    this.action(i === 4 ? 'volume' : 'k' + i, d)
    if (this.shift) this.shiftUsed = true
    if (this.heldMemo !== -1) this.memoChanged = true
    const p = this.patch,
      s = this.settings,
      m = s.mix,
      t = this.tape,
      shift = this.shift
    const increase = (v: Quad) => {
      v[i] = clamp99(v[i] + (shift ? 0.25 : 1) * d)
    }
    if (i === 4) {
      m.volume = clamp(m.volume + d * 2, 0, 100)
      this.flash('Volume ' + m.volume, 750)
    } else if (this.browser) {
      const prior = this.browser.index
      if (this.browser.type === 'preset')
        this.browser.index = movePreset(
          this.kind,
          this.browser.index,
          i,
          d,
          panelBank(this.kind, this.browser.factory),
        )
      else if (i === 0) this.browser.index = clamp(this.browser.index + d, 0, this.browser.items.length - 1)
      if (prior === this.browser.index) {
        this.emit()
        return
      }
    } else if (this.page === 'tempo') {
      if (i === 0 && !externalClock(s.clock)) this.setBpm(s.tempo + d * (shift ? 0.1 : 1))
      if (i === 1) this.setClock(turnClock(s.clock, d, shift))
      if (i === 2) {
        const speed = clamp(t.speed + d * 0.01, 0.25, 3)
        this.setTapeSpeed(speed)
      }
      if (i === 3) s.metronome = clamp99(s.metronome + d * 3)
    } else if (this.page === 'tape') {
      if (i === 0 && t.manual) engine.send({ crank: d * 0.05 })
      else if (i === 0 && shift) engine.send({ edit: 'slide', delta: d * 0.05 })
      else if (i === 0) engine.setTape({ position: clamp(t.position + d * 0.05, 0, t.duration) })
      if (i === 1)
        engine.setTape(
          shift
            ? { inPoint: clamp(t.inPoint + d * 0.1, 0, t.outPoint - 0.01) }
            : { outPoint: clamp(t.outPoint + d * 0.1, t.inPoint + 0.01, t.duration) },
        )
      if (i === 2) {
        const speed = clamp(t.speed * (shift ? 2 ** (d / 12) : 1) + (!shift ? d * 0.01 : 0), 0.25, 3)
        this.setTapeSpeed(speed)
      }
      if (i === 3) engine.setTape({ level: clamp99(t.level + d * (shift ? 0.2 : 1)) })
    } else if (this.page === 'mixer') {
      if (this.tab === 0) {
        const values = shift ? [...t.pans] : [...t.volumes]
        values[i] = shift ? clamp(values[i] + d * 0.04, -1, 1) : clamp99(values[i] + d)
        engine.setTape(shift ? { pans: values } : { volumes: values })
      }
      if (this.tab === 1) increase(m.eq)
      if (this.tab === 2) increase(m.fx)
      if (this.tab === 3) {
        if (shift && i < 2) {
          m.master[0] = clamp99(m.master[0] + d)
          m.master[1] = clamp99(m.master[1] + d)
        } else increase(m.master)
      }
    } else if (this.page === 'seq') {
      const seq = this.seq
      editSeq(seq, i, d, shift)
      if (seq.name === 'Tombola' && seq.manual && i === 0 && !shift) this.angle += d * 0.1
      if (seq.name === 'Endless' && seq.manual && i === 0 && !shift) {
        if (seq.steps[0].length) {
          // A fast drag can batch several encoder detents. Space their
          // attacks a little so they play in order, even without Hold.
          const t = engine.start().currentTime
          const last = this.displayTicks.at(-1)
          const at = Math.max(t, Math.min(t + 0.08, (last?.at ?? -1) + 0.017))
          for (const [i, step] of crankTicks(last?.number, d).entries()) {
            this.triggerSeq(at + i * 0.017, step)
            this.tickNo = step + 1
          }
        }
      } else if (seq.hold && !this.running) this.beginSeq()
      else if (!seq.hold && this.running && !this.keys.size && seq.name !== 'Tombola') this.endSeq()
    } else if (this.page === 'input') {
      if (i === 0) s.input[0] = turnInput(s.input[0], d, this.lineIn)
      else if (i === 1) s.input[1] = clamp99(Math.round(s.input[1] + d))
      else increase(s.input)
      if (i === 3)
        engine.setInputGain((s.input[3] / 75) * (s.input[0] === 3 && this.inputEnabled ? 0.41 : 1))
    } else if (this.page === 'tools') {
      this.clockOffset = turnToolClock(this.time, i, d).getTime() - Date.now()
    } else if (this.page === 'com') {
      const control = this.controller
      if (this.tab === 0 && shift && i === 0) midi.configure({ channel: clamp(control.channel + d, 1, 16) })
      if (this.tab === 1) {
        if (shift) {
          setController(control, i, d)
          if (i === 1) midi.configure({ channel: control.channel })
        } else for (const value of knobMessages(control, i, d)) midi.sendControl(i + 1, value)
      }
      if (this.tab === 3 && i === 0) control.charging = d > 0
      this.emit()
      return
    } else if (this.page === 'album') {
      if (i === 0 && !this.albumRecording) {
        this.onMedia?.('stopAlbum')
        this.albumPosition = 0
        if (s.album !== clamp(s.album + d, 0, 1)) this.albumChangedAt = performance.now()
        s.album = clamp(s.album + d, 0, 1)
      }
    } else if (this.page === this.kind) {
      if (this.tab === 0 && p.engine === 'Drum') {
        const sl = this.slice
        if (i === 0) {
          if (shift) sl.reverse = d > 0
          else sl.pitch = clamp(sl.pitch + d, -24, 24)
        }
        if (i === 1) sl.start = clamp(sl.start + d * (shift ? 0.0001 : 0.002), 0, sl.end - 0.0001)
        if (i === 2) sl.end = clamp(sl.end + d * (shift ? 0.0001 : 0.002), sl.start + 0.0001, 1)
        if (i === 3) {
          if (shift) sl.gain = clamp(sl.gain + d * 0.02, 0, 1.5)
          else sl.mode = clamp(sl.mode + d, 0, 2)
        }
      } else if (this.tab === 0) {
        const v =
          p.engine === 'D-Box'
            ? shift
              ? this.dbox.second
              : this.dbox.main
            : shift && ['D-Synth', 'Sampler'].includes(p.engine)
              ? p.alt
              : p.params
        if (p.engine === 'FM' && i === 1) v[i] = fmPosition(ratioIndex(v[i]) + d)
        else if (p.engine === 'FM' && i === 2) v[i] = clamp(Math.floor((v[i] * 9) / 100) + d, 0, 8) * 12
        else if (shift && p.engine === 'Sampler' && i === 0) v[0] = d > 0 ? 99 : 0
        else if (shift && p.engine === 'Sampler' && (i === 1 || i === 2))
          p.params[i] = clamp99(p.params[i] + d * 0.01)
        else increase(v)
        if (p.engine === 'Sampler') {
          p.params[0] = Math.min(p.params[0], p.params[3] - 0.1)
          p.params[3] = Math.max(0.1, p.params[3])
          p.params[0] = Math.max(0, p.params[0])
          p.params[1] = clamp(p.params[1], p.params[0], p.params[3])
          p.params[2] = clamp(p.params[2], p.params[1], p.params[3])
        }
      } else if (this.tab === 1 && shift && this.kind === 'synth') {
        if (i === 0) p.play = playModes[clamp(playModes.indexOf(p.play) + d, 0, 3)]
        if (i === 1) p.glide = clamp99(p.glide + d)
      } else if (this.tab === 3 && shift && i === 3 && p.lfo === 'Bender') p.flipBend = d > 0
      else if (this.tab === 3 && shift && i === 3 && (p.lfo === 'Tremolo' || p.lfo === 'Value'))
        p.shape = clamp(p.shape + d, 0, 4)
      else if (this.tab === 3) turnTarget(p, i, d)
      else increase(this.tab === 1 ? p.adsr : p.fx)
    }
    this.syncSound()
  }
  get dials() {
    return screenDials(this)
  }
  key(
    note: number,
    id: string,
    down: boolean,
    velocity = 0.84,
    at = performance.now(),
    origin: 'keys' | 'midi' = 'keys',
  ) {
    const seq = this.seq,
      isMidi = origin === 'midi'
    const actual = down ? clamp(note + (isMidi ? 0 : this.octave * 12), 0, 127) : this.keys.get(id)
    if (actual === undefined) return
    if (!down) {
      this.fingerInputs.delete(id)
      midi.releaseLiveKey(id)
      if (this.auditionKeys.delete(id)) {
        this.keys.delete(id)
        engine.release(id)
        this.emit()
        return
      }
      if (this.virtualKeys.delete(id)) {
        this.keys.delete(id)
        this.emit()
        return
      }
    }
    if (!down && this.sampleReleases.has(id)) {
      const finish = this.sampleReleases.get(id)
      this.sampleReleases.delete(id)
      this.keys.delete(id)
      finish?.()
      this.emit()
      return
    }
    const event: PerformanceEvent = { note: actual, velocity, id, at, down, origin, kind: this.kind }
    if (down) {
      engine.start()
      if (this.keys.has(id)) return
      this.current = actual
      this.keys.set(id, actual)
      this.action('n' + keyIndex(actual - (isMidi ? 0 : this.octave * 12)))
      if (this.ctrl && !isMidi) {
        this.virtualKeys.add(id)
        midi.liveKey(id, actual, velocity, this.kind, true)
        this.emit()
        return
      }
      if (this.sampleTrigger) {
        this.sampleTrigger(id)
        this.emit()
        return
      }
      if (this.browser) {
        // A preview key must not arm Tape, enter a step, or disturb the
        // trigger keys of a running sequence, even if the menu closes first.
        this.auditionKeys.add(id)
        if (!isMidi || midi.monitor) engine.pressKey(id, actual, velocity)
        this.emit()
        return
      }
      if (this.helpHeld) this.tip = noteName(actual, true)
      if (this.tapeArmed && !this.tape.playing) this.playTape(true)
      if (this.shift && seq.on && this.page === 'seq') {
        this.shiftUsed = true
        const live =
          this.running && !this.detached && seq.name === 'Pattern' && this.seqIndex >= 0
            ? this.seqIndex
            : undefined
        putStep(seq, actual, this.noteHeldForSeq.size > 0, live)
        this.noteHeldForSeq.add(id)
        if (!isMidi || midi.monitor) engine.play(id, actual, velocity)
        this.changed()
        return
      }
      if (seq.on) {
        this.fromInput = isMidi || [...this.keys.keys()].some((k) => k.startsWith('midi:'))
        if (seq.name === 'Tombola') {
          if (seq.balls.length < 28)
            seq.balls.push({
              note: actual,
              x: Math.random() * 0.35 - 0.175,
              y: -0.42,
              vx: Math.random() * 2 - 1,
              vy: 0.1,
              flash: 0,
            })
        } else if (seq.name === 'Sketch' && this.page === 'seq') {
          seq.xy[1] = LOW + keyIndex(actual)
          seq.penLifted = true
        } else if (seq.name === 'Finger') {
          const f = whites.indexOf(keyIndex(note))
          if (f < 0) {
            this.keys.delete(id)
            this.flash('Trigger a white key')
            return
          }
          this.fingerInputs.set(id, note)
          selectFinger(seq, f)
        }
        if (this.keys.size === 1 && this.running && seq.hold && seq.name !== 'Tombola') this.endSeq(false)
        this.lastNotes = this.sequenceTriggers()
        if (seq.name === 'Finger')
          this.fingerPlayers = seatFingerPlayers(
            this.fingerPlayers,
            fingerLayers(seq, this.lastNotes).chosen,
          )
        this.beginSeq()
      } else {
        if (!isMidi) midi.liveKey(id, actual, velocity, this.kind, false, this.lessonSound?.studyOctave)
        if (!isMidi || midi.monitor) engine.pressKey(id, actual, velocity)
        this.events.forEach((fn) => fn(event))
      }
    } else {
      this.keys.delete(id)
      engine.release(id)
      if (engine.heldPitch !== undefined) this.current = engine.heldPitch
      if (this.noteHeldForSeq.delete(id)) {
        this.emit()
        return
      }
      const triggers = this.sequenceTriggers()
      if (!triggers.length && !seq.hold && seq.name !== 'Tombola') this.endSeq(false)
      if (triggers.length) {
        this.lastNotes = triggers
        if (seq.name === 'Finger') {
          selectFinger(seq, whites.indexOf(keyIndex(triggers.at(-1)!)))
          this.fingerPlayers = seatFingerPlayers(this.fingerPlayers, fingerLayers(seq, triggers).chosen)
        }
      }
      this.events.forEach((fn) => fn(event))
    }
    this.emit()
  }
  private sendSeq(n: number, when: number, length: number, v = 0.77, path?: number[]) {
    const id = 'seq:' + when + '-' + n
    const voice = engine.play(id, n, v, when, length)
    if (midi.live && !this.fromInput) midi.sendNote(n, v, when - engine.time, length, this.kind)
    if (path?.length) voice.glide(path, length / path.length)
    const at = performance.now() + Math.max(0, when - engine.time) * 1000
    this.pulses.set(n, at + Math.max(110, length * 850))
    this.events.forEach((fn) =>
      fn({ note: n, velocity: v, id, at, down: true, origin: 'seq', kind: this.kind, duration: length }),
    )
  }
  private triggerSeq(when: number, number = this.tickNo++) {
    const s = this.seq,
      tick = seqTick(s, number, sequenceKeys(s.name, this.page, this.lastNotes))
    const beat = 60 / this.tempo
    this.displayTicks.push({
      step: tick.index,
      number,
      at: when,
      seconds: beat * tick.beats,
    })
    if (this.displayTicks.length > 24) this.displayTicks.shift()
    tick.notes.forEach((n, i) =>
      this.sendSeq(
        n,
        when + (tick.offsets?.[i] ?? 0) * beat,
        beat * (tick.gates[i] ?? tick.gate),
        0.77,
        tick.pitchPaths?.[i],
      ),
    )
    this.emit()
    return beat * tick.beats
  }
  beginSeq() {
    if (this.sequenceTimer !== undefined) return
    this.tickNo = 0
    this.lastTick = engine.start().currentTime
    this.nextAt = engine.time
    const advance = () => {
      const t = engine.time,
        seq = this.seq
      if (seq.name === 'Tombola') {
        const dt = Math.min(0.1, t - this.lastTick)
        const steps = Math.ceil(dt * 100)
        for (let i = 0; i < steps; i++)
          this.angle = moveBalls(seq, this.angle, dt / steps, (note, vel) =>
            this.sendSeq(note, t, 0.18, vel),
          )
        this.lastTick = t
        if (!seq.balls.length) this.endSeq()
      } else if (!seq.manual) {
        if (t - this.nextAt > 0.15) this.nextAt = t
        while (this.nextAt < t + 0.052) this.nextAt += this.triggerSeq(this.nextAt)
      }
    }
    this.sequenceTimer = setInterval(advance, 16)
    advance()
  }
  setHold(value: boolean) {
    this.seq.on = true
    this.seq.hold = value
    if (value) this.beginSeq()
    else this.endSeq()
    this.changed()
  }
  endSeq(release = true) {
    clearInterval(this.sequenceTimer)
    this.sequenceTimer = undefined
    this.nextAt = -1
    this.tickNo = 0
    this.displayTicks = []
    this.fingerPlayers = []
    this.detached = false
    if (release) {
      this.seq.hold = false
      this.seq.balls = []
      this.lastNotes = []
      this.fromInput = false
    }
    this.pulses.clear()
    engine.silence('seq:')
    this.emit()
  }
  releaseAll() {
    for (const [id, n] of this.keys) this.key(n, id, false)
    for (const id of this.held) this.release(id)
    this.shift = false
    this.noteHeldForSeq.clear()
    this.fingerInputs.clear()
    this.emit()
  }
  panic() {
    this.cancelMenu()
    this.releaseAll()
    this.endSeq()
    if (this.tape.playing || this.tapeArmed) this.stopTape()
    engine.silence()
    midi.panic()
    this.emit()
  }
}

export type DisplayState = Pick<
  Machine,
  | 'albumRecording'
  | 'angle'
  | 'browser'
  | 'current'
  | 'dbox'
  | 'keys'
  | 'kind'
  | 'message'
  | 'page'
  | 'patch'
  | 'running'
  | 'seq'
  | 'seqIndex'
  | 'shift'
  | 'slice'
  | 'tab'
  | 'tape'
  | 'tapeArmed'
  | 'tempo'
  | 'time'
  | 'tip'
> & {
  helpSource?: Page
  controller?: Controller
  lineIn?: boolean
  activeDial?: number
  albumPlaying?: boolean
  albumFlip?: number
  albumPosition?: number
  confirmed?: number[]
  detached?: boolean
  fingerTriggers?: number[]
  fingerPlayers?: number[]
  octave?: number
  fingerTick?: number
  sampleRead?: { path: import('../audio/readHead').SamplePath; elapsed: number; gate: number }
  sampleAudio?: AudioBuffer
  settings: Pick<Settings, 'album' | 'input' | 'metronome' | 'mix' | 'clock' | 'tempo'>
}
export function screenDials(view: DisplayState): { labels: string[]; values: (string | number)[] } {
  const page = view.page === 'help' ? view.helpSource : view.page
  const s = view.settings,
    p = view.patch,
    m = s.mix,
    t = view.tape,
    b = view.browser
  const out = (labels: readonly string[], values: readonly (string | number)[]) => ({
    labels: [...labels],
    values: values.map((v) => (typeof v === 'number' ? +v.toFixed(2) : v)),
  })
  if (b?.type === 'preset')
    return out(
      ['Engine', 'Sound', '', 'Confirm'],
      [panelBank(view.kind, b.factory)[b.index]?.engine ?? '', b.items[b.index], '', controls[b.button]],
    )
  if (b) return out(['Choose', '', '', 'Confirm'], [b.items[b.index], '', '', controls[b.button]])
  if (page === 'seq')
    return out(seqLabels[view.seq.name][view.shift ? 1 : 0], seqValues(view.seq, view.shift))
  if (page === 'tempo')
    return out(
      ['Tempo', 'Clock', 'Speed', 'Click'],
      [s.tempo, modes[s.clock], t.speed, s.metronome || 'Off'],
    )
  if (page === 'tape')
    return out(
      [view.shift ? 'Slide' : 'Scrub', view.shift ? 'Loop in' : 'Loop out', 'Speed', 'Record level'],
      [timeText(t.position), timeText(view.shift ? t.inPoint : t.outPoint), t.speed, t.level],
    )
  if (page === 'mixer') {
    if (view.tab === 0)
      return out(
        [1, 2, 3, 4].map((n) => (view.shift ? 'Pan ' : 'Level ') + n),
        view.shift ? t.pans : t.volumes,
      )
    if (view.tab === 1) return out(['Low', 'Mid', 'High', 'Amount'], m.eq)
    if (view.tab === 2) return out(knobNames[m.effect], m.fx)
    return out(
      ['Left', 'Right', 'Drive', 'Release'],
      [...m.master.slice(0, 3), releaseMs(m.master[3]) + ' ms'],
    )
  }
  if (page === 'tools')
    return out(
      ['Month / year', 'Day', 'Hour', 'Minute'],
      [view.time.getMonth() + 1, view.time.getDate(), view.time.getHours(), view.time.getMinutes()],
    )
  if (page === 'input')
    return out(
      ['Source', 'Station', 'Threshold', 'Gain'],
      [inputs[s.input[0]], s.input[0] === 3 ? radioFrequency(s.input[1]) : '—', s.input[2], s.input[3]],
    )
  if (page === 'album') return out(['Side', '', '', ''], [s.album ? 'B' : 'A', '', '', ''])
  if (page === 'com') {
    const c = view.controller ?? newController()
    if (view.tab === 1)
      return view.shift
        ? out(
            ['Knobs', 'Channel', 'Arrows', ''],
            [c.relative ? 'REL' : 'ABS', c.channel, c.octaveKeys ? 'Octave' : 'CC', ''],
          )
        : out(['CC 1', 'CC 2', 'CC 3', 'CC 4'], c.values)
    if (view.tab === 3) return out(['USB charge', '', '', ''], [c.charging ? 'On' : 'Off', '', '', ''])
    if (!view.tab && view.shift) return out(['Channel', '', '', ''], [c.channel, '', '', ''])
    return out(['T1', 'T2', 'T3', 'T4'], ['OP-1', 'CTRL', 'Disk', 'OPT'])
  }
  if (view.tab === 1) {
    if (view.kind === 'drum') return out(['Attack', 'Mid', 'Release', 'Region'], p.adsr)
    return view.shift
      ? out(['Play mode', 'Glide', '', ''], [p.play, p.glide, '', ''])
      : out(['Attack', 'Decay', 'Sustain', 'Release'], p.adsr)
  }
  if (view.tab === 2) return out(knobNames[p.effect], p.fx)
  if (view.tab === 3) {
    const labels = [...knobNames[p.lfo]]
    const values: (string | number)[] = [...p.mod]
    if (p.lfo === 'MIDI') {
      const rows = midiRows(p)
      return out(
        [0, 1, 2, 3].map((i) => (rows[i] ? 'CC ' + rows[i][0] : '')),
        [0, 1, 2, 3].map((i) => {
          const row = rows[i]
          if (!row) return '—'
          return parameter(p, row).name
        }),
      )
    }
    if (p.lfo === 'Element') values[0] = elementSources[Math.round(p.mod[0] / 33)]
    if (p.lfo !== 'Tremolo') {
      const i = p.lfo === 'Bender' ? 0 : 2
      values[i] = destinations[routeGroup(p)]
      if (p.lfo === 'Value' || p.lfo === 'Element' || p.lfo === 'Bender') values[i + 1] = parameter(p).name
      if (p.lfo === 'Crank') values[3] = ''
    } else {
      values[1] = p.mod[1] - 50
      values[2] = p.mod[2] - 50
    }
    if (view.shift && ['Tremolo', 'Value'].includes(p.lfo)) {
      labels[3] = 'Shape'
      values[3] = shapeNames[p.shape]
    }
    if (view.shift && p.lfo === 'Bender') {
      labels[3] = 'Direction'
      values[3] = p.flipBend ? 'Reverse' : 'Normal'
    }
    return out(labels, values)
  }
  if (p.engine === 'Drum') {
    const sl = view.slice
    return out(view.shift ? ['Reverse', 'Fine in', 'Fine out', 'Level'] : knobNames.Drum, [
      view.shift ? (sl.reverse ? 'On' : 'Off') : sl.pitch,
      sl.start * 100,
      sl.end * 100,
      view.shift ? sl.gain : ['One shot', 'Gate', 'Loop'][sl.mode],
    ])
  }
  if (p.engine === 'D-Box')
    return view.shift
      ? out(['Pitch 2', 'Wave 2', 'Env 2', 'Cutoff'], view.dbox.second)
      : out(knobNames['D-Box'], view.dbox.main)
  if (view.shift && ['D-Synth', 'Sampler'].includes(p.engine))
    return out(
      p.engine === 'Sampler'
        ? ['Reverse', 'Fine in', 'Fine out', 'Gain']
        : ['Pitch 2', 'Wave 2', 'Env 2', 'Cutoff'],
      p.engine === 'Sampler' ? [p.alt[0] > 49 ? 'On' : 'Off', p.params[1], p.params[2], p.alt[3]] : p.alt,
    )
  if (p.engine === 'FM') {
    const f = fmShape(p.params)
    return out(knobNames[p.engine], [
      p.params[0],
      f.labels.slice(1).join(' · '),
      String.fromCharCode(65 + f.layout),
      p.params[3],
    ])
  }
  return out(knobNames[p.engine], p.params)
}
export const machine = new Machine()
export function useMachine() {
  useSyncExternalStore(machine.subscribe, () => machine.revision)
  return machine
}
export function useMidi() {
  useSyncExternalStore(midi.subscribe, () => midi.rev)
  return midi
}
