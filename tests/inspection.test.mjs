import { test, expect, vi } from 'vitest'
import { inspectMovement } from '../server/inspection.mjs'
import { readResponse } from '../server/teacher.mjs'
import { validateLesson, lessonPrompt } from '../server/lesson.mjs'
import { wave } from '../src/audio/files'
import { inspectClipMovement, movementReader } from '../src/lessons/movement'

const frame = (seconds) => ({ seconds, url: 'data:image/jpeg;base64,/9j/BBBB' })
const config = { mode: 'api', model: 'test' }
async function source() {
  const bytes = await wave([new Float32Array(4 * 24000)], 24000).arrayBuffer()
  return {
    watch: { reads: [] },
    question: 'Inspect one gesture at a time.',
    role: 'Melody',
    action: 'listen',
    audio: 'data:audio/wav;base64,' + Buffer.from(bytes).toString('base64'),
    frames: [frame(0.1), frame(3.5)],
    source: { title: 'Hands', kind: 'clip', duration: 4 },
  }
}
const model = (center, extra = {}) => ({
  output: [
    {
      type: 'function_call',
      name: 'view_movement',
      call_id: 'call_' + center,
      arguments: JSON.stringify({ center, ...extra }),
    },
  ],
})
const send = (seed, fn, c = config) => {
  const req = validateLesson(seed)
  return inspectMovement(req, c, lessonPrompt(req), undefined, fn)
}
test('two bounded close looks use a single view_movement tool, images in time order, and the previously reviewed sound', async () => {
  const seed = await source()
  const fn = vi
    .fn()
    .mockResolvedValueOnce(model(0.4))
    .mockResolvedValueOnce(model(3.7))
    .mockResolvedValueOnce({ answer: 'finished' })
  const first = await send(seed, fn)
  expect(Object.keys(first.inspect)).toEqual(['center', 'ticket'])
  const reads = [[frame(0.32), frame(0.41)]]
  const second = await send({ ...seed, watch: { ticket: first.inspect.ticket, reads } }, fn)
  reads.push([frame(3.24), frame(3.38)])
  const final = await send({ ...seed, watch: { ticket: second.inspect.ticket, reads } }, fn)
  expect(final.answer).toBe('finished')
  expect(fn.mock.calls[0][1].tools.map((t) => t.name)).toEqual(['view_movement'])
  const step = fn.mock.calls[2][1]
  expect(step.tool_choice).toBe('none')
  expect(step.input.map((x) => x.type ?? x.role)).toEqual([
    'user',
    'function_call',
    'function_call_output',
    'function_call',
    'function_call_output',
  ])
  expect(step.input[2].call_id).toBe('call_0.4')
  expect(step.input[4].call_id).toBe('call_3.7')
  expect(step.input[2].output.map((x) => x.type)).toEqual([
    'input_text',
    'input_image',
    'input_text',
    'input_image',
  ])
  expect(step.input[0].content.filter((x) => x.type === 'input_audio')).toEqual([
    { type: 'input_audio', audio_url: seed.audio },
  ])
  expect(JSON.stringify(step)).not.toContain(first.inspect.ticket)
  expect(JSON.stringify(step)).not.toContain(second.inspect.ticket)
})
test('an expired or changed selection cannot authorize another read, even with a valid earlier receipt', async () => {
  const seed = await source()
  const fn = vi.fn().mockResolvedValue(model(0.4))
  for (const edit of [
    (t) => ({ ...t, question: 'New clip' }),
    (t) => ({ ...t, frames: [frame(0.21)] }),
    (t) => ({ ...t, watch: { ...t.watch, reads: [[frame(2.2)]] } }),
    (t) => ({ ...t, watch: { ...t.watch, reads: [[frame(0.2), frame(0.1)]] } }),
    (t) => ({ ...t, watch: { ...t.watch, reads: [[frame(0.12), frame(0.12)]] } }),
    (t) => ({ ...t, watch: { ...t.watch, reads: [] } }),
  ]) {
    const initial = await send(seed, fn)
    const detail = { ...seed, watch: { ticket: initial.inspect.ticket, reads: [[frame(0.22)]] } }
    await expect(send(edit(detail), fn)).rejects.toThrow('changed')
    await expect(send(detail, fn)).rejects.toThrow('changed')
  }
  const initial = await send(seed, fn)
  await expect(
    send({ ...seed, watch: { ticket: initial.inspect.ticket, reads: [[frame(0.08)]] } }, fn, {
      ...config,
      model: 'different',
    }),
  ).rejects.toThrow('changed')
  expect(fn).toHaveBeenCalledTimes(7)
})
test('the clip reader rejects unbounded inputs, model URLs, extra tool calls, mismatched clip duration and partial media', async () => {
  const seed = await source()
  for (const raw of [
    { ...seed, audio: undefined },
    { ...seed, frames: [] },
    { ...seed, source: { ...seed.source, duration: 5 } },
    { ...seed, watch: { url: 'https://example.org/', reads: [] } },
    { ...seed, watch: { reads: [Array.from({ length: 19 }, (_, i) => frame(i / 10))] } },
  ]) {
    expect(() => validateLesson(raw)).toThrow()
  }
  for (const invalid of [
    model(4.12),
    model(-0.1),
    model(0.2, { url: 'https://example.org/' }),
    model('1'),
    { output: [...model(0.3).output, ...model(2).output] },
  ]) {
    await expect(send(seed, async () => invalid)).rejects.toThrow('could not inspect')
  }
  const reader = movementReader({ liveFrames: [] }, { start: 8, end: 11 }, 3)
  await expect(reader(3.5, new AbortController().signal)).rejects.toThrow('inside')
})
test('the client can cancel after seeing a request and before sending any more pictures', async () => {
  const c = new AbortController()
  const ask = vi.fn().mockResolvedValue({ inspect: { center: 1, ticket: 'a' } })
  await expect(
    inspectClipMovement(
      () => {
        c.abort()
        return { frames: [frame(1)] }
      },
      ask,
      c.signal,
    ),
  ).rejects.toThrow()
  expect(ask).toHaveBeenCalledTimes(1)
  const triple = vi
    .fn()
    .mockResolvedValueOnce({ inspect: { center: 1, ticket: 'a' } })
    .mockResolvedValueOnce({ inspect: { center: 2, ticket: 'b' } })
    .mockResolvedValue({ inspect: { center: 3, ticket: 'c' } })
  const seek = vi.fn().mockResolvedValue({ frames: [] })
  await expect(inspectClipMovement(seek, triple, new AbortController().signal)).rejects.toThrow(
    'did not finish',
  )
  expect(seek).toHaveBeenCalledTimes(2)
})
test('the output reader collects tool calls from JSON and streaming responses only when requested', async () => {
  const payload = model(0.7)
  expect((await readResponse(Response.json(payload), true)).output).toEqual(payload.output)
  const sse = new Response(
    'data: ' + JSON.stringify({ type: 'response.completed', response: payload }) + '\n\n',
    { headers: { 'content-type': 'text/event-stream' } },
  )
  expect((await readResponse(sse, true)).output).toEqual(payload.output)
  expect(await readResponse(Response.json({ ...payload, output_text: 'answer' }))).toBe('answer')
})
