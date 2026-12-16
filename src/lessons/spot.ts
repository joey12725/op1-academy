import { checkedEdit } from './edit'
import type { Hearing } from './hearing'
import type { Passage } from './types'

export type Spot = {
  index: number
  change: 'pitch' | 'add' | 'omit'
  proposed: Passage
  // Short comparisons include a neighbouring note on each side if possible.
  before: Passage
  after: Passage
  region: { from: number; to: number }
}

// Fit a single local pulse. The clip can have lead-in and the lesson can
// use a slower tempo and a different key. Do not force a fit through rubato.
function align(points: { beat: number; time: number }[]) {
  const sum = (f: (p: (typeof points)[number]) => number) => points.reduce((s, p) => s + f(p), 0)
  const x = sum((p) => p.time) / points.length
  const y = sum((p) => p.beat) / points.length
  const speed = sum((p) => (p.time - x) * (p.beat - y)) / sum((p) => (p.time - x) ** 2)
  if (!Number.isFinite(speed) || speed < 0.38 || speed > 5) return
  const beatAt = (seconds: number) => y + (seconds - x) * speed
  if (points.some((p) => Math.abs(beatAt(p.time) - p.beat) > 0.13)) return
  return { speed, beatAt }
}

export function oneDifference(t: Passage, heard: Hearing, from: number, to: number): Spot | undefined {
  const { tones } = heard
  const h = t.hits
  const delta = tones.length - h.length
  if (
    !heard.clean ||
    t.kind !== 'synth' ||
    Math.min(tones.length, h.length) < 3 ||
    Math.abs(delta) > 1 ||
    h.some(
      (n, i) => i && (n.beat - h[i - 1].beat < 0.12 || h[i - 1].beat + h[i - 1].length > n.beat + 0.06),
    )
  )
    return

  // Discard one event at a time. The remaining notes must agree on a
  // single pitch shift. Ambiguous, dense or multi-error lines stay manual.
  let found: Spot | undefined
  const count = Math.max(tones.length, h.length)
  for (let index = 0; index < count; index++) {
    if (delta && (!index || index === count - 1)) continue // clipped endings and pickups are ambiguous
    const left = delta > 0 ? h : h.filter((_, i) => i !== index)
    const right = delta < 0 ? tones : tones.filter((_, i) => i !== index)
    if (left.length < 3 || new Set(left.map((n) => n.note)).size < 2) continue
    const shift = left[0].note - right[0].pitch
    if (left.some((n, i) => n.note - right[i].pitch !== shift)) continue
    const fit = align(left.map((n, i) => ({ beat: n.beat, time: right[i].seconds })))
    if (!fit) continue
    const hits = h.map((n) => ({ ...n }))
    if (delta < 0) {
      if (h[index].note === h[index - 1].note || h[index].note === h[index + 1].note) continue
      hits.splice(index, 1)
    } else {
      const sound = tones[index]
      const note = sound.pitch + shift
      if (note < 53 || note > 76) continue
      const beat = fit.beatAt(sound.seconds)
      if (delta === 0) {
        if (h[index].note === note || Math.abs(beat - h[index].beat) > 0.13) continue
        hits[index].note = note
      } else {
        const at = Math.round(beat * 4) / 4
        if (
          note === h[index - 1].note ||
          note === h[index].note ||
          at < h[index - 1].beat + h[index - 1].length - 0.02 ||
          h[index].beat - at < 0.12
        )
          continue
        const length = Math.min(h[index].beat - at, (sound.end - sound.seconds) * fit.speed)
        if (length < 0.08) continue
        hits.splice(index, 0, { beat: at, note, length })
      }
    }
    let proposed: Passage
    try {
      proposed = checkedEdit(t, hits)
    } catch {
      continue
    }
    if (found) return
    // A window in the longer list includes two or three attacks. Removing
    // an event from either list must not shift the two outer anchors.
    const start = Math.max(0, index - 1)
    const end = Math.min(count, index + 2)
    const cut = (p: Passage, stop: number) => {
      const notes = p.hits.slice(start, stop)
      const origin = notes[0].beat
      const beats =
        Math.min(
          p.beats,
          p.hits[stop]?.beat ?? p.beats,
          notes.at(-1)!.beat + Math.max(0.25, notes.at(-1)!.length) + 0.08,
        ) - origin
      return {
        ...p,
        beats,
        hits: notes.map((n) => ({
          ...n,
          beat: n.beat - origin,
          length: Math.min(n.length, origin + beats - n.beat),
        })),
      }
    }
    const stop = end + Math.min(0, delta)
    const region = {
      from: Math.max(from, from + tones[start].seconds - 0.035),
      to: Math.min(to, from + Math.min(tones[stop]?.seconds ?? Infinity, tones[stop - 1].end + 0.075)),
    }
    if (region.to - region.from < 0.2) continue
    found = {
      index,
      change: delta === 0 ? 'pitch' : delta > 0 ? 'add' : 'omit',
      proposed,
      before: cut(t, end - Math.max(0, delta)),
      after: cut(proposed, stop),
      region,
    }
  }
  return found
}
