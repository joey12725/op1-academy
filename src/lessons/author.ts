import { inspectClipMovement, type CloseLook, type Inspector } from './movement'
import { keepScreens, type ChatExample } from './fromChat'
import { useVisual } from '../instrument/preferences'
import { api } from '../lib/teacher'
import type { ScreenSpec } from '../instrument/movie'
import { dataURL, type CameraFrame } from '../audio/signal'
import type { Heard } from './hearing'
import { type PartRole } from './midi'
import { type LessonSource, type Passage, type StudyWork, type Outline, workSchema } from './types'
import { adapt } from './passage'
import { removeLinks } from './request'

export type Prepared = {
  source: LessonSource
  example?: ChatExample['words']
  screens?: ScreenSpec[]
  target?: Passage
  audio?: Blob
  frames?: CameraFrame[]
  watch?: Inspector
  observations?: Heard[]
  // Session-only comparison media. Kept separately if the student opts in.
  narrow?: (idea: Focus, signal: AbortSignal) => Promise<import('./media').ExcerptData>
  confirm?: (idea: Focus, preview: import('./media').ExcerptData) => void
  keepPictures?: boolean
  preview?: Blob
  keep?: boolean
}
export type Focus = NonNullable<LessonSource['focus']> & { from: number; to: number }
type Reply = {
  outline: Outline
  screens: ScreenSpec[]
  patch?: number
  alternate?: number
  region?: LessonSource['region']
  phrase?: { bpm: number; beats: number; hits: { note: number; length: number; beat: number }[] }
}
function previewSeconds(prepared: Prepared) {
  // Previews are local 24 kHz mono PCM16 excerpts.
  if (!prepared.preview || !(prepared.audio || prepared.frames?.length)) return
  return Math.min(30, (prepared.preview.size - 44) / 48000)
}
export type Plan = {
  question: string
  role: PartRole
  prepared: Prepared
  prior?: StudyWork
  status?: (center: number, count: number) => void
  viewed?: (looks: CloseLook[]) => void
}
async function send<T>(
  { question, role, prepared, prior, status, viewed }: Plan,
  signal: AbortSignal,
  listen = false,
) {
  const { source, target, audio, frames, observations } = prepared
  // Only the reviewed portion is transferred. URLs, video files, catalog
  // metadata and the other instruments in a MIDI arrangement stay local.
  const text =
    removeLinks(question) ||
    'Show me how to play this ' + role.toLowerCase() + ' part and make a variation.'
  const request = {
    action: listen ? 'listen' : prior ? 'revise' : 'create',
    question: text,
    example: prepared.example,
    noteNames: useVisual.getState().accidentals,
    role,
    source: {
      kind: source.kind,
      title: source.title,
      focus: prior ? undefined : source.focus,
      duration: previewSeconds(prepared),
      artist: source.artist,
      part: source.part,
      bar: source.bar,
      bars: source.bars,
      meter: source.meter,
      program: source.program,
      bpm: source.bpm,
      changes: source.changes,
    },
    target: target
      ? {
          ...target,
          factory: undefined,
          hits: target.hits.map(({ note, beat, length, velocity }) => ({ note, beat, length, velocity })),
        }
      : undefined,
    prior: prior?.outline,
    frames,
    ...(audio ? { audio: await dataURL(audio), observations } : {}),
  }
  signal.throwIfAborted()
  if (!prepared.watch || prior || !frames?.length || !audio)
    return { result: await api<T>('lesson', request, signal), looks: [] }
  const response = await inspectClipMovement<T>(
    prepared.watch,
    (watch) => api('lesson', { ...request, watch }, signal),
    signal,
    status,
  )
  viewed?.(response.looks)
  return response
}
export const explore = (request: Plan, signal: AbortSignal) =>
  send<{ focuses: Focus[] }>(request, signal, true).then((r) => r.result)
export async function author(request: Plan, signal: AbortSignal) {
  const { role, prepared, prior } = request
  const { result, looks } = await send<Reply>(request, signal)
  signal.throwIfAborted()
  const written = prepared.target
    ? { target: prepared.target, changes: [] }
    : result.phrase && adapt({ role, ...result.phrase })
  if (!written) throw Error('Try asking for a short part with fewer notes.')
  const source = prior?.source ?? {
    ...prepared.source,
    audio: !!prepared.audio,
    region: prepared.source.region ?? result.region,
    frames: prepared.frames?.map((f) => f.seconds),
    inspections: looks.length
      ? looks
          .filter((v) => v.frames.length)
          .map((v) => ({ center: v.center, from: v.from, to: v.to, count: v.frames.length }))
      : undefined,
    changes: [...prepared.source.changes, ...written.changes],
  }
  const target = { ...written.target }
  if (!prior) {
    target.patch = result.patch ?? target.patch
    target.alternate = result.alternate ?? target.alternate
    if (target.alternate === target.patch) target.alternate = target.patch === 0 ? 1 : 0
  }
  const work = workSchema.safeParse({
    author: 'Astra',
    role,
    source,
    target,
    outline: result.outline,
    screens: keepScreens(prepared.screens, result.screens),
  })
  if (!work.success)
    throw Error('This plan needs a shorter passage or a different sound. Your selection is still here.')
  return work.data
}
