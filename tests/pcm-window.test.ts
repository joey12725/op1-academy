import { expect, test } from 'vitest'
import { PcmChunks } from '../src/audio/pcmChunks'

test('a rolling capture discards earlier audio at exact sample frames and preserves channels', () => {
  for (const channels of [1, 2]) {
    const chunks = new PcmChunks(44100, channels, 0.5)
    const input: number[] = []
    for (const frames of [0, 20, 8192, 8192, 8192, 45, 30000, 16, 7056]) {
      const samples = Int16Array.from({ length: frames * channels }, (_, i) => input.length + i)
      for (const x of samples) input.push(x)
      chunks.add(samples.buffer)
      const kept = input.slice(-22050 * channels)
      expect(
        Buffer.concat(chunks.parts.map((p) => Buffer.from(p))).equals(
          Buffer.from(Int16Array.from(kept).buffer),
        ),
      ).toBe(true)
      expect(chunks.size).toBe(kept.length * 2)
      expect(chunks.offset).toBeCloseTo((input.length - kept.length) / channels / 44100)
    }
  }
})
test('ordinary take recordings keep all samples without moving the downbeat', () => {
  const chunks = new PcmChunks(44100, 2)
  const a = new ArrayBuffer(44100 * 4 * 31)
  chunks.add(a)
  chunks.add(new ArrayBuffer(128))
  expect(chunks.size).toBe(a.byteLength + 128)
  expect(chunks.parts[0]).toBe(a)
  expect(chunks.offset).toBe(0)
})
