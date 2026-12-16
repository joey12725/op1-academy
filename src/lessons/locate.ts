import { secondsAt, type MidiSong, type SongNote } from './midi'
import { inspectLine, type Tone } from './hearing'

export type Location = {
  first: number
  bars: number
  track?: number
  line?: 'low' | 'top'
  basis: 'line' | 'sound'
  shift: number
  seconds: number
}

function barAt(song: MidiSong, beat: number) {
  const bars = song.bars
  let i = 0,
    j = bars.length
  while (j - i > 1) {
    const k = (i + j) >>> 1
    if (bars[k].beat > beat) j = k
    else i = k
  }
  return i
}
function boundedWindow(song: MidiSong, beat: number, last: number) {
  const first = barAt(song, beat)
  const head = song.bars[first]
  let bars = 1
  while (first + bars < song.bars.length && bars < 4) {
    const next = song.bars[first + bars]
    if (next.beat > last + 0.005 || next.meter !== head.meter || next.beat + next.length - head.beat > 32)
      break
    bars++
  }
  return { first, bars }
}

type Found = Location & { cost: number }
function shortList(all: Found[]) {
  const chosen: Location[] = []
  for (const { cost, ...hit } of all.sort(
    (a, b) => Math.round(a.cost * 1e6) - Math.round(b.cost * 1e6) || a.first - b.first,
  )) {
    if (chosen.some((v) => v.first === hit.first && v.track === hit.track)) continue
    chosen.push(hit)
    if (chosen.length === 3) break
  }
  return chosen
}
function edgeNotes(notes: SongNote[], edge: 'low' | 'top') {
  const line: SongNote[] = []
  for (const n of notes) {
    const v = line.at(-1)
    if (!v || n.beat - v.beat >= 0.06) line.push(n)
    else if (n.beat === v.beat && (edge === 'top' ? n.note > v.note : n.note < v.note))
      line[line.length - 1] = n
  }
  return line
}

// Find a short monophonic line regardless of the original register, key
// or a uniform change of tempo. Equal pitches alone are too ambiguous.
export function findLine(song: MidiSong, line: Tone[]) {
  const query = line.slice(0, 20)
  const size = query.length
  if (size < 4 || new Set(query.map((n) => n.pitch)).size < 3) return []
  const length = query[size - 1].seconds - query[0].seconds
  if (length < 0.4) return []
  const found: Found[] = []
  for (const [track, part] of song.parts.entries()) {
    if (part.drum || part.notes.length < size) continue
    const top = edgeNotes(part.notes, 'top')
    for (const direction of ['top', 'low'] as const) {
      if (direction === 'low' && top.length === part.notes.length) break
      const notes = direction === 'top' ? top : edgeNotes(part.notes, 'low')
      const starts = notes.map((n) => secondsAt(song.tempo, n.beat))
      for (let i = 0; i <= notes.length - size; i++) {
        const right = notes[i + size - 1]
        const duration = starts[i + size - 1] - starts[i]
        const rate = duration / length
        if (rate < 0.45 || rate > 2.3) continue
        const shift = notes[i].note - query[0].pitch
        let error = 0,
          timing = 0
        for (let k = 1; k < size; k++) {
          error += Math.min(3, Math.abs(notes[i + k].note - query[k].pitch - shift))
          if (error > size * 0.21) break
          const expected = (query[k].seconds - query[0].seconds) * rate
          timing += Math.abs(starts[i + k] - starts[i] - expected)
        }
        const relative = timing / duration
        if (error > size * 0.21 || relative > 0.24) continue
        const cost =
          error / size +
          relative * 0.6 +
          Math.abs(Math.log(rate)) * 0.06 +
          Math.min(6, Math.abs(shift)) * 0.002 +
          (shift % 12 === 0 ? 0 : 0.024)
        const window = boundedWindow(song, notes[i].beat, right.beat)
        const end = song.bars[window.first + window.bars - 1]
        if (right.beat >= end.beat + end.length) continue
        found.push({
          ...window,
          basis: 'line',
          track,
          line: direction,
          shift: shift % 12,
          seconds: starts[i],
          cost,
        })
      }
    }
  }
  return shortList(found)
}

