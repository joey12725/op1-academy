import { personalPath } from '../course/course'
import { bandEvents, songBand, type BandSettings } from '../lessons/band'
import type { Patch } from '../instrument/patches'
import { clickPositions, pulseGrid, silentBar } from './meter'
import { useSyncExternalStore } from 'react'
import { engine } from '../audio/engine'
import { machine, type PerformanceEvent } from '../instrument/machine'
import { patchFor } from '../instrument/patches'
import { midi, type MidiRoute } from './midi'
import { forNextPass, passClock } from './practice'
import { assess, type Score } from './scoring'
import { clamp, mod, type Hit, type Phrase, type Played, type Voice } from './music'
import { harmony } from '../course/harmony'
import { homeBand } from '../course/homes'
import { bassHits, gridPhrase, makeGrid, type BeatGrid } from '../course/patterns'
export type Backing = 'off' | 'drums' | 'bass' | 'both' | 'chords'
export type RunMode = 'idle' | 'watch' | 'wait' | 'play' | 'jam' | 'calibrate' | 'replay'
export type SessionOptions = {
  midiPass?: MidiRoute
  audition?: boolean
  exchange?: boolean
  takeStartBeat?: number
  clips?: { buffer: AudioBuffer; beat: number; from: number; to: number; withBacking?: boolean }[]
  onInterrupted?: (beat: number) => void
  ownKit?: boolean
  preview?: 'own' | 'teacher'
  triggers?: Phrase
  mode: RunMode
  phrase: Phrase
  bpm: number
  count?: number
  offset?: number
  loop?: boolean
  maxPasses?: number
  countBetween?: boolean
  click?: boolean
  backing?: Backing
  song?: BandSettings
  home?: number
  through?: import('../lessons/band').SongBand
  genre?: number
  grid?: BeatGrid
  ghost?: boolean
  drop?: 'off' | 'break' | 'reverse' | 'half'
  mistake?: boolean
  metronomeOnly?: boolean
  chordOffset?: number
  onTap?: (beat: number, note: number) => void
  preRoll?: number
  onStart?: (secondsToStart: number) => void
  onEnd?: (score?: Score) => void
  onPass?: (score: Score) => void
}
const reset = (o: SessionOptions) => (o.loop && o.countBetween ? (o.count ?? 0) : 0)
const cycleBeats = (o: SessionOptions) => o.phrase.beats + reset(o)
type Queued = Hit & {
  patch?: Patch
  role: 'companion' | 'target' | 'click' | 'bass' | 'drums' | 'riser' | 'chord'
}
export class Transport {
  revision = 0
  mode: RunMode = 'idle'
  beat = 0
  runBeat = 0
  waitAt = 0
  passes = 0
  score?: Score
  played: (Played & { id: string })[] = []
  waitDone = new Set<number>()
  waitMiss = ''
  options?: SessionOptions
  private nextPass: (Played & { id: string })[] = []
  private audioClips: ReturnType<typeof engine.playBuffer>[] = []
  private startTime = 0
  private audioStart = 0
  private interval?: ReturnType<typeof setInterval>
  private frame = 0
  private cycle = 0
  private queue: Queued[] = []
  private index = 0
  private scheduledUntil = 0
  private started = false
  private waitTimer?: ReturnType<typeof setTimeout>
  private sequence = 0
  private subscriptions = new Set<() => void>()
  subscribe = (f: () => void) => {
    this.subscriptions.add(f)
    return () => {
      this.subscriptions.delete(f)
    }
  }
  private emit() {
    this.revision++
    this.subscriptions.forEach((f) => f())
  }
  constructor() {
    machine.listen((e) => this.input(e))
  }
  get downbeat() {
    return this.live && this.options?.mode === 'jam' ? this.audioStart : undefined
  }
  get live() {
    return this.mode !== 'idle'
  }
  get phrase() {
    return this.options?.phrase
  }
  get expected() {
    if (this.mode !== 'wait') return []
    return this.phrase!.hits.filter((h, i) => h.beat === this.waitAt && !this.waitDone.has(i))
  }
  start(opts: SessionOptions) {
    this.stop()
    const c = engine.start()
    this.options = opts
    this.mode = opts.mode
    this.score = undefined
    this.played = []
    this.nextPass = []
    this.waitAt = opts.phrase.hits[0]?.beat ?? 0
    this.waitDone.clear()
    this.waitMiss = ''
    this.passes = 0
    this.cycle = 0
    this.index = 0
    this.started = false
    this.beat = this.runBeat = -(opts.count ?? 0)
    this.sequence++
    if (opts.mode === 'wait') {
      this.beat = this.waitAt
      this.startTime = performance.now()
      this.emit()
      return
    }
    const sec = 60 / opts.bpm
    const offset = opts.mode === 'watch' ? clamp(opts.offset ?? 0, 0, opts.phrase.beats - 0.001) : 0
    const lead = ((opts.count ?? 0) - offset) * sec + 0.09
    if (offset) this.beat = this.runBeat = offset
    this.audioStart = c.currentTime + lead
    this.startTime = performance.now() + lead * 1000
    this.queue = this.buildQueue(opts)
    for (const clip of opts.clips ?? []) {
      if (clip.to <= clip.from || clip.from >= clip.buffer.duration) continue
      const start = this.audioStart + clip.beat * sec
      this.audioClips.push(
        engine.playBuffer(clip.buffer, {
          delay: Math.max(0, start - engine.time),
          offset: clip.from,
          end: Math.min(clip.to, clip.buffer.duration),
          volume: 1,
        }),
      )
    }
    if (offset)
      this.queue = this.queue.flatMap((hit) => {
        if (hit.beat >= offset) return [hit]
        if (hit.role !== 'target' || hit.beat + hit.length <= offset || opts.phrase.kind === 'drum')
          return []
        return [{ ...hit, beat: offset, length: hit.beat + hit.length - offset }]
      })
    this.schedule()
    if (!this.live) return
    this.interval = setInterval(() => this.schedule(), 18)
    this.frame = requestAnimationFrame(this.animate)
    this.emit()
  }
  private buildQueue(o: SessionOptions) {
    const meter = pulseGrid(o.phrase.meter)
    const result: Queued[] = [],
      duration = o.phrase.beats
    const grid = o.grid ?? makeGrid(o.genre ?? 0)
    if (o.mode === 'watch' || o.mode === 'replay')
      result.push(...o.phrase.hits.map((h) => ({ ...h, role: 'target' as const })))
    for (const i of clickPositions(duration, o.count ?? 0, o.phrase.meter))
      if (i < 0 || o.click) {
        result.push({ beat: i, note: 0, length: 0.03, role: 'click' })
      }
    if (o.through || o.song || o.home) {
      const record = o.song ? personalPath.find((p) => p.id === o.song!.lesson)?.personal : undefined
      const band =
        o.through ??
        (o.home ? homeBand([o.home], o.grid, o.ownKit ? machine.drumPatch : undefined) : undefined) ??
        (record?.source.companions && songBand(record.target, record.source.companions, o.song))
      if (band) {
        for (const voice of band.voices) void engine.preparePatch(voice.patch)
        for (const h of bandEvents(band, duration)) result.push({ ...h, role: 'companion' })
      }
    }
    for (let bar = 0; !o.through && !o.song && !o.home && meter.common && bar < duration; bar += 4) {
      if (['drums', 'both'].includes(o.backing ?? '')) {
        for (const h of gridPhrase(grid).hits)
          if (bar + h.beat < duration) result.push({ ...h, beat: bar + h.beat, role: 'drums' })
      }
      if (['bass', 'both'].includes(o.backing ?? '')) {
        for (const h of bassHits(o.genre ?? 0))
          if (bar + h.beat < duration) result.push({ ...h, beat: bar + h.beat, role: 'bass' })
      }
    }
    if (!o.through && !o.song && !o.home && o.backing === 'chords')
      for (const h of harmony(duration, o.chordOffset)) result.push({ ...h, role: 'chord' })
    if (!o.home && !o.song && !o.through && o.drop && o.drop !== 'off') {
      const gap = o.drop === 'half' ? 0.5 : 2
      for (let i = result.length - 1; i >= 0; i--)
        if (result[i].beat >= 16 - gap && result[i].beat < 16 && result[i].role !== 'click')
          result.splice(i, 1)
      if (o.drop === 'reverse')
        for (let i = 0; i < 8; i++)
          result.push({
            beat: 14 + i * 0.25,
            length: 0.19,
            note: 48 + i * 2,
            velocity: 0.08 + i * 0.06,
            role: 'riser',
          })
      result.push({ beat: 16, length: 2, note: 36, velocity: 0.95, role: 'bass' })
    }
    return result
      .filter(
        (h) =>
          h.role === 'target' ||
          h.role === 'click' ||
          !o.clips?.some(
            (clip) =>
              clip.withBacking &&
              h.beat >= clip.beat &&
              h.beat < clip.beat + ((clip.to - clip.from) * o.bpm) / 60 - 0.00001,
          ),
      )
      .filter((h) => !(o.ghost && silentBar(h.beat, meter.bar)) && h.beat < duration)
      .sort((a, b) => a.beat - b.beat)
  }
  // Replace only events beyond the audio scheduling horizon. The beat never resets when a pad is edited.
  changeBacking(
    update: Partial<
      Pick<SessionOptions, 'backing' | 'ownKit' | 'genre' | 'grid' | 'click' | 'ghost' | 'drop' | 'home'>
    >,
  ) {
    if (!this.options || this.mode !== 'jam') return
    const o = (this.options = { ...this.options, ...update })
    const beat = ((this.scheduledUntil - this.audioStart) * o.bpm) / 60
    this.queue = this.buildQueue(o)
    this.cycle = Math.max(0, Math.floor((beat + reset(o)) / cycleBeats(o)))
    const index = this.queue.findIndex((q) => q.beat + this.cycle * cycleBeats(o) > beat)
    this.index = index === -1 ? this.queue.length : index
    this.schedule()
    this.emit()
  }
  private schedule() {
    const o = this.options
    // A printed part is fixed at the count-in. Give cancellable MIDI ports a longer
    // queue so expensive WebGL frames cannot swallow a hit. Live edits stay responsive.
    this.scheduledUntil =
      engine.time + (o?.midiPass && typeof o.midiPass.output.clear === 'function' ? 1.6 : 0.112)
    if (o?.midiPass && !midi.matches(o.midiPass)) {
      this.stop()
      return
    }
    if (!o || !this.queue.length) return
    const unit = 60 / o.bpm
    let budget = 256
    while (budget-- > 0) {
      if (this.index >= this.queue.length) {
        if (!o.loop || this.cycle + 1 >= (o.maxPasses ?? Infinity)) return
        this.cycle++
        this.index = this.queue.findIndex((n) => n.beat >= -reset(o))
        if (this.index < 0) {
          this.queue = []
          return
        }
      }
      const n = this.queue[this.index]
      const at = this.audioStart + (n.beat + this.cycle * cycleBeats(o)) * unit
      if (at > this.scheduledUntil) return
      this.index++
      if (at < engine.time - 0.075) continue
      if (n.role === 'click') {
        engine.click(at, mod(n.beat, pulseGrid(o.phrase.meter).bar) === 0)
        continue
      }
      // A score's other instruments stay in the browser, even when
      // normal backing has a MIDI route. They never trigger key hints.
      if (n.role === 'companion') {
        if (n.patch)
          engine.play(
            'bg:song:' + this.sequence + '-' + this.index,
            n.note,
            n.velocity,
            at,
            n.length * unit,
            n.patch,
          )
        continue
      }
      const voice: Voice = n.role === 'target' ? o.phrase.kind : n.role === 'drums' ? 'drum' : 'synth'
      const kit = o.ownKit && n.role === 'drums' ? machine.drumPatch : undefined
      const out =
        !kit &&
        !o.triggers &&
        !o.preview &&
        !!midi.output &&
        // One OP-1 channel can play the currently selected sound. A kit
        // sent during a synth exercise would come out as low synth notes.
        (n.role === 'target' ? midi.prefs.demos : midi.prefs.backing && machine.kind === voice)
      if (o.midiPass && n.role === 'target') {
        if (!midi.sendNote(n.note, n.velocity ?? 0.8, at - engine.time, n.length * unit, voice)) {
          this.stop()
          return
        }
      } else if (out)
        midi.sendNote(
          n.note,
          n.velocity ?? 0.8,
          at - engine.time,
          n.length * unit,
          voice,
          n.role === 'target' && voice === 'synth' ? machine.patch.studyOctave : 0,
        )
      else
        engine.play(
          (n.role === 'target' ? 'demo:' : 'bg:') + this.sequence + '-' + this.index,
          n.note,
          n.velocity ?? 0.79,
          at,
          n.length * unit,
          n.role === 'target'
            ? o.audition && machine.kind !== voice
              ? patchFor(voice, 0)
              : undefined
            : n.role === 'chord'
              ? 'chord'
              : (kit ?? voice),
        )
    }
  }
  private animate = () => {
    const o = this.options
    if (!o || !this.live) return
    const beat = ((engine.time - this.audioStart) * o.bpm) / 60
    const beats = o.phrase.beats
    const recordAt = this.audioStart + ((o.takeStartBeat ?? 0) * 60) / o.bpm
    if (!this.started && engine.time >= recordAt - (o.preRoll ?? 0)) {
      this.started = true
      o.onStart?.(recordAt - engine.time)
    }
    this.runBeat = beat
    const phase = passClock(beat, beats, reset(o), o.loop ? (o.maxPasses ?? Infinity) : 1)
    this.beat = beat < 0 ? Math.max(-(o.count ?? 0), beat) : o.loop ? phase.position : beat
    if (phase.finished) {
      if (o.mode === 'play') this.score = assess(o.phrase, this.played, o.bpm)
      this.finish()
      return
    }
    if (phase.pass > this.passes && o.loop) {
      if (o.mode === 'play') {
        this.score = assess(o.phrase, this.played, o.bpm)
        o.onPass?.(this.score)
        this.played = this.nextPass
        this.nextPass = []
      }
      this.passes = phase.pass
    }
    this.emit()
    this.frame = requestAnimationFrame(this.animate)
  }
  input(e: PerformanceEvent) {
    const o = this.options
    if (!o || e.origin === 'seq') return
    if (e.down && o.onTap) o.onTap(((e.at - this.startTime - midi.prefs.latency) * o.bpm) / 60000, e.note)
    if (!['play', 'wait', 'calibrate'].includes(this.mode)) return
    const at =
      e.at -
      this.startTime -
      (this.mode === 'calibrate' ? 0 : midi.prefs.latency) -
      (this.passes * cycleBeats(o) * 60000) / o.bpm
    if (e.down) {
      if (at < -220) return
      // Input can reach us just before the animation clock rolls over.
      if (reset(o) && at >= (o.phrase.beats * 60000) / o.bpm && at < (cycleBeats(o) * 60000) / o.bpm - 220)
        return
      if (this.mode === 'wait') {
        const i = o.phrase.hits.findIndex(
          (h, i) => !this.waitDone.has(i) && h.beat === this.waitAt && h.note === e.note,
        )
        if (i < 0) {
          this.waitMiss = 'Try the highlighted key'
          this.emit()
          return
        }
        this.waitDone.add(i)
        this.waitMiss = ''
        const next = o.phrase.hits.find((_, j) => !this.waitDone.has(j))
        if (next) {
          this.waitAt = next.beat
          this.beat = next.beat
        } else this.waitTimer = setTimeout(() => this.finish(), 270)
      }
      const carry =
        o.loop &&
        this.passes + 1 < (o.maxPasses ?? Infinity) &&
        this.mode === 'play' &&
        (reset(o) ? at >= (cycleBeats(o) * 60000) / o.bpm - 220 : forNextPass(o.phrase, e.note, at, o.bpm))
      const target = carry ? this.nextPass : this.played
      if (target.length < 512)
        target.push({
          note: e.note,
          at: carry ? at - (cycleBeats(o) * 60000) / o.bpm : at,
          id: e.id,
          velocity: e.velocity,
        })
    } else {
      const next = this.nextPass.findLast((v) => v.id === e.id && v.duration === undefined)
      const n = next ?? this.played.findLast((v) => v.id === e.id && v.duration === undefined)
      if (n) n.duration = clamp(at - n.at - (next ? (cycleBeats(o) * 60000) / o.bpm : 0), 0, 60000)
    }
    if (this.mode === 'play') this.score = assess(o.phrase, this.played, o.bpm, at)
    this.emit()
  }
  private finish() {
    const callback = this.options?.onEnd
    this.stop(false)
    callback?.(this.score)
  }
  stop(quiet = true) {
    clearTimeout(this.waitTimer)
    clearInterval(this.interval)
    cancelAnimationFrame(this.frame)
    if (this.live) {
      engine.silence('bg:')
      if (quiet) engine.silence('demo:')
      midi.panic()
    }
    const stoppedAt = this.beat
    const interrupted = quiet ? this.options?.onInterrupted : undefined
    this.audioClips.splice(0).forEach((c) => c.stop())
    this.mode = 'idle'
    this.beat = 0
    this.runBeat = 0
    this.options = undefined
    interrupted?.(stoppedAt)
    this.emit()
  }
}
export const transport = new Transport()
export function useTransport() {
  useSyncExternalStore(transport.subscribe, () => transport.revision)
  return transport
}
