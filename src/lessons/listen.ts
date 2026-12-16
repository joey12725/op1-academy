import { renderOffline, offlineContext } from '../audio/offline'
import { playbackBuffer } from '../audio/files'
import { useEffect, useRef, useState } from 'react'
import { engine } from '../audio/engine'
import { sound, gain, type Sound } from '../audio/sound'
import { effect } from '../audio/effects'
import { patchFor, type Patch } from '../instrument/patches'
import { quietForMusic } from '../lib/teacher'
import { balanceStems } from './layers'
import { bandEvents, bandVoice, type SongBand } from './band'
import { drumRole, schoolPatch } from './passage'
import type { LessonSource, Passage } from './types'

type Part = NonNullable<LessonSource['reference']>
export type SongMix = 'everyone' | 'solo' | 'without'
type Preview = Part & { patch: Patch; band?: SongBand; bpm?: number }
type Hear = Blob | Preview
export function referencePart(part: Part): Preview {
  const patch = patchFor(part.drum ? 'drum' : 'synth', part.drum ? 0 : 14)
  patch.fxOn = false
  return {
    ...part,
    patch,
    notes: part.notes.map((n) => ({ ...n, note: part.drum ? drumRole(n.note) : n.note })),
  }
}
export function playable(t: Passage, patch = t.patch, band?: SongBand): Preview {
  const tick = 60 / t.bpm
  return {
    patch: schoolPatch(t, patch),
    band,
    bpm: t.bpm,
    drum: t.kind === 'drum',
    seconds: t.beats * tick,
    notes: t.hits.map((h) => ({
      note: h.note,
      at: h.beat * tick,
      gate: h.length * tick,
      level: h.velocity ?? 0.82,
    })),
  }
}

