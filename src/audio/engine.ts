import { localOutput, inputBus, disconnectInput } from './inputBus'
import { clamp, type Voice } from '../lib/music'
import { printBuffers, type PrintedTape, type TapeLayout } from './tapeLayout'
import { clearsQueue, queueLoop } from './loopQueue'
import { prepareStarter, starterKey, starterSample } from './starter'
import { MasterBus } from './master'
import { HeldLine } from './heldLine'
import { mediaStore } from '../lib/storage'
import { patchFor, type Patch, type Quad, type Fx } from '../instrument/patches'
import { gain, sound, type Sound, filter } from './sound'
import { effect } from './effects'
import { modulationState, needsControlClock, soundingPatch } from './targets'
import {
  recordStart,
  tapeState,
  type TapeState,
  type TapeMessage,
  type TapeMemory,
  type Reel,
} from './tape'
import worklet from './tape.worklet.ts?worker&url'
import { decode } from './files'

export type Mix = { eq: Quad; fx: Quad; effect: Fx; fxOn: boolean; master: Quad; volume: number }
export const defaultMix = (): Mix => ({
  eq: [50, 50, 50, 0],
  fx: [34, 51, 28, 25],
  effect: 'Delay',
  fxOn: false,
  master: [80, 80, 0, 50],
  volume: 70,
})
type Chain = ReturnType<typeof effect>
type Active = { voice: Sound; id: string; kind: Voice; velocity: number; patch: Patch }
export class Engine {
  context?: AudioContext
  private dry!: GainNode
  private signal!: GainNode
  private monitor!: GainNode
  private tapeInput!: GainNode
  private master!: GainNode
  private playback!: GainNode
  private backing!: GainNode
  private clickBus!: GainNode
  private full!: MediaStreamAudioDestinationNode
  private insert!: GainNode
  private masterBus!: MasterBus
  get outputLevels() {
    return this.masterBus?.levels
  }
  private eq!: BiquadFilterNode[]
  private output!: MediaStreamAudioDestinationNode
  private direct!: MediaStreamAudioDestinationNode
  private fft!: AnalyserNode
  private meter = new Float32Array(256)
  private active: Active[] = []
  private controlClock?: ReturnType<typeof setInterval>
  private hearable() {
    const now = this.time
    return this.active.findLast(
      ({ id, voice, patch }) =>
        !id.startsWith('bg:') && patch === this.patch && voice.at <= now && voice.ends > now,
    )
  }
  get heldPitch() {
    return this.line.pitch
  }
  get playingPatch() {
    if (!this.patch.modOn) return this.patch
    const item = this.hearable()
    return item
      ? soundingPatch(
          this.patch,
          this.modulation,
          this.time,
          item.voice.at,
          item.voice === this.line.current ? (this.line.pitch ?? item.voice.note) : item.voice.note,
          item.velocity,
        )
      : this.patch
  }
  private followControl() {
    const running =
      needsControlClock(this.patch) &&
      !!this.context &&
      this.context.state !== 'closed' &&
      this.active.some((v) => !v.id.startsWith('bg:') && v.patch === this.patch && v.voice.ends > this.time)
    if (!running) {
      if (this.controlClock !== undefined) clearInterval(this.controlClock)
      this.controlClock = undefined
    } else if (this.controlClock === undefined) {
      this.controlClock = setInterval(() => this.refreshModulation(), 24)
    }
  }
  private scheduled: AudioScheduledSourceNode[] = []
  private buffers = new Set<AudioBufferSourceNode>()
  get liveNotes() {
    return this.active.some((v) => v.voice.at <= this.time && v.voice.ends > this.time)
  }
  get playingBuffers() {
    return this.buffers.size > 0
  }
  private kit = patchFor('drum', 0)
  private bass = patchFor('synth', 3)
  private chord = patchFor('synth', 0)
  private fx?: Chain
  private masterFx?: Chain
  private fxKey = ''
  private masterKey = ''
  private ready?: Promise<void>
  private lastNote?: number
  private line = new HeldLine((id, n, velocity) => this.play(id, n, velocity))
  private tapeNode?: AudioWorkletNode
  private tapeOrder = 0
  private queue: TapeMessage[] = []
  private pendingMemory: ((clip: TapeMemory | null) => void)[] = []
  private pendingLayout: ((layout: TapeLayout) => void)[] = []
  private pendingAppend: ((message: string) => void)[] = []
  private pendingExports: ((r: Reel) => void)[] = []
  private saving?: ReturnType<typeof setTimeout>
  private inputNode?: AudioNode
  readonly modulation = modulationState()
  private inputTap?: AnalyserNode
  private inputMeter?: ReturnType<typeof setInterval>
  private inputGain?: GainNode
  private sampleBuffers = new Map<string, AudioBuffer>()
  tape = tapeState()
  mix = defaultMix()
  patch = patchFor('synth', 0)
  onSample?: () => void
  onTape?: (s: TapeState) => void
  onError?: (message: string) => void
  get time() {
    return this.context?.currentTime ?? 0
  }
  recordingNodes(solo = false, includeBacking = false, input?: AudioNode): AudioNode[] {
    this.start()
    return solo
      ? [this.signal]
      : includeBacking
        ? [input ?? this.masterBus.output, this.backing]
        : [input ?? this.masterBus.output]
  }
  get listeningBus() {
    this.listen()
    return this.master
  }
  get stream() {
    this.start()
    return this.output.stream
  }
  get mixStream() {
    this.start()
    return this.full.stream
  }
  get soloStream() {
    this.start()
    return this.direct.stream
  }
  get level() {
    if (!this.fft) return 0
    this.fft.getFloatTimeDomainData(this.meter)
    let x = 0
    for (const v of this.meter) x += v * v
    return Math.sqrt(x / this.meter.length)
  }
  // Auditioning an excerpt only needs speakers and a meter. Attach Tape,
  // recording destinations and mixer worklets when the instrument is used.
  // Keep one audio clock across the handoff, including on mobile browsers.
  listen() {
    if (!this.context) {
      const c = (this.context = new AudioContext({ latencyHint: 'interactive' }))
      this.master = gain(c, c.destination, this.mix.volume / 100)
      this.fft = c.createAnalyser()
      this.fft.fftSize = 256
      this.master.connect(this.fft)
    }
    if (this.context.state !== 'running')
      void this.context
        .resume()
        .catch(() =>
          this.onError?.('Could not start audio. Check the browser output device, then press a key.'),
        )
    return this.context
  }
  start() {
    const c = this.listen()
    if (!this.masterBus) {
      this.full = c.createMediaStreamDestination()
      this.masterBus = new MasterBus(c, this.mix.master)
      this.playback = this.masterBus.input
      const out = this.masterBus.output
      out.connect(this.master)
      this.output = localOutput(c, out)
      out.connect(this.full)
      this.insert = gain(c, this.playback)
      const hi = filter(c, this.insert, 'highshelf', 5300)
      const mid = filter(c, hi, 'peaking', 1070)
      const lo = filter(c, mid, 'lowshelf', 220)
      this.eq = [lo, mid, hi]
      this.monitor = gain(c, lo)
      this.signal = gain(c, this.monitor)
      this.direct = localOutput(c, this.signal)
      this.dry = gain(c, this.signal)
      this.tapeInput = c.createGain()
      this.signal.connect(this.tapeInput)
      this.backing = gain(c, this.master, 0.68)
      this.backing.connect(this.full)
      this.clickBus = gain(c, this.master, 0.68)
      this.setPatch(this.patch)
      this.setMix(this.mix)
      this.ready = this.attachTape(c).catch(() => {
        this.onError?.('Tape needs AudioWorklet on localhost or HTTPS. Playing keys is still available.')
      })
    }
    return c
  }
  private async attachTape(c: AudioContext) {
    await c.audioWorklet.addModule(worklet)
    const tapeNode = new AudioWorkletNode(c, 'academy-tape', {
      numberOfInputs: 1,
      numberOfOutputs: 1,
      outputChannelCount: [2],
      channelCountMode: 'explicit',
      channelCount: 1,
    })
    this.tapeInput.connect(tapeNode)
    tapeNode.connect(this.monitor)
    tapeNode.port.onmessage = ({ data }) => {
      if (data.state) {
        this.tape = data.state
        this.onTape?.(this.tape)
      }
      if (data.reel) this.pendingExports.shift()?.(data.reel)
      if (data.layout) this.pendingLayout.shift()?.(data.layout)
      if ('appendResult' in data) this.pendingAppend.shift()?.(data.appendResult)
      if ('clip' in data) this.pendingMemory.shift()?.(data.clip)
      if (data.dirty) {
        clearTimeout(this.saving)
        this.saving = setTimeout(() => {
          void this.saveTape()
        }, 650)
      }
    }
    const reel = await mediaStore<Reel>('tape').catch(() => undefined)
    this.tapeNode = tapeNode
    if (reel) this.postTape({ load: reel })
    for (const message of this.queue) this.postTape(message)
    this.queue = []
  }
  async saveTape() {
    if (!this.tapeNode || this.tape.recording) return
    const reel = await this.getTape()
    if (reel)
      await mediaStore('tape', reel).catch(() =>
        this.onError?.('Tape could not be saved. Export your audio before leaving.'),
      )
  }
  async tapeLayout() {
    this.start()
    await this.ready
    if (!this.tapeNode) throw new Error('Virtual Tape needs AudioWorklet in this browser.')
    return new Promise<TapeLayout>((resolve) => {
      this.tapeNode!.port.postMessage({ layout: true })
      this.pendingLayout.push(resolve)
    })
  }
  async printTape(print: PrintedTape) {
    if (!this.tapeNode) throw new Error('Virtual Tape is unavailable.')
    const status = await new Promise<string>((resolve) => {
      this.postTape({ print }, printBuffers(print))
      this.pendingAppend.push(resolve)
    })
    if (status) throw new Error(status)
  }
  async appendTape(parts: NonNullable<TapeMessage['append']>) {
    this.start()
    await this.ready
    if (!this.tapeNode) throw new Error('Virtual Tape needs AudioWorklet in this browser.')
    const message = await new Promise<string>((resolve) => {
      this.postTape({ append: parts })
      this.pendingAppend.push(resolve)
    })
    if (message) throw new Error(message)
  }
  async getTape() {
    this.start()
    await this.ready
    if (!this.tapeNode) return
    return new Promise<Reel>((resolve) => {
      this.pendingExports.push(resolve)
      this.tapeNode!.port.postMessage({ export: true })
    })
  }
  async lifted(seconds: 6 | 12) {
    this.start()
    await this.ready
    if (!this.tapeNode) return null
    return new Promise<TapeMemory | null>((resolve) => {
      this.pendingMemory.push(resolve)
      this.tapeNode!.port.postMessage({ readMemory: seconds })
    })
  }
  private postTape(message: TapeMessage, transfer: Transferable[] = [], trigger = false) {
    const node = this.tapeNode!
    const order = ++this.tapeOrder
    // AudioParams use float32. Beyond the exact integer range keep using
    // just the ordered port, as we do when first attaching the worklet.
    if (trigger && order <= 0xffffff)
      node.parameters
        .get('record')
        ?.setValueAtTime(message.set?.singlePass ? -order : order, node.context.currentTime)
    node.port.postMessage({ ...message, order }, transfer)
  }
  recordTape(singlePass: boolean) {
    this.send({ set: recordStart(this.tape, singlePass) }, !this.tape.playing)
  }
  send(message: TapeMessage, trigger = false) {
    this.start()
    if (message.set)
      this.tape = {
        ...this.tape,
        ...(clearsQueue(message.set) ? { queued: undefined } : {}),
        ...message.set,
      }
    if (message.loopMove) this.tape = { ...this.tape, ...queueLoop(this.tape, message.loopMove) }
    if (!this.tapeNode) this.queue.push(message)
    else this.postTape(message, [], trigger)
  }
  setTape(set: Partial<TapeState>) {
    this.send({ set })
  }
  setPatch(p: Patch) {
    this.line.select(p, this.time)
    if (this.patch !== p) this.lastNote = undefined
    this.patch = p
    this.refreshModulation()
    if (p.source && !this.sampleBuffers.has(p.source)) void this.restoreSample(p.source)
    else if (starterKey(p) && !starterSample(p)) {
      void prepareStarter(p).then(
        (loaded) => {
          if (loaded && this.sample === loaded) this.onSample?.()
        },
        () =>
          this.onError?.(
            'This browser could not prepare the starter sample. You can still load a recording.',
          ),
      )
    }
  }
  private setEffect(p: Patch) {
    const key = JSON.stringify([p.fxOn, p.effect, p.fx])
    if (!this.context || !this.masterBus || this.fxKey === key) return
    this.fxKey = key
    if (p.fxOn && this.fx?.type === p.effect) {
      this.fx.change(p.fx)
      return
    }
    this.dry.disconnect()
    this.fx?.dispose()
    this.fx = p.fxOn ? effect(this.context, this.signal, p.effect, p.fx) : undefined
    this.dry.connect(this.fx?.input ?? this.signal)
  }
  setMix(m: Mix) {
    this.mix = m
    const c = this.context
    if (!c) return
    const ramp = (p: AudioParam, n: number) => p.setTargetAtTime(n, c.currentTime, 0.016)
    ramp(this.master.gain, m.volume / 100)
    if (!this.masterBus) return
    this.masterBus.set(m.master)
    this.eq.forEach((n, i) => ramp(n.gain, ((m.eq[i] - 50) * 0.3 * m.eq[3]) / 99))
    const key = JSON.stringify([m.fxOn, m.effect, m.fx])
    if (this.masterKey === key) return
    this.masterKey = key
    if (m.fxOn && this.masterFx?.type === m.effect) {
      this.masterFx.change(m.fx)
      return
    }
    this.insert.disconnect()
    this.masterFx?.dispose()
    this.masterFx = m.fxOn ? effect(c, this.playback, m.effect, m.fx) : undefined
    this.insert.connect(this.masterFx?.input ?? this.playback)
  }
  withBacking(stream: MediaStream, tape = false) {
    const c = this.start(),
      sensor = inputBus(c, stream),
      mix = c.createMediaStreamDestination()
    const balance = gain(c, mix, 0.85)
    sensor.connect(balance)
    // Tape and the player's virtual keys arrive on the master bus.
    // Browser-only accompaniments use a separate output.
    const bus = tape ? this.masterBus.output : this.backing
    bus.connect(mix)
    return {
      stream: mix.stream,
      nodes: [balance, bus],
      dispose: () => {
        disconnectInput(sensor, balance)
        balance.disconnect()
        bus.disconnect(mix)
        mix.stream.getTracks().forEach((t) => t.stop())
      },
    }
  }
  connectInput(stream?: MediaStream, level = 1, listen = false, toTape = true) {
    clearInterval(this.inputMeter)
    if (this.inputNode && this.inputGain) disconnectInput(this.inputNode, this.inputGain)
    this.inputNode = undefined
    this.inputGain?.disconnect()
    this.inputGain = undefined
    this.inputTap = undefined
    this.modulation.input = 0
    this.refreshModulation()
    if (stream) {
      const c = this.start()
      this.inputNode = inputBus(c, stream)
      this.inputGain = c.createGain()
      this.inputGain.gain.value = level
      if (toTape) this.inputGain.connect(this.tapeInput)
      this.inputNode.connect(this.inputGain)
      // Monitor local sources only. Sampler audition bypasses the record head and
      // the resampling bus, so listening never adds the source to an overdub.
      if (listen) this.inputGain.connect(toTape ? this.monitor : this.listeningBus)
      this.inputTap = c.createAnalyser()
      this.inputTap.fftSize = 512
      this.inputGain.connect(this.inputTap)
      const data = new Float32Array(512)
      this.inputMeter = setInterval(() => {
        this.inputTap?.getFloatTimeDomainData(data)
        let sum = 0
        for (const sample of data) sum += sample * sample
        this.modulation.input = clamp(Math.sqrt(sum / data.length) * 5)
        if (this.patch.lfo === 'Element' && this.patch.modOn) this.refreshModulation()
      }, 33)
    }
  }
  setInputGain(level: number) {
    if (this.inputGain && this.context)
      this.inputGain.gain.setTargetAtTime(level, this.context.currentTime, 0.02)
  }
  refreshModulation() {
    for (const item of this.active) if (!item.id.startsWith('bg:')) item.voice.update(this.patch)
    this.setEffect(this.playingPatch)
    this.followControl()
  }
  async preparePatch(patch: Patch) {
    this.listen()
    if (starterKey(patch)) {
      await prepareStarter(patch).catch(() => {})
      return !!starterSample(patch)
    }
    if (!patch.source || this.sampleBuffers.has(patch.source)) return true
    await this.restoreSample(patch.source)
    return this.sampleBuffers.has(patch.source)
  }
  private libraryRevision = 0
  private async restoreSample(id: string) {
    const revision = this.libraryRevision
    const saved = await mediaStore<{ mono: Float32Array; rate: number }>(id).catch(() => undefined)
    if (saved && (!id.startsWith('factory246:') || revision === this.libraryRevision)) {
      this.createSample(id, saved)
      this.onSample?.()
    }
  }
  private createSample(id: string, data: { mono: Float32Array; rate: number }) {
    // Populate the current slot on reload, before the first key unlocks audio.
    const buf = new AudioBuffer({ numberOfChannels: 1, length: data.mono.length, sampleRate: data.rate })
    buf.getChannelData(0).set(data.mono)
    this.sampleBuffers.set(id, buf)
    // Saved kit data remains in IndexedDB. Evict old decoded copies only.
    if (this.sampleBuffers.size > 28) {
      for (const key of this.sampleBuffers.keys())
        if (key !== id && key !== this.patch.source) {
          this.sampleBuffers.delete(key)
          break
        }
    }
  }
  async loadSample(blob: Blob, kind: Voice, id: string) {
    const { mono, rate } = await decode(this.start(), blob)
    const data = { mono: mono.slice(0, rate * (kind === 'drum' ? 12 : 6)), rate }
    this.createSample(id, data)
    // On a cold import, don't offer the first audition while the master
    // is switching from its fallback graph to the worklet. Both the level
    // and the latency can change in the middle of that note.
    await Promise.all([
      this.masterBus.ready,
      mediaStore(id, data).catch(() =>
        this.onError?.('Sample loaded for this session. Local saving failed.'),
      ),
    ])
    return data.mono.length / rate
  }
  removeFactorySamples() {
    this.libraryRevision++
    for (const key of this.sampleBuffers.keys())
      if (key.startsWith('factory246:')) this.sampleBuffers.delete(key)
  }
  getSample(id: string) {
    return this.sampleBuffers.get(id)
  }
  samplePosition(note: number) {
    const t = this.time
    const v = this.active.findLast(
      (item) =>
        item.patch === this.patch &&
        item.voice.note === note &&
        item.voice.at <= t &&
        !item.id.startsWith('bg:'),
    )
    return v?.voice.position?.(t)
  }
  soundFor(patch: Patch) {
    return patch.source ? this.getSample(patch.source) : starterSample(patch)
  }
  get sample() {
    return this.soundFor(this.patch)
  }
  play(
    id: string,
    note: number,
    velocity = 0.85,
    when?: number,
    duration?: number,
    backing?: Voice | 'chord' | Patch,
  ) {
    const c = this.start(),
      at = Math.max(c.currentTime, when ?? 0)
    const patch =
      typeof backing === 'object'
        ? backing
        : backing
          ? backing === 'drum'
            ? this.kit
            : backing === 'chord'
              ? this.chord
              : this.bass
          : this.patch
    const drum = patch.engine === 'Drum' || patch.engine === 'D-Box'
    this.active = this.active.filter(({ voice }) => voice.ends > c.currentTime)
    const sounding = this.active.filter(
      (item) =>
        item.id.startsWith('bg:') === !!backing &&
        (!id.startsWith('bg:song:') || item.patch === patch) &&
        item.voice.at <= at &&
        item.voice.ends > at &&
        item.kind === (drum ? 'drum' : 'synth'),
    )
    if (!drum && patch.play !== 'Poly') sounding.forEach((item) => item.voice.stop(at, true))
    if (drum && (note === 61 || note === 63))
      sounding.forEach((item) => {
        if (item.voice.note === 63) item.voice.stop(at, true)
      })
    // Maintain six simultaneous live voices while letting short drum transients finish.
    if (!drum && sounding.length >= 6) for (const old of sounding.slice(0, -5)) old.voice.stop(at, true)
    if (this.active.length >= 120) {
      // A dense accompaniment must not steal a held key from the player.
      const oldest = this.active.findIndex((v) => v.id.startsWith('bg:'))
      this.active.splice(Math.max(0, oldest), 1)[0].voice.stop(at, true)
    }
    const buffer = this.soundFor(patch)
    const v = sound(
      c,
      backing ? this.backing : this.dry,
      patch,
      note,
      velocity,
      at,
      buffer,
      !drum && !backing && patch.play !== 'Legato' ? this.lastNote : undefined,
      this.modulation,
    )
    if (duration !== undefined) v.stop(at + duration)
    if (!drum && !backing) this.lastNote = note
    this.active.push({ voice: v, id, kind: drum ? 'drum' : 'synth', velocity, patch })
    if (!backing && patch.modOn && patch === this.patch) {
      this.setEffect(soundingPatch(patch, this.modulation, at, at, note, velocity))
      this.followControl()
    }
    return v
  }
  pressKey(id: string, note: number, velocity: number) {
    const p = this.patch
    if (p.play === 'Poly' || p.engine === 'Drum' || p.engine === 'D-Box') {
      this.play(id, note, velocity)
      return
    }
    this.line.down(p, id, note, velocity, this.time)
  }
  release(id: string, time = this.time) {
    if (this.line.up(id, time)) return
    for (const item of this.active)
      if (item.id === id && item.voice !== this.line.current) item.voice.stop(time)
  }
  bend(cents: number) {
    for (const s of this.active) if (s.kind === 'synth') s.voice.bend(cents)
  }
  silence(prefix = '') {
    this.line.clear(this.time, prefix)
    if (!prefix) this.lastNote = undefined
    this.active = this.active.filter((item) => {
      if (item.id.startsWith(prefix)) {
        item.voice.stop(this.time, true)
        return false
      }
      return true
    })
    if (!prefix || prefix === 'bg:') {
      for (const o of this.scheduled)
        try {
          o.stop()
        } catch {
          /* already stopped */
        }
      this.scheduled = []
    }
  }
  playBuffer(
    buffer: AudioBuffer,
    options: {
      loop?: boolean
      offset?: number
      volume?: number
      backing?: boolean
      delay?: number
      end?: number
    } = {},
  ) {
    const c = this.start()
    const source = c.createBufferSource()
    const level = gain(c, options.backing ? this.backing : this.master, options.volume ?? 0.9)
    source.buffer = buffer
    source.loop = !!options.loop
    source.loopStart = options.offset ?? 0
    source.loopEnd = options.end ?? buffer.duration
    source.connect(level)
    source.start(
      c.currentTime + (options.delay ?? 0),
      options.offset ?? 0,
      options.loop ? undefined : (options.end ?? buffer.duration) - (options.offset ?? 0),
    )
    this.buffers.add(source)
    source.addEventListener('ended', () => {
      this.buffers.delete(source)
      source.disconnect()
      level.disconnect()
    })
    return {
      source,
      level,
      stop: () => {
        level.gain.setTargetAtTime(0, c.currentTime, 0.005)
        source.stop(c.currentTime + 0.025)
      },
    }
  }
  click(when: number, accent = false, pitch = 55) {
    const c = this.start(),
      t = Math.max(c.currentTime, when)
    const o = c.createOscillator(),
      g = gain(c, this.clickBus, 0)
    o.type = 'sine'
    o.frequency.value = (accent ? 1390 : 940) * (0.5 + pitch / 110)
    g.gain.setValueAtTime(accent ? 0.37 : 0.27, t)
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.052)
    o.connect(g)
    o.start(t)
    o.stop(t + 0.07)
    this.scheduled.push(o)
    o.onended = () => {
      o.disconnect()
      g.disconnect()
      this.scheduled = this.scheduled.filter((v) => v !== o)
    }
  }
}
export const engine = new Engine()
