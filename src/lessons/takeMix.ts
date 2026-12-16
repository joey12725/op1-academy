import { engine } from '../audio/engine'
import type { Take } from '../audio/record'
import { gain, sound, type Sound } from '../audio/sound'
import { playbackBuffer, wave } from '../audio/files'
import { bandEvents, type SongBand } from './band'
import { placeBand, addBand } from './remix'
import type { Patch } from '../instrument/patches'

// Song tracks share the actual practice synth patches and band level.
// Rendering a single cycle keeps the work bounded even for a long take.
async function renderBand(band: SongBand, rate: number, bpm: number) {
  const unit = 60 / bpm
  const ctx = new OfflineAudioContext(1, Math.ceil((unit * band.beats + 3) * rate), rate)
  const bus = gain(ctx, ctx.destination, 0.68)
  const active = new Map<Patch, Sound[]>()
  for (const voice of band.voices) await engine.preparePatch(voice.patch)
  for (const n of bandEvents(band, band.beats)) {
    const at = n.beat * unit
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

export async function mixSongTake(t: Take, band: SongBand) {
  const clip = await playbackBuffer(engine.start(), await t.audio.arrayBuffer())
  if (
    t.meta.downbeat === undefined ||
    t.meta.includesBacking ||
    clip.duration > 130 ||
    clip.numberOfChannels > 2 ||
    clip.sampleRate > 96000
  )
    throw Error('Choose an isolated song take of two minutes or less.')
  const cycle = await renderBand(band, clip.sampleRate, t.meta.bpm)
  const backing = placeBand(
    cycle,
    clip.length,
    clip.sampleRate,
    (60 * band.beats) / t.meta.bpm,
    t.meta.downbeat,
  )
  const tracks = Array.from({ length: clip.numberOfChannels }, (_, i) => clip.getChannelData(i))
  return wave(addBand(tracks, backing), clip.sampleRate)
}
