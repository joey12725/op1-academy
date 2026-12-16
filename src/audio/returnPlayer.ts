import { engine } from './engine'
import { fadeSeconds, heldAt, referenceEdges, type ButtonEdge, type ReturnMix } from './returnMix'
import { clamp } from '../lib/music'
export type Round = 'demo' | 'perform' | 'replay'

// The audio clock drives the guide. Schedule all demonstration changes up front and let
// the player make their own changes in real time, even if a WebGL frame is late.
export function startRound(mix: ReturnMix, mode: Round, previous: ButtonEdge[] = []) {
  const c = engine.start()
  const starts: AudioBufferSourceNode[] = []
  const bus = c.createGain()
  bus.connect(engine.listeningBus)
  const edges = mode === 'demo' ? referenceEdges(mix) : mode === 'replay' ? [...previous] : []
  const make = (data: Float32Array, destination: AudioNode = bus) => {
    const buffer = c.createBuffer(1, data.length, mix.rate)
    buffer.getChannelData(0).set(data)
    const src = c.createBufferSource()
    src.buffer = buffer
    src.connect(destination)
    starts.push(src)
    return src
  }
  const movable = c.createGain()
  movable.connect(bus)
  const base = make(mix.fixed),
    part = make(mix.movable, movable)
  const tag = mix.ending.length ? make(mix.ending.map((v) => v * 0.78)) : undefined
  const countdown = mode === 'replay' ? 0 : 4
  const tick = new Float32Array(Math.round(mix.rate * 0.065))
  const tones = Array.from({ length: countdown }, (_, k) => {
    for (let i = 0; i < tick.length; i++) {
      const t = i / mix.rate
      tick[i] = 0.22 * Math.exp(-t * 90) * Math.sin(2 * Math.PI * t * (k === 0 ? 1370 : 945))
    }
    return make(tick)
  })
  const zero = c.currentTime + 0.085 + countdown * mix.unit
  const time = (beat: number) => zero + beat * mix.unit
  const apply = (e: ButtonEdge) => movable.gain.setTargetAtTime(e.down ? 0 : 1, time(e.beat), fadeSeconds)
  for (const e of edges) apply(e)
  tones.forEach((src, i) => src.start(time(i - countdown)))
  base.start(zero)
  part.start(zero)
  if (tag) tag.start(zero + mix.tailAt / mix.rate)
  const end = tag ? zero + (mix.tailAt + mix.ending.length) / mix.rate : time(mix.beats)
  const position = () => Math.max(-countdown, (c.currentTime - zero) / mix.unit)
  let closed = false
  const update = (down: boolean) => {
    if (closed || mode !== 'perform' || edges.length >= 256 || down === (edges.at(-1)?.down ?? false))
      return
    const beat = position()
    if (beat >= mix.beats) return
    const edge = { beat: clamp(beat, 0, mix.beats), down }
    edges.push(edge)
    apply(edge)
  }
  const close = () => {
    if (closed) return
    closed = true
    bus.disconnect()
    for (const src of starts) {
      src.stop()
      src.disconnect()
    }
    movable.disconnect()
  }
  return {
    mode,
    edges,
    position,
    update,
    close,
    finished: () => c.currentTime >= end,
    held: () => heldAt(edges, position()),
  }
}
export type MixRound = ReturnType<typeof startRound>