// Isolated monitoring. No MIDI, tape writes or changes to the student's
// instrument. Cancel an older decode before it can start over a new choice.
async function monitor(
  media: Hear,
  mix: { current: SongMix },
  signal: AbortSignal,
  progress: (fraction: number) => void,
  done: () => void,
  region?: LessonSource['region'],
  repeats = 1,
) {
  const c = engine.listen()
  const buffer = media instanceof Blob ? await playbackBuffer(c, await media.arrayBuffer()) : undefined
  if (!(media instanceof Blob))
    await Promise.all([
      engine.preparePatch(media.patch),
      ...(media.band?.voices.map((v) => engine.preparePatch(v.patch)) ?? []),
    ])
  if (signal.aborted) return
  const part = media instanceof Blob ? undefined : media
  const offset = buffer && region && region.from < buffer.duration ? region.from : 0
  const length = buffer ? Math.min(buffer.duration, region?.to ?? buffer.duration) - offset : part!.seconds
  const safe = c.createDynamicsCompressor()
  safe.threshold.value = -14
  safe.ratio.value = 8
  safe.connect(engine.listeningBus)
  const bus = gain(c, safe, buffer ? 0.85 : 0.62)
  const lead = part?.band ? gain(c, bus, mix.current === 'without' ? 0 : 1) : bus
  const backing = part?.band ? gain(c, bus, mix.current === 'solo' ? 0 : 1) : bus
  const fx = part?.patch.fxOn ? effect(c, lead, part.patch.effect, part.patch.fx) : undefined
  const unit = 60 / (part?.bpm ?? 100)
  const notes = (part?.notes ?? []).map((n) => ({ ...n, patch: part!.patch, main: true }))
  if (part?.band) {
    for (const h of bandEvents(part.band, part.seconds / unit)) {
      notes.push({
        at: h.beat * unit,
        gate: h.length * unit,
        level: h.velocity,
        note: h.note,
        patch: h.patch,
        main: false,
      })
    }
    notes.sort((a, b) => a.at - b.at)
  }
  const cycles = part?.band
    ? Math.min(4, Math.max(1, Math.floor(40 / length)))
    : buffer
      ? Math.max(1, Math.min(4, repeats))
      : 1
  let pass = 0,
    lastMix = mix.current
  const at = c.currentTime + 0.025
  let cursor = 0
  let active: Sound[] = []
  const src = buffer ? c.createBufferSource() : undefined
  if (src && buffer) {
    src.buffer = buffer
    src.connect(bus)
    if (cycles > 1) {
      src.loop = true
      src.loopStart = offset
      src.loopEnd = offset + length
    }
    src.start(at, offset, length * cycles)
  }
  const tick = () => {
    const now = c.currentTime
    progress(
      Math.min(1, Math.max(0, now - at) >= length * cycles ? 1 : (Math.max(0, now - at) % length) / length),
    )
    if (now - at >= length * cycles + (part ? 0.25 : 0)) {
      done()
      return
    }
    if (!part) return
    active = active.filter((v) => v.ends > now)
    if (part.band && mix.current !== lastMix) {
      lead.gain.setTargetAtTime(mix.current === 'without' ? 0 : 1, now, 0.008)
      backing.gain.setTargetAtTime(mix.current === 'solo' ? 0 : 1, now, 0.008)
      lastMix = mix.current
    }
    while (pass < cycles && cursor < notes.length && notes[cursor].at + pass * length < now - at + 0.12) {
      const n = notes[cursor++]
      const time = at + n.at + pass * length
      if (cursor === notes.length) {
        cursor = 0
        pass++
      }
      if (time + 0.04 < now) continue
      if (active.length >= 32) active.shift()?.stop(now, true)
      const start = Math.max(time, now)
      const voice = sound(
        c,
        n.main ? (fx?.input ?? lead) : backing,
        n.patch,
        n.note,
        Math.max(n.main ? 0.1 : 0.001, n.level),
        start,
        engine.soundFor(n.patch),
      )
      voice.stop(start + Math.max(0.018, n.gate))
      active.push(voice)
    }
  }
  const timer = setInterval(tick, 22)
  signal.addEventListener(
    'abort',
    () => {
      clearInterval(timer)
      bus.gain.setTargetAtTime(0, c.currentTime, 0.004)
      src?.stop()
      for (const v of active) v.stop(c.currentTime, true)
      setTimeout(() => {
        fx?.dispose()
        bus.disconnect()
        safe.disconnect()
      }, 50)
    },
    { once: true },
  )
  tick()
}
export function useListen() {
  const [playing, set] = useState('')
  const [fraction, progress] = useState(0)
  const [problem, report] = useState('')
  const [heard, mark] = useState<string[]>([])
  const current = useRef<AbortController>(undefined)
  const wait = useRef<ReturnType<typeof setTimeout>>(undefined)
  const [pair, paired] = useState(false)
  const mix = useRef<SongMix>('everyone')
  const [mixMode, updateMix] = useState<SongMix>('everyone')
  const setMix = (mode: SongMix) => {
    mix.current = mode
    updateMix(mode)
  }
  const stop = () => {
    clearTimeout(wait.current)
    paired(false)
    current.current?.abort()
    current.current = undefined
    set('')
    progress(0)
    quietForMusic('lesson listening', false)
  }
  useEffect(() => {
    const quiet = () => stop()
    const hide = () => {
      if (document.hidden) stop()
    }
    window.addEventListener('stop-players', quiet)
    document.addEventListener('visibilitychange', hide)
    return () => {
      stop()
      window.removeEventListener('stop-players', quiet)
      document.removeEventListener('visibilitychange', hide)
    }
  }, [])
  const start = (id: string, media: Hear, region?: LessonSource['region'], repeats = 1, next?: Preview) => {
    const controller = new AbortController()
    current.current = controller
    quietForMusic('lesson listening', true)
    set(id)
    report('')
    void monitor(
      media,
      mix,
      controller.signal,
      progress,
      () => {
        if (controller.signal.aborted) return
        mark((list) => (list.includes(id) ? list : [...list, id]))
        if (!next) return stop()
        controller.abort()
        progress(0)
        set('pause')
        wait.current = setTimeout(() => start('target', next), 280)
      },
      region,
      repeats,
    ).catch(() => {
      if (controller.signal.aborted) return
      stop()
      report('Could not play this sound. Check the audio output or choose another file.')
    })
  }
  const play = (id: string, media: Hear, region?: LessonSource['region'], repeats = 1) => {
    window.dispatchEvent(new Event('stop-players'))
    if (id !== playing) start(id, media, region, repeats)
  }
  const compare = (clip: Blob, target: Preview, region?: LessonSource['region']) => {
    window.dispatchEvent(new Event('stop-players'))
    paired(true)
    start('clip', clip, region, 1, target)
  }
  return {
    play,
    compare,
    pair,
    stop,
    playing,
    fraction,
    problem,
    heard,
    mixMode,
    setMix,
    clear: () => mark([]),
  }
}
export type Listener = ReturnType<typeof useListen>
// Render one real source at a time. No inferred stems or arbitrary source files.
async function renderPart(part: Preview, name: string): Promise<import('../audio/arrange').Stem> {
  const seconds = part.seconds,
    rate = 32000
  await engine.preparePatch(part.patch)
  const c = await offlineContext(1, Math.ceil(seconds * rate), rate)
  const safe = c.createDynamicsCompressor()
  safe.threshold.value = -14
  safe.ratio.value = 8
  safe.connect(c.destination)
  const bus = gain(c, safe, 0.62)
  bus.gain.setValueAtTime(0.62, Math.max(0, seconds - 0.006))
  bus.gain.linearRampToValueAtTime(0, seconds)
  const fx = part.patch.fxOn ? effect(c, bus, part.patch.effect, part.patch.fx) : undefined
  try {
    const sample = engine.soundFor(part.patch)
    for (const n of part.notes) {
      const v = sound(c, fx?.input ?? bus, part.patch, n.note, Math.max(0.1, n.level), n.at, sample)
      v.stop(n.at + Math.max(0.018, n.gate))
    }
    const mono = (await renderOffline(c)).getChannelData(0)
    return { name, mono, rate }
  } finally {
    fx?.dispose()
  }
}
export async function renderStudy(
  record: import('./types').PersonalStudy,
  part: Preview,
  replacement?: import('../audio/arrange').Stem,
): Promise<import('../audio/arrange').LoopSource> {
  const t = record.target
  if (t.meter || t.beats % 4 !== 0) throw Error('Arrange uses whole bars of 4/4.')
  const stems = [replacement ?? (await renderPart(part, record.role))]
  const seconds = part.seconds,
    unit = seconds / t.beats
  const others = record.source.companions ?? []
  for (const track of others) {
    const voice = bandVoice(track, t)
    const name =
      others.some((p) => p !== track && p.role === track.role) || record.role === track.role
        ? track.role + ' ' + (track.part + 1)
        : track.role
    const notes = voice.hits.map((h) => ({
      note: h.note,
      at: h.beat * unit,
      gate: h.length * unit,
      level: h.velocity,
    }))
    if (notes.length)
      stems.push(
        await renderPart({ notes, patch: voice.patch, seconds, drum: voice.role === 'Drums' }, name),
      )
  }
  return {
    id: 'file:' + crypto.randomUUID(),
    name: record.outline.title,
    stems: balanceStems(stems),
    bars: t.beats / 4,
    start: 0,
    seconds,
  }
}
