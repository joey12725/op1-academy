import { clamp, LOW, mod, type Voice } from './music'
import { read, write } from './storage'

export type MidiPrefs = {
  input: string
  output: string
  channel: number
  inChannel: number
  monitor: boolean
  demos: boolean
  backing: boolean
  transpose: number
  latency: number
  clock: 'off' | 'in' | 'out'
  pianoMap: number[]
  drumMap: number[]
}
const defaults: MidiPrefs = {
  input: '',
  output: '',
  channel: 1,
  inChannel: 0,
  monitor: false,
  demos: false,
  backing: false,
  transpose: 0,
  latency: 0,
  clock: 'off',
  pianoMap: [],
  drumMap: [],
}
export function mapMidi(note: number, prefs: MidiPrefs, kind: Voice) {
  const mapping = kind === 'drum' ? prefs.drumMap : prefs.pianoMap
  const mapped = mapping.indexOf(note)
  if (mapped !== -1) return LOW + mapped
  const shifted = note + prefs.transpose
  return kind === 'drum' ? LOW + mod(shifted - LOW, 24) : shifted
}
export function hardwareNote(note: number, prefs: MidiPrefs, kind: Voice) {
  const mapping = kind === 'drum' ? prefs.drumMap : prefs.pianoMap
  return clamp(mapping[note - LOW] ?? note - prefs.transpose, 0, 127)
}
export type MidiRoute = { output: MIDIOutput & { clear?: () => void }; prefs: MidiPrefs }
export class MidiBridge {
  access?: MIDIAccess
  prefs = { ...defaults, ...read<Partial<MidiPrefs>>('midi', {}) }
  input?: MIDIInput
  output?: MIDIOutput
  available = typeof navigator !== 'undefined' && !!navigator.requestMIDIAccess
  status = ''
  last?: { note: number; velocity: number; channel: number }
  learn?: { index: number; kind: Voice }
  onNote?: (n: number, v: number, id: string, down: boolean, at: number) => void
  onBend?: (n: number) => void
  onCC?: (cc: number, n: number) => void
  onClock?: (bpm: number) => void
  onTransport?: (status: number) => void
  kind: Voice = 'synth'
  private down = new Map<string, number>()
  private clocks: number[] = []
  private pedal = new Set<number>()
  private sustained = new Map<string, number>()
  private sent = new Map<number, number>()
  private listeners = new Set<() => void>()
  rev = 0
  subscribe = (fn: () => void) => {
    this.listeners.add(fn)
    return () => {
      this.listeners.delete(fn)
    }
  }
  private update() {
    this.rev++
    this.listeners.forEach((f) => f())
  }
  get inputs() {
    return Array.from(this.access?.inputs.values() ?? []).filter((p) => p.state === 'connected')
  }
  get outputs() {
    return Array.from(this.access?.outputs.values() ?? []).filter((p) => p.state === 'connected')
  }
  get route(): MidiRoute | undefined {
    return this.output ? { output: this.output, prefs: this.prefs } : undefined
  }
  matches(route: MidiRoute) {
    return this.output === route.output && this.prefs === route.prefs && this.output.state === 'connected'
  }
  async connect() {
    if (!this.available) {
      this.status =
        'Web MIDI needs Chrome or Edge on localhost or HTTPS. You can still use the on-screen keys.'
      this.update()
      return
    }
    try {
      this.access = await navigator.requestMIDIAccess({ sysex: false })
      this.access.onstatechange = (e) => {
        if (e.port?.state === 'disconnected' || e.port?.connection === 'closed') this.refresh()
      }
      this.refresh()
    } catch {
      this.status = 'MIDI access was blocked. Allow MIDI in the browser’s site permissions and try again.'
      this.update()
    }
  }
  configure(patch: Partial<MidiPrefs>) {
    if (
      patch.output !== undefined ||
      patch.channel !== undefined ||
      patch.demos === false ||
      patch.backing === false
    )
      this.panic()
    this.prefs = { ...this.prefs, ...patch }
    write('midi', this.prefs)
    if (patch.input !== undefined || patch.output !== undefined) this.refresh()
    else this.update()
  }
  private refresh() {
    const find = <T extends MIDIPort>(ports: T[], id: string) =>
      id === 'none'
        ? undefined
        : (ports.find((p) => p.id === id) ??
          (id ? undefined : ports.find((p) => /op[ -]?1\b/i.test(p.name ?? ''))))
    const input = find(this.inputs, this.prefs.input)
    const output = find(this.outputs, this.prefs.output)
    if (this.input !== input) this.releaseInput()
    if (this.output !== output) this.panic()
    this.input = input
    this.output = output
    if (this.input) this.input.onmidimessage = this.receive
    this.status = this.input
      ? ''
      : this.inputs.length
        ? 'Choose the MIDI input you want to play.'
        : 'Waiting for a MIDI device. Connect a data cable and switch on your OP-1.'
    this.update()
  }
  private releaseInput() {
    if (this.input) this.input.onmidimessage = null
    for (const [id, n] of [...this.down, ...this.sustained])
      this.onNote?.(n, 0, id, false, performance.now())
    this.down.clear()
    this.pedal.clear()
    this.sustained.clear()
    this.learn = undefined
  }
  disconnect() {
    if (this.access) this.access.onstatechange = null
    this.releaseInput()
    this.panic()
    this.input = undefined
    this.output = undefined
    this.access = undefined
    this.status = ''
    this.last = undefined
    this.update()
  }
  learnNote(index: number, kind: Voice) {
    this.learn = index === -1 ? undefined : { index, kind }
    this.update()
  }
  receive = (event: MIDIMessageEvent) => {
    if (!event.data) return
    const [s, n, v] = event.data,
      c = (s & 15) + 1,
      cmd = s & 240,
      t = event.timeStamp || performance.now()
    if (s >= 248) {
      if (this.prefs.clock !== 'in') return
      if (s === 248) {
        this.clocks.push(t)
        if (this.clocks.length > 24) {
          const bpm = 60000 / (t - this.clocks[0])
          if (bpm >= 35 && bpm <= 260) this.onClock?.(Math.round(bpm * 10) / 10)
          this.clocks = [t]
        }
      } else if ([250, 251, 252].includes(s)) this.onTransport?.(s)
      return
    }
    if (this.prefs.inChannel && c !== this.prefs.inChannel) return
    const id = 'midi:' + c + '-' + n
    if (cmd === 144 && v > 0) {
      this.last = { note: n, velocity: v, channel: c }
      if (this.learn) {
        const { index, kind } = this.learn
        this.learn = undefined
        if (index === -2) this.configure({ transpose: LOW - n })
        else {
          const key = kind === 'drum' ? 'drumMap' : 'pianoMap'
          const mapping = [...this.prefs[key]]
          const other = mapping.indexOf(n)
          if (other !== -1) delete mapping[other]
          mapping[index] = n
          this.configure({ [key]: mapping })
        }
        return
      }
      const note = mapMidi(n, this.prefs, this.kind)
      if (this.down.has(id) || this.sustained.has(id))
        this.onNote?.(this.down.get(id) ?? this.sustained.get(id)!, 0, id, false, t)
      this.sustained.delete(id)
      this.down.set(id, note)
      this.onNote?.(note, v / 127, id, true, t)
      this.update()
    } else if (cmd === 128 || cmd === 144) {
      const note = this.down.get(id)
      if (note === undefined) return
      if (this.pedal.has(c)) this.sustained.set(id, note)
      else this.onNote?.(note, 0, id, false, t)
      this.down.delete(id)
    } else if (cmd === 224) this.onBend?.(((v * 128 + n - 8192) / 8192) * 200)
    else if (cmd === 176) {
      if (n === 64) {
        if (v >= 64) this.pedal.add(c)
        else {
          this.pedal.delete(c)
          for (const [k, note] of this.sustained)
            if (k.startsWith('midi:' + c + '-')) {
              this.onNote?.(note, 0, k, false, t)
              this.sustained.delete(k)
            }
        }
      }
      if ([120, 123].includes(n)) {
        this.releaseInput()
        if (this.input) this.input.onmidimessage = this.receive
      }
      this.onCC?.(n, v)
    }
  }
  sendNote(note: number, v: number, delay: number, duration: number, kind: Voice) {
    if (!this.output) return false
    const n = hardwareNote(note, this.prefs, kind),
      time = performance.now() + Math.max(0, delay * 1000),
      c = this.prefs.channel - 1
    try {
      this.output.send([144 + c, n, clamp(Math.round(127 * v), 1, 127)], time)
      const off = time + Math.max(20, duration * 1000)
      this.sent.set(n, off)
      this.output.send([128 + c, n, 0], off)
      return true
    } catch {
      this.panic()
      this.status = 'MIDI output was disconnected.'
      this.update()
      return false
    }
  }
  clock(status: number, delay = 0) {
    if (this.output && this.prefs.clock === 'out')
      try {
        this.output.send([status], performance.now() + delay * 1000)
      } catch {
        /* unplug during a tick */
      }
  }
  panic() {
    try {
      if (this.output) {
        ;(this.output as MIDIOutput & { clear?: () => void }).clear?.()
        const c = this.prefs.channel - 1
        for (const [n, off] of this.sent)
          if (off >= performance.now() - 100) this.output.send([128 + c, n, 0])
        if (this.sent.size) this.output.send([176 + c, 123, 0])
      }
    } catch {
      /* already disconnected */
    }
    this.sent.clear()
  }
}
export const midi = new MidiBridge()
