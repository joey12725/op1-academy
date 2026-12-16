/** Standard MIDI files use musical ticks. Keep their tempo and signature
 * changes while choosing a passage, and keep original pitches until the
 * whole passage has been fitted to the keyboard. System messages, lyric
 * events, embedded text and device commands never reach Web MIDI. */
export const midiLimit = 4 * 1024 * 1024
export type SongNote = { note: number; beat: number; length: number; velocity: number }
export type SongPart = {
  role?: Exclude<PartRole, 'Sound' | 'Arrangement'>
  track: number
  channel: number
  program: number
  name: string
  notes: SongNote[]
  drum: boolean
  mean: number
  poly: number
  bends: boolean
  sustain: boolean
}
export type Bar = { beat: number; length: number; meter: string }
type Tempo = { beat: number; micros: number; time: number }
export type MidiSong = {
  digest?: string
  parts: SongPart[]
  bars: Bar[]
  tempo: Tempo[]
  seconds: number
  ppq: number
}
const bad = () => Error('This is not a complete Standard MIDI File. Try another .mid or .midi arrangement.')
const large = () => Error('This song is too large. Choose a MIDI excerpt with fewer tracks or bars.')
function name(bytes: Uint8Array) {
  return new TextDecoder()
    .decode(bytes.slice(0, 150))
    .replace(/[\u0000-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069\ufffd]+/g, ' ')
    .trim()
    .slice(0, 84)
}
export function tempoAt(list: Tempo[], beat: number) {
  let first = 0,
    last = list.length - 1
  while (first < last) {
    const m = Math.ceil((first + last) / 2)
    if (list[m].beat > beat) last = m - 1
    else first = m
  }
  return list[first]
}
export function secondsAt(list: Tempo[], beat: number) {
  const t = tempoAt(list, beat)
  return t.time + ((beat - t.beat) * t.micros) / 1000000
}
export const bpmAt = (list: Tempo[], beat: number) => 60000000 / tempoAt(list, beat).micros

export function parseMidi(file: ArrayBuffer): MidiSong {
  if (file.byteLength > midiLimit) throw large()
  const data = new Uint8Array(file)
  const view = new DataView(file)
  let pos = 0,
    end = data.length,
    total = 0,
    count = 0,
    duration = 0
  const requireBytes = (n: number) => {
    if (n < 0 || pos + n > end) throw bad()
  }
  const byte = () => {
    requireBytes(1)
    return data[pos++]
  }
  const short = () => {
    requireBytes(2)
    pos += 2
    return view.getUint16(pos - 2)
  }
  const long = () => {
    requireBytes(4)
    pos += 4
    return view.getUint32(pos - 4)
  }
  const number = () => {
    let v = 0
    for (let i = 0; i < 4; i++) {
      const b = byte()
      v = v * 128 + (b & 127)
      if (b < 128) return v
    }
    throw bad()
  }
  if (long() !== 0x4d546864) throw bad()
  const head = long()
  requireBytes(head)
  if (head < 6) throw bad()
  const format = short(),
    tracks = short(),
    ppq = short()
  if (format > 1 || !ppq || ppq & 0x8000)
    throw Error('Choose a type 0 or 1 MIDI file with a musical beat clock.')
  if (!tracks || tracks > 256) throw large()
  pos = head + 8
  const tempi = new Map([[0, 500000]])
  const meters = new Map([[0, [4, 4]]])
  const parts: SongPart[] = []
  for (let track = 1; track <= tracks; track++) {
    end = data.length
    if (long() !== 0x4d54726b) throw bad()
    const size = long()
    requireBytes(size)
    end = pos + size
    let tick = 0,
      running = 0,
      title = ''
    const instrument = new Uint8Array(16)
    const lanes = new Map<number, SongPart>()
    const bent = new Set<number>(),
      pedal = new Set<number>()
    const open = new Map<number, SongNote>()
    function close(id: number) {
      const event = open.get(id)
      if (!event) return
      event.length = Math.max(1 / ppq, tick / ppq - event.beat)
      duration = Math.max(duration, event.beat + event.length)
      open.delete(id)
    }
    while (pos < end) {
      if (++total > 450000) throw large()
      tick += number()
      const beat = tick / ppq
      if (beat > 40000) throw large()
      let cmd = byte()
      if (cmd < 128) {
        if (!running) throw bad()
        cmd = running
        pos--
      }
      if (cmd === 255) {
        const type = byte(),
          n = number()
        requireBytes(n)
        if (type === 3 && !title) title = name(data.subarray(pos, pos + n))
        if (type === 81 && n === 3) {
          const v = data[pos] * 65536 + data[pos + 1] * 256 + data[pos + 2]
          if (v) tempi.set(beat, v)
        }
        if (type === 88 && n >= 2 && data[pos] && data[pos + 1] <= 6)
          meters.set(beat, [data[pos], 2 ** data[pos + 1]])
        pos += n
        if (type === 47) break
        continue
      }
      if (cmd === 240 || cmd === 247) {
        const n = number()
        requireBytes(n)
        pos += n
        running = 0
        continue
      }
      if (cmd >= 240) throw bad()
      running = cmd
      const type = cmd >> 4,
        ch = cmd & 15
      const a = byte(),
        b = type === 12 || type === 13 ? 0 : byte()
      if (a > 127 || b > 127) throw bad()
      if (type === 12) {
        instrument[ch] = a
        continue
      }
      if (type === 14 && (a || b !== 64)) bent.add(ch)
      if (type === 11 && a === 64 && b >= 64) pedal.add(ch)
      if (type !== 8 && type !== 9) continue
      const id = ch * 128 + a
      close(id)
      if (type === 8 || !b) continue
      if (++count > 125000) throw large()
      const program = instrument[ch],
        key = ch * 128 + program
      let lane = lanes.get(key)
      if (!lane) {
        if (parts.length + lanes.size >= 512) throw large()
        lane = {
          track,
          channel: ch + 1,
          program,
          name: '',
          drum: ch === 9,
          notes: [],
          mean: 0,
          poly: 0,
          bends: false,
          sustain: false,
        }
        lanes.set(key, lane)
      }
      const event = { beat, note: a, length: 0, velocity: b }
      lane.notes.push(event)
      open.set(id, event)
    }
    pos = end
    for (const id of open.keys()) close(id)
    for (const lane of lanes.values()) {
      lane.name = title
      lane.bends = bent.has(lane.channel - 1)
      lane.sustain = pedal.has(lane.channel - 1)
      let until = 0
      for (const n of lane.notes) {
        lane.mean += n.note
        if (n.beat + 0.05 < until) lane.poly++
        until = Math.max(until, n.beat + n.length)
      }
      lane.mean /= lane.notes.length
      lane.poly /= lane.notes.length
      parts.push(lane)
    }
  }
  if (!parts.length) throw Error('This file has no played notes. Try a different arrangement.')
  return songClock(parts, tempi, meters, duration, ppq)
}
export function songClock(
  parts: SongPart[],
  tempi: Map<number, number>,
  meters: Map<number, number[]>,
  duration: number,
  ppq: number,
): MidiSong {
  if (!parts.length || !(duration > 0)) throw Error('This arrangement has no played notes.')
  const tempo: Tempo[] = []
  for (const [beat, micros] of [...tempi].sort((a, b) => a[0] - b[0])) {
    const prev = tempo.at(-1)
    const time = prev ? prev.time + ((beat - prev.beat) * prev.micros) / 1e6 : 0
    if (prev?.micros !== micros) tempo.push({ beat, time, micros })
  }
  const changes = [...meters].sort((a, b) => a[0] - b[0])
  const bars: Bar[] = []
  for (const [i, [from, [num, den]]] of changes.entries()) {
    const limit = Math.min(duration, changes[i + 1]?.[0] ?? Infinity)
    for (let beat = from; beat < limit - 0.000001; beat += (num * 4) / den) {
      if (bars.length >= 10000) throw large()
      const length = Math.min((num * 4) / den, (changes[i + 1]?.[0] ?? Infinity) - beat)
      bars.push({ beat, length, meter: num + '/' + den })
    }
  }
  if (!bars.length) throw bad()
  return { parts, bars, tempo, ppq, seconds: secondsAt(tempo, duration) }
}

