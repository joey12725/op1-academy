import { DemoTape } from './demoTape'
import { clamp, inRange, keyIndex, type Phrase, type Voice } from '../lib/music'
import { playableHands } from '../lib/handPlan'
import { currentNames } from './noteNames'
import { blankScreen } from './exampleScreen'
import { screenMovie, validVisual, type Movie, type ScreenSpec } from './movie'
import { movieActor } from './movieActor'
import { movieHands, shiftContact } from './movieContacts'
import { screenPath } from './screenPath'
import { screenGroups, encoderColors } from './displayProtocol.mjs'
import { patchFor, patches, boxVoice, type Patch, type Quad } from './patches'
import { screenDials, type DisplayState } from './machine'
import { localSound, withLocalSound } from './localSound'
import { isSampler } from './dialLimits'
import { choreograph } from './fingering'
import type { Contact } from './gripPlan'
import type { ScreenNote } from './screenScore'

export type PlayingPart = { phrase: Phrase; repeat?: number; bpm?: number; technique?: boolean }
export type HardwareStep = ScreenSpec | PlayingPart
export type HardwareContent = { steps: HardwareStep[]; bpm?: number; title?: string }
export type Phase = 'Find' | 'Set' | 'Check' | 'Play'
export type HardwareScene = { movie: Movie; from: number; until: number; spec?: ScreenSpec }
export type Cue = {
  scene: HardwareScene
  from: number
  until: number
  phase: Phase
  label: string
  hint: string
}
const instrument = (m: DisplayState) => m.page === m.kind && !m.browser
const lastFrame = (movie: Movie) => movie.sample(Math.max(0, movie.duration - 0.00001)).state

// A scene can be sampled by the graphics and audio clocks independently, in
// any order. Only pass detached data between scenes, never its mutable m.
function snapshot(m: DisplayState): DisplayState {
  const { sampleAudio, ...copy } = m
  return { ...structuredClone(copy), sampleAudio }
}
function checkpoint(movie: Movie) {
  const m = snapshot(lastFrame(movie))
  const patch = m.patch
  if (instrument(m) && patch.engine === 'D-Box') Object.assign(boxVoice(patch, keyIndex(m.current)), m.dbox)
  return { ...m, shift: false, keys: new Map<string, number>() }
}

function perform(phrase: Phrase, bpm: number, prior?: DisplayState, recording = false): Movie {
  const kind = phrase.kind
  const m = blankScreen(
    kind,
    phrase.hits[0].note,
    prior?.kind === kind ? structuredClone(prior.patch) : undefined,
  )
  m.tempo = m.settings.tempo = bpm
  const shift = kind === 'synth' ? (prior?.octave ?? 0) : 0
  m.octave = shift
  if (prior?.kind === kind && instrument(prior)) m.tab = prior.tab
  // A normal audition gives the hand time to approach and release. Tape
  // supplies its own lead-in. Only musical time belongs on the loop.
  const lead = recording ? 0 : 0.62
  const q = 60 / bpm
  const contacts: Contact[] = []
  const score: ScreenNote[] = []
  const hits = playableHands(phrase).hits.toSorted((a, b) => a.beat - b.beat)
  // Overlapping re-attacks on one physical key still require a release.
  for (const [i, h] of hits.entries()) {
    const at = lead + h.beat * q
    const repeat = hits.slice(i + 1).find((k) => k.note === h.note)
    const gate = Math.max(
      0.025,
      Math.min(q * h.length, repeat ? (repeat.beat - h.beat) * q * 0.85 : Infinity),
    )
    contacts.push({
      key: 'n' + keyIndex(h.note),
      from: at,
      until: at + gate,
      hand: h.hand,
      finger: h.finger,
      swap: h.swap,
    })
    score.push({ at, gate, note: h.note + 12 * shift, strength: h.velocity ?? 0.75, patch: m.patch })
  }
  const duration = recording
    ? phrase.beats * q
    : Math.max(lead + phrase.beats * q, ...contacts.map((c) => c.until)) + 0.34
  return {
    title: kind === 'synth' ? 'Play the melody' : 'Play the beat',
    setup: m.patch.engine + ' · ' + bpm + ' BPM',
    contacts,
    performance: score,
    startingPatch: m.patch,
    sampleAudio: prior?.kind === kind ? prior.sampleAudio : undefined,
    duration,
    sample(seconds) {
      const active = score.filter((h) => h.at <= seconds && h.at + h.gate > seconds)
      const recent = score.findLast((h) => h.at <= seconds) ?? score[0]
      const current = recent.note
      const keys = new Map(active.map((h) => ['n' + keyIndex(h.note - 12 * shift), h.note]))
      const readout = active.map((h) => currentNames().label(h.note - 12 * shift, kind)).join(' + ')
      const index = keyIndex(current)
      const state = {
        ...m,
        current,
        keys,
        slice: m.patch.slices[index],
        dbox: m.patch.box?.[index] ?? m.dbox,
      }
      return {
        state,
        cue:
          seconds < lead
            ? 'Get ready'
            : readout || (seconds >= duration - 0.34 ? 'Listen to the ending' : 'Leave space'),
      }
    },
  }
}

