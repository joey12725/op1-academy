import { clamp } from '../lib/music'

// The original shows green for a master and orange for an external clock.
// A turn of green selects the link. Shift changes the pulse subdivision.
export const clockLabels = [
  'Free',
  'Beat Match',
  'Sync',
  'PO · master',
  '1/16 · master',
  'PO · follow',
  '1/16 · follow',
]
export const externalClock = (mode: number) => mode === 2 || mode === 5 || mode === 6
export const beatMatch = (mode: number) => mode === 1 || mode === 3 || mode === 4
export const pulseCount = (mode: number) =>
  mode === 4 || mode === 6 ? 4 : mode === 3 || mode === 5 ? 2 : 0
export function turnClock(mode: number, d: number, shift: boolean) {
  if (!d) return mode
  if (shift && mode >= 3) return (mode >= 5 ? 5 : 3) + Number(d > 0)
  const slot = mode < 3 ? mode : mode < 5 ? 3 : 4
  const next = clamp(slot + d, 0, 4)
  return next < 3 ? next : (next === 3 ? 3 : 5) + Number(pulseCount(mode) === 4)
}
export function linkClock(mode: number, route: 'in' | 'out' | 'off') {
  if (route === 'off') return 0
  if (mode < 3) return route === 'in' ? 2 : 1
  return (route === 'in' ? 5 : 3) + Number(pulseCount(mode) === 4)
}
export function nudge(pos: number, d: number, bpm: number, speed: number) {
  return pos + (d * 60 * speed) / (bpm * 24)
}
/** The worklet indexes seconds of tape at 1×. At half speed the playhead
 * travels only half a second of tape per second of audible music. */
export function tapeBar(bpm: number, speed: number) {
  return (240 * speed) / bpm
}

/** Keep the same number of frames per beat when the master speed changes.
 * Always work from the original pair rather than a previously rounded BPM. */
export function speedChange(base: { bpm: number; speed: number }, speed: number, clock: number) {
  const desired = clamp(speed, 0.25, 3)
  if (!beatMatch(clock)) return { speed: desired, bpm: base.bpm }
  return { speed: desired, bpm: clamp(Math.round(((base.bpm * desired) / base.speed) * 10) / 10, 35, 260) }
}
