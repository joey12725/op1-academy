import { tapeState, type TapeState } from '../audio/tape'
import { clamp, mod } from '../lib/music'
import type { DisplayState } from './machine'
import type { Movie } from './movie'
import { movieHands, turnDial } from './movieContacts'
import { screenScore, type ScreenNote } from './screenScore'
import type { Contact } from './gripPlan'

export type Layer = { track: number; seconds: number; notes: ScreenNote[]; name: string }
type OnTape = { at: number; end: number; layers: Layer[] }
type Point = { at: number; label: string; hint: string }
type Shot = Movie & { points: Point[] }

const touch = (key: string, from: number, length = 0.26): Contact => ({ key, from, until: from + length })
const silent = (m: DisplayState): DisplayState => ({
  ...m,
  keys: new Map(),
  shift: false,
  running: false,
  browser: undefined,
})
function fill(tape: TapeState, layers: Layer[]) {
  for (const l of layers) tape.regions[l.track] = [{ start: 0, end: l.seconds }]
}
function meters(tape: TapeState, layers: Layer[]) {
  if (!tape.playing) return
  tape.peaks = tape.regions.map((_, i) => {
    let peak = 0
    for (const l of layers)
      if (l.track === i) {
        const n = l.notes.findLast((n) => n.at <= tape.position)
        if (n) peak = Math.max(peak, n.strength * Math.exp(-4 * (tape.position - n.at)))
      }
    return peak
  })
}

const byTime = (a: ScreenNote, b: ScreenNote) => a.at - b.at
// One immutable, seekable score for each take. Only the keys/sound of the
// chosen sequencer or live phrase go on the new track. Other tracks go to the monitor.
function sequenceTake(movie: Movie, track: number, seconds: number) {
  const source = movie.run ?? movie
  const notes: ScreenNote[] = []
  const { seq, kind, patch } = source.sample(0).state
  if (seq.on || source.performance) {
    const score = screenScore(source)
    for (let time = 0; time < seconds - 0.0001; time += source.duration) {
      for (const n of score) {
        const at = time + n.at
        if (at >= seconds - 0.0001) continue
        notes.push({ ...n, at, track, buffer: movie.sampleAudio, gate: Math.min(n.gate, seconds - at) })
      }
    }
  }
  const name = source.performance ? (kind === 'drum' ? 'Live drums' : patch.engine + ' keys') : seq.name
  return { track, seconds, notes: notes.sort(byTime), name }
}
function play(layers: Layer[], duration: number, offset = 0) {
  const notes: ScreenNote[] = []
  for (const l of layers)
    for (let t = 0; t < duration - 0.00001; t += l.seconds)
      for (const n of l.notes)
        if (t + n.at < duration - 0.00001)
          notes.push({ ...n, at: offset + t + n.at, gate: Math.min(n.gate, duration - t - n.at) })
  return notes.sort(byTime)
}

export class DemoTape {
  layers: Layer[] = []
  background: OnTape[] = []
  selected = 0
  loop = false
  length = 0
  private rolling?: number

  // The bed spans *across* setup/entry scenes and is only stopped on Tape.
  bed(at: number) {
    if (this.rolling === undefined) return
    const interval = { at: this.rolling, end: at, layers: this.layers.slice() }
    this.rolling = undefined
    this.background.push(interval)
    return interval
  }
  backing() {
    return this.background.flatMap((x) => play(x.layers, x.end - x.at, x.at))
  }
  carry(movie: Movie, from: number): Movie {
    if (!this.layers.length) return movie
    const layers = this.layers.slice(),
      track = this.selected,
      seconds = this.length,
      loop = this.loop,
      roll = this.rolling
    return {
      ...movie,
      sample(t, rate) {
        const frame = movie.sample(t, rate)
        const tape = {
          ...tapeState(),
          track,
          loop,
          outPoint: seconds,
          position: roll === undefined ? seconds : mod(from + t - roll, seconds),
          playing: roll !== undefined,
        }
        fill(tape, layers)
        meters(tape, layers)
        return { ...frame, state: { ...frame.state, tape } }
      },
    }
  }

