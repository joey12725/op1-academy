/** Temporary split output for external sync. Both the learner's captures
 * and the in-app meter tap the master before the L/R split. */
export function pocketRoute(c: BaseAudioContext, master: GainNode, to: AudioNode) {
  const mono = c.createGain(),
    split = c.createChannelMerger(2)
  mono.channelCount = 1
  mono.channelCountMode = 'explicit'
  const click = c.createGain()
  click.channelCount = 1
  click.channelCountMode = 'explicit'
  master.disconnect(to)
  master.connect(mono).connect(split, 0, 1)
  click.connect(split, 0, 0)
  split.connect(to)
  const sample = c.createBuffer(1, Math.ceil(c.sampleRate * 0.006), c.sampleRate)
  const values = sample.getChannelData(0)
  for (let i = 0; i < values.length; i++) {
    const t = i / c.sampleRate
    values[i] = Math.min(1, t / 0.00016, Math.max(0, (0.005 - t) / 0.0002)) * 0.5
  }
  let enabled = true
  const pending = new Set<AudioBufferSourceNode>()
  const cancel = () => {
    for (const src of pending) {
      src.stop()
      src.disconnect()
    }
    pending.clear()
  }
  return {
    tick(time: number) {
      if (!enabled) return
      const src = c.createBufferSource()
      src.buffer = sample
      click.gain.setValueAtTime(Math.min(1, master.gain.value), time)
      src.connect(click)
      src.start(time)
      pending.add(src)
      src.onended = () => {
        pending.delete(src)
        src.disconnect()
      }
    },
    cancel,
    close() {
      if (!enabled) return
      enabled = false
      cancel()
      master.disconnect(mono)
      mono.disconnect()
      click.disconnect()
      split.disconnect()
      master.connect(to)
    },
  }
}
