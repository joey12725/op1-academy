import { clamp } from '../lib/music'

/** Patch and backup source IDs are stable. The original's blue encoder
 * visits four positions. The red jack changes the first icon in place. */
export const inputNames = ['Mic', 'Line in', 'USB', 'Radio', 'Ear']
const order = [0, 3, 2, 4]
export function inputPosition(source: number) {
  return Math.max(0, order.indexOf(source))
}
export function inputAt(position: number, line = false) {
  const source = order[clamp(Math.round(position), 0, 3)]
  return source === 0 && line ? 1 : source
}
export function turnInput(source: number, delta: number, line: boolean) {
  return inputAt(inputPosition(source) + delta, line)
}
export const jackY = 2.47
