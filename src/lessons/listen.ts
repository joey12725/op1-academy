import { useEffect, useRef, useState } from 'react'
import { engine } from '../audio/engine'
import { sound, gain, type Sound } from '../audio/sound'
import { effect } from '../audio/effects'
import { patchFor, type Patch } from '../instrument/patches'
import { quietForMusic } from '../lib/teacher'
import { drumRole, schoolPatch } from './passage'
import type { LessonSource, Passage } from './types'

type Part = NonNullable<LessonSource['reference']>
type Preview = Part & { patch: Patch }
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
export function playable(t: Passage, patch = t.patch): Preview {
  const tick = 60 / t.bpm
  return {
    patch: schoolPatch(t, patch),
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
  signal: AbortSignal,
  progress: (fraction: number) => void,
  done: () => void,
  region?: LessonSource['region'],
) {
  const c = engine.start()
  const buffer = media instanceof Blob ? await c.decodeAudioData(await media.arrayBuffer()) : undefined
  if (!(media instanceof Blob)) await engine.preparePatch(media.patch)
  if (signal.aborted) return
  const part = media instanceof Blob ? undefined : media
  const offset = buffer && region && region.from < buffer.duration ? region.from : 0
  const length = buffer ? Math.min(buffer.duration, region?.to ?? buffer.duration) - offset : part!.seconds
  const safe = c.createDynamicsCompressor()
  safe.threshold.value = -14
  safe.ratio.value = 8
  safe.connect(engine.listeningBus)
  const bus = gain(c, safe, buffer ? 0.85 : 0.62)
  const fx = part?.patch.fxOn ? effect(c, bus, part.patch.effect, part.patch.fx) : undefined
  const at = c.currentTime + 0.025
  let cursor = 0
  let active: Sound[] = []
  const src = buffer ? c.createBufferSource() : undefined
  if (src && buffer) {
    src.buffer = buffer
    src.connect(bus)
    src.start(at, offset, length)
  }
  const tick = () => {
    const now = c.currentTime
    progress(Math.min(1, Math.max(0, (now - at) / length)))
    if (now - at >= length + (part ? 0.25 : 0)) {
      done()
      return
    }
    if (!part) return
    active = active.filter((v) => v.ends > now)
    while (cursor < part.notes.length && part.notes[cursor].at < now - at + 0.12) {
      const n = part.notes[cursor++]
      if (at + n.at + 0.04 < now) continue
      if (active.length >= 18) active.shift()?.stop(now, true)
      const start = Math.max(at + n.at, now)
      const voice = sound(
        c,
        fx?.input ?? bus,
        part.patch,
        n.note,
        Math.max(0.1, n.level),
        start,
        engine.soundFor(part.patch),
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
  const stop = () => {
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
  const play = (id: string, media: Hear, region?: LessonSource['region']) => {
    window.dispatchEvent(new Event('stop-players'))
    if (id === playing) return
    const controller = new AbortController()
    current.current = controller
    quietForMusic('lesson listening', true)
    set(id)
    report('')
    void monitor(
      media,
      controller.signal,
      progress,
      () => {
        mark((list) => (list.includes(id) ? list : [...list, id]))
        stop()
      },
      region,
    ).catch(() => {
      if (controller.signal.aborted) return
      stop()
      report('Could not play this sound. Check the audio output or choose another file.')
    })
  }
  return { play, stop, playing, fraction, problem, heard, clear: () => mark([]) }
}
export type Listener = ReturnType<typeof useListen>
// Render exactly the selected study, including the learner's patch.
// Arrangement treats the result as a single layer, never inferred stems.
export async function renderStudy(
  record: import('./types').PersonalStudy,
  part: Preview,
): Promise<import('../audio/arrange').LoopSource> {
  const seconds = part.seconds,
    rate = 32000
  await engine.preparePatch(part.patch)
  const c = new OfflineAudioContext(1, Math.ceil(seconds * rate), rate)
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
    const mono = (await c.startRendering()).getChannelData(0)
    return {
      id: 'file:' + crypto.randomUUID(),
      name: record.outline.title,
      stems: [{ name: record.role, mono, rate }],
      bars: record.target.beats / 4,
      start: 0,
      seconds,
    }
  } finally {
    fx?.dispose()
  }
}
