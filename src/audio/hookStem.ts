import type { Take } from './record'
import { readClip } from '../lib/storage'
import { pcmHeader, playbackBuffer } from './files'

// The saved part is only what played during the four bars, never an
// instrument file, a slot address, or the uncut recording behind a kit.
export const hookRate = 32000
export const hookFrames = (bpm: number) => Math.ceil((hookRate * 16 * 60) / bpm)
export function validHookStem(file: ArrayBuffer, bpm: number) {
  if (!(bpm >= 35 && bpm <= 260)) return false
  const samples = hookFrames(bpm) * 2
  if (file.byteLength !== samples + 44) return false
  const header = new Uint8Array(file, 0, 44)
  return new Uint8Array(pcmHeader(samples, 1, hookRate)).every((v, i) => header[i] === v)
}
export async function recordedDrums(take: Take, read = readClip) {
  if (!take.meta.drumStem) return
  const blob = take.drums ?? (await read('drums:' + take.meta.id))
  const file = await blob?.arrayBuffer()
  if (!file || !validHookStem(file, take.meta.bpm))
    throw Error(
      'The drum recording is missing. The melody is still safe. Restore the original take from a backup.',
    )
  return file
}
export async function hookBacking(take: Take, c: BaseAudioContext) {
  const file = await recordedDrums(take)
  return file ? playbackBuffer(c, file) : undefined
}
