import { screenGroups } from './displayProtocol.mjs'
import { seqTick } from './sequencers'
import { boxVoice, type Patch } from './patches'
import { keyIndex } from '../lib/music'
import { screenMovie, type Movie } from './movie'

export type ScreenNote = {
  at: number
  note: number
  gate: number
  strength: number
  patch: Patch
  buffer?: AudioBuffer
  track?: number
  glide?: number[]
  fromNote?: number
  legato?: boolean
}
export const hasDeckAudio = (movie: Movie) =>
  !movie.performance &&
  !!movie.request &&
  [...screenGroups.Recording, ...screenGroups.Mixer].includes(movie.request.screen)
export function canHear(movie: Movie) {
  if (movie.performance) return movie.performance.length > 0
  if (hasDeckAudio(movie)) return true
  if (movie.request?.screen === 'Clock') return false
  return Boolean(
    movie.request &&
    (movie.targets ||
      ['FX off', 'LFO off', 'Finger', 'Pattern', 'Endless', 'Sketch', 'Arpeggio', 'Tombola'].includes(
        movie.request.screen,
      )) &&
    movie.guide !== 'mix',
  )
}

/** The event list lives on the same time axis as the movie. In particular
 * playing a second Finger key changes which banks sound, not their phase. */
export function screenScore(view: Movie) {
  if (view.performance) return view.performance
  const events: ScreenNote[] = []
  if (!view.request) return events
  const movie = screenMovie(view.request, view.startingPatch)
  const m = movie.sample(0).state
  const q = 60 / m.tempo
  const add = (at: number, note: number, gate: number, strength = 0.8, patch = m.patch) => {
    if (at >= movie.duration - 1e-6) return
    events.push({ at, note, gate, strength, patch })
  }
  if (movie.entry && movie.run && movie.playAt !== undefined) {
    for (const step of movie.entry) {
      if (step.kind === 'keys')
        for (const note of step.notes) add(step.contact, note, step.lift - step.contact)
    }
    const start = movie.playAt
    for (const note of screenScore({ ...movie.run, request: { ...view.request, enter: false } }))
      events.push({ ...note, at: start + note.at })
  } else if (m.page === 'seq') {
    const seq = m.seq
    if (seq.name === 'Finger') {
      for (let i = 0; i < Math.round((movie.duration * 4) / q); i++) {
        const t = (i * q) / 4
        movie.sample(t + 0.00001)
        const beat = seqTick(seq, i, m.fingerTriggers ?? [])
        beat.notes.forEach((n, j) =>
          add(t + (beat.offsets?.[j] ?? 0) * q, n, (beat.gates?.[j] ?? beat.gate) * q),
        )
      }
    } else if (movie.pulses) {
      for (const { at, event } of movie.pulses)
        event.notes.forEach((n, i) => add(at, n, (event.gates?.[i] ?? event.gate) * q))
    } else if (seq.name === 'Sketch') {
      movie.sample(movie.duration - 0.0001)
      const step = q / 2 ** seq.rate
      const lead = movie.duration - 64 * step
      for (let i = 0; i < 64; i++) {
        const ev = seqTick(seq, i, [])
        ev.notes.forEach((n, j) =>
          events.push({
            at: lead + i * step,
            note: n,
            gate: (ev.gates[j] ?? ev.gate) * q,
            strength: 0.7,
            patch: m.patch,
            glide: ev.pitchPaths?.[j],
          }),
        )
      }
    } else {
      for (let i = 0; i < 600; i++) {
        movie.sample((i + 0.1) / 100)
        for (const b of seq.balls) if (b.flash === 1) add(i / 100, b.note, 0.18, b.force ?? 0.56)
      }
    }
  } else if (m.page === m.kind && !m.browser) {
    for (const { at, gate } of movie.strikes ?? [0, 1.6, 3.2].map((at) => ({ at, gate: 1.02 }))) {
      movie.sample(at)
      const patch = structuredClone(m.patch)
      if (patch.engine === 'D-Box')
        Object.assign(boxVoice(patch, keyIndex(m.current)), structuredClone(m.dbox))
      if (movie.title === 'Play mode') {
        const root = m.current,
          fifth = root - 12 * (m.octave ?? 0) > 69 ? root - 5 : root + 7
        // Overlap keys. Poly keeps both attacks, Mono cuts the held voice,
        // Legato continues it without a new attack. Unison thickens one note.
        add(at, root, patch.play === 'Mono' || patch.play === 'Unison' ? 0.56 : 1.22, 0.64, patch)
        events.push({
          at: at + 0.56,
          note: fifth,
          gate: 0.66,
          strength: 0.64,
          patch,
          fromNote: root,
          legato: patch.play === 'Legato',
        })
      } else add(at, m.current, gate, 0.74, patch)
    }
  }
  return events.sort((a, b) => a.at - b.at)
}
