import { inputBus } from './inputBus'
import { useSyncExternalStore } from 'react'
import { pcmRecorder, type AudioRecorder } from './pcm'
import { engine } from './engine'
import {
  simulatedInput,
  simulateInput,
  simulationName,
  triggerSimulation,
  stopSimulation,
} from './simulatedInput'
import { machine, type PerformanceEvent } from '../instrument/machine'
import { decode, wave } from './files'
import { midi } from '../lib/midi'
import { getBook, commitTakes, progress, type TakeMeta } from '../lib/progress'
import { packClip, readClip } from '../lib/storage'

export type Take = { meta: TakeMeta; audio: Blob; video?: Blob; drums?: Blob }
export type CaptureOpts = {
  drums?: Blob
  performance?: TakeMeta['performance']
  practice?: TakeMeta['practice']
  lesson: string
  project?: number
  intent: string
  guide: string
  arrangement?: string
  camera?: boolean
  maxSeconds?: number
  name?: string
  source?: string
  solo?: boolean
  includeBacking?: boolean
  mixTape?: boolean
  band?: TakeMeta['band']
  downbeat?: number
  tempo?: number
}
export function makeRecorder(stream: MediaStream, video = false) {
  if (!window.MediaRecorder) throw new Error('Recording requires a browser with MediaRecorder support.')
  const mime = (
    video
      ? ['video/webm;codecs=vp8,opus', 'video/webm', 'video/mp4']
      : ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4']
  ).find((type) => MediaRecorder.isTypeSupported(type))
  const recorder = new MediaRecorder(stream, {
    mimeType: mime,
    audioBitsPerSecond: 160000,
    ...(video ? { videoBitsPerSecond: 1100000 } : {}),
  })
  const data: Blob[] = []
  const ready = new Promise<Blob>((resolve, reject) => {
    recorder.ondataavailable = (event) => {
      if (event.data.size) data.push(event.data)
    }
    recorder.onerror = () => reject(new Error('The recording stopped. Check your input and try again.'))
    recorder.onstop = () => resolve(new Blob(data, { type: recorder.mimeType || mime }))
  })
  let started = false
  void ready.catch(() => {})
  return {
    start() {
      recorder.start(500)
      started = true
    },
    stop() {
      if (!started) return Promise.resolve(new Blob([]))
      if (recorder.state !== 'inactive') recorder.stop()
      return ready
    },
  }
}
export async function openInput(id: string, purpose: 'music' | 'voice' | 'armed' = 'music') {
  const test = simulatedInput(id)
  const voice = purpose === 'voice'
  if (test) {
    if (voice) throw new Error('Select a microphone for spoken questions.')
    return simulateInput(engine.start(), test, purpose === 'armed')
  }
  if (!navigator.mediaDevices?.getUserMedia)
    throw new Error('Use Chrome on localhost or HTTPS for audio input.')
  return navigator.mediaDevices.getUserMedia({
    audio: {
      ...(id && id !== 'default' ? { deviceId: { exact: id } } : {}),
      echoCancellation: voice,
      noiseSuppression: voice,
      autoGainControl: voice,
    },
    video: false,
  })
}
export function stopTracks(stream?: MediaStream) {
  if (stream) stopSimulation(stream)
  stream?.getTracks().forEach((track) => track.stop())
}
export function captureError(e: unknown) {
  const name = (e as Error)?.name
  if (name === 'NotAllowedError')
    return 'Permission was declined. Nothing was sent. You can use the virtual instrument without a mic or camera.'
  if (name === 'NotFoundError' || name === 'OverconstrainedError')
    return 'That input is unavailable. Reconnect it or choose a different one in Connect.'
  if (name === 'NotReadableError') return 'The input is busy. Close other apps using it and try again.'
  return e instanceof Error ? e.message : 'Could not start recording. Check your input.'
}
type Recorder = AudioRecorder
export class Capture {
  revision = 0
  mode: 'idle' | 'opening' | 'armed' | 'recording' | 'stopping' = 'idle'
  options?: CaptureOpts
  error = ''
  seconds = 0
  preview?: Take
  videoStream?: MediaStream
  inputName = ''
  private audio?: Recorder
  private video?: Recorder
  private source?: MediaStream
  private ownsSource = false
  private backing?: ReturnType<typeof engine.withBacking>
  private openId = 0
  private timer?: ReturnType<typeof setInterval>
  private startAt = 0
  private playing = new Map<string, number>()
  private notes: TakeMeta['notes'] = []
  private subs = new Set<() => void>()
  subscribe = (f: () => void) => {
    this.subs.add(f)
    return () => {
      this.subs.delete(f)
    }
  }
  private emit = () => {
    this.revision++
    this.subs.forEach((f) => f())
  }
  constructor() {
    machine.listen((e) => this.observe(e))
  }
  get recording() {
    return this.mode === 'recording'
  }
  get busy() {
    return this.mode !== 'idle'
  }
  get hasSource() {
    return this.ownsSource
  }
  get liveSource() {
    return this.source
  }
  private observe(e: PerformanceEvent) {
    if (!this.recording || this.notes.length >= 4000 || simulationName(this.source)) return
    const time = Math.max(0, (e.at - this.startAt) / 1000)
    if (e.down) {
      if (e.duration === undefined) this.playing.set(e.id, this.notes.length)
      this.notes.push({
        time,
        note: e.note,
        velocity: e.velocity,
        length: e.duration ?? 0.18,
        origin: e.origin,
      })
    } else {
      const idx = this.playing.get(e.id)
      if (idx !== undefined) {
        this.notes[idx].length = Math.max(0.025, time - this.notes[idx].time)
        this.playing.delete(e.id)
      }
    }
  }
  async arm(options: CaptureOpts) {
    if (this.busy) return false
    if (this.preview) {
      this.error = 'Save or discard the previous take to record again.'
      this.emit()
      return false
    }
    window.dispatchEvent(new Event('quiet-screen-loops'))
    const c = engine.start()
    this.error = ''
    this.options = options
    this.mode = 'opening'
    this.seconds = 0
    this.emit()
    const id = ++this.openId
    try {
      if (options.camera && !window.MediaRecorder)
        throw new Error(
          'Camera recording needs MediaRecorder. Use Chrome for a hand check or continue with audio only.',
        )
      const prefs = getBook().preferences
      const input = options.source ?? prefs.audioId
      const source = input
        ? await openInput(input, 'armed')
        : options.solo
          ? engine.soloStream
          : options.includeBacking && !options.mixTape
            ? engine.mixStream
            : engine.stream
      if (id !== this.openId) {
        if (input) stopTracks(source)
        return false
      }
      this.ownsSource = !!input
      this.source = source
      if (input) source.getAudioTracks()[0].onended = () => this.lostInput(id)
      this.inputName = input
        ? simulationName(source) || source.getAudioTracks()[0].label || 'Audio input'
        : options.mixTape
          ? 'Virtual OP-1 + Tape'
          : options.includeBacking
            ? 'Virtual OP-1 + backing'
            : 'Virtual OP-1'
      this.backing =
        input && options.includeBacking ? engine.withBacking(source, options.mixTape) : undefined
      const sound = this.backing?.stream ?? source
      if (this.backing) this.inputName += options.mixTape ? ' + virtual Tape' : ' + backing'
      if ((prefs.lossless || !window.MediaRecorder) && c.audioWorklet) {
        const nodes = input
          ? (this.backing?.nodes ?? [inputBus(c, sound)])
          : engine.recordingNodes(options.solo, options.includeBacking && !options.mixTape)
        const recorder = await pcmRecorder(c, nodes)
        if (id !== this.openId) {
          void recorder.stop().catch(() => {})
          return false
        }
        this.audio = recorder
      } else this.audio = makeRecorder(sound)
      if (options.camera) {
        const camera = await navigator.mediaDevices.getUserMedia({
          video: {
            ...(prefs.cameraId ? { deviceId: { exact: prefs.cameraId } } : {}),
            width: { ideal: 800 },
            height: { ideal: 450 },
            frameRate: { ideal: 24 },
          },
          audio: false,
        })
        if (id !== this.openId) {
          stopTracks(camera)
          return false
        }
        this.videoStream = camera
        camera.getVideoTracks()[0].onended = () => this.lostInput(id)
        this.video = makeRecorder(
          new MediaStream([...camera.getVideoTracks(), ...sound.getAudioTracks()]),
          true,
        )
      }
      if (c.state === 'suspended') await c.resume()
      if (id !== this.openId) return false
      this.options = options
      this.mode = 'armed'
      this.emit()
      return true
    } catch (e) {
      if (id === this.openId) {
        this.error = captureError(e)
        this.cancel()
      }
      return false
    }
  }
  private lostInput(id: number) {
    if (id !== this.openId || !this.busy || this.mode === 'stopping') return
    this.error = 'A recording device disconnected. Reconnect it or choose another input.'
    if (this.recording) void this.finish()
    else this.cancel()
  }
  review(take: Take) {
    if (this.busy || this.preview) throw new Error('Save or discard your previous take first.')
    this.preview = take
    this.error = ''
    this.emit()
  }
  async importAudio(
    file: Blob,
    name: string,
    lesson: string,
    project?: number,
    performance?: { link: string; hardware: boolean; intent: string },
  ) {
    if (this.busy || this.preview) throw new Error('Save or discard the previous take first.')
    if (file.size > 100e6) throw new Error('Choose a clip under 100 MB.')
    const { mono, rate } = await decode(engine.start(), file)
    const seconds = mono.length / rate
    if (!Number.isFinite(seconds) || seconds < 0.12 || seconds > 360.05)
      throw new Error('Choose a clip from 0.12 seconds up to six minutes.')
    if (this.busy || this.preview) throw new Error('A new take has already started.')
    const audio = wave([mono], rate)
    this.preview = {
      audio,
      meta: {
        id: crypto.randomUUID(),
        name: name.slice(0, 90) || 'Imported clip',
        date: Date.now(),
        seconds,
        bpm: machine.tempo,
        lesson,
        project,
        kind: machine.kind,
        notes: [],
        source: 'file',
        device: 'Imported audio',
        intent: performance?.intent || 'Listen together',
        guide: performance ? (performance.hardware ? 'OP-1 Album' : 'Live arrangement') : 'Import',
        arrangement: performance?.link,
        type: audio.type,
        kit: [],
        patch: 'Unknown',
      },
    }
    this.error = ''
    this.emit()
  }
  begin() {
    if (!this.audio || this.mode !== 'armed') return
    this.startAt = performance.now()
    this.playing.clear()
    this.notes = []
    try {
      this.audio.start()
      this.video?.start()
      triggerSimulation(this.source)
    } catch (e) {
      this.error = captureError(e)
      this.cancel()
      return
    }
    this.mode = 'recording'
    this.emit()
    this.timer = setInterval(() => {
      this.seconds = (performance.now() - this.startAt) / 1000
      if (this.options?.lesson === 'album') {
        machine.albumPosition = this.seconds
        machine.emit()
      }
      if (this.seconds >= (this.options?.maxSeconds ?? 120)) void this.finish()
      this.emit()
    }, 120)
  }
  async finish(destination: 'preview' | 'save' = 'preview') {
    const o = this.options
    if (!this.recording || !this.audio || !o) return
    clearInterval(this.timer)
    this.mode = 'stopping'
    this.emit()
    const seconds = (performance.now() - this.startAt) / 1000
    for (const idx of this.playing.values())
      this.notes[idx].length = Math.max(0.025, seconds - this.notes[idx].time)
    this.playing.clear()
    try {
      const [audio, video] = await Promise.all([this.audio.stop(), this.video?.stop()])
      if (!audio.size || seconds < 0.24) throw new Error('Play a little longer before stopping the take.')
      const meta: TakeMeta = {
        id: crypto.randomUUID(),
        name: o.name || 'Take ' + (1 + getBook().takes.filter((t) => t.lesson === o.lesson).length),
        date: Date.now(),
        seconds,
        practice: o.practice,
        bpm: o.tempo ?? o.practice?.bpm ?? machine.tempo,
        includesBacking: !!o.includeBacking,
        band: o.band,
        drumStem: o.drums ? true : undefined,
        performance: o.performance,
        latencyMs: midi.prefs.latency,
        downbeat: o.downbeat ?? o.practice?.zero,
        lesson: o.lesson,
        kind: machine.kind,
        studyOctave: machine.patch.studyOctave,
        notes: this.notes
          .filter((n) => n.time < seconds)
          .map((n) => ({ ...n, length: Math.min(n.length, seconds - n.time) })),
        project: o.project,
        source: this.ownsSource ? 'input' : 'studio',
        device: this.inputName,
        intent: o.intent,
        guide: o.guide,
        arrangement: o.arrangement,
        type: audio.type,
        kit: [...midi.prefs.drumMap],
        patch:
          simulationName(this.source) ||
          (this.ownsSource ? 'Hardware sound unconfirmed' : machine.patch.name),
      }
      const take = { meta, audio, video, drums: o.drums }
      if (destination === 'save') {
        // Close the input before waiting on storage. Keep the recorder busy
        // until the write settles so a second take can't replace this one.
        this.releaseInput()
        const saved = await this.writeTake(take)
        if (saved) return { ...take, meta: saved }
        // Only expose a player if saving failed. Revoking a transient preview
        // while WebKit is still reading its metadata breaks the media request.
        this.preview = take
        return
      }
      this.preview = take
      return this.preview
    } catch (e) {
      this.error = captureError(e)
    } finally {
      this.close()
    }
  }
  private releaseInput() {
    if (this.ownsSource) stopTracks(this.source)
    stopTracks(this.videoStream)
    clearInterval(this.timer)
    this.backing?.dispose()
    this.backing = undefined
    this.videoStream = undefined
    this.source = undefined
    this.video = this.audio = undefined
    this.ownsSource = false
  }
  private close() {
    this.releaseInput()
    if (this.options?.lesson === 'album') {
      machine.albumRecording = false
      machine.emit()
    }
    this.mode = 'idle'
    this.options = undefined
    this.emit()
  }
  cancel() {
    this.openId++
    this.audio?.stop().catch(() => {})
    this.video?.stop().catch(() => {})
    this.close()
  }
  clear() {
    this.preview = undefined
    this.error = ''
    this.emit()
  }
  async keep(name?: string, keeper = false) {
    if (!this.preview) return
    const t = this.preview
    const meta = await this.writeTake(t, name, keeper)
    if (meta && t === this.preview) this.clear()
    return meta
  }
  private async writeTake(t: Take, name?: string, keeper = false) {
    const meta = { ...t.meta, name: name?.trim() || t.meta.name, keeper }
    try {
      const encoded = await packClip(t.audio)
      const drums = t.drums && (await packClip(t.drums))
      await commitTakes((items, store) => {
        store.put(encoded, 'take:' + meta.id)
        if (drums) store.put(drums, 'take:drums:' + meta.id)
        return [
          meta,
          ...items
            .filter((v) => v.id !== meta.id)
            .map((v) => (v.lesson === meta.lesson && keeper ? { ...v, keeper: false } : v)),
        ]
      })
      if (meta.project !== undefined) progress(meta.lesson, { created: Date.now() })
      return meta
    } catch (e) {
      this.error =
        e instanceof DOMException && e.name === 'QuotaExceededError'
          ? 'No space for this take. Download it before closing.'
          : 'This browser could not save your recording. Download the audio before closing.'
      this.emit()
    }
  }
}
export const capture = new Capture()
export function useCapture() {
  useSyncExternalStore(capture.subscribe, () => capture.revision)
  return capture
}
export const getTake = readClip
export async function removeTake(id: string) {
  await commitTakes((items, store) => {
    store.delete('take:' + id)
    store.delete('take:drums:' + id)
    return items.filter((v) => v.id !== id)
  })
}
export async function updateTake(id: string, update: Partial<Pick<TakeMeta, 'keeper' | 'name'>>) {
  await commitTakes((items) => {
    const lesson = items.find((t) => t.id === id)?.lesson
    return items.map((t) =>
      t.id === id
        ? { ...t, ...update }
        : update.keeper && lesson === t.lesson
          ? { ...t, keeper: false }
          : t,
    )
  })
}
