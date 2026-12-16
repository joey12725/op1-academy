import { create } from 'zustand'
import { z } from 'zod'
import { bandSize, dialSchema, placeSchema, stationSchema } from '../audio/radioDial.mjs'
import { reception, receptionAt, seekStation } from '../audio/radio'
import { read, write } from './storage'

export type RadioPlace = z.infer<typeof placeSchema>
export type RadioDial = z.infer<typeof dialSchema>
export type Broadcast = z.infer<typeof stationSchema> & { index: number }
export type RadioBand = { place: RadioPlace; stations: Broadcast[] }
export type BroadcastState = { id: string; phase: 'connecting' | 'live' | 'failed'; issue?: string }

export function radioBand(dial: RadioDial, bank: number): RadioBand {
  const first = bank * bandSize
  const chunk = dial.stations.slice(first, first + bandSize)
  return {
    place: dial.place,
    stations: chunk.map((s, i) => ({
      ...s,
      index: chunk.length === 1 ? 50 : Math.round((i * 99) / (chunk.length - 1)),
    })),
  }
}
export function stationPosition(dial: RadioDial, id: string) {
  const i = dial.stations.findIndex((s) => s.id === id)
  if (i < 0) return
  const bank = Math.floor(i / bandSize)
  return { bank, index: radioBand(dial, bank).stations[i % bandSize].index }
}
const settings = z
  .object({ dial: dialSchema, bank: z.int().min(0).max(5), enabled: z.boolean() })
  .refine((v) => v.bank * bandSize < v.dial.stations.length)
const key = 'world-radio.1'
const initial = settings.safeParse(read(key, null)).data
type RadioSettings = {
  dial?: RadioDial
  bank: number
  band?: RadioBand
  state?: BroadcastState
  retry?: () => void
}

export const useRadio = create<RadioSettings>(() => ({
  dial: initial?.dial,
  bank: initial?.bank ?? 0,
  band: initial?.enabled ? radioBand(initial.dial, initial.bank) : undefined,
}))

export function selectRadio(dial: RadioDial | undefined, bank: number, enabled: boolean) {
  const next = dial && settings.parse({ dial, bank, enabled })
  const band = next?.enabled ? radioBand(next.dial, bank) : undefined
  useRadio.setState({ dial: next?.dial, bank, band })
  return write(key, next ?? null)
}

// Pressing green steps through the whole location, including the first or
// last carrier of the adjacent dial. Turning green still tunes continuously.
export function seekOnDial(
  n: number,
  direction: 1 | -1,
  { dial, bank, band }: Pick<RadioSettings, 'dial' | 'bank' | 'band'>,
) {
  if (!band || !dial) return { bank, index: seekStation(n) }
  const next =
    direction === -1 ? band.stations.findLast((s) => s.index < n) : band.stations.find((s) => s.index > n)
  if (next) return { bank, index: next.index }
  const total = Math.ceil(dial.stations.length / bandSize)
  const group = (bank + direction + total) % total
  const stations = radioBand(dial, group).stations
  return { bank: group, index: (direction === 1 ? stations[0] : stations.at(-1)!).index }
}
export function radioName(n: number) {
  const band = useRadio.getState().band
  return band ? receptionAt(n, band).nearest.name : reception(n).name
}
