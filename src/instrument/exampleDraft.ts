import { fitOctave, keyHits, pitchOf } from './register'
import { screenMovie, validVisual, type ScreenSpec } from './movie'
import { emptyStep, fingerTiming, type Grid, type Step } from './sequencers'
import { clamp, inRange, type Voice } from '../lib/music'

export const canEditSteps = (name: string) => ['Pattern', 'Endless', 'Finger'].includes(name)

type Bank = { steps: Grid; swing: number; start: number; size: number }
export type PatternDraft = {
  spec: ScreenSpec
  kind: Voice
  bpm: number
  banks: Bank[]
  limit: number
}

/** A private work surface. Cropping a loop and growing it again restores
 * what was outside the window, until the example is committed. */
export function draftPattern(spec: ScreenSpec): PatternDraft {
  if (!canEditSteps(spec.screen)) throw new Error('This screen has no step editor.')
  const { kind, seq, tempo } = screenMovie({ ...spec, enter: false }).sample(0).state
  const endless = spec.screen === 'Endless'
  const finger = spec.screen === 'Finger'
  const capacity = endless ? 128 : finger ? 32 : 16
  const banks = Array.from({ length: finger ? 2 : 1 }, (_, i) => {
    const { size, swing } = finger ? fingerTiming(seq, i) : seq
    const start = seq.start
    const steps = Array.from({ length: capacity }, (_, j) =>
      j < start || j >= start + size ? emptyStep() : structuredClone(seq.steps[i][j]),
    )
    return { size, swing, start, steps }
  })
  return { spec, kind, bpm: tempo, banks, limit: endless ? 384 : 96 }
}

export const activeSteps = (bank: Bank) => bank.steps.slice(bank.start, bank.start + bank.size)

export function updateBank(draft: PatternDraft, i: number, change: Partial<Bank>) {
  const bank = { ...draft.banks[i], ...change }
  bank.start = draft.spec.screen === 'Pattern' ? clamp(Math.round(bank.start), 0, bank.steps.length - 1) : 0
  bank.size = clamp(Math.round(bank.size), 1, bank.steps.length - bank.start)
  bank.swing = clamp(Math.round(bank.swing), 50, 75)
  return { ...draft, banks: draft.banks.map((old, j) => (i === j ? bank : old)) }
}

export function changeStep(
  draft: PatternDraft,
  bankIndex: number,
  stepIndex: number,
  edit: (prev: Step) => Step,
) {
  const bank = draft.banks[bankIndex]
  const current = bank.steps[stepIndex]
  if (!current) return draft
  const next = edit(current)
  const notes = [
    ...new Set(
      next.notes.filter(
        (n) => Number.isInteger(n) && (draft.kind === 'drum' ? inRange(n) : fitOctave([n]) !== undefined),
      ),
    ),
  ]
  const length = draft.spec.screen === 'Endless' && notes.length ? clamp(Math.round(next.length), 1, 64) : 1
  if (
    bank.steps.reduce((n, s) => n + s.notes.length, 0) - current.notes.length + notes.length >
    draft.limit
  )
    return draft
  return updateBank(draft, bankIndex, {
    steps: bank.steps.map((s, i) => (i === stepIndex ? { notes, length } : s)),
  })
}

export function savePattern(draft: PatternDraft) {
  const { spec, kind, bpm, banks } = draft
  const part = (bank: Bank, prior = spec.hits) => ({
    length: bank.size,
    swing: bank.swing,
    hits: activeSteps(bank).flatMap(({ notes }, i) => {
      const step = i + 1 + bank.start
      const original = prior?.filter((h) => h.step === step) ?? []
      if (
        original.length === notes.length &&
        notes.every((n, j) => n === pitchOf(original[j], spec.octave))
      )
        return original
      return keyHits(notes, step, kind, spec.octave)
    }),
  })
  const result = validVisual({
    ...spec,
    voice: kind,
    bpm: clamp(Math.round(bpm), 35, 260),
    ...part(banks[0]),
    start: spec.screen === 'Pattern' ? banks[0].start + 1 : undefined,
    second: banks[1] ? part(banks[1], spec.second?.hits ?? []) : undefined,
    lengths: spec.screen === 'Endless' ? activeSteps(banks[0]).map((s) => s.length) : undefined,
  })
  if (!result) throw new Error('Invalid sequencer example.')
  return result
}