const engineDefaults = (kind: Voice, engine: string) =>
  patchFor(
    kind,
    patches[kind].findIndex((p) => p.engine === engine),
  )

// When several settings are supplied, show the actual trip between them.
// A solitary demonstration without explicit targets keeps the OLED's sweep.
function turns(spec: ScreenSpec, base: Movie, start?: Patch): Movie[] {
  const m = base.sample(0).state
  if (!base.targets || !spec.values || spec.trace || !instrument(m)) return [base]
  const target = base.targets
  const raw = base.openingValues
  if (!raw || isSampler(spec) || spec.screen === 'MIDI') return [base]
  const labels = screenDials(m).labels
  const current: Quad = [...raw]
  const main = m.activeDial ?? 0
  if (spec.from !== undefined) current[main] = spec.from
  const movies: Movie[] = []
  for (const i of [0, 1, 2, 3].sort((a, b) => Number(b === main) - Number(a === main))) {
    if (!labels[i] || current[i] === target[i]) continue
    const from = current[i]
    current[i] = target[i]
    movies.push(screenMovie({ ...spec, turn: encoderColors[i], from, values: [...current] }, start))
  }
  return movies
}

function standalone(spec: ScreenSpec) {
  return screenGroups.Sequencers.includes(spec.screen) || screenGroups.Recording.includes(spec.screen)
}