// Compare short pitch-class profiles instead of trying to separate stems.
// A 256 ms Hann window resolves lower notes better than a short onset
// window. Discard the noise floor and keep spectral peaks, folding octaves.
const hop = 0.125
const rate = 6000,
  size = 1536,
  low = 32,
  high = 95
const factors = Float64Array.from(
  { length: high - low + 1 },
  (_, i) => 2 * Math.cos((2 * Math.PI * 440 * 2 ** ((low + i - 69) / 12)) / rate),
)
const hann = Float32Array.from(
  { length: size },
  (_, i) => 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / (size - 1)),
)
function unit(a: Float32Array) {
  let sum = 0
  for (const k of a) sum += k * k
  if (sum > 1e-12) {
    const r = 1 / Math.sqrt(sum)
    for (let i = 0; i < a.length; i++) a[i] *= r
  }
  return a
}
function audioProfile(samples: Float32Array, at: number) {
  const frame = new Float32Array(size)
  const energy = new Float32Array(factors.length)
  for (let k = 0; k < size; k++) {
    const start = (at + k - size / 2) * 4
    if (start >= 0 && start + 3 < samples.length)
      frame[k] =
        (samples[start] + samples[start + 1] + samples[start + 2] + samples[start + 3]) * 0.25 * hann[k]
  }
  for (let k = 0; k < energy.length; k++) {
    const a = factors[k]
    let q = 0,
      prev = 0
    for (let j = 0; j < frame.length; j++) {
      const next = frame[j] + a * q - prev
      prev = q
      q = next
    }
    energy[k] = Math.max(0, q * q + prev * prev - a * q * prev)
  }
  const pc = new Float32Array(12)
  const peak = Math.max(...energy)
  if (peak < 0.02) return pc
  for (let k = 1; k < energy.length - 1; k++) {
    if (energy[k] >= peak * 0.024 && energy[k] > energy[k - 1] && energy[k] >= energy[k + 1]) {
      const i = (low + k) % 12
      pc[i] = Math.max(pc[i], (energy[k] / peak) ** 0.35)
    }
  }
  return unit(pc)
}

function scoreProfiles(song: MidiSong) {
  const total = Math.ceil(song.seconds / hop)
  if (!Number.isFinite(total) || total < 1 || total > 14400) return
  const spectrum = Array.from({ length: total }, () => new Float32Array(12))
  let writes = 0
  for (const p of song.parts) {
    if (p.drum) continue
    for (const n of p.notes) {
      const a = secondsAt(song.tempo, n.beat) / hop
      const b = Math.min(total, secondsAt(song.tempo, n.beat + n.length) / hop)
      for (let j = Math.floor(a); j < b; j++) {
        if (++writes > 4000000) return
        const bin = n.note % 12
        const velocity = Math.min(1, Math.sqrt(n.velocity / 90))
        const level = velocity * Math.sqrt(Math.min(j + 1, b) - Math.max(j, a))
        spectrum[j][bin] = Math.max(spectrum[j][bin], level)
      }
    }
  }
  return spectrum.map(unit)
}

