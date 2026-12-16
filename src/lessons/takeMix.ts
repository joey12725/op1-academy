import { recordedDrums } from '../audio/hookStem'
import { renderOffline, offlineContext } from '../audio/offline'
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
  const ctx = await offlineContext(1, frames, rate)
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
  return (await renderOffline(ctx)).getChannelData(0)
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
  const drumFile = await recordedDrums(t)
  if (drumFile) {
    // Decode at the dry take's rate. The drum recording already covers all
    // four bars, including tails across bar lines. Place it just once.
    const context = new OfflineAudioContext(1, 1, clip.sampleRate)
    const drums = (await context.decodeAudioData(drumFile)).getChannelData(0)
    const start = Math.round(t.meta.downbeat * clip.sampleRate)
    for (let j = Math.max(0, -start); j < Math.min(drums.length, backing.length - start); j++)
      backing[j + start] += drums[j]
  }
  const tracks = Array.from({ length: clip.numberOfChannels }, (_, i) => clip.getChannelData(i))
  return wave(addBand(tracks, backing), clip.sampleRate)
}
import type { TakeMeta } from '../lib/progress'
import { recordedBand } from './remix'
import { joinPairAudio, type returnPair } from './returnPair'

// Only the two short comparison windows need conversion to a common sample
// rate. The recordings stored on this device stay completely untouched.
export async function returnAudio(
  pair: TakeMeta[],
  clips: AudioBuffer[],
  window: NonNullable<ReturnType<typeof returnPair>>,
) {
  const rate = 44100
  const first = Math.round(window.start * rate)
  const length = Math.round(window.end * rate) - first
  if (length <= 0 || length > rate * 360) throw Error('Choose a shorter return.')
  const band = recordedBand(pair[0])
  let bed: Float32Array | undefined
  if (band) {
    band.level = Math.min(band.level, pair[1].performance!.level)
    bed = (await renderBand(band, rate, pair[0].bpm, window.end)).subarray(first, first + length)
  }
  const out: AudioBuffer[] = []
  for (const [i, clip] of clips.entries()) {
    const offset = pair[i].downbeat! + window.start
    if (clip.numberOfChannels > 2 || offset + length / rate > clip.duration + 0.2)
      throw Error('Recording ended before the return.')
    const c = new OfflineAudioContext(clip.numberOfChannels, length, rate)
    const node = c.createBufferSource()
    node.buffer = clip
    node.connect(c.destination)
    node.start(Math.max(0, -offset), Math.max(0, offset))
    out.push(await renderOffline(c))
  }
  joinPairAudio(
    out.map((clip) => Array.from({ length: clip.numberOfChannels }, (_, i) => clip.getChannelData(i))),
    bed,
  )
  return out.map((clip) => ({ clip, volume: 1 }))
}
