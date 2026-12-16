import { midiLimit, songClock, type SongPart, type SongNote, type MidiSong } from './midi'

// A narrow, read-only reader for public Online Sequencer scores. Ignore
// automation except tempo, never fetch an audio track or run score scripts.
function invalid(): never {
  throw Error('This score could not be read. Try a MIDI export or another result.')
}
type Value = number | Uint8Array
function fields(buffer: Uint8Array, visit: (field: number, data: Value) => void) {
  let offset = 0
  const data = new DataView(buffer.buffer, buffer.byteOffset, buffer.length)
  const readInt = () => {
    let n = 0
    for (let i = 0; i < 10 && offset < buffer.length; i++) {
      const b = buffer[offset++]
      if (i < 5) n += (b & 127) * 128 ** i
      if (b < 128) return n >>> 0
    }
    return invalid()
  }
  while (offset < buffer.length) {
    const key = readInt(),
      id = key >>> 3,
      wire = key & 7
    if (!id) invalid()
    if (wire === 0) visit(id, readInt())
    else if (wire === 2) {
      const size = readInt()
      if (offset + size > buffer.length) invalid()
      visit(id, buffer.subarray(offset, offset + size))
      offset += size
    } else if (wire === 5) {
      if (offset + 4 > buffer.length) invalid()
      const v = data.getFloat32(offset, true)
      if (Number.isFinite(v)) visit(id, v)
      offset += 4
    } else if (wire === 1 && offset + 8 <= buffer.length) offset += 8
    else invalid()
  }
}
function row(buf: Uint8Array) {
  const values: number[] = []
  fields(buf, (i, v) => {
    if (typeof v === 'number' && i < 12) values[i] = v
  })
  return values
}
const asProgram: Record<number, number> = {
  0: 4,
  1: 24,
  3: 89,
  4: 27,
  5: 33,
  6: 80,
  7: 97,
  8: 0,
  9: 60,
  10: 57,
  11: 40,
  12: 42,
  13: 80,
  14: 80,
  15: 81,
  16: 80,
  17: 6,
  18: 46,
  19: 13,
  20: 45,
  21: 114,
  22: 104,
  23: 73,
  24: 65,
  25: 3,
  26: 10,
  27: 38,
  28: 19,
  29: 36,
  30: 81,
  32: 26,
  33: 107,
  34: 11,
  35: 28,
  37: 38,
  38: 30,
  41: 0,
  43: 4,
  44: 30,
  45: 42,
  46: 40,
  47: 48,
  48: 32,
  49: 27,
  50: 60,
  51: 57,
  52: 89,
  54: 33,
  55: 80,
  56: 38,
  57: 81,
  58: 24,
  59: 52,
  61: 61,
  62: 4,
}
const kitIds = new Set([2, 31, 36, 39, 40, 42, 53, 60, 64])
// Pads translated to General MIDI, using the sequencer's keyboard layout.
function percussion(key: number, kit: number) {
  if (kit === 36 && key >= 27 && key <= 44)
    return [35, 36, 35, 39, 39, 38, 38, 37, 42, 46, 51, 41, 43, 48, 50, 56, 80, 32][key - 27]
  if (kit === 42 && key >= 27 && key <= 46)
    return [35, 36, 35, 38, 38, 38, 41, 43, 45, 47, 48, 50, 37, 39, 42, 42, 46, 46, 49, 59][key - 27]
  if (kit === 39 && key >= 31 && key <= 36) return [35, 40, 42, 38, 38, 52][key - 31]
  if (kit === 40 && key >= 31 && key <= 47)
    return [35, 36, 40, 38, 40, 40, 41, 42, 42, 46, 41, 52, 43, 45, 49, 47, 59][key - 31]
  return key
}
export function parseScore(raw: ArrayBuffer): MidiSong {
  if (raw.byteLength > midiLimit || raw.byteLength < 12) invalid()
  const input = new Uint8Array(raw)
  const tempos = new Map<number, number>()
  const options = new Map<number, { name: string; cents: number }>()
  const lanes = new Map<number, SongNote[]>()
  let bpm = 0,
    meter = 4,
    events = 0
  fields(input, (field, data) => {
    if (typeof data === 'number') return
    if (field === 1) {
      fields(data, (k, v) => {
        if (k === 1 && typeof v === 'number') bpm = v
        if (k === 2 && typeof v === 'number') meter = v || 4
        if (k === 3 && typeof v !== 'number') {
          if (options.size > 4096) invalid()
          let id = 0,
            cents = 0,
            name = ''
          fields(v, (tag, item) => {
            if (tag === 1 && typeof item === 'number') id = item
            if (tag === 2 && typeof item !== 'number')
              fields(item, (setting, value) => {
                if (setting === 9 && typeof value === 'number') cents = value
                if (setting === 15 && typeof value !== 'number')
                  name = new TextDecoder()
                    .decode(value.slice(0, 84))
                    .replace(/[\u0000-\u001f\u202a-\u202e\u2066-\u2069]/g, ' ')
                    .trim()
              })
          })
          options.set(id, { name, cents })
        }
      })
    } else if (field === 2) {
      const [, note, step = 0, len = 1, inst = 0, amount = 1] = row(data)
      if (
        !Number.isInteger(note) ||
        note < 0 ||
        note > 127 ||
        step < 0 ||
        step > 160000 ||
        len < 0 ||
        len > 16000 ||
        ++events > 125000 ||
        !Number.isInteger(inst) ||
        lanes.size > 512
      )
        invalid()
      if (amount <= 0) return
      const list = lanes.get(inst) ?? []
      list.push({
        note,
        beat: step / 4,
        length: (len || 1) / 4,
        velocity: Math.max(1, Math.min(127, Math.round(92 * amount))),
      })
      lanes.set(inst, list)
    } else if (field === 3) {
      const [, step = 0, type = 0, , v] = row(data)
      if (type === 0 && step >= 0 && step <= 160000 && v >= 10 && v <= 999) tempos.set(step / 4, 6e7 / v)
    }
  })
  if (!(bpm >= 10 && bpm <= 999) || !Number.isInteger(meter) || meter < 1 || meter > 32) invalid()
  if (!tempos.has(0)) tempos.set(0, 6e7 / bpm)
  let duration = 0
  const parts: SongPart[] = []
  for (const [id, list] of lanes) {
    const kit = id % 10000
    const settings = options.get(id)
    const drum = kitIds.has(kit)
    const detune = drum ? 0 : Math.round((settings?.cents ?? 0) / 100)
    let until = 0,
      mean = 0,
      poly = 0
    const notes = list
      .filter((n) => n.note + detune >= 0 && n.note + detune <= 127)
      .sort((a, b) => a.beat - b.beat)
    if (!notes.length) continue
    for (const n of notes) {
      n.note = drum ? percussion(n.note, kit) : n.note + detune
      if (n.beat + 0.05 < until) poly++
      until = Math.max(until, n.beat + n.length)
      mean += n.note
    }
    duration = Math.max(until, duration)
    parts.push({
      name: settings?.name || 'Instrument ' + id,
      track: parts.length + 1,
      channel: drum ? 10 : 1,
      program: asProgram[kit] ?? 0,
      drum,
      notes,
      mean: mean / notes.length,
      poly: poly / notes.length,
      bends: false,
      sustain: false,
    })
  }
  return songClock(parts, tempos, new Map([[0, [meter, 4]]]), duration, 96)
}