// Use evenly sampled anchors to narrow the search, then score every
// frame for a handful of offsets and tempo ratios. No video time or pitch
// label is ever inferred from an arrangement's title.
function mixedPassage(song: MidiSong, pcm: Float32Array) {
  const frames = Math.min(96, Math.floor(pcm.length / 24000 / hop))
  if (frames < 14) return []
  const score = scoreProfiles(song)
  if (!score) return []
  const query = Array.from({ length: frames }, (_, i) =>
    audioProfile(pcm, Math.round((i + 0.5) * rate * hop)),
  )
  const active = query.map((v, i) => ({ v, i })).filter(({ v }) => v.some((x) => x > 0))
  if (active.length < Math.max(10, frames * 0.4)) return []
  const peaks = new Set(active.map(({ v }) => v.indexOf(Math.max(...v))))
  if (peaks.size < 3) return []
  const avg = new Float32Array(12)
  for (const { v } of active) for (let i = 0; i < 12; i++) avg[i] += v[i] / active.length
  if (Math.hypot(...avg) > 0.92) return []
  const queryMotion = 1 - Math.hypot(...avg) ** 2
  const anchors = Array.from({ length: 9 }, (_, i) => active[Math.floor(((i + 0.5) * active.length) / 9)])
  const candidates: { at: number; speed: number; shift: number; rank: number }[] = []
  for (const speed of [1, 0.96, 1.04, 0.9, 1.1, 0.8, 1.25]) {
    const offsets = anchors.map(({ i }) => Math.round(i * speed))
    const max = score.length - offsets.at(-1)!
    const best: { at: number; speed: number; shift: number; rank: number }[] = []
    for (let shift = 0; shift < 12; shift++) {
      for (let at = 0; at < max; at++) {
        let value = 0
        for (let k = 0; k < offsets.length; k++) {
          const v = anchors[k].v,
            q = score[at + offsets[k]]
          for (let p = 0; p < 12; p++) value += v[p] * q[(p + shift) % 12]
        }
        const rank = value / anchors.length - (shift ? 0.035 : 0)
        if (rank < 0.48 || (best.length === 14 && best[13].rank >= rank)) continue
        best.push({ at, speed, shift, rank })
        best.sort((a, b) => b.rank - a.rank)
        if (best.length > 14) best.pop()
      }
    }
    candidates.push(...best)
  }
  const found: Found[] = []
  const meanScore = new Float64Array(12)
  for (const c of candidates) {
    for (const speed of [c.speed, c.speed - 0.025, c.speed + 0.025]) {
      for (let at = Math.max(0, c.at - 1); at <= c.at + 1; at++) {
        let similar = 0,
          changes = 0,
          power = 0
        meanScore.fill(0)
        for (const { v, i } of active) {
          const q = score[at + Math.round(i * speed)]
          if (!q) continue
          for (let p = 0; p < 12; p++) {
            const s = q[(p + c.shift) % 12]
            similar += v[p] * s
            changes += (v[p] - avg[p]) * s
            meanScore[p] += s
            power += s * s
          }
        }
        similar /= active.length
        changes /= active.length
        if (similar < 0.55 || changes < 0.1) continue
        const scoreMotion = power / active.length - (Math.hypot(...meanScore) / active.length) ** 2
        if (scoreMotion < 0.025) continue
        const rho = changes / Math.sqrt(queryMotion * scoreMotion)
        const seconds = (at + active[0].i * speed) * hop
        const last = seconds + Math.max(0, (active.at(-1)!.i - active[0].i) * speed * hop - 0.08)
        const startBar = Math.max(
          0,
          song.bars.findLastIndex((b) => secondsAt(song.tempo, b.beat) <= seconds + 0.1),
        )
        const endBar = Math.max(
          startBar,
          song.bars.findLastIndex((b) => secondsAt(song.tempo, b.beat) <= last),
        )
        const basis = song.bars[startBar]
        const { first, bars } = boundedWindow(song, basis.beat, song.bars[endBar].beat)
        const cost =
          1 - 0.45 * similar - 0.55 * rho + Math.abs(Math.log(speed)) * 0.03 + (c.shift ? 0.02 : 0)
        // A common key or a long held chord can produce high raw
        // similarity even in unrelated recordings. Require changes in
        // both signals to correlate, especially on short excerpts.
        if (rho < (active.length < 36 ? 0.61 : 0.535) || cost > 0.34) continue
        found.push({ first, bars, basis: 'sound', shift: c.shift, seconds, cost })
      }
    }
  }
  if (!found.length) return []
  const best = Math.min(...found.map((r) => r.cost))
  return shortList(found.filter((r) => r.cost < best + 0.065))
}
export function findPassage(song: MidiSong, pcm: Float32Array) {
  if (!song.parts.length || !song.bars.length || pcm.length < 12000 || pcm.length > 720000) return []
  const heard = inspectLine(pcm)
  if (heard.clean) {
    const matches = findLine(song, heard.tones)
    if (matches.length) return matches
  }
  return mixedPassage(song, pcm)
}
