import type { TakeMeta } from '../lib/progress'
import type { SavedRun } from './runBand'

// Compare the same moment. A later starting point, different tempo, changed
// band or early stop can make two recordings inappropriate for this prompt.
// Different record pre-rolls are fine. Each clip has its own downbeat.
export function returnPair(a: TakeMeta, b: TakeMeta) {
  const x = a.performance,
    y = b.performance
  if (
    !x ||
    !y ||
    a.id === b.id ||
    a.lesson !== b.lesson ||
    x.bar !== y.bar ||
    a.bpm !== b.bpm ||
    x.beats !== y.beats ||
    x.transpose !== y.transpose ||
    a.includesBacking ||
    b.includesBacking ||
    a.downbeat === undefined ||
    b.downbeat === undefined ||
    x.sections.length !== y.sections.length ||
    x.sections.some((s, i) => s.source !== y.sections[i].source || s.bars !== y.sections[i].bars) ||
    (x.gap === undefined) === (y.gap === undefined)
  )
    return
  const gap = x.gap ?? y.gap!
  const section = x.sections[gap],
    after = x.sections[gap + 1]
  if (!section || !after) return
  const seconds = 60 / a.bpm
  const start = Math.max(0, section.at - x.bar) * seconds
  const end = (after.at + x.bar) * seconds
  if (a.seconds - a.downbeat < end - 0.13 || b.seconds - b.downbeat < end - 0.13 || !sameBand(x, y)) return
  return {
    start,
    end,
    bars: section.bars,
    source: section.source,
    prior: section.at > 0,
    band: x.parts.length > 0,
  }
}

export function sameBand(x: SavedRun, y: SavedRun) {
  return (
    x.parts.length === y.parts.length &&
    x.parts.every((p, i) => {
      const q = y.parts[i]
      return (
        p.role === q.role &&
        p.program === q.program &&
        p.hits.length === q.hits.length &&
        p.hits.every((n, j) => n.every((v, k) => v === q.hits[j][k]))
      )
    })
  )
}

export function bothTakes(takes: TakeMeta[], lesson: string) {
  const latest = takes.find((t) => t.lesson === lesson && t.performance)
  if (!latest) return
  const other = takes.find((t) => returnPair(latest, t))
  if (other) return [latest, other] as const
}

// Reuse one rendered backing down to the sample, including reverb and held
// notes carried from the preceding bars. Only attenuate if either mix clips.
export function joinPairAudio(channels: Float32Array[][], backing?: Float32Array) {
  let peak = 0
  for (const take of channels)
    for (const channel of take) {
      for (let i = 0; i < channel.length; i++) {
        channel[i] += backing?.[i] ?? 0
        peak = Math.max(peak, Math.abs(channel[i]))
      }
    }
  if (peak > 0.98)
    for (const take of channels)
      for (const channel of take) for (let i = 0; i < channel.length; i++) channel[i] *= 0.98 / peak
}

export function songLoops(takes: TakeMeta[]) {
  return takes.filter((t) => !t.performance)
}
export function preferredLoop(takes: TakeMeta[]) {
  const options = songLoops(takes)
  return options.find((t) => t.keeper) ?? options[0]
}
