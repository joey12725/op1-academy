import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'

// Drive the real processors one quantum at a time. Control messages may arrive
// several quanta late, so the key press and release must work without them.
class Processor {
  messages: unknown[] = []
  port = {
    onmessage: (_: { data: unknown }) => {},
    postMessage: (data: unknown) => this.messages.push(data),
  }
}
type Node = Processor & {
  process: (
    input: Float32Array[][],
    output: Float32Array[][],
    params: Record<string, Float32Array>,
  ) => boolean
}
type Worklet = new (o: { processorOptions: { channels: number; limit: number } }) => Node
const processors = new Map<string, Worklet>()
beforeAll(async () => {
  vi.stubGlobal('sampleRate', 48000)
  vi.stubGlobal('AudioWorkletProcessor', Processor)
  vi.stubGlobal('registerProcessor', (name: string, ctor: Worklet) => processors.set(name, ctor))
  await import('../src/audio/sampling.worklet')
  await import('../src/audio/pcm.worklet')
})
afterAll(() => vi.unstubAllGlobals())

function record(name: string) {
  const Worklet = processors.get(name)!
  const node = new Worklet({ processorOptions: { channels: 1, limit: 1 } })
  const block = (volume: number, held: boolean, gain = 75) =>
    node.process([[new Float32Array(128).fill(volume)]], [[new Float32Array(128)]], {
      capture: Float32Array.of(Number(held)),
      gain: Float32Array.of(gain),
      threshold: Float32Array.of(0),
    })
  block(-1, false)
  block(0.5, true)
  block(0.25, true, 60)
  for (let i = 0; i < 40; i++) block(-1, false)
  expect(node.messages).toHaveLength(0)
  node.port.onmessage({ data: name === 'op1-pcm' ? 'stop' : { end: true } })
  expect(block(1, true)).toBe(false)
  return node.messages
}

describe('the held part of the sound', () => {
  it('includes the first sampler block, changes level and leaves out audio after release', () => {
    const [result] = record('op1-sampler') as { pcm: Float32Array }[]
    expect(result.pcm).toHaveLength(256)
    expect(result.pcm[0]).toBe(0.5)
    expect(result.pcm[127]).toBe(0.5)
    expect(result.pcm[128]).toBeCloseTo(0.2)
    expect(result.pcm[255]).toBeCloseTo(0.2)
  })
  it('keeps just the two requested PCM blocks when Stop takes 107 ms to arrive', () => {
    const messages = record('op1-pcm')
    expect(messages).toHaveLength(2)
    const pcm = new DataView(messages[0] as ArrayBuffer)
    expect(pcm.byteLength).toBe(512)
    expect(pcm.getInt16(0, true)).toBe(16384)
    expect(pcm.getInt16(510, true)).toBe(8192)
    expect(messages[1]).toBeNull()
  })
})
