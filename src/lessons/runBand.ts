import { z } from '../lib/schema'
import { sameBand } from './returnPair'
import { personalId } from './types'
import { songBand } from './band'
import type { SongRun } from './songRun'
import { beatRound } from './passage'

// A recording owns its actual backing. Store compact note tuples, not
// references to a mutable lesson or instructions for re-fetching a score.
const beat = z.number().min(0).max(2048)
const key = z.int().min(0).max(127)
export const runSchema = z
  .object({
    beats: beat.positive(),
    bar: z.number().min(0.125).max(32),
    level: z.number().min(0).max(1),
    transpose: z.int().min(-36).max(36),
    sections: z
      .array(
        z.object({
          lesson: personalId,
          source: z.int().min(1).max(10000),
          at: beat,
          bars: z.int().min(1).max(32),
        }),
      )
      .min(1)
      .max(257),
    click: z.boolean().optional(),
    selected: z.array(z.int().min(0).max(65535)).max(3).optional(),
    muted: z.boolean().optional(),
    gap: z.int().min(0).max(256).optional(),
    parts: z
      .array(
        z.object({
          role: z.enum(['Drums', 'Melody', 'Chords', 'Bass']),
          program: key,
          hits: z.array(z.tuple([key, beat, beat.positive(), z.number().min(0.001).max(1)])).max(12000),
        }),
      )
      .max(3),
  })
  .refine(
    (v) =>
      v.sections.every(
        (s, i) => Math.abs(s.at + s.bars * v.bar - (v.sections[i + 1]?.at ?? v.beats)) < 0.0001,
      ) &&
      v.sections[0].at === 0 &&
      (v.gap === undefined || v.gap < v.sections.length - 1) &&
      v.parts.every((p) =>
        p.hits.every((h, i) => h[1] + h[2] <= v.beats + 0.0001 && (!i || h[1] >= p.hits[i - 1][1])),
      ),
  )
export type SavedRun = z.infer<typeof runSchema>

export function versionFrom(
  run: SongRun,
  index: number,
  parts: number[],
  level: number,
  gap?: number,
): SavedRun {
  const offset = run.sections[index].at
  const beats = beatRound(run.target.beats - offset)
  return {
    beats,
    bar: run.bar,
    level,
    transpose: run.target.transpose,
    gap: gap !== undefined && gap >= index && gap < run.sections.length - 1 ? gap - index : undefined,
    sections: run.sections
      .slice(index)
      .map(({ lesson, source, at, bars }) => ({ lesson, source, at: beatRound(at - offset), bars })),
    parts: run.parts
      .filter((p) => level > 0 && parts.includes(p.part))
      .flatMap((p) => {
        const hits = p.hits.flatMap((h) => {
          if (h.beat + h.length <= offset || (p.role === 'Drums' && h.beat < offset)) return []
          const at = beatRound(Math.max(0, h.beat - offset))
          const duration = beatRound(Math.min(beats, h.beat + h.length - offset) - at)
          if (duration <= 0) return []
          return [[h.note, at, duration, h.velocity] as [number, number, number, number]]
        })
        return hits.length ? [{ role: p.role, program: p.program, hits }] : []
      }),
  }
}
export function runBand(run: SavedRun) {
  const parts = run.parts.map((p, part) => ({
    role: p.role,
    program: p.program,
    part,
    name: p.role,
    hits: p.hits.map(([note, beat, length, velocity]) => ({ note, beat, length, velocity })),
  }))
  const band = songBand(run, parts)
  if (!band || !run.level) return
  band.level = run.level
  return band
}
// Older takes lack the explicit channel list. Restore them only if
// the same bar order and instruments can be identified.
export function recoverControls(run: SongRun, saved: SavedRun) {
  const from = run.sections.length - saved.sections.length
  if (
    from < 0 ||
    run.bar !== saved.bar ||
    run.target.transpose !== saved.transpose ||
    saved.sections.some(
      (s, i) => s.bars !== run.sections[from + i].bars || s.source !== run.sections[from + i].source,
    )
  )
    return
  const selected =
    saved.selected ??
    run.parts
      .filter((t) => saved.parts.some((p) => p.role === t.role && p.program === t.program))
      .map((p) => p.part)
  if (selected.some((p) => !run.parts.some((t) => t.part === p))) return
  const controls = {
    from,
    leave: saved.gap === undefined ? undefined : from + saved.gap,
    click: saved.click ?? true,
    mix: { level: saved.level, muted: saved.muted ?? !selected.length, parts: selected },
  }
  const check = versionFrom(run, from, controls.mix.muted ? [] : selected, saved.level)
  if (!sameBand(check, saved)) return
  return controls
}
