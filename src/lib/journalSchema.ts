import { z } from './schema'
import { personalId } from '../lessons/types'
export const lesson = z.union([z.string().regex(/^p[1-6]-[1-9]$/), personalId])
export const date = z.number().min(0).max(8640000000000000)
const count = z.int().min(0).max(100_000_000)
const mark = z.object({
  revisit: z
    .object({
      at: date,
      note: z.string().max(1500),
      reminder: z.boolean(),
      again: z.boolean(),
      evidence: z.enum(['recording', 'self']).optional(),
      takeId: z.uuid().optional(),
    })
    .optional(),
  transfer: date.optional(),
  guided: date.optional(),
  ear: date.optional(),
  created: date.optional(),
  recall: date.optional(),
  last: date.optional(),
  finished: date.optional(),
  attempts: count.optional(),
  bestSpread: z.number().nonnegative().optional(),
  confidence: z.enum(['again', 'ready']).optional(),
  reflection: z.string().max(2500).optional(),
})
const plan = z.object({
  id: z.uuid(),
  started: date,
  name: z.string().max(90),
  stage: z.int().min(0).max(4),
  constraint: z.int().min(0).max(7),
  goal: z.string().max(250),
  source: z.uuid().optional(),
  move: z.string().max(250),
  material: z.uuid().optional(),
  performance: z.uuid().optional(),
  reflection: z.string().max(250),
  origin: z.enum(['hardware', 'virtual', 'mixed', 'unknown']),
  next: z.string().max(250),
})
export const journalSchema = z.object({
  piece: plan.optional(),
  pieces: z
    .array(plan.extend({ finished: date, performance: z.uuid() }))
    .max(20000)
    .optional(),
  history: z.record(lesson, mark),
  drafts: z.record(lesson, z.string().max(2500)),
  lessonId: lesson,
  practices: count,
  activity: z.number().nonnegative(),
  ear: z.object({ asked: count, right: count }),
})
