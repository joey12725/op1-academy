import {
  blockSize as block,
  remainingTape,
  printError,
  printedRegions,
  type TapeForm,
  type PrintedTape,
} from './tapeLayout'
import { queueLoop, clearsQueue, type LoopMove, type LoopWindow } from './loopQueue'
import { clamp, mod, type Voice } from '../lib/music'
import type { Patch, Slice } from '../instrument/patches'

export type SoundMemory = { kind: Voice; patch: Patch; slice: Slice; fromTape?: boolean }
export type TapeMemory =
  | { type: 'sound'; sound: SoundMemory }
  | { type: 'audio'; mono: Float32Array; rate: number; truncated: boolean }
export type Region = { start: number; end: number; sound?: SoundMemory }
export type TapeState = {
  position: number
  duration: number
  playing: boolean
  recording: boolean
  track: number
  speed: number
  reverse: boolean
  manual: boolean
  bouncing: boolean
  // Optional studio aid. Recording, including input and effects, ends before the loop wraps.
  singlePass: boolean
  chopDuration: number
  level: number
  loop: boolean
  queued?: LoopWindow
  form?: TapeForm
  inPoint: number
  outPoint: number
  break: boolean
  stutter: boolean
  volumes: number[]
  pans: number[]
  mute: boolean[]
  regions: Region[][]
  peaks: number[]
  message: string
}
export const tapeState = (): TapeState => ({
  position: 0,
  duration: 360,
  manual: false,
  bouncing: false,
  singlePass: false,
  chopDuration: 0.125,
  playing: false,
  recording: false,
  track: 0,
  speed: 1,
  reverse: false,
  level: 80,
  loop: false,
  inPoint: 0,
  outPoint: 4,
  break: false,
  stutter: false,
  volumes: [80, 80, 80, 80],
  pans: [0, 0, 0, 0],
  mute: [false, false, false, false],
  regions: [[], [], [], []],
  peaks: [0, 0, 0, 0],
  message: '',
})
type Track = Map<number, Float32Array>
export type Reel = { state: TapeState; rate: number; data: Track[] }
export type Edit =
  'lift' | 'liftAll' | 'drop' | 'split' | 'join' | 'clear' | 'slide' | 'undo' | 'copy' | 'copyAll'
export type TapeMessage = {
  // The ear icon routes other audible tracks to the record head. Never persist a live input.
  earGain?: number
  order?: number
  sound?: SoundMemory
  readMemory?: 6 | 12
  crank?: number
  loopMove?: LoopMove
  layout?: boolean
  print?: PrintedTape
  set?: Partial<TapeState>
  edit?: Edit
  delta?: number
  load?: Reel
  export?: boolean
  import?: Float32Array
  sampleRate?: number
  bounce?: boolean
  append?: { track: number; rate: number; mono: Float32Array }[]
}

export function recordStart(t: TapeState, singlePass: boolean): Partial<TapeState> {
  const outside = t.loop && (t.position < t.inPoint || t.position >= t.outPoint)
  return {
    playing: true,
    recording: true,
    manual: false,
    reverse: false,
    singlePass,
    position: singlePass || outside ? t.inPoint : t.position,
  }
}

