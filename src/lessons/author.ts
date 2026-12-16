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
  target?: Passage
  audio?: Blob
  frames?: CameraFrame[]
  observations?: Heard[]
  // Session-only comparison media. Kept separately if the student opts in.
  preview?: Blob
  keep?: boolean
}
export type Focus = { role: PartRole; idea: string }
type Reply = {
  outline: Outline
  screens: ScreenSpec[]
  patch?: number
  alternate?: number
  region?: LessonSource['region']
  phrase?: { bpm: number; beats: number; hits: { note: number; length: number; beat: number }[] }
}
export type Plan = { question: string; role: PartRole; prepared: Prepared; prior?: StudyWork }
async function send<T>({ question, role, prepared, prior }: Plan, signal: AbortSignal, listen = false) {
  const { source, target, audio, frames, observations } = prepared
  // Only the reviewed portion is transferred. URLs, video files, catalog
  // metadata and the other instruments in a MIDI arrangement stay local.
  const text =
    removeLinks(question) ||
    'Show me how to play this ' + role.toLowerCase() + ' part and make a variation.'
  const request = {
    action: listen ? 'listen' : prior ? 'revise' : 'create',
    question: text,
    role,
    source: {
      kind: source.kind,
      title: source.title,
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
          hits: target.hits.map(({ note, beat, length, velocity }) => ({ note, beat, length, velocity })),
        }
      : undefined,
    prior: prior?.outline,
    frames,
    ...(audio ? { audio: await dataURL(audio), observations } : {}),
  }
  signal.throwIfAborted()
  return api<T>('lesson', request, signal)
}
export const explore = (request: Plan, signal: AbortSignal) =>
  send<{ focuses: Focus[] }>(request, signal, true)
export async function author(request: Plan, signal: AbortSignal) {
  const { role, prepared, prior } = request
  const result = await send<Reply>(request, signal)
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
    screens: result.screens,
  })
  if (!work.success)
    throw Error('This plan needs a shorter passage or a different sound. Your selection is still here.')
  return work.data
}
