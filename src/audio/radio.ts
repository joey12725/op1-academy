import { localOutput } from './inputBus'
import type { RadioBand, BroadcastState } from '../lib/radio'
import { worldRadio } from './worldRadio'

export const radioFrequency = (n: number) => (88.1 + n * 0.2).toFixed(1)
export function receptionAt(n: number, band: RadioBand) {
  const nearest = band.stations.reduce((a, b) => (Math.abs(a.index - n) <= Math.abs(b.index - n) ? a : b))
  // Scale the detuning to the station spacing, even in a sparsely covered area.
  const spacing = 99 / Math.max(1, band.stations.length - 1)
  const signal = Math.max(0.12, Math.cos((Math.PI * (nearest.index - n)) / spacing) ** 2)
  return { nearest, signal }
}

// A dial has no local fallback. Absence of a directory or a stalled stream
// means silence. The same mono bus feeds audition, sampling and Tape.
export function radioReceiver(c: AudioContext, report: (status?: BroadcastState) => void) {
  const mix = c.createBiquadFilter()
  mix.type = 'lowpass'
  const output = localOutput(c, mix)
  const station = worldRadio(c, mix, report)
  return {
    stream: output.stream,
    tune(n: number, band: RadioBand, retry = false) {
      const { signal, nearest } = receptionAt(n, band)
      mix.frequency.setTargetAtTime(2100 + signal * 12500, c.currentTime, 0.022)
      station.tune(nearest, band.place.code, signal, retry)
    },
    stop() {
      station.stop()
      mix.disconnect()
      output.stream.getTracks().forEach((t) => t.stop())
    },
  }
}
