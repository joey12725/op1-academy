import { afterEach, describe, expect, it, vi } from 'vitest'
import { disconnectInput, inputBus, localOutput } from '../src/audio/inputBus'
import { receptionAt } from '../src/audio/radio'
import { RadioFrames } from '../src/audio/radioFrames'
import { worldRadio } from '../src/audio/worldRadio'
import { radioBand, seekOnDial, stationPosition, type RadioDial } from '../src/lib/radio'

const dial: RadioDial = {
  place: {
    name: 'Tokyo',
    region: 'Tokyo',
    country: 'Japan',
    code: 'JP',
    latitude: 35.69,
    longitude: 139.69,
    countryWide: false,
  },
  stations: Array.from({ length: 17 }, (_, n) => ({
    id: crypto.randomUUID(),
    name: 'FM ' + n,
    region: '',
    tags: '',
    codec: 'MP3' as const,
    area: 'local' as const,
  })),
}
const band = radioBand(dial, 0)

describe('green radio encoder', () => {
  it('finds the same station if a refresh puts it on a different dial', () => {
    const id = dial.stations[0].id
    expect(stationPosition(dial, id)).toEqual({ bank: 0, index: 0 })
    expect(stationPosition({ ...dial, stations: [...dial.stations].reverse() }, id)).toEqual({
      bank: 1,
      index: 50,
    })
    expect(stationPosition(dial, 'gone')).toBeUndefined()
  })
  it('tunes every station exactly and detunes between them', () => {
    for (const s of band.stations) {
      expect(receptionAt(s.index, band)).toEqual({ nearest: s, signal: 1 })
    }
    expect(receptionAt(3, band).signal).toBeLessThan(0.25)
  })

  it('seeks across dials both ways including a final single station and keeps offline tuning', () => {
    const a = { dial, bank: 0, band }
    const b = { dial, bank: 1, band: radioBand(dial, 1) }
    expect(seekOnDial(0, 1, a)).toEqual({ bank: 0, index: 7 })
    expect(seekOnDial(99, 1, a)).toEqual({ bank: 1, index: 50 })
    expect(seekOnDial(50, 1, b)).toEqual({ bank: 0, index: 0 })
    expect(seekOnDial(0, -1, a)).toEqual({ bank: 1, index: 50 })
    expect(seekOnDial(50, -1, b)).toEqual({ bank: 0, index: 99 })
    expect(seekOnDial(20, 1, { bank: 0 })).toEqual({ bank: 0, index: 29 })
  })
})

function frame(bytes: number, head: number[]) {
  const b = new Uint8Array(bytes)
  b.set(head)
  return b
}
const mp3 = frame(417, [255, 0xfb, 0x90, 0x64])
const padded = frame(418, [255, 0xfb, 0x92, 0x64])
const mono = frame(208, [255, 0xf3, 0x80, 0xc0])
const aac = frame(200, [255, 0xf1, 0x50, 0x80, 25, 0x1f, 0xfc])
describe('stream synchronisation', () => {
  it('joins mid-song, ignores a false sync, and decodes variable MP3 frame sizes split anywhere', () => {
    const stream = new RadioFrames()
    const bytes = new Uint8Array([1, 2, 255, 0xfb, 0x90, 0x64, 0, 0, 0, ...mp3, ...padded, ...mp3])
    const frames = Array.from(bytes).flatMap((x) => Array.from(stream.push(new Uint8Array([x]))))
    expect(frames.map((f) => f.data.length)).toEqual([417, 418, 417])
    expect(frames[0].header).toMatchObject({
      codec: 'mp3',
      numberOfChannels: 2,
      sampleRate: 44100,
      samples: 1152,
    })
  })
  it('keeps low-rate mono MP3 and AAC on their own sample clocks', () => {
    for (const [data, expected] of [
      [mono, { codec: 'mp3', numberOfChannels: 1, sampleRate: 22050, samples: 576 }],
      [aac, { codec: 'mp4a.40.2', numberOfChannels: 2, sampleRate: 44100, samples: 1024 }],
    ] as const) {
      const stream = new RadioFrames()
      expect([...stream.push(data)]).toEqual([])
      const parts = [...stream.push(data)]
      expect(parts).toHaveLength(2)
      expect(parts[0].header).toMatchObject(expected)
      expect(parts[1].data).toEqual(data)
    }
  })
  it('never reports an isolated header or a truncated frame as audio', () => {
    const stream = new RadioFrames()
    expect([...stream.push(new Uint8Array([...mp3, ...padded.slice(0, 5)]))]).toEqual([])
    expect([...stream.push(padded.slice(5, 80))]).toHaveLength(1)
    expect([...stream.push(padded.slice(80, -1))]).toEqual([])
  })
})