// Compile only the same semantic screens, recipes and notes the chat already
// validates. No simulated event is ever dispatched to the student's Machine.
export function hardwareDemo(content: HardwareContent) {
  const scenes: HardwareScene[] = []
  const cues: Cue[] = []
  const contacts: Contact[] = []
  const reel = new DemoTape()
  let sequence: Movie | undefined
  let duration = 0
  const add = (movie: Movie, phase: Phase, label: string, hint: string, spec?: ScreenSpec) => {
    const from = duration,
      until = (duration += movie.duration)
    if (!('points' in movie) && reel.layers.length) movie = reel.carry(movie, from)
    const scene = { movie, from, until, spec }
    scenes.push(scene)
    contacts.push(...movieHands(movie).contacts.map((c) => shiftContact(c, from)))
    if ('points' in movie && Array.isArray(movie.points)) {
      const points = movie.points
      for (const [i, p] of points.entries())
        cues.push({
          scene,
          phase,
          from: from + p.at,
          until: from + (points[i + 1]?.at ?? movie.duration),
          label: p.label,
          hint: p.hint,
        })
    } else if (movie.path?.length)
      for (const [i, part] of movie.path.entries()) {
        cues.push({
          scene,
          phase,
          label: part.label,
          hint: part.hint,
          from: from + part.from,
          until: i === movie.path.length - 1 ? until : from + part.until,
        })
      }
    else cues.push({ scene, phase, label, hint, from, until })
    return scene
  }
  let before: DisplayState | undefined
  const patches: Partial<Record<Voice, Patch>> = {}
  const clips: Partial<Record<Voice, AudioBuffer>> = {}
  const activeSequencers: Partial<Record<Voice, DisplayState['seq']>> = {}

  const fallback = clamp(content.bpm ?? content.steps.find((s) => s.bpm)?.bpm ?? 88, 35, 260)
  const register = (phrase: Phrase, tempo: number, toTape: boolean) => {
    if (phrase.hits.length && phrase.hits.every((h) => inRange(h.note))) {
      const kind = phrase.kind
      let last = before
      const seq = activeSequencers[kind]
      if (!last || last.kind !== kind || (!instrument(last) && !seq)) {
        const ready = blankScreen(kind, phrase.hits[0].note, patches[kind])
        if (seq) ready.seq = { ...seq }
        const key = kind === 'synth' ? 'Synth' : 'Drum'
        const begin = last ?? blankScreen(kind === 'synth' ? 'drum' : 'synth')
        add(press(kind, key, begin, ready), 'Find', key, 'Press ' + key + ' to play this part.')
        last = ready
      }
      // Each voice retains its own sequencer while Tape or the other
      // instrument is selected. Open that page before switching it off.
      if (seq) {
        if (last.page !== 'seq') {
          const find: DisplayState = { ...last, page: 'seq', seq: { ...seq }, running: false }
          add(
            press('seq', 'Seq', last, find),
            'Find',
            'Seq',
            'Return to ' + seq.name + ' on the ' + kind + ' side.',
          )
          last = find
        }
        const off: DisplayState = {
          ...last,
          page: kind,
          tab: 0,
          seq: { ...seq, on: false },
          running: false,
        }
        add(
          press('seq', 'Seq off', last, off),
          'Set',
          'Seq off',
          'Switch the sequencer off to play the keys directly.',
        )
        last = off
        delete activeSequencers[kind]
      }
      const setup = { ...last, sampleAudio: clips[kind] }
      const movie = perform(phrase, tempo, setup)
      add(movie, 'Play', movie.title, 'Listen once, then try it yourself. ' + movie.setup)
      before = checkpoint(movie)
      patches[kind] = before.patch
      sequence = toTape ? perform(phrase, tempo, setup, true) : undefined
    }
  }
  // Consecutive music at the same tempo is ONE performance. Do not insert
  // a new approach, re-attack a held note or wait for a UI timer at bar lines.
  let playing: Phrase | undefined,
    tempo = fallback
  const flush = (toTape = false) => {
    if (playing) register(playing, tempo, toTape)
    playing = undefined
  }
  const steps = content.steps.filter((step, i, all) => {
    const next = all[i + 1]
    return !(
      'screen' in step &&
      step.find &&
      next &&
      'screen' in next &&
      next.screen === step.screen &&
      next.voice === step.voice
    )
  })
  for (const [i, source] of steps.entries()) {
    if ('phrase' in source) {
      const part = source.phrase,
        rate = source.bpm ?? tempo
      if (playing && (playing.kind !== part.kind || rate !== tempo)) flush()
      tempo = rate
      playing ??= { kind: part.kind, beats: 0, hits: [] }
      for (let pass = 0; pass < (source.repeat ?? 1); pass++) {
        const offset = playing.beats
        for (const h of part.hits) playing.hits.push({ ...h, beat: offset + h.beat })
        playing.beats += part.beats
      }
      continue
    }
    flush(source.screen === 'Tape' && (!source.mode || ['record', 'overdub'].includes(source.mode)))
    const following = steps[i + 1]
    const nextPart = steps.slice(i + 1).find((s): s is PlayingPart => 'phrase' in s)
    const bpm = (tempo = source.bpm ?? tempo)
    const valid = validVisual(source)
    if (!valid) continue
    if (valid.recipe) {
      const movie = screenMovie(valid)
      add(movie, 'Set', movie.title, movie.setup, valid)
      before = checkpoint(movie)
      continue
    }
    if (
      before &&
      sequence &&
      valid.screen === 'Tape' &&
      (!valid.mode || ['record', 'overdub'].includes(valid.mode))
    ) {
      const track = (valid.track ?? reel.layers.length + 1) - 1
      if (track < 4) {
        const bars =
          valid.bars ??
          clamp(Math.ceil((sequence.run ?? sequence).duration / ((4 * 60) / before.tempo) - 1e-6), 1, 32)
        const take = reel.write(before, sequence, track, bars, duration)
        add(take, 'Set', take.title, take.setup, source)
        before = checkpoint(take)
        sequence = undefined
        continue
      }
    }
    if (
      before &&
      valid.screen === 'Loop' &&
      reel.layers.length &&
      (!valid.mode || ['set points', 'loop a take'].includes(valid.mode))
    ) {
      if (!reel.loop) {
        const loop = reel.startLoop(before, duration)
        add(loop, 'Set', loop.title, loop.setup, source)
        before = checkpoint(loop)
      }
      continue
    }
    const forTape =
      following &&
      'screen' in following &&
      following.screen === 'Tape' &&
      screenGroups.Sequencers.includes(valid.screen)
    const spec: ScreenSpec = {
      ...valid,
      bpm: valid.bpm ?? bpm,
      voice: valid.voice ?? (valid.screen === 'Pattern' ? 'drum' : (before?.kind ?? nextPart?.phrase.kind)),
      ...(forTape ? { hold: false, find: false, enter: true } : {}),
    }
    const single = screenMovie(spec)
    const m = single.sample(0).state
    const kind = m.kind
    const previous = patches[kind]
    const nextEngine = spec.engine ?? (spec.screen === m.patch.engine ? spec.screen : undefined)
    const start = previous && (!nextEngine || nextEngine === previous.engine) ? previous : undefined
    const base = start ? screenMovie(spec, start) : single
    const buf = localSound(source)
    if (isSampler(spec)) clips[kind] = buf ?? (start ? clips[kind] : undefined)
    else if (nextEngine && !start) delete clips[kind]
    const moveOnly = !!spec.find && !spec.values && !spec.trace && !spec.turn && !spec.enter
    const setupOnly =
      moveOnly ||
      (spec.screen === m.patch.engine && !!following && !spec.turn && !spec.values && !spec.trace)
    const parts = setupOnly ? [] : turns(spec, base, start)
    const readyMovie = parts[0] ?? base
    const ready = snapshot(readyMovie.sample(0).state)
    const readyPatch = ready.patch
    if (!parts.length && instrument(ready) && spec.screen === m.patch.engine && !spec.values) {
      const clean = start ?? engineDefaults(kind, m.patch.engine)
      Object.assign(readyPatch, structuredClone(clean))
    }
    const sounded = readyPatch.engine === 'Drum' || readyPatch.engine === 'Sampler'
    if (sounded && clips[kind]) ready.sampleAudio = clips[kind]
    const scenePath = screenPath(spec, { before, ready })
    if (scenePath.path?.length) {
      add(scenePath, 'Find', scenePath.title, scenePath.setup, spec)
      before = checkpoint(scenePath)
    } else before = ready
    for (const movie of parts) {
      const example = sounded ? { ...withLocalSound(movie, clips[kind]), sampleAudio: clips[kind] } : movie
      const frame = example.sample(0)
      const dial = frame.dial
      const readout = screenDials(frame.state)
      const label =
        dial !== undefined
          ? encoderColors[dial] + ' · ' + (readout.labels[dial] || movie.title)
          : movie.title
      const hint =
        dial !== undefined && frame.direction
          ? (frame.state.shift ? 'Hold Shift and turn ' : 'Turn ') +
            encoderColors[dial] +
            (frame.direction < 0 ? ' left' : ' right') +
            '. Watch the display and listen.'
          : movie.setup
      add(example, standalone(spec) ? 'Check' : 'Set', label, hint, spec)
      before = checkpoint(example)
      if (screenGroups.Sequencers.includes(spec.screen)) {
        sequence = example
        activeSequencers[kind] = before.seq.on ? before.seq : undefined
      }
    }
    if (instrument(ready) || m.page === 'seq') patches[kind] = before.patch
  }
  flush()
  if (!scenes.length) return
  let intro = 0
  if (reel.layers.length && before) {
    const review = reel.listen(before, duration)
    add(review, 'Check', review.title, review.setup)
    const first = reel.listen(before, duration, true)
    intro = first.duration
    for (const segment of [...scenes, ...cues]) {
      segment.from += intro
      segment.until += intro
    }
    const scene = { movie: first, from: 0, until: intro }
    scenes.unshift(scene)
    cues.unshift({
      scene,
      phase: 'Check',
      label: first.points[0].label,
      hint: first.points[0].hint,
      from: 0,
      until: intro,
    })
    duration += intro
  }
  const backing = reel.backing().map((n) => ({ ...n, at: n.at + intro }))
  const plan = choreograph(contacts.map((c) => shiftContact(c, intro)))
  function at(t: number) {
    const i = Math.max(
      0,
      cues.findLastIndex((c) => c.from <= t),
    )
    const cue = cues[i]
    const { movie, from } = cue.scene
    return { i, cue, movie, time: clamp(t - from, 0, movie.duration - 0.00001) }
  }
  function pose(t: number, hands: boolean, notes: boolean, speed?: number) {
    const { time, movie } = at(t)
    const view = movieActor(movie, time, false, notes, speed)
    view.fixedFrame = hands
    if (hands && view.plug === undefined) view.gestures = plan.at(t)
    return view
  }
  return { scenes, cues, duration, plan, at, pose, backing, layers: reel.layers }
}
function press(key: string, label: string, before: DisplayState, after: DisplayState): Movie {
  return {
    title: label,
    setup: label,
    contacts: [{ key, from: 0.42, until: 0.78 }],
    duration: 1.1,
    sample(t) {
      return { state: t >= 0.42 ? after : before, cue: label }
    },
  }
}
export type HardwareDemo = NonNullable<ReturnType<typeof hardwareDemo>>