  write(before: DisplayState, sequence: Movie, track: number, bars: number, absolute: number): Shot {
    const q = 60 / before.tempo
    const seconds = this.length || bars * 4 * q
    const incoming = this.bed(absolute + 1.04)
    const prior = this.layers.slice(),
      old = this.selected,
      loop = this.loop
    const source = sequence.run ?? sequence
    const layer = sequenceTake(sequence, track, seconds)
    const direct = !!source.performance
    const start = prior.length ? 4.32 : 2.65
    const stop = start + seconds
    const duration = stop + 1.07
    const take = silent(before)
    const contacts = [
      touch('tape', 0.37),
      touch('t' + (track + 1), start - 1.24),
      touch('rec', start - 0.39, 0.72),
      touch('play', start, 0.23),
      touch('stop', stop, 0.35),
    ]
    const points: Point[] = [
      {
        at: 0,
        label: 'Tape',
        hint: 'Press Tape. Use empty tape and check the input level before recording.',
      },
    ]
    if (prior.length) {
      if (incoming) contacts.push(touch('stop', 1.04))
      contacts.push(touch('stop', 1.65, 0.6), touch('left', 1.86))
      points.push({
        at: 0.78,
        label: 'Stop · return',
        hint:
          (incoming ? 'Stop, then hold Stop' : 'Hold Stop') +
          ' and tap ←. The example starts at the beginning of empty tape.',
      })
    }
    // The source's trigger is a physical key, not an illuminated step.
    // With HOLD off, it must go down with Play and stay down until Stop.
    const keys = movieHands(source).contacts.filter((c) => /^n\d+$/.test(c.key))
    const sustained = keys.filter((c) => c.from === 0 && c.until >= source.duration - 0.0001)
    if (!direct && sustained.length && sustained.length === keys.length) {
      for (const c of sustained) contacts.push({ ...c, from: start, until: stop, hand: 'R' })
    } else {
      for (let t = 0; t < seconds - 0.00001; t += source.duration)
        for (const c of keys)
          if (t + c.from < seconds)
            contacts.push({ ...c, from: start + t + c.from, until: start + Math.min(seconds, t + c.until) })
    }
    const n = track + 1
    const total = Math.round(seconds / q)
    const cue =
      keys.length === 1 && keys[0].key === 'n7' ? 'hold the middle C key' : 'play the trigger keys'
    points.push(
      {
        at: start - 1.58,
        label: 'T' + n,
        hint:
          (prior.some((t) => t.track === track)
            ? 'Overdub track ' + n + '. Its earlier take stays on Tape.'
            : 'Select empty track ' + n + '.') +
          (direct ? ' Leave the sequencer off.' : ' Leave the sequencer on and HOLD off.'),
      },
      {
        at: start - 0.72,
        label: 'Record + Play',
        hint: direct
          ? 'Hold Record and tap Play. Play the phrase again in time, including its rests.'
          : 'Hold Record. Tap Play and ' + cue + ' together to start ' + layer.name + '.',
      },
      {
        at: stop - 0.29,
        label: 'Stop',
        hint: loop
          ? 'Stop at the end of one pass. A second pass would add the part again.'
          : (direct ? 'Press Stop after ' : 'Release the trigger and press Stop after ') +
            total +
            ' beats.',
      },
    )
    const written = [...prior, layer]
    this.layers = written
    this.length = seconds
    this.selected = track
    return {
      title: 'Record T' + n,
      setup: layer.name + ' · ' + total + ' beats',
      duration,
      contacts,
      points,
      performance: play(written, seconds, start),
      sample(t) {
        const wasPlaying = incoming && t < 1.04
        const recording = t >= start && t < stop
        const dt = clamp(t - start, 0, seconds)
        const tape = tapeState()
        tape.track = t >= start - 1.24 ? track : old
        tape.playing = !!wasPlaying || recording
        tape.loop = loop
        tape.recording = recording
        tape.position = wasPlaying
          ? mod(absolute + t - incoming.at, seconds)
          : prior.length && t < 1.86
            ? incoming
              ? mod(incoming.end - incoming.at, seconds)
              : seconds
            : dt
        if (loop) tape.outPoint = seconds
        fill(tape, prior)
        if (dt > 0 && !prior.some((l) => l.track === track)) tape.regions[track] = [{ start: 0, end: dt }]
        meters(tape, written)
        const live = recording ? source.sample(mod(dt, source.duration)).state : take
        const state: DisplayState = {
          ...take,
          page: t < 0.37 ? take.page : 'tape',
          tape,
          tapeArmed: t >= start - 0.39 && t < start,
          running: !direct && recording && live.seq.on,
          seq: { ...live.seq, on: !direct && live.seq.on, hold: false },
          keys: recording ? live.keys : new Map(),
          current: live.current,
          dbox: live.dbox,
          slice: live.slice,
        }
        return {
          state,
          cue: recording
            ? 'T' + n + ' · beat ' + (1 + Math.floor(dt / q)) + ' of ' + total
            : point(points, t).label,
        }
      },
    }
  }
  startLoop(before: DisplayState, absolute: number): Shot {
    const layers = this.layers.slice(),
      track = this.selected,
      length = this.length
    const start = 3.72
    this.loop = true
    this.rolling = absolute + start
    const points = [
      {
        at: 0,
        label: 'Blue · inside take',
        hint: 'Turn blue left a little to put the tape head inside the take.',
      },
      { at: 1.08, label: 'Shift + 3', hint: 'Hold Shift and tap 3 to loop the selected take.' },
      { at: 2.27, label: 'Stop + ←', hint: 'This piece starts at the beginning of Tape. Go back there.' },
      {
        at: 3.32,
        label: 'Play loop',
        hint: 'Listen for the join. The first part keeps playing while we build the next layer.',
      },
    ]
    return {
      title: 'Loop T' + (track + 1),
      setup: 'Loop a take',
      points,
      performance: [],
      duration: start + length + 0.16,
      contacts: [
        turnDial('k0', 0.26, 0.84, -1),
        touch('shift', 1.33, 0.7),
        touch('s3', 1.57),
        touch('stop', 2.51, 0.62),
        touch('left', 2.73),
        touch('play', start),
      ],
      sample(t) {
        const tape = tapeState()
        tape.track = track
        fill(tape, layers)
        tape.loop = t >= 1.57
        if (tape.loop) tape.outPoint = length
        tape.playing = t >= start
        tape.position = tape.playing
          ? mod(t - start, length)
          : t >= 2.73
            ? 0
            : length - Math.min(0.43, length / 3) * clamp((t - 0.26) / 0.58)
        meters(tape, layers)
        return {
          state: { ...before, page: 'tape', tape, shift: t >= 1.33 && t < 2.03 },
          cue: point(points, t).label,
        }
      },
    }
  }
  listen(before: DisplayState, absolute: number, preview = false): Shot {
    const layers = this.layers.slice(),
      track = this.selected,
      length = this.length
    const start = preview ? 0 : 1.45
    const time = preview ? Math.min(length, (4 * 60) / before.tempo) : length * (this.loop ? 2 : 1)
    const end = start + time
    if (!preview) this.bed(absolute)
    const points = preview
      ? [
          {
            at: 0,
            label: 'First listen',
            hint:
              layers.length === 1
                ? 'Listen to the phrase we’ll record.'
                : 'Listen for the space between the parts.',
          },
        ]
      : [
          { at: 0, label: 'Back to the start', hint: 'Stop + ← returns to the start of this example.' },
          {
            at: 1.06,
            label: 'Play the mix',
            hint: 'Listen for the return. Which part carries the groove?',
          },
        ]
    const loop = this.loop
    return {
      title: preview ? 'Preview' : 'Listen back',
      setup: 'Play the recorded layers',
      duration: end + (preview ? 0 : 0.63),
      points,
      contacts: preview
        ? []
        : [touch('stop', 0.31, 0.65), touch('left', 0.52), touch('play', start), touch('stop', end)],
      performance: play(layers, time, start),
      sample(t) {
        const tape = tapeState()
        tape.track = track
        tape.loop = loop
        if (loop) tape.outPoint = length
        fill(tape, layers)
        tape.playing = t >= start && t < end
        tape.position =
          t < 0.52 && !preview
            ? before.tape.position
            : t >= start
              ? loop
                ? mod(t - start, length)
                : Math.min(length, t - start)
              : 0
        meters(tape, layers)
        return { state: { ...before, page: 'tape', tape }, cue: point(points, t).label }
      },
    }
  }
}
const point = (points: Point[], t: number) => points.findLast((p) => p.at <= t) ?? points[0]
