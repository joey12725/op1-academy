import { inputBus } from './inputBus'
import { engine } from './engine'
import { simulationName } from './simulatedInput'
import { capture, openInput, stopTracks, type Take } from './record'
import { machine } from '../instrument/machine'
import { midi } from '../lib/midi'
import { transport } from '../lib/transport'
import { wave } from './files'
import { bufferSeconds, capturedHits, type SliceRequest } from './recent'
import source from './recent.worklet.ts?worker&url'

const modules = new WeakMap<AudioContext, Promise<void>>()
type Hit = Take['meta']['notes'][number]
type Context = { input: string; includeBacking: boolean; lesson: string; project?: number }
type Clip = { pcm: Float32Array; aligned: boolean; start: number; end: number }

export async function rememberJam(
  opts: Context,
  status: (n: number) => void,
  lost: () => void,
  signal: AbortSignal,
) {
  const c = engine.start()
  if (!c.audioWorklet) throw Error('Jam memory needs a browser with AudioWorklet on localhost or HTTPS.')
  if (!modules.has(c))
    modules.set(
      c,
      c.audioWorklet.addModule(source).catch((e) => {
        modules.delete(c)
        throw e
      }),
    )
  await modules.get(c)
  signal.throwIfAborted()
  const device = opts.input ? await openInput(opts.input) : undefined
  const cleanup: Array<() => void> = []
  if (device) cleanup.push(() => stopTracks(device))
  let pending: { resolve: (clip: Clip) => void; reject: (e: Error) => void } | undefined
  const dispose = () => {
    pending?.reject(new Error('Jam memory closed.'))
    pending = undefined
    for (const fn of cleanup.splice(0).reverse()) fn()
  }
  try {
    signal.throwIfAborted()
    // Stay on the instrument's audio clock. Going through a MediaStream
    // destination and back can lag or lose blocks under rendering load.
    const input = device ? inputBus(c, device) : undefined
    if (device) device.getAudioTracks()[0].onended = lost
    const nodes = engine.recordingNodes(false, opts.includeBacking, input)
    const tap = new AudioWorkletNode(c, 'op1-jam-memory', {
      numberOfInputs: 1,
      numberOfOutputs: 1,
      channelCountMode: 'explicit',
      channelCount: 1,
      outputChannelCount: [1],
    })
    cleanup.push(() => {
      for (const node of nodes) node.disconnect(tap)
      tap.disconnect()
      tap.port.postMessage({ stop: true })
      tap.port.close()
    })
    for (const node of nodes) node.connect(tap)
    tap.connect(c.destination)
    const notes: Hit[] = [],
      held = new Map<string, Hit>()
    cleanup.push(
      machine.listen((e) => {
        // A virtual key sounds on dispatch. Its DOM timestamp can precede
        // dispatch by a long frame. MIDI and sequencers have their own clock.
        const time = c.currentTime + (e.origin === 'keys' ? 0 : (e.at - performance.now()) / 1000)
        while (notes.length && (notes[0].time < time - bufferSeconds - 2 || notes.length > 4000))
          notes.shift()
        if (e.down) {
          const hit: Hit = {
            note: e.note,
            time,
            velocity: e.velocity,
            length: e.duration ?? Infinity,
            origin: e.origin,
          }
          notes.push(hit)
          if (e.duration === undefined) held.set(e.id, hit)
        } else {
          const h = held.get(e.id)
          if (h) h.length = Math.max(0.02, time - h.time)
          held.delete(e.id)
        }
      }),
    )
    signal.addEventListener('abort', dispose, { once: true })
    cleanup.push(() => signal.removeEventListener('abort', dispose))
    tap.onprocessorerror = lost
    tap.port.onmessage = ({ data }) => {
      if (signal.aborted) return
      if (data.duration !== undefined) {
        status(data.duration)
        return
      }
      if (data.clip) pending?.resolve(data.clip)
      else pending?.reject(new Error('Play a little longer first.'))
      pending = undefined
    }
    return {
      close: dispose,
      async take(bars: SliceRequest['bars'], intent: string) {
        if (pending || signal.aborted || capture.busy || capture.preview)
          throw Error('Finish the previous recording first.')
        const downbeat = transport.downbeat
        const bpm = downbeat === undefined ? machine.tempo : transport.options!.bpm
        const clip = await new Promise<Clip>((resolve, reject) => {
          pending = { resolve, reject }
          tap.port.postMessage({ bpm, bars, downbeat })
        })
        if (signal.aborted) return
        if (clip.end - clip.start < 0.24) throw Error('Play a little longer before catching a take.')
        const audio = wave([clip.pcm], c.sampleRate)
        const count = Math.round(((clip.end - clip.start) * bpm) / 240)
        const name = clip.aligned ? 'Last ' + count + (count === 1 ? ' bar' : ' bars') : 'Jam idea'
        const take: Take = {
          audio,
          meta: {
            id: crypto.randomUUID(),
            date: Date.now(),
            name,
            bpm,
            kind: machine.kind,
            lesson: opts.lesson,
            project: opts.project,
            source: device ? 'input' : 'studio',
            device:
              (simulationName(device) || device?.getAudioTracks()[0].label || 'Virtual OP-1') +
              (opts.includeBacking ? ' + backing' : ''),
            patch: simulationName(device) || (device ? 'Hardware sound unconfirmed' : machine.patch.name),
            intent: intent || 'An idea from a jam',
            guide: 'Jam memory',
            type: audio.type,
            kit: [...midi.prefs.drumMap],
            includesBacking: opts.includeBacking,
            downbeat: clip.aligned ? 0 : undefined,
            latencyMs: midi.prefs.latency,
            seconds: clip.pcm.length / c.sampleRate,
            notes: simulationName(device) ? [] : capturedHits(notes, clip.start, clip.end),
          },
        }
        capture.review(take)
      },
    }
  } catch (e) {
    dispose()
    throw e
  }
}
