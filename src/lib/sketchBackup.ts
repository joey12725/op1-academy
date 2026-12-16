import { z } from './schema'
import { moves, type Stem } from '../audio/arrange'
import { sourceKey, type Sketch } from '../studio/workshop'
import type { Recovered } from '../studio/projects'
import { pcmHeader } from '../audio/files'

const bars = z.int().min(1).max(32)
const track = z.int().min(0).max(3)
const curve = z.number().min(0).max(10).optional()
const sections = z
  .array(
    z.object({
      id: z.uuid(),
      name: z.string().max(200),
      bars,
      move: z.enum(Object.keys(moves) as [keyof typeof moves, ...(keyof typeof moves)[]]),
      amount: z.number().min(0).max(128),
      mute: z.array(track).max(4),
      liveEnding: z.literal(true).optional(),
      energy: curve,
      tension: curve,
      note: z.string().max(500).optional(),
    }),
  )
  .min(1)
  .max(12)
  .refine((list) => new Set(list.map((s) => s.id)).size === list.length)
const mission = z.int().min(0).max(5)
const key = z.string().max(200)
const micro = z.string().max(1024)
const result = z.object({
  at: z.number().min(0).max(8640000000000000),
  source: micro,
  hinted: z.boolean(),
  note: micro,
  takeId: z.uuid().optional(),
  mission: mission.optional(),
  turn: micro.optional(),
  action: micro.optional(),
})
const plan = z.object({
  coldSource: key.optional(),
  waiting: z.boolean().optional(),
  lastPerformance: z.uuid().optional(),
  sections,
  aim: micro,
  prediction: micro,
  reflection: micro,
  next: micro,
  mission,
  cues: z.array(z.object({ bar: z.int().min(1).max(999), text: micro })).length(4),
  hidden: z.boolean(),
  attempts: z.array(result).max(5000),
  peeked: z.boolean().optional(),
  turn: micro.optional(),
  action: micro.optional(),
  rating: key.optional(),
  location: z.enum(['hardware', 'tape', 'sketch']).optional(),
})
const field = z.string().regex(/^[0-9a-f]{64}$/)
const layer = z.object({
  name: micro,
  gain: z.number().min(0).max(8).optional(),
  offset: z.number().min(0).max(720).optional(),
  rate: z.int().min(4000).max(192000),
  hash: field,
})
const material = z
  .object({
    source: z.object({
      origin: key,
      name: micro,
      bars,
      start: z.number().min(0).max(720),
      seconds: z.number().positive().max(720),
      hook: z
        .object({
          low: z.union([z.literal(45), z.literal(50), z.literal(52), z.literal(57)]),
          recordedDrums: z.boolean(),
        })
        .optional(),
      stems: z.array(layer).min(1).max(4),
    }),
    plan,
    version: sections.optional(),
  })
  .refine(({ source, plan, version }) =>
    [...plan.sections, ...(version ?? [])].every((s) => s.mute.every((n) => n < source.stems.length)),
  )
export const projectSchema = z.object({
  savedId: z
    .string()
    .regex(/^project:[0-9a-f-]{36}$/)
    .optional(),
  draft: z.boolean(),
  data: material,
})
type Project = z.infer<typeof projectSchema>
export type ProjectSource = { item: Sketch; working: boolean }
export const layerPath = /^layers\/[0-9a-f]{64}\.wav$/
const layerName = (hash: string) => 'layers/' + hash + '.wav'
const hash = async (data: ArrayBuffer) =>
  Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', data)), (b) =>
    b.toString(16).padStart(2, '0'),
  ).join('')
const fingerprint = (data: Project['data']) => hash(new TextEncoder().encode(JSON.stringify(data)).buffer)
const invalid = () => Error('The sketch or one of its layers is incomplete.')
const maxFile = 165 * 1024 * 1024,
  maxTotal = 1900 * 1024 * 1024
const littleEndian = new Uint8Array(new Uint16Array([1]).buffer)[0] === 1

