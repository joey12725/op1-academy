import { drumEngines, engines } from '../instrument/patches'
import { meterPattern } from '../lib/meter'
import { z } from '../lib/schema'
import { readVisual } from '../instrument/displayProtocol.mjs'
import { partRoles } from './midi'
import { recipes } from '../course/recipes'

const line = (n = 450) => z.string().trim().min(1).max(n)
export const personalId = z
  .string()
  .regex(/^my-[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/)
export const isPersonalId = (id: string) => id.startsWith('my-') && personalId.safeParse(id).success
const stamp = z.int().min(1).max(8640000000000000)
const time = z.number().min(0).max(864000)
const voice = z.enum(['drum', 'synth'])
const note = z.object({
  note: z.int().min(53).max(76),
  beat: z.number().min(0).max(32),
  length: z.number().min(0.015625).max(32),
  velocity: z.number().min(0.01).max(1).optional(),
  // Beats and MIDI numbers from a score, never guesses from a recording.
  sourceBeat: z.number().min(0).max(32).optional(),
  sourcePitch: z.int().min(0).max(127).optional(),
})
// Store a reference to the local sound library, never the preset or its audio.
const factorySound = z
  .object({
    name: z.string().regex(/^[a-z0-9 -]{1,13}$/),
    engine: z.enum([...engines, ...drumEngines]),
    keys: z
      .array(z.int().min(0).max(23))
      .length(24)
      .refine((k) => new Set(k).size === 24)
      .optional(),
  })
  .optional()
export const passage = z
  .object({
    kind: voice,
    meter: z.string().regex(meterPattern).optional(),
    beats: z.number().min(0.25).max(32),
    hits: z.array(note).min(1).max(96),
    bpm: z.int().min(35).max(220),
    octave: z.int().min(-4).max(4),
    transpose: z.int().min(-36).max(36).default(0),
    patch: z.int().min(0).max(15),
    factory: factorySound,
    alternate: z.int().min(0).max(15),
  })
  .refine(
    (p) =>
      (!p.factory ||
        (p.kind === 'drum'
          ? p.factory.engine === 'Drum' || p.factory.engine === 'D-Box'
          : !p.factory.keys && p.factory.engine !== 'Drum' && p.factory.engine !== 'D-Box')) &&
      p.hits.every(
        (h, i) =>
          h.beat < p.beats && h.beat + h.length <= p.beats + 1e-5 && (!i || p.hits[i - 1].beat <= h.beat),
      ) &&
      (p.kind === 'synth'
        ? p.patch !== 10 && p.alternate !== 10
        : p.octave === 0 && p.patch < 8 && p.alternate < 8),
  )
export type Passage = z.infer<typeof passage>
// A few parts of these bars only, in the score's key. They never need to
// fit on the live keyboard and never become practice targets.
export const companion = z
  .object({
    part: z.int().min(0).max(65535),
    name: line(180),
    role: z.enum(['Melody', 'Drums', 'Bass', 'Chords']),
    program: z.int().min(0).max(127),
    hits: z
      .array(
        z.object({
          beat: z.number().min(0).lt(32),
          length: z.number().positive().max(32),
          note: z.int().min(0).max(127),
          velocity: z.number().min(0.001).max(1),
        }),
      )
      .min(1)
      .max(192),
  })
  .refine((p) =>
    p.hits.every((h, i) => h.beat + h.length <= 32.00001 && (!i || p.hits[i - 1].beat <= h.beat)),
  )
export type Companion = z.infer<typeof companion>
// A score locator is enough to reopen the exact track. The original file
// stays in memory in this tab and never becomes part of the lesson backup.
const scorePlan = z.object({
  digest: z.string().regex(/^[0-9a-f]{64}$/),
  track: z.int().min(0).max(65535),
  total: z.int().min(1).max(10000),
  reduction: z.enum(['top', 'low', 'full', 'core']),
  grid: z.union([z.literal(0), z.literal(2), z.literal(3), z.literal(4)]),
  // Starting key from the original score to this part's 24 physical keys.
  keys: z.int().min(-127).max(127),
  // Derived lessons may start from a previously transposed backing part.
  offset: z.int().min(-127).max(127),
  // Names of silent tracks can be recovered from the score. Do not
  // save their whole contents or lose them when an exercise moves on.
  players: z.array(z.int().min(0).max(65535)).max(3).optional(),
  fixedBand: z.boolean().optional(),
})
export type ScorePlan = z.infer<typeof scorePlan>
const join = z.object({
  previous: personalId.optional(),
  barsA: z.int().min(1).max(31),
  barB: z.int().min(1).max(10000),
  repeated: z.boolean(),
})
export const sourceSchema = z.object({
  focus: z
    .object({
      role: z.enum(['Melody', 'Bass', 'Drums', 'Chords', 'Sound', 'Arrangement']),
      idea: line(520),
      basis: z.enum(['heard', 'seen', 'both']),
    })
    .optional(),
  scorePlan: scorePlan.optional(),
  join: join.optional(),
  companions: z
    .array(companion)
    .min(1)
    .max(3)
    .refine((parts) => new Set(parts.map((p) => p.part)).size === parts.length)
    .optional(),
  kind: z.enum(['request', 'song', 'midi', 'score', 'clip', 'youtube']),
  title: line(220),
  // An independently chosen comparison point on YouTube. Its playhead
  // has no relationship to bar numbers or time in a community score.
  bookmark: z
    .object({ video: z.string().regex(/^[\w-]{11}$/), at: z.number().min(0).max(360000) })
    .optional(),
  artist: line(140).optional(),
  video: z
    .string()
    .regex(/^[\w-]{11}$/)
    .optional(),
  // Public catalog IDs are resolved only against known music sites.
  catalog: z
    .object({
      kind: z.enum(['bitmidi', 'score']),
      id: z.int().positive().max(100000000),
      page: z
        .string()
        .regex(/^[\w()-]{1,240}$/)
        .optional(),
      credit: line(160).optional(),
    })
    .optional(),
  bpm: z.number().min(0.1).max(60000000).optional(),
  meter: line(16).optional(),
  part: line(200).optional(),
  program: z.int().min(0).max(127).optional(),
  bar: z.int().min(1).max(10000).optional(),
  bars: z.int().min(1).max(32).optional(),
  start: time.optional(),
  end: time.optional(),
  anchors: z.array(time).max(33).optional(),
  reference: z
    .object({
      drum: z.boolean(),
      seconds: z.number().positive().max(180),
      notes: z
        .array(
          z.object({
            note: z.int().min(0).max(127),
            at: z.number().min(0).max(180),
            gate: z.number().positive().max(180),
            level: z.number().min(0).max(1),
          }),
        )
        .min(1)
        .max(192),
    })
    .optional(),
  audio: z.boolean().optional(),
  keyed: z.boolean().optional(),
  region: z
    .object({ from: z.number().min(0).max(30), to: z.number().positive().max(30) })
    .refine((v) => v.from < v.to)
    .optional(),
  frames: z.array(time).max(16).optional(),
  inspections: z
    .array(
      z
        .object({
          center: z.number().min(0).max(30),
          from: z.number().min(0).max(30),
          to: z.number().min(0).max(30),
          count: z.int().positive().max(18),
        })
        .refine((r) => r.from <= r.center && r.center <= r.to && r.to - r.from <= 2.001 && r.to > r.from),
    )
    .max(2)
    .optional(),
  changes: z.array(line(260)).max(16).default([]),
})
export type LessonSource = z.infer<typeof sourceSchema>
export const outlineSchema = z.object({
  title: line(120),
  idea: line(800),
  listen: line(),
  tryIt: line(650),
  takeA: line(650),
  takeB: line(650),
  skill: line(120),
  identity: line(),
  patchWhy: line(),
  transfer: line(),
  adaptation: line(600),
  recipe: z.enum(Object.keys(recipes) as [keyof typeof recipes, ...(keyof typeof recipes)[]]),
  genre: z.int().min(0).max(11),
})
export type Outline = z.infer<typeof outlineSchema>
const visual = z.unknown().transform((v, ctx) => {
  const screen = readVisual(v, Object.keys(recipes))
  if (screen) return screen
  ctx.addIssue({ code: 'custom', message: 'Choose a supported OP-1 screen.' })
  return z.NEVER
})
export const workSchema = z.object({
  author: z.enum(['Astra', 'Local']),
  role: z.enum(partRoles),
  source: sourceSchema,
  target: passage,
  outline: outlineSchema,
  screens: z.array(visual).max(5),
})
export type StudyWork = z.infer<typeof workSchema>
export const personalSchema = workSchema.extend({
  schema: z.literal(1),
  id: personalId,
  family: personalId,
  prior: personalId.optional(),
  version: z.int().min(1).max(10000),
  savedAt: stamp,
  archived: z.boolean().optional(),
  matchedAt: stamp.optional(),
  undo: z
    .object({
      author: z.enum(['Local', 'Astra']),
      outline: outlineSchema,
      screens: z.array(visual).max(5),
      changes: z.array(line(260)).max(16),
      patch: z.int().min(0).max(15),
      factory: factorySound,
      alternate: z.int().min(0).max(15),
      bpm: z.int().min(35).max(220),
    })
    .optional(),
  // Reference clips are separate local media, excluded from backups.
  audioRef: z.uuid().optional(),
})
export type PersonalStudy = z.infer<typeof personalSchema>
export function evidence(s: StudyWork) {
  const src = s.source
  const count = (src.frames?.length ?? 0) + (src.inspections ?? []).reduce((n, f) => n + f.count, 0)
  if (src.keyed) return 'Your key presses' + (src.audio ? ' · heard audio' : '')
  if (src.kind === 'midi' || src.kind === 'score') {
    return (
      (src.kind === 'midi' ? 'MIDI arrangement' : 'Community score') +
      (src.audio ? ' · Heard audio' : '') +
      (src.frames?.length ? ' · ' + count + ' stills' : '')
    )
  }
  if (src.audio && src.frames?.length) return 'Heard audio · ' + count + ' video frames'
  if (src.audio) return 'Heard audio'
  if (src.frames?.length) return 'Frames only · no audio'
  if (src.changes.some((c) => c.startsWith('Pitch estimate'))) return 'Local pitch estimate · no audio sent'
  if (src.kind === 'youtube') return 'From your description · video unseen'
  if (src.kind === 'song') return 'Title only · original exercise'
  return 'Original exercise'
}
export const studyTempo = (s: StudyWork) =>
  s.source.changes.includes('Practice tempo changed.')
    ? s.target.bpm
    : Math.min(s.target.bpm, Math.max(60, Math.round(s.target.bpm * 0.72)))
export function needsEarCheck(s: StudyWork) {
  return (
    !s.source.keyed &&
    (!!s.source.audio ||
      !!s.source.frames?.length ||
      s.source.changes.some((c) => c.startsWith('Pitch estimate')))
  )
}
export function publicLink(src: LessonSource) {
  if (src.video)
    return 'https://www.youtube.com/watch?v=' + src.video + '&t=' + Math.floor(src.start ?? 0) + 's'
  const c = src.catalog
  if (c?.kind === 'score') return 'https://onlinesequencer.net/' + c.id
  if (c?.kind === 'bitmidi')
    return 'https://bitmidi.com/' + (c.page ?? 'search?q=' + encodeURIComponent(src.title))
}
