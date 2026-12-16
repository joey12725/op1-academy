import { engine } from '../audio/engine'
import type { Take } from '../audio/record'
import { gain, sound, type Sound } from '../audio/sound'
import { playbackBuffer, wave } from '../audio/files'
import { bandEvents, type SongBand } from './band'
import { placeBand, addBand } from './remix'
import type { Patch } from '../instrument/patches'

type Event = ReturnType<typeof bandEvents>[number]
// Bound the number of Web Audio nodes alive at once. A long pad belongs
// to the block where it began. Render its full sustain into the next block
// instead of re-triggering it at each new boundary.
async function renderBlock(events: Event[], start: number, frames: number, rate: number, unit: number) {
  const ctx = new OfflineAudioContext(1, frames, rate)
  const bus = gain(ctx, ctx.destination, 0.68)
  const active = new Map<Patch, Sound[]>()
  for (const n of events) {
    const at = Math.max(0, n.beat * unit - start / rate)
    const drum = n.patch.engine === 'Drum' || n.patch.engine === 'D-Box'
    const playing = (active.get(n.patch) ?? []).filter((s) => s.ends > at)
    if (drum && (n.note === 61 || n.note === 63)) {
      for (const v of playing) if (v.note === 63) v.stop(at, true)
    } else if (!drum && playing.length >= 6) {
      for (const v of playing.splice(0, playing.length - 5)) v.stop(at, true)
    }
    const v = sound(ctx, bus, n.patch, n.note, n.velocity, at, engine.soundFor(n.patch))
    v.stop(at + n.length * unit)
    playing.push(v)
    active.set(n.patch, playing)
  }
  return (await ctx.startRendering()).getChannelData(0)
}

export async function renderBand(band: SongBand, rate: number, bpm: number, limit = 360) {
  const unit = 60 / bpm
  const duration = Math.min(limit, unit * band.beats)
  if (!(duration > 0) || duration > 360 || rate > 96000) throw Error('Choose a shorter performance.')
  const end = Math.ceil((duration + 3) * rate)
  const events = bandEvents(band, Math.min(band.beats, duration / unit))
  for (const voice of band.voices) await engine.preparePatch(voice.patch)
  if (duration < 22 && events.length < 384) return renderBlock(events, 0, end, rate, unit)
  const mix = new Float32Array(end)
  for (let i = 0; i < events.length;) {
    const start = Math.floor(events[i].beat * unit * rate)
    let last = start
    let j = i
    while (j < events.length && j < i + 288 && events[j].beat * unit * rate < start + 16 * rate) {
      const e = events[j++]
      last = Math.max(last, Math.ceil((e.beat + e.length) * unit * rate))
    }
    if (start >= end) break
    const part = await renderBlock(
      events.slice(i, j),
      start,
      Math.min(end, last + 3 * rate) - start,
      rate,
      unit,
    )
    for (let k = 0; k < part.length; k++) mix[start + k] += part[k]
    i = j
  }
  return mix
}

export async function backingFile(band: SongBand, bpm: number, type: 'wav' | 'aif') {
  const rate = 44100
  const length = Math.round((rate * band.beats * 60) / bpm)
  if (length > 360 * rate) throw Error('Start at a later section for a backing under six minutes.')
  const audio = (await renderBand(band, rate, bpm)).subarray(0, length)
  const fade = Math.min(length, Math.round(0.012 * rate))
  for (let i = 0; i < fade; i++) audio[length - 1 - i] *= i / fade
  let peak = 0
  for (const x of audio) peak = Math.max(peak, Math.abs(x))
  if (peak > 0.96) for (let i = 0; i < length; i++) audio[i] *= 0.96 / peak
  if (type === 'aif') return (await import('../audio/aiff')).aiff(audio)
  return wave([audio], rate)
}

export async function mixSongTake(t: Take, band: SongBand) {
  const clip = await playbackBuffer(engine.start(), await t.audio.arrayBuffer())
  if (
    t.meta.downbeat === undefined ||
    t.meta.includesBacking ||
    clip.duration > (t.meta.performance ? 362 : 130) ||
    clip.numberOfChannels > 2 ||
    clip.sampleRate > 96000
  )
    throw Error('Choose an isolated song take within the performance length.')
  const cycle = await renderBand(
    band,
    clip.sampleRate,
    t.meta.bpm,
    t.meta.performance ? Math.min(360, clip.duration + 1) : 360,
  )
  const backing = placeBand(
    cycle,
    clip.length,
    clip.sampleRate,
    (60 * band.beats) / t.meta.bpm,
    t.meta.downbeat,
    !!t.meta.performance,
  )
  const tracks = Array.from({ length: clip.numberOfChannels }, (_, i) => clip.getChannelData(i))
  return wave(addBand(tracks, backing), clip.sampleRate)
}