const groups = [
  'Piano',
  'Mallets',
  'Organ',
  'Guitar',
  'Bass',
  'Strings',
  'Ensemble',
  'Brass',
  'Reed',
  'Flute',
  'Synth lead',
  'Synth pad',
  'Synth texture',
  'Plucked',
  'Percussion',
  'Sound effects',
]
const programs: Record<number, string> = {
  0: 'Piano',
  4: 'Electric piano',
  24: 'Nylon guitar',
  27: 'Clean guitar',
  30: 'Distorted guitar',
  32: 'Acoustic bass',
  33: 'Finger bass',
  34: 'Picked bass',
  38: 'Synth bass 1',
  39: 'Synth bass 2',
  40: 'Violin',
  48: 'Strings',
  52: 'Choir',
  56: 'Trumpet',
  65: 'Alto sax',
  73: 'Flute',
  80: 'Square lead',
  81: 'Saw lead',
  88: 'New age pad',
  89: 'Warm pad',
}
export function programName(p: SongPart) {
  return p.drum ? 'GM drums' : (programs[p.program] ?? groups[Math.floor(p.program / 8)])
}
export function instrumentName(p: SongPart) {
  const label = programName(p)
  return p.name && p.name.toLowerCase() !== label.toLowerCase() ? p.name + ' · ' + label : label
}
export const partRoles = ['Melody', 'Bass', 'Drums', 'Chords', 'Sound', 'Arrangement'] as const
export type PartRole = (typeof partRoles)[number]
export function suggestedRole(p: SongPart): Exclude<PartRole, 'Sound' | 'Arrangement'> {
  if (p.role) return p.role
  if (p.drum) return 'Drums'
  if ((p.program >= 32 && p.program <= 39) || p.mean < 49 || /\bbass\b/i.test(p.name)) return 'Bass'
  if (p.poly > 0.39 || /\b(chords?|pads?|comping)\b/i.test(p.name)) return 'Chords'
  return 'Melody'
}
export function rankedParts(song: MidiSong, focus: PartRole) {
  const score = (p: SongPart) => {
    const role = suggestedRole(p)
    const special = focus === 'Melody' && /\b(lead|voice|vocals?|melody|hook|vox)\b/i.test(p.name)
    return (
      (role === focus ? 12 : 0) +
      (p.drum && focus !== 'Drums' ? -18 : 0) +
      (special ? 7 : 0) +
      (focus === 'Melody' && p.program >= 80 && p.program < 88 ? 2 : 0) +
      Math.min(2, p.notes.length / 16) -
      (focus === 'Melody' ? p.poly * 5 + Math.abs(p.mean - 68) / 16 : 0)
    )
  }
  return song.parts
    .map((p, index) => ({ index, score: score(p) }))
    .sort((a, b) => b.score - a.score)
    .map((p) => p.index)
}
