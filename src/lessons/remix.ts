import type { TakeMeta } from '../lib/progress'
import { homeBand } from '../course/homes'
import { runBand } from './runBand'
import { songBand, type SongBand } from './band'
import type { PersonalStudy } from './types'

// The player can mute parts, select an inner bar and change tempo before
// recording. Do not infer any of these choices from today's lesson settings.
export function recordedBand(t: TakeMeta, lesson?: PersonalStudy): SongBand | undefined {
  if (t.performance)
    return t.downbeat !== undefined && !t.includesBacking && t.bpm ? runBand(t.performance) : undefined
  if (t.band?.home && t.downbeat !== undefined && !t.includesBacking && t.bpm)
    return homeBand([t.band.home], t.drumStem ? undefined : t.band.grid)
  const settings = t.band?.song
  const tracks = lesson?.source.companions
  if (
    !lesson ||
    !settings ||
    settings.lesson !== t.lesson ||
    lesson.id !== t.lesson ||
    t.downbeat === undefined ||
    !tracks ||
    t.includesBacking ||
    !t.bpm ||
    !['Free take', 'Cues', 'By ear'].includes(t.guide)
  )
    return
  if (settings.parts.some((i) => !tracks.some((track) => track.part === i))) return
  return songBand(lesson.target, tracks, settings)
}

// Render one pass with its natural releases. Place a fresh copy at each
// absolute downbeat instead of rounding the loop length repeatedly.
export function placeBand(
  pass: Float32Array,
  frames: number,
  rate: number,
  seconds: number,
  downbeat: number,
  once = false,
) {
  const mono = new Float32Array(frames)
  if (!(rate > 0 && seconds > 0) || !Number.isFinite(downbeat)) return mono
  const from = once ? 0 : Math.max(0, Math.floor((-downbeat - pass.length / rate) / seconds))
  for (let i = from; !once || i === 0; i++) {
    const at = Math.round((downbeat + i * seconds) * rate)
    if (at >= frames) break
    const end = Math.min(pass.length, frames - at)
    for (let j = Math.max(0, -at); j < end; j++) mono[at + j] += pass[j]
  }
  const fade = Math.min(frames, Math.round(rate * 0.006))
  for (let j = 0; j < fade; j++) mono[frames - 1 - j] *= j / fade
  return mono
}

// Only the decoded playback copy is modified. Keep stereo and the relative
// dynamics between sections, with one gain for both channels when needed.
export function addBand(tracks: Float32Array[], band: Float32Array) {
  let peak = 0
  for (const ch of tracks) {
    for (let j = 0; j < ch.length; j++) {
      ch[j] += band[j]
      peak = Math.max(peak, Math.abs(ch[j]))
    }
  }
  if (peak > 0.98) for (const ch of tracks) for (let j = 0; j < ch.length; j++) ch[j] *= 0.98 / peak
  return tracks
}
