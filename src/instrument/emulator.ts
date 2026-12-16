import { EmulatedPanel } from './emulatedPanel'

export const deviceSizes = { nand: 553648128, otp: 8192 }
type Files = { nand: File; otp: File }
export type Phase = 'checking' | 'verified' | 'starting' | 'booting' | 'playing'
type Report = { stage: (phase: Phase) => void; fault: (message: string) => void }
const mismatch = 'This browser could not run the emulator. Try a recent desktop version of Chromium.'

/** One disposable guest. No connection to chat, saved settings, MIDI output or the Academy mixer. */
export class LocalGuest {
  private worker?: Worker
  private sound?: AudioContext
  private timer = 0
  private notify: Report
  private shown = false
  private screen?: HTMLCanvasElement
  readonly controls: EmulatedPanel
  constructor(notify: Report) {
    this.notify = notify
    this.controls = new EmulatedPanel((m) => this.worker?.postMessage(m))
  }
  close = () => {
    clearTimeout(this.timer)
    this.worker?.terminate()
    this.worker = undefined
    this.controls.release()
    this.shown = false
    this.screen = undefined
    void this.sound?.close().catch(() => {})
    this.sound = undefined
  }
  private error = (message: string) => {
    this.close()
    this.notify.fault(message)
  }
  private open(stage: Phase) {
    this.close()
    this.notify.stage(stage)
    const worker = (this.worker = new Worker('/op1/core.worker.js', {
      type: 'module',
      name: 'OP-1 · temporary snapshot',
    }))
    this.timer = window.setTimeout(
      () => this.error('No response from the emulator. Close other heavy tabs or try again.'),
      90000,
    )
    worker.onerror = (e) => {
      e.preventDefault()
      if (worker === this.worker) this.error(mismatch)
    }
    worker.onmessage = ({ data }) => {
      if (worker !== this.worker) return
      switch (data.type) {
        case 'error':
          this.error(data.message)
          break
        case 'verified':
          this.close()
          this.notify.stage('verified')
          break
        case 'booting':
          this.controls.restore()
          this.notify.stage('booting')
          break
        case 'frame': {
          if (!this.screen) return
          const ctx = this.screen.getContext('2d', { alpha: false })!
          ctx.putImageData(new ImageData(data.pixels, 400, 200), 0, 0)
          worker.postMessage({ type: 'drawn' })
          if (!this.shown) {
            clearTimeout(this.timer)
            this.shown = true
            this.notify.stage('playing')
          }
          break
        }
      }
    }
    return worker
  }
  test() {
    try {
      this.open('checking').postMessage({ type: 'test' })
    } catch {
      this.error(mismatch)
    }
  }
  async boot({ nand, otp }: Files, screen: HTMLCanvasElement, sound: boolean, com: boolean) {
    if (nand.size !== deviceSizes.nand || otp.size !== deviceSizes.otp) {
      this.error('These files do not match the expected device sizes.')
      return
    }
    try {
      const worker = this.open('starting')
      this.screen = screen
      let port: MessagePort | undefined
      if (sound) {
        const context = (this.sound = new AudioContext({ sampleRate: 44100, latencyHint: 'interactive' }))
        try {
          await context.resume()
          await context.audioWorklet.addModule('/op1/speaker.js')
          if (worker !== this.worker) return
          const node = new AudioWorkletNode(context, 'op1-output', {
            numberOfInputs: 0,
            outputChannelCount: [2],
            processorOptions: { targetFrames: 4410 },
          })
          const gain = context.createGain()
          gain.gain.value = 0.6
          node.connect(gain).connect(context.destination)
          const channel = new MessageChannel()
          node.port.postMessage({ port: channel.port1 }, [channel.port1])
          port = channel.port2
        } catch {
          if (worker === this.worker)
            this.error('Stereo output did not start. Check browser audio or try with sound off.')
          return
        }
      }
      if (worker !== this.worker) return
      if (com) this.controls.held.set('startup', 'album')
      worker.postMessage(
        { type: 'boot', nand, otp, port, volume: this.controls.volume, com },
        port ? [port] : [],
      )
    } catch {
      this.error(mismatch)
    }
  }
}
