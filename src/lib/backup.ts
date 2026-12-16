import { projectSchema, layerPath, packSketches, unpackSketches, type ProjectSource } from './sketchBackup'
import { mergeProjects, refreshProjects, type Entry, type Recovered } from '../studio/projects'
import { validHookStem } from '../audio/hookStem'
import { Zip, ZipPassThrough, Unzip } from 'fflate'
import { z } from './schema'
import { runSchema } from '../lessons/runBand'
import { personalId, personalSchema } from '../lessons/types'
import { mergeStudies, afterMerge, exportedStudies } from '../lessons/shelf'
import { packClip, readClip } from './storage'
import { commitTakes, getBook, setBook, type TakeMeta } from './progress'

const MB = 1024 * 1024
const sizeLimit = 1900 * MB
const lesson = z.union([z.string().regex(/^p[1-6]-[1-9]$/), personalId])
const date = z.number().min(0).max(8640000000000000)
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
const note = z.object({
  note: z.int().min(0).max(127),
  time: z.number().min(0).max(400),
  length: z.number().min(0).max(400),
  velocity: z.number().min(0).max(127),
  heldAtStart: z.boolean().optional(),
  origin: z.enum(['midi', 'keys', 'seq']).optional(),
})
const bpm = z.number().min(35).max(260)
const meta = z.object({
  drumStem: z.literal(true).optional(),
  arrangement: z.string().max(200).optional(),
  includesBacking: z.boolean().optional(),
  performance: runSchema.optional(),
  latencyMs: z.number().min(-5000).max(5000).optional(),
  downbeat: z.number().min(-400).max(400).optional(),
  band: z
    .object({
      home: z.int().min(36).max(59).optional(),
      backing: z.enum(['off', 'drums', 'bass', 'both', 'chords']),
      genre: z.int().min(0).max(500),
      chordOffset: z.number().min(0).max(4096).optional(),
      song: z
        .object({
          lesson: personalId,
          parts: z.array(z.int().min(0).max(65535)).max(3),
          level: z.number().min(0).max(1),
          offset: z.number().min(0).max(4096).optional(),
        })
        .optional(),
      grid: z
        .object({
          name: z.string().max(400),
          swing: z.number().min(0).max(100),
          tempo: bpm,
          notes: z.array(z.int().min(0).max(127)).length(7),
          rows: z.array(z.array(z.boolean()).length(16)).length(7),
        })
        .optional(),
    })
    .optional(),
  id: z.uuid(),
  name: z.string().max(300),
  date,
  seconds: z.number().positive().max(400),
  bpm,
  lesson: z.union([lesson, z.enum(['jam', 'album'])]),
  kind: z.enum(['synth', 'drum']),
  studyOctave: z.int().min(-4).max(4).optional(),
  notes: z.array(note).max(100000),
  source: z.enum(['input', 'studio', 'arrangement', 'file']),
  intent: z.string().max(12000),
  guide: z.string().max(300),
  keeper: z.boolean().optional(),
  type: z
    .string()
    .regex(/^audio\/(?:wav|webm|mp4)(?:;\s*codecs=[a-z0-9.," -]+)?$/i)
    .max(150),
  kit: z
    .array(
      z
        .number()
        .int()
        .min(-1)
        .max(127)
        .nullish()
        .transform((v) => v ?? -1),
    )
    .max(128),
  patch: z.string().max(400),
  project: z.int().min(0).max(5).optional(),
  practice: z
    .object({
      beats: z.array(z.number().min(0).max(2048)).max(5000),
      ghost: z.boolean(),
      bar: z.number().positive().max(64).optional(),
      zero: z.number(),
      bpm,
    })
    .optional(),
})
const digest = z.string().regex(/^[\da-f]{64}$/)
const audioPath = /^takes\/\d{5}\.(?:wav|m4a|webm)$/
const drumPath = /^drums\/\d{5}\.wav$/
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
const schema = z.object({
  format: z.literal('OP1 Academy 1'),
  savedAt: date,
  sketches: z.array(projectSchema).max(2000).optional(),
  lessons: z
    .array(personalSchema.omit({ audioRef: true }))
    .max(10000)
    .refine((items) => new Set(items.map((s) => s.id)).size === items.length)
    .optional(),
  journal: z.object({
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
  }),
  recordings: z
    .array(
      z
        .object({
          meta,
          file: z.string().regex(audioPath),
          sha256: digest,
          drums: z.object({ file: z.string().regex(drumPath), sha256: digest }).optional(),
        })
        .refine((item) => !!item.meta.drumStem === !!item.drums && (!item.drums || !!item.meta.band?.home)),
    )
    .max(20000),
})
type Manifest = z.infer<typeof schema>
export type Backup = { book: Manifest; audio: Map<string, Blob>; projects?: Recovered[] }
type Report = (message: string) => void
const hash = async (data: ArrayBuffer) =>
  Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', data)), (v) =>
    v.toString(16).padStart(2, '0'),
  ).join('')
const tooLarge = () => new Error('Choose a smaller selection of takes. One archive holds up to 1.8 GB.')
const invalid = () =>
  new Error('This is not a complete OP1 Academy backup. Choose the original, unmodified ZIP.')
const number = (n: number) => String(n + 1).padStart(5, '0')

/** An ordinary, uncompressed ZIP. No settings, device labels, chat, camera
 * frames, API credentials or ephemeral capture buffers are part of the file. */
export async function packageTakes(
  takes: TakeMeta[],
  report: Report = () => {},
  read = readClip,
  projects?: AsyncIterable<ProjectSource> | ProjectSource[],
) {
  const { history, drafts, lessonId, practices, activity, ear, piece, pieces } = getBook()
  const ids = new Set(takes.map((t) => t.id))
  const manifest: Manifest = {
    format: 'OP1 Academy 1',
    savedAt: Date.now(),
    lessons: exportedStudies(),
    journal: {
      history,
      drafts,
      lessonId,
      practices,
      activity,
      ear,
      piece,
      pieces: pieces.filter((w) => ids.has(w.performance)),
    },
    recordings: [],
  }
  const parts: Blob[] = []
  let length = 0,
    done = false
  const zip = new Zip((error, chunk, final) => {
    if (error) throw error
    length += chunk.length
    if (length > sizeLimit) throw tooLarge()
    parts.push(new Blob([new Uint8Array(chunk)]))
    done = final
  })
  function add(name: string, bytes: ArrayBuffer) {
    const entry = new ZipPassThrough(name)
    zip.add(entry)
    entry.push(new Uint8Array(bytes), true)
  }
  for (const [i, record] of takes.entries()) {
    report('Packing take ' + (i + 1) + ' of ' + takes.length + '…')
    const blob = await read(record.id)
    if (!blob)
      throw new Error(
        'Missing audio for “' +
          record.name +
          '”. Download the available takes individually or filter your selection.',
      )
    const ext = record.type.includes('wav') ? 'wav' : record.type.includes('mp4') ? 'm4a' : 'webm'
    const file = 'takes/' + number(i) + '.' + ext
    const bytes = await blob.arrayBuffer()
    if (bytes.byteLength > 165 * MB || i >= 20000) throw tooLarge()
    add(file, bytes)
    let drums
    if (record.drumStem) {
      const stem = await read('drums:' + record.id)
      const data = await stem?.arrayBuffer()
      if (!data || !validHookStem(data, record.bpm))
        throw Error(
          'The drum part for “' +
            record.name +
            '” is missing or damaged. Download the melody, or exclude this take.',
        )
      const name = 'drums/' + number(i) + '.wav'
      add(name, data)
      drums = { file: name, sha256: await hash(data) }
    }
    manifest.recordings.push({ meta: meta.parse(record), file, sha256: await hash(bytes), drums })
  }
  if (projects) manifest.sketches = await packSketches(projects, add, report)
  const json = new TextEncoder().encode(JSON.stringify(schema.parse(manifest))).buffer
  if (json.byteLength > 40 * MB) throw tooLarge()
  add('academy.json', json)
  add('academy.sha256', new TextEncoder().encode(await hash(json)).buffer)
  zip.end()
  if (!done) throw new Error('Could not finish the backup. Try a smaller selection.')
  return new Blob(parts, { type: 'application/zip' })
}

async function extract(blob: Blob) {
  if (blob.size > sizeLimit) throw tooLarge()
  const files = new Map<string, Blob>()
  const names = new Set<string>()
  const unzip = new Unzip((file) => {
    const name = file.name
    // Never extract paths to disk or decompress arbitrary input.
    if (
      file.compression !== 0 ||
      names.has(name) ||
      names.size >= 48002 ||
      (!audioPath.test(name) &&
        !drumPath.test(name) &&
        !layerPath.test(name) &&
        name !== 'academy.json' &&
        name !== 'academy.sha256')
    )
      throw invalid()
    names.add(name)
    const limit =
      name === 'academy.json'
        ? 40 * MB
        : name === 'academy.sha256'
          ? 64
          : drumPath.test(name)
            ? 2 * MB
            : 165 * MB
    const chunks: Blob[] = []
    let size = 0
    file.ondata = (error, data, final) => {
      if (error || (size += data.length) > limit) throw invalid()
      if (data.length) chunks.push(new Blob([new Uint8Array(data)]))
      if (final) files.set(name, new Blob(chunks))
    }
    file.start()
  })
  const footer = new DataView(await blob.slice(-22).arrayBuffer())
  if (footer.byteLength !== 22 || footer.getUint32(0, true) !== 0x06054b50) throw invalid()
  for (let i = 0; i < blob.size; i += MB) {
    const bytes = await blob.slice(i, i + MB).arrayBuffer()
    unzip.push(new Uint8Array(bytes), i + MB >= blob.size)
  }
  if (files.size !== names.size || files.size !== footer.getUint16(10, true)) throw invalid()
  return files
}
export async function inspectBackup(blob: Blob, report: Report = () => {}): Promise<Backup> {
  report('Checking your archive…')
  try {
    const files = await extract(blob)
    const json = await files.get('academy.json')!.arrayBuffer()
    if ((await hash(json)) !== (await files.get('academy.sha256')?.text())) throw invalid()
    const book = schema.parse(JSON.parse(new TextDecoder().decode(json)))
    const audio = new Map<string, Blob>()
    for (const [i, item] of book.recordings.entries()) {
      report('Checking take ' + (i + 1) + ' of ' + book.recordings.length + '…')
      const clip = files.get(item.file)
      if (!clip?.size || audio.has(item.meta.id) || (await hash(await clip.arrayBuffer())) !== item.sha256)
        throw invalid()
      audio.set(item.meta.id, clip.slice(0, clip.size, item.meta.type))
      files.delete(item.file)
      if (item.drums) {
        const file = files.get(item.drums.file)
        const data = await file?.arrayBuffer()
        if (
          !file ||
          !data ||
          !validHookStem(data, item.meta.bpm) ||
          (await hash(data)) !== item.drums.sha256
        )
          throw invalid()
        audio.set('drums:' + item.meta.id, file.slice(0, file.size, 'audio/wav'))
        files.delete(item.drums.file)
      }
    }
    const projects = book.sketches ? await unpackSketches(book.sketches, files, report) : undefined
    if (files.size !== 2) throw invalid()
    return { book, audio, projects }
  } catch (error) {
    throw blob.size > sizeLimit ? tooLarge() : invalid()
  }
}
export async function restoreBackup({ book, audio, projects }: Backup, imported: Entry[] = []) {
  const staged: Entry[] = []
  const journal = book.journal
  let added = 0
  const encoded = new Map<string, Awaited<ReturnType<typeof packClip>>>()
  for (const [id, clip] of audio) encoded.set(id, await packClip(clip))
  await commitTakes((saved, store) => {
    if (book.lessons?.length) mergeStudies(store, book.lessons)
    if (projects?.length) mergeProjects(store, projects, staged)
    const ids = new Set(saved.map((v) => v.id))
    const keepers = new Set(saved.filter((v) => v.keeper).map((v) => v.lesson))
    const combined = [...saved]
    for (const { meta } of book.recordings) {
      if (ids.has(meta.id)) continue
      const sound = encoded.get(meta.id)
      if (!sound) throw invalid()
      store.put(sound, 'take:' + meta.id)
      if (meta.drumStem) {
        const drums = encoded.get('drums:' + meta.id)
        if (!drums) throw invalid()
        store.put(drums, 'take:drums:' + meta.id)
      }
      const keeper = !!meta.keeper && !keepers.has(meta.lesson)
      if (keeper) keepers.add(meta.lesson)
      combined.push({ ...meta, keeper, device: 'Restored recording' })
      ids.add(meta.id)
      added++
    }
    return combined.sort((a, b) => b.date - a.date)
  })
  if (book.lessons?.length) await afterMerge()
  if (projects?.length) {
    await refreshProjects()
    imported.push(...staged)
  }
  setBook((current) => ({
    piece: current.piece ?? journal.piece,
    pieces: [
      ...current.pieces,
      ...(journal.pieces ?? []).filter((w) => !current.pieces.some((old) => old.id === w.id)),
    ].sort((a, b) => b.finished - a.finished),
    history: { ...journal.history, ...current.history },
    drafts: { ...journal.drafts, ...current.drafts },
    lessonId: Object.keys(current.history).length ? current.lessonId : journal.lessonId,
    practices: Math.max(current.practices, journal.practices),
    activity: Math.max(current.activity, journal.activity),
    ear: current.ear.asked >= journal.ear.asked ? current.ear : journal.ear,
  }))
  return added
}