// Preserve the original sample positions, gains and the quiet parts of
// the mix. Each source is an ordinary mono IEEE float WAV with fact data.
function header(frames: number, rate: number) {
  const wave = new Uint8Array(56)
  const base = new Uint8Array(pcmHeader(4 * frames, 1, rate))
  wave.set(base.subarray(0, 36))
  wave.set([102, 97, 99, 116], 36)
  wave.set(base.subarray(36), 48)
  const v = new DataView(wave.buffer)
  v.setUint32(4, frames * 4 + 48, true)
  v.setUint16(20, 3, true)
  v.setUint32(28, rate * 4, true)
  v.setUint16(32, 4, true)
  v.setUint16(34, 32, true)
  v.setUint32(40, 4, true)
  v.setUint32(44, frames, true)
  return wave
}
function check(samples: Float32Array, rate: number) {
  if (!samples.length || samples.byteLength + 56 > maxFile || samples.length > rate * 720) throw invalid()
  for (let i = 0; i < samples.length; i++)
    if (!Number.isFinite(samples[i]) || Math.abs(samples[i]) > 64) throw invalid()
}
function encode({ mono, rate }: Stem) {
  check(mono, rate)
  const bytes = new ArrayBuffer(56 + mono.byteLength)
  new Uint8Array(bytes).set(header(mono.length, rate))
  if (littleEndian) new Float32Array(bytes, 56).set(mono)
  else {
    const view = new DataView(bytes)
    for (let i = 0; i < mono.length; i++) view.setFloat32(56 + i * 4, mono[i], true)
  }
  return bytes
}
function decode(bytes: ArrayBuffer, rate: number) {
  const frames = (bytes.byteLength - 56) / 4
  const viewBytes = new Uint8Array(bytes)
  if (frames < 1 || !Number.isInteger(frames) || !header(frames, rate).every((b, i) => viewBytes[i] === b))
    throw invalid()
  const data = new Float32Array(bytes, 56)
  if (!littleEndian) {
    const view = new DataView(bytes)
    for (let i = 0; i < data.length; i++) data[i] = view.getFloat32(56 + 4 * i, true)
  }
  check(data, rate)
  return data
}
export async function packSketches(
  all: AsyncIterable<ProjectSource> | ProjectSource[],
  add: (name: string, bytes: ArrayBuffer) => void,
  report: (status: string) => void,
) {
  const written = new Set<string>()
  const known = new Map<string, Project>()
  let total = 0
  for await (const { item, working } of all) {
    const { source, plan, version } = item
    report('Packing sketch ' + (known.size + 1) + '…')
    const stems = []
    let size = 0
    for (const stem of source.stems) {
      const bytes = encode(stem)
      const id = await hash(bytes)
      if (!written.has(id)) {
        add(layerName(id), bytes)
        written.add(id)
      }
      size += bytes.byteLength
      stems.push({ name: stem.name, rate: stem.rate, offset: stem.offset, gain: stem.gain, hash: id })
    }
    const model = material.safeParse({
      source: { ...source, origin: sourceKey(source), stems },
      plan,
      version,
    })
    if (!model.success)
      throw Error('Check the sections of “' + source.name + '” or export without sketches.')
    const key = await fingerprint(model.data)
    const old = known.get(key)
    const savedId = working ? undefined : source.id
    if (old) {
      old.savedId ??= savedId
      if (!working) old.draft = false
      continue
    }
    total += size
    if (total > maxTotal || known.size >= 2000)
      throw Error(
        'The editable sketches are too large for one archive. Export just the open sketch or leave sketches out.',
      )
    known.set(key, { data: model.data, savedId, draft: working })
  }
  return Array.from(known.values())
}
export async function unpackSketches(
  records: Project[],
  files: Map<string, Blob>,
  report: (message: string) => void,
) {
  const checked = new Map<string, { mono: Float32Array; rate: number }>()
  const items: Recovered[] = []
  const seen = new Set<string>()
  let total = 0
  for (const { savedId, data } of records) {
    report('Checking sketch ' + (items.length + 1) + ' of ' + records.length + '…')
    const key = await fingerprint(data)
    if (seen.has(key)) throw invalid()
    seen.add(key)
    const stems: Stem[] = []
    for (const { hash: id, ...stem } of data.source.stems) {
      let item = checked.get(id)
      if (!item) {
        const name = layerName(id)
        const file = files.get(name)
        if (!file || file.size > maxFile) throw invalid()
        const bytes = await file.arrayBuffer()
        if ((await hash(bytes)) !== id) throw invalid()
        item = { rate: stem.rate, mono: decode(bytes, stem.rate) }
        checked.set(id, item)
        files.delete(name)
      }
      total += item.mono.byteLength + 56
      if (item.rate !== stem.rate || total > maxTotal) throw invalid()
      stems.push({ ...stem, mono: item.mono })
    }
    const source = { ...data.source, id: savedId ?? 'project:' + crypto.randomUUID(), stems }
    items.push({ fingerprint: key, item: { ...data, source } })
  }
  return items
}