describe('recordable local radio', () => {
  afterEach(() => {
    vi.useRealTimers()
    vi.unstubAllGlobals()
  })
  it('taps audio directly without detaching another consumer or confusing external devices', () => {
    const out = { stream: {} }
    const external = vi.fn(() => ({}))
    const c = {
      createMediaStreamDestination: () => out,
      createMediaStreamSource: external,
    } as unknown as AudioContext
    const src = { context: c, connect: vi.fn(), disconnect: vi.fn() } as unknown as AudioNode
    const { stream } = localOutput(c, src)
    expect(inputBus(c, stream)).toBe(src)
    const meter = {} as AudioNode
    disconnectInput(inputBus(c, stream), meter)
    expect(src.disconnect).toHaveBeenCalledExactlyOnceWith(meter)
    expect(external).not.toHaveBeenCalled()
    inputBus(c, {} as MediaStream)
    inputBus({ ...c, createMediaStreamSource: external } as unknown as AudioContext, stream)
    expect(external).toHaveBeenCalledTimes(2)
  })

  function receiver() {
    vi.useFakeTimers()
    vi.stubGlobal('window', globalThis)
    vi.stubGlobal('AudioDecoder', undefined)
    const request = vi.fn(async () => Response.json({ ticket: 'station' }))
    vi.stubGlobal('fetch', request)
    const pause = vi.fn()
    vi.stubGlobal(
      'Audio',
      class {
        pause = pause
        canPlayType() {
          return 'probably'
        }
        play() {}
        removeAttribute() {}
        load() {}
      },
    )
    const node = { connect: vi.fn(), disconnect: vi.fn() }
    let sample = 0
    const context = {
      currentTime: 0,
      createGain: () => ({ ...node, gain: { cancelScheduledValues: vi.fn(), setTargetAtTime: vi.fn() } }),
      createAnalyser: () => ({ ...node, getFloatTimeDomainData: (v: Float32Array) => v.fill(sample) }),
      createMediaElementSource: () => node,
    } as unknown as AudioContext
    const report = vi.fn()
    return {
      radio: worldRadio(context, node as unknown as AudioNode, report),
      report,
      request,
      pause,
      signal: (n: number) => (sample = n),
    }
  }
  it('opens only the settled station and requires actual audio before going live', async () => {
    const { radio, report, request, pause, signal } = receiver()
    for (const station of band.stations) {
      radio.tune(station, 'JP', 1)
      await vi.advanceTimersByTimeAsync(45)
    }
    expect(request).not.toHaveBeenCalled()
    await vi.advanceTimersByTimeAsync(350)
    expect(request).toHaveBeenCalledTimes(1)
    const id = band.stations.at(-1)!.id
    expect(request).toHaveBeenCalledWith(
      '/api/radio-tune',
      expect.objectContaining({ body: JSON.stringify({ code: 'JP', id }) }),
    )
    expect(report).toHaveBeenLastCalledWith({ id, phase: 'connecting' })
    signal(0.25)
    await vi.advanceTimersByTimeAsync(100)
    expect(report).toHaveBeenLastCalledWith({ id, phase: 'live' })
    radio.tune(band.stations.at(-1)!, 'JP', 0.5)
    await vi.advanceTimersByTimeAsync(250)
    expect(request).toHaveBeenCalledTimes(1)
    signal(0)
    await vi.advanceTimersByTimeAsync(2400)
    expect(report).toHaveBeenLastCalledWith({ id, phase: 'connecting' })
    await vi.advanceTimersByTimeAsync(14000)
    expect(report).toHaveBeenLastCalledWith(expect.objectContaining({ id, phase: 'failed' }))
    expect(pause).toHaveBeenCalledOnce()
    radio.tune(band.stations.at(-1)!, 'JP', 1, true)
    signal(0.25)
    await vi.advanceTimersByTimeAsync(400)
    expect(report).toHaveBeenLastCalledWith({ id, phase: 'live' })
    expect(request).toHaveBeenCalledTimes(2)
    radio.stop()
    expect(report).toHaveBeenLastCalledWith()
    expect(pause).toHaveBeenCalledTimes(2)
    expect(vi.getTimerCount()).toBe(0)
  })
  it('cannot restart the radio from a ticket that arrived after Stop', async () => {
    const { radio, report, request } = receiver()
    let release!: (r: Response) => void
    request.mockImplementationOnce(() => new Promise<Response>((r) => (release = r)))
    radio.tune(band.stations[0], 'JP', 1)
    await vi.advanceTimersByTimeAsync(300)
    radio.stop()
    release(Response.json({ ticket: 'late' }))
    await vi.advanceTimersByTimeAsync(20000)
    expect(report.mock.calls).toEqual([[{ id: band.stations[0].id, phase: 'connecting' }], []])
    expect(vi.getTimerCount()).toBe(0)
  })
})