// A key can reach the audio graph several buffers ahead of a port message.
// Let that graph start the exact same command at the head of the audio block.
// A negative token requests a single loop. All other controls stay in port
// order so a pending track change or seek cannot redirect an overdub.
export class TapeCommands {
  private last = 0
  private waiting = 0
  private frames = 0
  private readonly attack: Float32Array
  constructor(
    readonly tape: Tape,
    private readonly outputRate = tape.rate,
  ) {
    // Allocate once, outside process(). Only a record trigger that overtakes
    // another command can write here. Never listen ahead of the trigger.
    this.attack = new Float32Array(Math.ceil(outputRate / 4))
  }
  receive(message: TapeMessage) {
    if (message.order !== undefined) {
      if (message.order <= this.last) return false
      this.last = message.order
    }
    this.tape.control(message)
    if (this.waiting && this.last >= this.waiting) {
      if (this.last === this.waiting && message.set?.playing && message.set.recording)
        this.tape.catchUp(this.attack, this.frames, this.outputRate)
      this.waiting = this.frames = 0
    }
    return true
  }
  trigger(token: number, input?: Float32Array, frames = input?.length ?? 0) {
    const order = Math.abs(token)
    if (order <= this.last) return false
    if (order === this.last + 1 && !this.tape.state.playing)
      return this.receive({ order, set: recordStart(this.tape.state, token < 0) })
    // A track switch, loop edit or seek is still in flight. Keep the attack
    // (and any silence) until the port identifies the right destination.
    if (this.waiting !== order) {
      this.waiting = order
      this.frames = 0
    }
    const n = Math.min(frames, this.attack.length - this.frames)
    if (n > 0) {
      if (input) this.attack.set(n === input.length ? input : input.subarray(0, n), this.frames)
      else this.attack.fill(0, this.frames, this.frames + n)
      this.frames += n
    }
    return false
  }
}
type Clip = { sound?: SoundMemory; track: number; all: boolean; data: Float32Array; offset: number }
export function bounceProblem(s: TapeState) {
  if (s.playing || s.recording) return 'Stop Tape before combining tracks.'
  if (!s.loop) return 'Set a loop around the parts you want to combine.'
  const inside = (r: Region) => r.start < s.outPoint && r.end > s.inPoint
  if (s.regions[s.track].some(inside)) return 'Select a track with an empty space inside this loop.'
  if (
    !s.regions.some(
      (row, t) => t !== s.track && !s.mute[t] && s.volumes[t] > 0 && row.some((r) => !r.sound && inside(r)),
    )
  )
    return 'Unmute at least one recorded part inside this loop.'
  if (!s.level) return 'Turn up the orange recording level.'
  return ''
}
export function segmentAt(segments: Region[], t: number) {
  return (
    segments.find((x) => t >= x.start && t < x.end) ?? segments.find((x) => Math.abs(x.end - t) < 0.001)
  )
}
export function insertRegion(segments: Region[], start: number, end: number) {
  if (end <= start) return segments
  const overlap = segments.filter((x) => x.end > start && x.start < end)
  return [
    ...segments.filter((x) => !overlap.includes(x)),
    {
      start: Math.min(start, ...overlap.map((x) => x.start)),
      end: Math.max(end, ...overlap.map((x) => x.end)),
    },
  ].sort((a, b) => a.start - b.start)
}
export function cutRegion(segments: Region[], start: number, end: number) {
  return segments.flatMap((x) =>
    x.start >= end || x.end <= start
      ? [x]
      : [
          ...(x.start < start ? [{ start: x.start, end: start }] : []),
          ...(x.end > end ? [{ start: end, end: x.end }] : []),
        ],
  )
}
export class Tape {
  private earGain = 0
  state = tapeState()
  data: Track[] = [new Map(), new Map(), new Map(), new Map()]
  clipboard: Clip[] = []
  backup: Reel | null = null
  dirty = false
  private start: number | null = null
  private stutterStart = 0
  // On a stationary deck the blue dial moves the tape against the record head.
  // Queue distance instead of wall time so rapid wheel events cannot skip audio.
  private travel = 0
  private crankSpeed = 0
  private writeCursor: number | null = null
  private previous = 0
  rate: number
  constructor(rate: number) {
    this.rate = rate
  }
  snapshot(): Reel {
    return {
      state: {
        ...this.state,
        queued: undefined,
        recording: false,
        manual: false,
        bouncing: false,
        singlePass: false,
        playing: false,
        break: false,
        stutter: false,
        reverse: false,
      },
      rate: this.rate,
      data: this.data,
    }
  }
  read(track: number, index: number) {
    const idx = Math.floor(index)
    return this.data[track].get(Math.floor(idx / block))?.[idx % block] ?? 0
  }
  private put(track: number, index: number, x: number, add = false) {
    if (index < 0 || index >= this.rate * this.state.duration) return
    const b = Math.floor(index / block),
      data = this.data[track]
    let chunk = data.get(b)
    if (!chunk) {
      if (x === 0) return
      chunk = new Float32Array(block)
      data.set(b, chunk)
    }
    if (this.backup?.data[track].get(b) === chunk) {
      chunk = chunk.slice()
      data.set(b, chunk)
    }
    chunk[index % block] = clamp(x + (add ? chunk[index % block] : 0), -1, 1)
  }
  private finish() {
    const s = this.state
    if (this.start !== null) {
      const a = Math.min(this.start, s.position),
        b = Math.max(this.start, s.position)
      s.regions[s.track] = insertRegion(s.regions[s.track], a, b)
      this.dirty = true
    }
    this.start = this.writeCursor = null
  }
  private getClip(track: number, region: Region, all = false): Clip {
    const start = Math.round(region.start * this.rate),
      end = Math.round(region.end * this.rate)
    const data = new Float32Array(end - start)
    for (let j = start; j < end; j++) data[j - start] = this.read(track, j)
    const sound =
      !all && this.state.regions[track].find((r) => r.start === region.start && r.end === region.end)?.sound
    return { track, all, data, offset: 0, sound: sound ? { ...sound, fromTape: true } : undefined }
  }
  memory(seconds: 6 | 12): TapeMemory | undefined {
    if (!this.clipboard.length) return
    const first = this.clipboard[0]
    if (first.sound) return { type: 'sound', sound: first.sound }
    const full = Math.max(...this.clipboard.map((c) => c.data.length)),
      size = Math.min(full, this.rate * seconds)
    const mono = new Float32Array(size)
    // Lift All copies the layers themselves, including muted ones. Reduce only
    // when the sum clips, so a quiet sound keeps its original level.
    for (const clip of this.clipboard)
      for (let i = 0; i < Math.min(size, clip.data.length); i++) mono[i] += clip.data[i]
    let peak = 1
    for (let i = 0; i < size; i++) peak = Math.max(peak, Math.abs(mono[i]))
    if (peak > 1) for (let i = 0; i < size; i++) mono[i] /= peak
    return { type: 'audio', mono, rate: this.rate, truncated: size < full }
  }
  private clear(track: number, region: Region) {
    const a = Math.round(region.start * this.rate),
      b = Math.round(region.end * this.rate)
    for (let j = Math.floor(a / block); j < Math.ceil(b / block); j++) {
      const offset = j * block
      if (offset >= a && offset + block <= b) this.data[track].delete(j)
      else {
        const buf = this.data[track].get(j)
        if (buf)
          this.data[track].set(j, buf.slice().fill(0, Math.max(0, a - offset), Math.min(block, b - offset)))
      }
    }
    this.state.regions[track] = cutRegion(this.state.regions[track], region.start, region.end)
  }
  private paste(track: number, start: number, data: Float32Array, rate = this.rate, sound?: SoundMemory) {
    const offset = Math.round(start * this.rate),
      size = Math.min(
        Math.round((data.length * this.rate) / rate),
        this.rate * this.state.duration - offset,
      )
    for (let j = 0; j < size; j++) this.put(track, j + offset, data[Math.floor((j * rate) / this.rate)])
    const row = this.state.regions[track],
      end = start + size / this.rate
    const clean = sound && size === data.length && !row.some((r) => r.end > start && r.start < end)
    this.state.regions[track] = insertRegion(row, start, end)
    // Metadata belongs to a whole, unedited virtual sound block only.
    if (clean) {
      const segment = this.state.regions[track].find((r) => r.start === start && r.end === end)
      if (segment) segment.sound = sound
    }
    return size / this.rate
  }
  private remember() {
    // AudioWorkletGlobalScope lacks structuredClone in Chromium. Copy PCM only on the first write per block.
    const { state, rate, data } = this.snapshot()
    this.backup = {
      state: {
        ...state,
        regions: state.regions.map((row) => row.map((r) => ({ ...r }))),
        pans: [...state.pans],
        volumes: [...state.volumes],
        mute: [...state.mute],
        peaks: [...state.peaks],
      },
      rate,
      data: data.map((track) => new Map(track)),
    }
  }
  private edit(action: Edit, delta = 0) {
    const s = this.state,
      t = s.track,
      r = s.regions[t],
      p = s.position,
      current = segmentAt(r, p)
    const region = s.loop ? { start: s.inPoint, end: s.outPoint } : current
    if (action === 'undo') {
      if (!this.backup) {
        s.message = 'No edit to undo'
        return
      }
      const old = this.backup
      this.backup = this.snapshot()
      this.data = old.data
      this.state = old.state
      this.state.message = 'Edit restored'
      return
    }
    if (action === 'clear') {
      this.remember()
      this.data = [new Map(), new Map(), new Map(), new Map()]
      s.regions = [[], [], [], []]
      s.position = 0
      s.form = undefined
      s.message = 'Tape cleared'
      return
    }
    if (action === 'drop') {
      if (!this.clipboard.length) {
        s.message = 'Lift a take first'
        return
      }
      this.remember()
      let length = 0
      for (const clip of this.clipboard)
        length = Math.max(
          length,
          this.paste(clip.all ? clip.track : t, p + clip.offset, clip.data, this.rate, clip.sound) +
            clip.offset,
        )
      s.position = Math.min(s.duration, p + length)
      s.message = 'Dropped'
      return
    }
    if (!region) {
      s.message = 'Move the playhead onto a take'
      return
    }
    const copy = action === 'copy' || action === 'copyAll'
    if (!copy) this.remember()
    if (action === 'lift' || action === 'liftAll' || copy) {
      const tracks = action === 'liftAll' || action === 'copyAll' ? [0, 1, 2, 3] : [t]
      this.clipboard = tracks.map((i) => this.getClip(i, region, tracks.length > 1))
      if (!copy) tracks.forEach((i) => this.clear(i, region))
      s.position = region.start
      s.message = copy ? 'Copied' : 'Lifted'
      return
    }
    if (!current) return
    const j = r.indexOf(current)
    if (action === 'split' && p > current.start && p < current.end) {
      r.splice(j, 1, { start: current.start, end: p }, { start: p, end: current.end })
      s.message = 'Split'
    }
    if (action === 'join' && r.length > 1) {
      const left = r[j - 1],
        right = r[j + 1]
      const i = !left ? j : !right || current.start - left.end < right.start - current.end ? j - 1 : j
      r.splice(i, 2, { start: r[i].start, end: r[i + 1].end })
      s.message = 'Joined'
    }
    if (action === 'slide') {
      const pos = clamp(
        current.start + delta,
        r[j - 1]?.end ?? 0,
        (r[j + 1]?.start ?? s.duration) - (current.end - current.start),
      )
      const clip = this.getClip(t, current)
      this.clear(t, current)
      this.paste(t, pos, clip.data, this.rate, clip.sound)
      s.position += pos - current.start
      s.message = 'Slid take'
    }
  }
  control(m: TapeMessage) {
    if (m.earGain !== undefined) this.earGain = clamp(m.earGain, 0, 2)
    const s = this.state
    s.message = ''
    if (m.print) {
      const { form, tracks, loop } = m.print
      const problem = printError(m.print, remainingTape(s, this.rate))
      if (problem) {
        s.message = problem
        return
      }
      // Rendering and resampling are complete. Attach just the new blocks
      // at the end of Tape as one reversible operation.
      this.remember()
      for (const [i, data] of tracks.entries()) {
        for (const [n, chunk] of data) this.data[i].set(n, chunk)
        s.regions[i] = s.regions[i].concat(printedRegions(form.parts, i))
      }
      const first = form.parts[0],
        last = loop === 'all' ? form.parts.at(-1)! : first
      Object.assign(s, {
        form,
        inPoint: first.start,
        outPoint: last.end,
        position: first.start,
        queued: undefined,
        loop: true,
        track: first.tracks[0] ?? 0,
        speed: 1,
        reverse: false,
        break: false,
        stutter: false,
        manual: false,
      })
      this.dirty = true
      return
    }
    if (m.append) {
      // Keep a Disk selection together and leave an actual gap after previous recordings.
      // Recheck on the audio thread so the UI's cached position can never authorize an overwrite.
      const parts = m.append
      const end = remainingTape(s, this.rate).end
      const at = end === 0 ? 0 : Math.ceil((end + 0.05) * this.rate) / this.rate
      const length = Math.round((parts[0]?.mono.length * this.rate) / parts[0]?.rate)
      if (s.playing || s.recording || s.bouncing) {
        s.message = 'Stop Tape before importing.'
        return
      }
      if (
        !Number.isFinite(length) ||
        length < this.rate * 0.01 ||
        length > this.rate * 60 ||
        new Set(parts.map((p) => p.track)).size !== parts.length ||
        parts.some(
          (p) =>
            !Number.isInteger(p.track) ||
            p.track < 0 ||
            p.track > 3 ||
            !Number.isFinite(p.rate) ||
            p.rate <= 0 ||
            Math.abs(Math.round((p.mono.length * this.rate) / p.rate) - length) > 2,
        )
      ) {
        s.message = 'Choose aligned parts from 0.01 to 60 seconds.'
        return
      }
      if (at + length / this.rate > s.duration) {
        s.message = 'There is not enough empty space at the end of virtual Tape. Try a shorter selection.'
        return
      }
      this.remember()
      for (const item of parts) this.paste(item.track, at, item.mono, item.rate)
      Object.assign(s, {
        queued: undefined,
        form: undefined,
        inPoint: at,
        outPoint: at + length / this.rate,
        position: at,
        loop: true,
        track: parts[0].track,
        speed: 1,
        reverse: false,
        break: false,
        stutter: false,
        manual: false,
      })
      this.dirty = true
      return
    }
    if (m.sound) {
      // Virtual data blocks are silent. They retain the patch locally, never in a rendered WAV or AIFF.
      this.clipboard = [
        { sound: m.sound, track: s.track, all: false, data: new Float32Array(this.rate), offset: 0 },
      ]
    }
    if (m.loopMove) {
      const change = queueLoop(s, m.loopMove)
      if (change.position !== undefined) {
        this.finish()
        if (s.stutter) this.stutterStart += change.position - s.position
      }
      Object.assign(s, change)
    }
    if (m.crank && s.manual && Number.isFinite(m.crank)) {
      if (Math.sign(m.crank) !== Math.sign(this.crankSpeed)) {
        this.finish()
        this.travel = 0
      }
      this.travel = clamp(this.travel + m.crank, -3, 3)
      this.crankSpeed = Math.sign(this.travel) * clamp(Math.abs(this.travel) / 0.08, 0.05, 4)
    }
    if (m.load) {
      this.data = m.load.data
      this.state = {
        ...tapeState(),
        ...m.load.state,
        queued: undefined,
        playing: false,
        recording: false,
        manual: false,
        bouncing: false,
        singlePass: false,
      }
      this.travel = this.crankSpeed = 0
      this.clipboard = []
      this.backup = null
      this.rate = m.load.rate
      this.start = this.writeCursor = null
      return
    }
    if (m.bounce) {
      const problem = bounceProblem(s)
      if (problem) {
        s.message = problem
        return
      }
      this.remember()
      s.bouncing = s.recording = s.playing = true
      s.reverse = s.manual = s.break = s.stutter = false
      s.position = s.inPoint
      s.message = 'Combining onto T' + (s.track + 1)
      this.dirty = true
      return
    }
    if (m.set) {
      const next = m.set
      // Rearming near a loop edit must never turn a short pass into an
      // unbounded overdub if the audio thread has already cleared the loop.
      if (
        next.singlePass &&
        (!(next.loop ?? s.loop) ||
          !next.playing ||
          !next.recording ||
          (next.reverse ?? s.reverse) ||
          (next.manual ?? s.manual))
      ) {
        s.message = 'Set a loop before recording one pass.'
        return
      }
      if (s.bouncing || s.singlePass) {
        if (next.playing === false || next.recording === false) {
          this.endPass(false)
          return
        }
        // Never let a seek, a switched track or a changed loop redirect the pass.
        if (
          [
            'loop',
            'inPoint',
            'outPoint',
            'position',
            'reverse',
            'track',
            'manual',
            'recording',
            'playing',
          ].some((k) => k in next)
        ) {
          s.message = 'Stop this pass before moving the loop or record head.'
          return
        }
      }
      if (
        next.recording === false ||
        next.playing === false ||
        next.position !== undefined ||
        next.track !== undefined ||
        next.reverse !== undefined
      )
        this.finish()
      if (clearsQueue(next)) s.queued = undefined
      if (next.recording && !s.recording) this.remember()
      if (next.stutter && !s.stutter) this.stutterStart = s.position
      Object.assign(s, next)
      s.position = clamp(s.position, 0, s.duration)
      s.inPoint = clamp(s.inPoint, 0, s.duration - 0.01)
      s.outPoint = clamp(s.outPoint, s.inPoint + 0.01, s.duration)
      if (!s.playing) s.recording = false
      if (!s.recording) s.manual = false
      if (next.singlePass) s.position = s.inPoint
      if (!s.manual || next.manual) {
        this.travel = this.crankSpeed = 0
      }
      this.dirty = true
    }
    if (m.edit || m.import) {
      if (s.bouncing || s.singlePass) {
        s.message = 'Stop this pass before editing.'
        return
      }
      this.finish()
      s.manual = s.playing = s.recording = false
      if (m.edit) this.edit(m.edit, m.delta)
      if (m.import) {
        this.remember()
        this.paste(s.track, s.position, m.import, m.sampleRate)
      }
      this.dirty = true
    }
  }
  private endPass(complete: boolean) {
    const s = this.state
    if (complete) s.position = s.outPoint
    this.finish()
    if (s.bouncing) {
      s.mute = [...s.mute]
      s.mute[s.track] = true
      s.message = (complete ? 'Combined' : 'Stopped') + ' · T' + (s.track + 1) + ' muted'
    } else {
      s.message = (complete ? 'Recorded one loop' : 'Stopped') + ' · T' + (s.track + 1)
    }
    s.playing = s.recording = s.bouncing = s.singlePass = s.break = s.stutter = false
    if (complete) s.position = s.inPoint
    this.dirty = true
  }
  render(input: Float32Array | undefined, left: Float32Array, right: Float32Array, outputRate = this.rate) {
    this.advance(input, left.length, outputRate, left, right)
  }
  // These frames have already sounded live. Write them once at the original
  // graph rate, even if an imported reel uses a different sample rate.
  catchUp(input: Float32Array, frames: number, outputRate: number) {
    if (frames && this.state.recording && !this.state.bouncing && !this.state.manual)
      this.advance(input, frames, outputRate)
  }
  private advance(
    input: Float32Array | undefined,
    frames: number,
    outputRate: number,
    left?: Float32Array,
    right?: Float32Array,
  ) {
    const s = this.state
    if (!s.playing || (s.break && !s.loop) || (s.manual && !this.travel)) return
    // Advance in tape frames. Repeatedly adding seconds and flooring the
    // product skipped samples at normal speed and slipped by one at a wrap.
    const delta = ((s.manual ? this.crankSpeed : s.speed * (s.reverse ? -1 : 1)) * this.rate) / outputRate
    let start = s.inPoint * this.rate,
      end = s.outPoint * this.rate
    const limit = s.duration * this.rate
    const snap = (n: number) => (Math.abs(Math.round(n) - n) < 1e-7 ? Math.round(n) : n)
    let frame = snap(s.position * this.rate)
    const levels = s.volumes.map((v, t) => (s.mute[t] ? 0 : v / 80))
    const l = levels.map((v, t) => v * Math.cos(((s.pans[t] + 1) * Math.PI) / 4))
    const r = levels.map((v, t) => v * Math.sin(((s.pans[t] + 1) * Math.PI) / 4))
    for (let i = 0; i < frames; i++) {
      if (s.manual && !this.travel) break
      if (s.loop && (delta > 0 ? frame >= end : frame < start)) {
        if (s.bouncing || s.singlePass) {
          this.endPass(true)
          return
        }
        s.position = delta > 0 ? s.outPoint : s.inPoint
        this.finish()
        const phase = mod(frame - start, end - start)
        if (s.queued) {
          if (s.stutter) this.stutterStart += s.queued.start - s.inPoint
          s.inPoint = s.queued.start
          s.outPoint = s.queued.end
          s.queued = undefined
          start = s.inPoint * this.rate
          end = s.outPoint * this.rate
        }
        frame = snap(start + phase)
      }
      if (frame < 0 || frame >= limit) {
        frame = clamp(frame, 0, limit)
        s.position = frame / this.rate
        this.finish()
        s.manual = s.playing = s.recording = false
        break
      }
      if (this.start === null && s.recording) this.start = frame / this.rate
      const index = s.stutter
        ? (this.stutterStart +
            mod(frame / this.rate - this.stutterStart, clamp(s.chopDuration, 0.01, 1.5))) *
          this.rate
        : frame
      const k = Math.floor(index),
        f = index - k
      let otherTracks = 0
      if (((left && right) || (this.earGain && s.recording)) && !s.break)
        for (let t = 0; t < 4; t++) {
          if (s.bouncing && t === s.track) continue
          const v = this.read(t, k) * (1 - f) + this.read(t, k + 1) * f
          if (left && right) {
            left[i] += v * l[t]
            right[i] += v * r[t]
            s.peaks[t] = Math.max(s.peaks[t], Math.abs(v) * levels[t])
          }
          if (this.earGain && t !== s.track) otherTracks += v * (l[t] + r[t]) * 0.5
        }
      if (s.recording) {
        // A single pass of the audible track sum before the master insert.
        // The destination never feeds its own output back into the recording.
        const signal =
          s.bouncing && left && right
            ? (left[i] + right[i]) * 0.5
            : (input?.[i] ?? 0) + this.earGain * otherTracks
        const x = (signal * s.level) / 80,
          idx = Math.floor(frame)
        const n = this.writeCursor === null ? 1 : Math.abs(idx - this.writeCursor)
        for (let j = 0; j < n; j++)
          this.put(s.track, idx - Math.sign(delta) * j, x + (this.previous - x) * (j / n), true)
        this.writeCursor = idx
        this.previous = x
      }
      if (s.manual) {
        const step = Math.sign(delta) * Math.min(Math.abs(delta), Math.abs(this.travel) * this.rate)
        frame += step
        this.travel -= step / this.rate
        if (Math.abs(this.travel) < 1e-10) this.travel = 0
      } else frame += delta
    }
    if ((s.bouncing || s.singlePass) && snap(frame) >= end) {
      this.endPass(true)
      return
    }
    s.position = snap(frame) / this.rate
  }
  report() {
    const s = this.state,
      regions = [...s.regions]
    if (this.start !== null)
      regions[s.track] = insertRegion(
        regions[s.track],
        Math.min(this.start, s.position),
        Math.max(this.start, s.position),
      )
    const out = { ...s, regions, peaks: [...s.peaks] }
    s.peaks.fill(0)
    s.message = ''
    return out
  }
}
export function extractTrack(reel: Reel, track: number, start = 0, end = reel.state.duration) {
  const first = Math.round(clamp(start, 0, reel.state.duration) * reel.rate)
  const last = Math.round(clamp(end, start, reel.state.duration) * reel.rate)
  const result = new Float32Array(Math.max(0, last - first))
  for (const [number, data] of reel.data[track]) {
    const offset = number * block - first
    if (offset >= result.length || offset + block <= 0) continue
    const from = Math.max(0, -offset)
    result.set(data.subarray(from, Math.min(data.length, result.length - offset)), offset + from)
  }
  return result
}
export function tapeRange(reel: Reel) {
  const s = reel.state
  const start = s.loop ? s.inPoint : 0
  const end = s.loop ? s.outPoint : Math.max(0, ...s.regions.flat().map((r) => r.end))
  return { start, end }
}
