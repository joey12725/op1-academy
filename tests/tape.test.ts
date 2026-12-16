import { describe, it, expect } from 'vitest'
import {
  Tape,
  TapeCommands,
  recordStart,
  tapeRange,
  extractTrack,
  cutRegion,
  insertRegion,
  segmentAt,
} from '../src/audio/tape'
import { pcmHeader, playbackBuffer, decodeAIFF, decodePcmWave, saveMidi, wave } from '../src/audio/files'

const input = (n: number) => Float32Array.from({ length: n }, (_, i) => Math.sin(i * 0.43) * 0.44)
function render(t: Tape, n: number, data?: Float32Array, rate = t.rate) {
  const left = new Float32Array(n),
    right = new Float32Array(n)
  t.render(data, left, right, rate)
  return { left, right }
}
function difference(a: Float32Array, b: Float32Array) {
  if (a.length !== b.length) return Infinity
  let max = 0
  for (let i = 0; i < a.length; i++) max = Math.max(max, Math.abs(a[i] - b[i]))
  return max
}
describe('Tape regions and audio', () => {
  it('preserves joins and splits at an exact boundary', () => {
    const parts = insertRegion([{ start: 3, end: 5 }], 1, 3)
    expect(parts).toHaveLength(2)
    expect(segmentAt(parts, 3)).toEqual(parts[1])
    expect(cutRegion(parts, 1.5, 4)).toEqual([
      { start: 1, end: 1.5 },
      { start: 4, end: 5 },
    ])
    expect(insertRegion(parts, 2, 4)).toEqual([{ start: 1, end: 5 }])
  })
  it.each([44100, 48000])('records successive samples once at %i Hz', (rate) => {
    const t = new Tape(rate),
      a = input(17920)
    t.control({ set: { playing: true, recording: true } })
    for (let j = 0; j < a.length; j += 128) render(t, 128, a.subarray(j, j + 128))
    t.control({ set: { playing: false } })
    const { end } = tapeRange(t.snapshot())
    expect(end).toBeCloseTo(a.length / rate, 6)
    expect(difference(a, extractTrack(t.snapshot(), 0, 0, end))).toBeLessThan(0.00001)
  })
  it('the ear records the other tracks without feeding the selected track back into itself', () => {
    const t = new Tape(8000),
      signal = input(800)
    t.control({ set: { track: 0, playing: true, recording: true } })
    render(t, 800, signal)
    t.control({ set: { playing: false } })
    const read = (track: number) => extractTrack(t.snapshot(), track, 0, 0.1)
    t.control({ earGain: 1 })
    for (const n of [1, 2]) {
      t.control({ set: { track: 1, position: 0, playing: true, recording: true } })
      render(t, 800)
      t.control({ set: { playing: false } })
      expect(
        difference(
          read(1),
          signal.map((x) => x * Math.SQRT1_2 * n),
        ),
      ).toBeLessThan(0.00001)
    }
    t.control({ earGain: 0 })
    t.control({ set: { track: 2, position: 0, playing: true, recording: true } })
    render(t, 800)
    t.control({ set: { playing: false } })
    expect(read(2).some((x) => x !== 0)).toBe(false)
  })
  it('layers new audio through several repeats without changing loop length', () => {
    const t = new Tape(44100)
    const data = input(4410)
    t.control({ set: { playing: true, recording: true, loop: true, inPoint: 0, outPoint: 0.1 } })
    render(t, data.length, data)
    render(t, data.length, data)
    t.control({ set: { playing: false } })
    const got = extractTrack(t.snapshot(), 0, 0, 0.1)
    expect(
      difference(
        got,
        data.map((n) => n * 2),
      ),
    ).toBeLessThan(0.00001)
    expect(Math.max(...t.state.regions[0].map((r) => r.end))).toBeCloseTo(0.1, 7)
  })
  it('lifts only the selected region, drops on a different track and supports simulator undo', () => {
    const t = new Tape(8000),
      a = input(8000)
    t.control({ import: a })
    t.control({ set: { position: 0.4 }, edit: 'split' })
    expect(t.state.regions[0]).toHaveLength(2)
    t.control({ edit: 'lift' })
    expect(t.state.regions[0]).toEqual([{ start: 0, end: 0.4 }])
    expect(t.read(0, 3900)).toBe(0)
    t.control({ set: { track: 1, position: 2 }, edit: 'drop' })
    expect(difference(extractTrack(t.snapshot(), 1, 2, 2.6), a.slice(3200))).toBe(0)
    t.control({ edit: 'undo' })
    expect(t.read(1, 16750)).toBe(0)
    expect(t.read(0, 10)).toBe(a[10])
  })
  it('keeps a recoverable copy of recorded blocks for one edit', () => {
    const t = new Tape(8000)
    const a = input(17500)
    t.control({ import: a })
    t.control({ set: { playing: true, recording: true } })
    render(t, a.length, a)
    t.control({ set: { playing: false } })
    t.control({ edit: 'undo' })
    expect(difference(a, extractTrack(t.snapshot(), 0, 0, a.length / t.rate))).toBe(0)
  })
  it('pans, mutes, reverses and breaks without changing the stored samples', () => {
    const t = new Tape(8000)
    t.control({ import: input(4000) })
    t.control({ set: { position: 0.1, playing: true, pans: [-1, 0, 0, 0], reverse: true } })
    const { left, right } = render(t, 10)
    expect(right.every((v) => !v)).toBe(true)
    expect(left[1]).toBeCloseTo(t.read(0, 799), 6)
    t.control({ set: { break: true } })
    expect(render(t, 8).left.every((v) => !v)).toBe(true)
    t.control({ set: { break: false, mute: [true, false, false, false] } })
    expect(render(t, 8).left.every((v) => !v)).toBe(true)
    expect(t.read(0, 799)).not.toBe(0)
  })
  it('handles a saved tape at a different device sample rate', () => {
    const t = new Tape(8000)
    t.control({ import: input(8000) })
    const next = new Tape(16000)
    next.control({ load: structuredClone(t.snapshot()) })
    next.control({ set: { playing: true } })
    const { left } = render(next, 600, undefined, 16000)
    expect(left[56] * Math.SQRT2).toBeCloseTo(t.read(0, 28), 6)
  })
})
describe('Take export and original OP-1 import', () => {
  it('interleaves stereo PCM, clamping overs', async () => {
    const bytes = await wave([Float32Array.of(-1, 0), Float32Array.of(1.5, 0.5)], 44100).arrayBuffer()
    const v = new DataView(bytes)
    expect(v.getUint16(22, true)).toBe(2)
    expect(v.getUint32(24, true)).toBe(44100)
    expect(v.getUint32(40, true)).toBe(8)
    expect([44, 46, 48, 50].map((i) => v.getInt16(i, true))).toEqual([-32767, 32767, 0, 16384])
  })
  it('reads an uncompressed big-endian AIFF and rejects short PCM', () => {
    const bytes = new Uint8Array(60)
    const tag = (offset: number, v: string) => bytes.set(new TextEncoder().encode(v), offset)
    tag(0, 'FORM')
    tag(8, 'AIFFCOMM')
    tag(38, 'SSND')
    const v = new DataView(bytes.buffer)
    v.setUint32(4, 52)
    v.setUint32(16, 18)
    v.setUint16(20, 1)
    v.setUint32(22, 3)
    v.setUint16(26, 16)
    v.setUint16(28, 0x400e)
    v.setUint32(30, 0xac440000)
    v.setUint32(42, 14)
    v.setInt16(54, -32768)
    v.setInt16(56, 0)
    v.setInt16(58, 16384)
    expect(decodeAIFF(bytes.buffer)).toEqual({ mono: Float32Array.of(-1, 0, 0.5), rate: 44100 })
    expect(() => decodeAIFF(bytes.slice(0, -1).buffer)).toThrow()
  })
  it('writes MIDI tempo, drum channel, duration and final stop', async () => {
    const out = new Uint8Array(
      await saveMidi([{ note: 53, velocity: 0.5, length: 0.5, time: 0 }], 120, true).arrayBuffer(),
    )
    expect(new TextDecoder().decode(out.slice(0, 4))).toBe('MThd')
    expect([...out.slice(22)]).toEqual([
      0, 255, 81, 3, 7, 161, 32, 0, 153, 53, 64, 131, 96, 137, 53, 0, 0, 255, 47, 0,
    ])
  })
})
describe('Tape as a sampler and hand-cranked recorder', () => {
  it('respects each sampler limit, normalizes loud sums and leaves the source intact on Copy All', () => {
    const t = new Tape(100)
    const block = new Float32Array(900).fill(0.75)
    t.control({ import: block })
    t.control({ set: { track: 1, mute: [true, false, false, false] } })
    t.control({ import: block })
    t.control({ edit: 'copyAll' })
    const short = t.memory(6),
      long = t.memory(12)
    if (short?.type !== 'audio' || long?.type !== 'audio') throw Error('Expected lifted PCM')
    expect(short.truncated).toBe(true)
    expect(short.mono.length).toBe(600)
    expect(short.mono[0]).toBe(1)
    expect(long.truncated).toBe(false)
    expect(long.mono).toHaveLength(900)
    expect(t.read(0, 0)).toBe(0.75)
    expect(t.read(1, 0)).toBe(0.75)
    t.control({ edit: 'liftAll' })
    expect(t.read(0, 0)).toBe(0)
    expect(t.read(1, 0)).toBe(0)
    t.control({ edit: 'drop' })
    expect(t.read(1, 0)).toBe(0.75)
  })
  it('restores a complete virtual sound from an isolated data take and invalidates it on editing', async () => {
    const { patchFor } = await import('../src/instrument/patches')
    const t = new Tape(100),
      patch = patchFor('synth', 1)
    t.control({ sound: { patch, kind: 'synth', slice: patch.slices[0] } })
    t.control({ edit: 'drop' })
    t.control({ edit: 'lift' })
    expect(t.memory(6)).toMatchObject({
      type: 'sound',
      sound: { fromTape: true, patch: { name: patch.name } },
    })
    t.control({ edit: 'drop' })
    t.control({ set: { position: 0.5 } })
    t.control({ edit: 'split' })
    t.control({ edit: 'lift' })
    expect(t.memory(6)?.type).toBe('audio')
  })
  it('records only while blue moves, reverses, and disarms on Stop', () => {
    const t = new Tape(1000)
    t.control({ set: { manual: true, playing: true, recording: true } })
    render(t, 200, input(200))
    expect(t.state.position).toBe(0)
    t.control({ crank: 0.24 })
    render(t, 200, input(200))
    expect(t.state.position).toBeCloseTo(0.24, 6)
    expect(t.read(0, 99)).not.toBe(0)
    t.control({ crank: -0.08 })
    render(t, 100, input(100))
    expect(t.state.position).toBeCloseTo(0.16, 6)
    t.control({ set: { playing: false } })
    expect(t.state.manual).toBe(false)
    expect(t.state.regions[0][0].end).toBeCloseTo(0.24, 6)
    expect(t.snapshot().state.recording).toBe(false)
  })
  it('holds the tape during Break and keeps time under a looped Break', () => {
    const t = new Tape(100)
    t.control({ set: { playing: true, break: true } })
    render(t, 100)
    expect(t.state.position).toBe(0)
    t.control({ set: { loop: true, outPoint: 1 } })
    render(t, 175)
    expect(t.state.position).toBe(0.75)
  })
  it('locks Chop to the supplied sixteenth-note duration', () => {
    const t = new Tape(1000)
    t.control({ import: input(400) })
    t.control({ set: { playing: true, stutter: true, chopDuration: 0.15 } })
    const { left } = render(t, 400)
    expect(difference(left.slice(0, 150), left.slice(150, 300))).toBeLessThan(0.00001)
  })
})
it('blends two temporary mixes without modifying either original', async () => {
  const { blendMemos } = await import('../src/instrument/memo')
  const { defaultMix } = await import('../src/audio/engine')
  const a = { mix: defaultMix(), volumes: [80, 0, 90, 80], pans: [-1, 0, 0, 1] }
  const b = { mix: defaultMix(), volumes: [20, 80, 90, 80], pans: [1, 1, 0, 1] }
  b.mix.eq = [0, 10, 30, 60]
  const sum = blendMemos(a, b)
  expect(sum.volumes).toEqual([50, 40, 90, 80])
  expect(sum.pans).toEqual([0, 0.5, 0, 1])
  expect(sum.mix.eq).toEqual([25, 30, 40, 30])
  expect(a.mix.eq).toEqual([50, 50, 50, 0])
})
describe('One-loop track combination', () => {
  function example() {
    const t = new Tape(100)
    t.control({ import: new Float32Array(100).fill(0.4), sampleRate: 100 })
    t.control({ set: { track: 1, position: 0 } })
    t.control({ import: new Float32Array(100).fill(0.2), sampleRate: 100 })
    t.control({ set: { loop: true, inPoint: 0, outPoint: 1, track: 3 } })
    return t
  }
  it('follows a live mute and a level move, ignores external input, stops and preserves the originals', () => {
    const t = example()
    t.control({ bounce: true })
    expect(t.state.bouncing).toBe(true)
    render(t, 30, new Float32Array(30).fill(0.9))
    t.control({ set: { mute: [false, true, false, false] } })
    render(t, 30)
    t.control({ set: { volumes: [40, 80, 80, 80] } })
    render(t, 40)
    expect(t.state).toMatchObject({
      playing: false,
      recording: false,
      bouncing: false,
      position: 0,
      mute: [false, true, false, true],
    })
    expect(t.state.regions[3]).toEqual([{ start: 0, end: 1 }])
    for (const [i, v] of [
      [0, 0.6],
      [29, 0.6],
      [30, 0.4],
      [59, 0.4],
      [60, 0.2],
      [99, 0.2],
    ])
      expect(t.read(3, i)).toBeCloseTo(v * Math.SQRT1_2)
    expect(t.read(0, 62)).toBeCloseTo(0.4)
    expect(t.read(1, 62)).toBeCloseTo(0.2)
    render(t, 100)
    expect(t.read(3, 0)).toBeCloseTo(0.6 * Math.SQRT1_2)
    t.control({ edit: 'undo' })
    expect(t.state.regions[3]).toHaveLength(0)
    expect(t.state.mute).toEqual([false, false, false, false])
    expect(t.read(3, 0)).toBe(0)
  })
  it('rejects occupied, inaudible or moving destinations and cannot be redirected mid-pass', () => {
    const t = example()
    t.control({ set: { track: 1 } })
    t.control({ bounce: true })
    expect(t.state.message).toMatch(/empty space/)
    t.control({ set: { track: 2, mute: [true, true, false, false] } })
    t.control({ bounce: true })
    expect(t.state.message).toMatch(/Unmute/)
    t.control({ set: { mute: [false, false, false, false], playing: true } })
    t.control({ bounce: true })
    expect(t.state.bouncing).toBe(false)
    t.control({ set: { playing: false } })
    t.control({ bounce: true })
    t.control({ set: { track: 1, position: 0.1 } })
    t.control({ set: { loop: false } })
    t.control({ edit: 'clear' })
    expect(t.state).toMatchObject({ track: 2, position: 0, bouncing: true, loop: true })
    render(t, 23)
    t.control({ set: { playing: false } })
    expect(t.state.regions[2][0].end).toBeCloseTo(0.23)
    expect(t.state.bouncing).toBe(false)
    expect(t.snapshot().state.bouncing).toBe(false)
  })
})
describe('OP-1 Disk onto virtual Tape', () => {
  const parts = [0, 2].map((track) => ({
    track,
    rate: 1000,
    mono: new Float32Array(2000).fill((track + 1) * 0.25),
  }))
  it('protects old material, aligns track numbers, sets the loop and undoes all parts at once', () => {
    const tape = new Tape(2000)
    tape.control({ import: input(4000), sampleRate: 2000 })
    const original = extractTrack(tape.snapshot(), 0, 0, 2)
    tape.control({ append: parts })
    expect(tape.state.loop).toBe(true)
    expect(tape.state.position).toBeCloseTo(2.05, 3)
    expect(tape.state.outPoint).toBeCloseTo(4.05, 3)
    expect(tape.read(0, 4105)).toBe(0.25)
    expect(tape.read(1, 4105)).toBe(0)
    expect(tape.read(2, 4105)).toBe(0.75)
    expect(tape.state.regions.map((row) => row.length)).toEqual([2, 0, 1, 0])
    tape.control({ edit: 'undo' })
    expect(tape.state.loop).toBe(false)
    expect(tape.read(0, 4105)).toBe(0)
    expect(tape.read(2, 4105)).toBe(0)
    expect(tape.state.regions.map((row) => row.length)).toEqual([1, 0, 0, 0])
    expect(extractTrack(tape.snapshot(), 0, 0, 2)).toEqual(original)
  })
  it('rejects a partial append if the last bar would be cut, while moving or if tracks collide', () => {
    const tape = new Tape(1000)
    tape.control({ append: [parts[0], parts[0]] })
    expect(tape.state.message).toContain('aligned')
    tape.control({ set: { playing: true } })
    tape.control({ append: parts })
    expect(tape.state.message).toContain('Stop')
    tape.control({ set: { playing: false, position: 359 } })
    tape.control({ import: input(1000) })
    tape.control({ append: parts })
    expect(tape.state.message).toContain('empty space')
    expect(tape.state.regions.map((row) => row.length)).toEqual([1, 0, 0, 0])
    tape.control({ edit: 'undo' })
    expect(tape.state.regions.flat()).toHaveLength(0)
  })
})
describe('live arrangement between two loops', () => {
  function demo() {
    const tape = new Tape(1000)
    const data = Float32Array.from({ length: 8000 }, (_, i) => (i + 1) / 10000)
    tape.control({ import: data, sampleRate: 1000 })
    tape.control({
      set: {
        playing: true,
        track: 1,
        loop: true,
        inPoint: 0,
        outPoint: 2,
        position: 1.998,
        pans: [-1, 0, 0, 0],
      },
    })
    return tape
  }
  it('waits until the actual sample boundary before a multi-loop leap, then keeps playing that window', () => {
    const t = demo()
    t.control({ loopMove: 1 })
    t.control({ loopMove: 1 })
    expect(t.state.queued).toEqual({ start: 4, end: 6 })
    expect(t.snapshot().state.queued).toBeUndefined()
    expect(t.state.position).toBe(1.998)
    const { left } = render(t, 2004)
    expect([...left.slice(0, 4)]).toEqual([...Float32Array.from([0.1999, 0.2, 0.4001, 0.4002])])
    expect(left[2002]).toBeCloseTo(0.4001)
    expect(t.state.queued).toBeUndefined()
    expect(t.state.position).toBeCloseTo(4.002)
  })
  it('commits a request at the same beat when Play is pressed and respects reverse motion', () => {
    const t = demo()
    t.control({ loopMove: 1 })
    t.control({ loopMove: 'jump' })
    expect(t.state.position).toBeCloseTo(3.998)
    t.control({ set: { position: 2.001, reverse: true } })
    t.control({ loopMove: -1 })
    expect([...render(t, 4).left]).toEqual([...Float32Array.from([0.2002, 0.2001, 0.2, 0.1999])])
    expect(t.state.inPoint).toBe(0)
    expect(t.state.outPoint).toBe(2)
  })
  it('preserves recording boundaries without writing across a skipped section', () => {
    const t = demo()
    t.control({ set: { recording: true } })
    t.control({ loopMove: 1 })
    t.control({ loopMove: 1 })
    render(t, 6, new Float32Array(6).fill(0.5))
    t.control({ set: { playing: false } })
    expect(t.state.regions[1]).toEqual([
      { start: 1.998, end: 2 },
      { start: 4, end: 4.004 },
    ])
    expect(t.read(1, 3000)).toBe(0)
    expect(t.read(1, 4000)).toBe(0.5)
  })
  it('cancels a move when returning to the current section, moving a brace, seeking or stopping', () => {
    const t = demo()
    t.control({ loopMove: -1 })
    expect(t.state.queued).toBeUndefined()
    t.control({ loopMove: 1 })
    t.control({ loopMove: -1 })
    expect(t.state.queued).toBeUndefined()
    for (const set of [{ position: 0.1 }, { inPoint: 0.01 }, { outPoint: 2.02 }, { playing: false }]) {
      t.control({ loopMove: 1 })
      expect(t.state.queued).toBeDefined()
      t.control({ set })
      expect(t.state.queued).toBeUndefined()
    }
  })
  it('keeps the fractional position during a change between different sample clocks', () => {
    const t = demo()
    t.control({ set: { position: 1.99925 } })
    t.control({ loopMove: 1 })
    t.control({ loopMove: 1 })
    const { left } = render(t, 5, undefined, 2000)
    expect(left[2]).toBeCloseTo(0.400125, 6)
    expect(t.state.position).toBeCloseTo(4.00175, 6)
  })
})
it('reads local WAV takes on their original sample clock with stereo downmix and bounds checks', async () => {
  const bytes = await wave(
    [Float32Array.of(0.5, 0.4, -1), Float32Array.of(-0.5, 0.4, 0.2)],
    44100,
  ).arrayBuffer()
  const result = decodePcmWave(bytes)!
  expect(result.rate).toBe(44100)
  expect(result.mono).toHaveLength(3)
  // Rounding opposite half-steps can leave half a 16-bit sample.
  expect(Math.abs(result.mono[0])).toBeLessThanOrEqual(1 / 65536)
  expect(result.mono[1]).toBeCloseTo(0.4, 4)
  expect(result.mono[2]).toBeCloseTo(-0.4, 4)
  expect(() => decodePcmWave(bytes.slice(0, -1))).toThrow(/incomplete/)
  const view = new DataView(bytes)
  view.setUint16(20, 3, true)
  expect(decodePcmWave(bytes)).toBeUndefined()
  view.setUint16(20, 1, true)
  view.setUint16(32, 0, true)
  expect(() => decodePcmWave(bytes)).toThrow(/layout/)
})
it('keeps the wave channels separate for listening and never sends local PCM through the platform decoder', async () => {
  const make = (channels: number, frames: number, sampleRate: number) => {
    const rows = Array.from({ length: channels }, () => new Float32Array(frames))
    return { getChannelData: (n: number) => rows[n], sampleRate }
  }
  const c = { createBuffer: make } as unknown as BaseAudioContext
  const left = Float32Array.of(0.7, 0),
    right = Float32Array.of(0, -0.4)
  const first = await playbackBuffer(c, await wave([left, right], 24000).arrayBuffer())
  expect(first.sampleRate).toBe(24000)
  expect(first.getChannelData(0)[0]).toBeCloseTo(0.7, 4)
  expect(first.getChannelData(0)[1]).toBe(0)
  expect(first.getChannelData(1)[1]).toBeCloseTo(-0.4, 4)
  for (const bits of [24, 32]) {
    const bytes = bits / 8
    const file = new Uint8Array(44 + 2 * bytes)
    file.set(new Uint8Array(pcmHeader(2 * bytes, 1, 48000)))
    file[32] = bytes
    file[34] = bits
    file[44 + bytes - 1] = 0xc0
    file[file.length - 1] = 0x40
    const b = await playbackBuffer(c, file.buffer)
    expect(Array.from(b.getChannelData(0))).toEqual([-0.5, 0.5])
  }
})
describe('Tape recording at the audio clock', () => {
  it('keeps the first drum transient when the record trigger overtakes a seek and a track change', () => {
    const t = new Tape(44100)
    const queue = new TapeCommands(t)
    queue.receive({ order: 1, set: { loop: true, inPoint: 1, outPoint: 2 } })
    // The graph is already running. The control port is four blocks late.
    const hit = new Float32Array(128)
    hit[0] = 0.75
    expect(queue.trigger(-4, undefined, 128)).toBe(false)
    expect(queue.trigger(-4, hit)).toBe(false)
    hit.fill(0) // The browser can reuse the input array between quanta.
    expect(queue.trigger(-4, hit)).toBe(false)
    queue.receive({ order: 2, set: { position: 1 } })
    expect(queue.trigger(-4, undefined, 128)).toBe(false)
    expect(t.state.recording).toBe(false)
    expect(t.data.every((track) => track.size === 0)).toBe(true)
    queue.receive({ order: 3, set: { track: 2 } })
    const start = { order: 4, set: recordStart(t.state, true) }
    expect(queue.receive(start)).toBe(true)
    expect(t.state.position).toBeCloseTo(1 + 512 / t.rate, 9)
    expect(t.read(0, 44100 + 128)).toBe(0)
    expect(t.read(2, 44100 + 128)).toBe(0.75)
    expect(queue.trigger(-4, hit)).toBe(false)
    expect(queue.receive(start)).toBe(false)
    render(t, 44100 - 512)
    expect(t.state.playing).toBe(false)
    expect(t.state.regions[2]).toEqual([{ start: 1, end: 2 }])
    t.control({ edit: 'undo' })
    expect(t.read(2, 44100 + 128)).toBe(0)
  })
  it('catches up on the graph between port messages and continues at the imported reel rate', () => {
    const t = new Tape(24000)
    const queue = new TapeCommands(t, 48000)
    const pulse = new Float32Array(128)
    pulse[8] = 0.5
    queue.trigger(2, pulse)
    queue.receive({ order: 1, set: { position: 1, track: 3 } })
    expect(queue.trigger(2, pulse)).toBe(true)
    render(t, 128, pulse, 48000)
    expect(queue.receive({ order: 2, set: recordStart(t.state, false) })).toBe(false)
    expect(t.read(3, 24004)).toBe(0.5)
    expect(t.read(3, 24068)).toBe(0.5)
    expect(t.state.position).toBeCloseTo(1 + 256 / 48000, 9)
  })
  it('discards an obsolete trigger and never copies older input into a new recording', () => {
    const t = new Tape(1000)
    const queue = new TapeCommands(t)
    queue.trigger(-2, new Float32Array(64).fill(0.5))
    queue.receive({ order: 3, set: { playing: false } })
    expect(queue.trigger(-2)).toBe(false)
    expect(queue.trigger(4)).toBe(true)
    render(t, 64)
    expect(t.state.position).toBeCloseTo(0.064, 9)
    expect(t.read(0, 0)).toBe(0)
  })
  it('keeps the opening attack when audio arrives before the recording message', () => {
    const t = new Tape(48000)
    const queue = new TapeCommands(t)
    queue.receive({ order: 1, set: { track: 2, loop: true, inPoint: 1, outPoint: 2, position: 1.5 } })
    const start = { order: 2, set: recordStart(t.state, true) }
    expect(queue.trigger(-2)).toBe(true)
    const pulse = new Float32Array(4800)
    pulse[0] = 0.5
    render(t, pulse.length, pulse)
    // A 100 ms delay on the port must not rewind or open a second undo entry.
    expect(queue.receive(start)).toBe(false)
    expect(queue.trigger(-2)).toBe(false)
    expect(t.state.position).toBeCloseTo(1.1)
    expect(t.read(2, 48000)).toBe(0.5)
    render(t, 43200)
    expect(t.state.playing).toBe(false)
    expect(queue.trigger(-2)).toBe(false)
    expect(t.state.regions[2]).toEqual([{ start: 1, end: 2 }])
    queue.receive({ order: 3, edit: 'undo' })
    expect(t.read(2, 48000)).toBe(0)
  })
  it('never jumps past a pending track change and ignores a late trigger after Stop', () => {
    const t = new Tape(1000)
    const queue = new TapeCommands(t)
    expect(queue.trigger(2)).toBe(false)
    expect(t.state.recording).toBe(false)
    queue.receive({ order: 1, set: { track: 3, position: 0.25 } })
    expect(queue.receive({ order: 2, set: recordStart(t.state, false) })).toBe(true)
    render(t, 10, new Float32Array(10).fill(0.25))
    queue.receive({ order: 3, set: { playing: false } })
    expect(queue.trigger(2)).toBe(false)
    expect(t.state.playing).toBe(false)
    expect(t.read(0, 0)).toBe(0)
    expect(t.read(3, 250)).toBe(0.25)
  })
  it('starts ordinary recording from the head, even when a late port message follows a short note', () => {
    const t = new Tape(1000)
    const queue = new TapeCommands(t)
    queue.receive({ order: 1, set: { loop: true, inPoint: 1, outPoint: 2, position: 1.25 } })
    const set = recordStart(t.state, false)
    expect(queue.trigger(2)).toBe(true)
    render(t, 32, new Float32Array(32).fill(0.5))
    expect(queue.receive({ order: 2, set })).toBe(false)
    render(t, 800)
    expect(t.state.recording).toBe(true)
    expect(t.read(0, 1250)).toBe(0.5)
    expect(t.state.position).toBeCloseTo(1.082)
  })
})
describe('arm one loop', () => {
  const pass = { playing: true, recording: true, singlePass: true }
  it('refuses a stale one-loop request after the loop is removed', () => {
    const t = new Tape(100)
    t.control({ set: pass })
    render(t, 100, input(100))
    expect(t.state.playing).toBe(false)
    expect(t.state.recording).toBe(false)
    expect(t.state.regions[0]).toEqual([])
  })
  for (const quantum of [50, 128, 256]) {
    it('takes exactly one pass, with no extra downbeat in ' + quantum + '-frame blocks', () => {
      const t = new Tape(100)
      t.control({ set: { position: 0.5, loop: true, inPoint: 0.25, outPoint: 1.25, track: 2 } })
      t.control({ set: pass })
      expect(t.state.position).toBe(0.25)
      expect(t.snapshot().state.singlePass).toBe(false)
      const draw = () => render(t, quantum, new Float32Array(quantum).fill(0.2))
      draw()
      draw()
      expect(t.state).toMatchObject({
        position: 0.25,
        playing: false,
        recording: false,
        singlePass: false,
        mute: [false, false, false, false],
      })
      expect(t.state.regions[2]).toEqual([{ start: 0.25, end: 1.25 }])
      expect(t.read(2, 24)).toBe(0)
      for (let i = 25; i < 125; i++) expect(t.read(2, i)).toBeCloseTo(0.2)
      expect(t.read(2, 125)).toBe(0)
      // Recording again deliberately adds a second layer. Undo removes just this pass.
      t.control({ set: pass })
      render(t, 164, new Float32Array(164).fill(0.3))
      expect(t.read(2, 25)).toBeCloseTo(0.5)
      expect(t.read(2, 124)).toBeCloseTo(0.5)
      t.control({ edit: 'undo' })
      expect(t.read(2, 25)).toBeCloseTo(0.2)
      expect(t.read(2, 124)).toBeCloseTo(0.2)
      expect(t.state.singlePass).toBe(false)
    })
  }
  it('keeps a partial take on Stop without redirecting audio or changing ordinary overdub', () => {
    const t = new Tape(500)
    t.control({ set: { loop: true, inPoint: 0, outPoint: 1, ...pass } })
    render(t, 125, new Float32Array(125).fill(0.4))
    t.control({ set: { track: 3, position: 1.3 } })
    t.control({ loopMove: 1 })
    t.control({ edit: 'lift' })
    expect(t.state.track).toBe(0)
    expect(t.state.queued).toBeUndefined()
    t.control({ set: { playing: false, recording: false } })
    expect(t.state).toMatchObject({ playing: false, singlePass: false, position: 0.25 })
    expect(t.state.regions[0]).toEqual([{ start: 0, end: 0.25 }])
    t.control({ set: { track: 1, position: 0, playing: true, recording: true } })
    render(t, 505, new Float32Array(505).fill(0.3))
    expect(t.state.playing).toBe(true)
    expect(t.read(1, 0)).toBeCloseTo(0.6)
    expect(t.read(0, 0)).toBeCloseTo(0.4)
  })
})
