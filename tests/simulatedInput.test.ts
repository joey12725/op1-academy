import { describe, expect, it, vi } from 'vitest'
import {
  simulateInput,
  simulationName,
  simulationSamples,
  simulatedInputs,
  triggerSimulation,
} from '../src/audio/simulatedInput'
import { openInput, stopTracks } from '../src/audio/record'
import { splitSample } from '../src/audio/crate'
import { analyze } from '../src/audio/signal'
import { SampleCapture } from '../src/audio/sampling'
import { prepareSample } from '../src/audio/samplePatch'
import { engine } from '../src/audio/engine'
import { drumResponse } from '../src/audio/drumDynamics'

describe('simulated music input', () => {
  it('makes a sliced kit with a neutral transient and level, even for a loud recording', async () => {
    const pcm = simulationSamples('sim:kitchen', 48000)
    const load = vi.spyOn(engine, 'loadSample').mockResolvedValue(2)
    const sample = vi
      .spyOn(engine, 'getSample')
      .mockReturnValue({ sampleRate: 48000, getChannelData: () => pcm } as unknown as AudioBuffer)
    try {
      const { patch } = await prepareSample(new Blob([new Uint8Array(64)]), 'New kit', 'drum')
      expect(new Set(patch.slices.map((s) => s.start)).size).toBe(4)
      expect(drumResponse(patch.adsr)).toMatchObject({ peak: 1, overall: 1, late: 1 })
    } finally {
      load.mockRestore()
      sample.mockRestore()
    }
  })
  for (const rate of [24000, 44100, 48000]) {
    it('produces one clean attack per kitchen sample at ' + rate + ' Hz even after input latency', () => {
      const pcm = simulationSamples('sim:kitchen', rate)
      expect(pcm).toHaveLength(rate * 2)
      expect(analyze(pcm, rate).clipPercent).toBe(0)
      for (const offset of [0, 128, 384, 516]) {
        const take = new SampleCapture(rate, 2)
        take.settings(75, 0)
        take.push(new Float32Array(offset))
        expect(take.push(pcm)).toBe(true)
        const slices = splitSample(take.data, rate, 'hits')
        expect(new Set(slices.map((s) => s.start)).size).toBe(4)
        for (let k = 0; k < 4; k++) {
          const at = 0.055 + k / 2 + offset / rate
          expect(Math.abs(slices[k].start * 2 - at)).toBeLessThan(0.022)
        }
      }
    })
    it('waits for the pluck, and marks four pulses half a second apart at ' + rate + ' Hz', () => {
      const pcm = simulationSamples('sim:glass', rate)
      const take = new SampleCapture(rate, 1)
      take.settings(75, 68)
      expect(take.push(pcm.subarray(0, Math.round(rate * 0.05)))).toBe(false)
      expect(take.started).toBe(false)
      expect(take.push(pcm.subarray(Math.round(rate * 0.05)))).toBe(true)
      expect(take.started).toBe(true)
      const result = analyze(take.data, rate)
      expect(result.clipPercent).toBe(0)
      expect(result.peakDb).toBeGreaterThan(-10)
      const pulses = simulationSamples('sim:pulse', rate)
      const { onsetMs } = analyze(pulses, rate)
      expect(onsetMs).toHaveLength(4)
      onsetMs.forEach((at, i) => expect(Math.abs(at - 55 - 500 * i)).toBeLessThan(14))
    })
  }
  it('does not start during arming, and stops every input independently on cancel or close', () => {
    const sources: ReturnType<typeof node>[] = []
    function node() {
      return { start: vi.fn(), stop: vi.fn(), connect: vi.fn(), disconnect: vi.fn() }
    }
    const c = {
      sampleRate: 24000,
      createBuffer: () => ({ getChannelData: () => new Float32Array(48000) }),
      createMediaStreamDestination: () => {
        const track = { stop: vi.fn(), addEventListener: vi.fn() }
        return { stream: { getAudioTracks: () => [track], getTracks: () => [track] }, disconnect: vi.fn() }
      },
      createBufferSource: () => {
        const n = node()
        sources.push(n)
        return n
      },
    } as unknown as AudioContext
    const a = simulateInput(c, simulatedInputs[0], true)
    const b = simulateInput(c, simulatedInputs[1])
    expect(simulationName(a)).toContain('Kitchen kit')
    expect(sources[0].start).not.toHaveBeenCalled()
    expect(sources[1].start).toHaveBeenCalledOnce()
    triggerSimulation(a)
    triggerSimulation(a)
    expect(sources[0].start).toHaveBeenCalledOnce()
    stopTracks(a)
    expect(sources[0].stop).toHaveBeenCalledOnce()
    expect(sources[0].disconnect).toHaveBeenCalledOnce()
    expect(a.getTracks()[0].stop).toHaveBeenCalledOnce()
    expect(simulationName(a)).toBeUndefined()
    expect(sources[1].stop).not.toHaveBeenCalled()
    stopTracks(b)
    const cancelled = simulateInput(c, simulatedInputs[2], true)
    stopTracks(cancelled)
    triggerSimulation(cancelled)
    expect(sources[2].start).not.toHaveBeenCalled()
    expect(sources[2].disconnect).toHaveBeenCalledOnce()
  })
  it('keeps generated music out of the speech input', async () => {
    await expect(openInput('sim:kitchen', 'voice')).rejects.toThrow('microphone')
  })
})
