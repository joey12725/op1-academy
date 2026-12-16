import { create } from 'zustand'
import { engine } from '../audio/engine'
import { useAux } from '../audio/auxiliary'
import { sampleInput, type SampleProgress } from '../audio/sampleInput'
import { captureError } from '../audio/record'
import { prepareSample } from '../audio/samplePatch'
import { machine as m } from '../instrument/machine'
import type { Patch } from '../instrument/patches'
import { inputNames } from '../instrument/inputSources'
import { closeTapeInput, openPort, portName, useDevices, type OpenPort } from './devices'
import { useRadio } from './radio'
import { quietForMusic, stopSpeech } from './teacher'
import { useUI } from './ui'
import { LOW, type Voice } from './music'

type State = {
  mode: 'off' | 'opening' | 'monitor' | 'armed' | 'recording' | 'loading'
  stream?: MediaStream
  source?: number
  meter?: SampleProgress
  issue?: string
  message?: string
  owner?: 'panel' | 'studio'
}
export const useSampling = create<State>(() => ({ mode: 'off' }))
type Destination = { kind: Voice; slot: number; before?: Patch }
type Session = {
  owner: 'panel' | 'studio'
  source: number
  port?: OpenPort
  recorder?: Awaited<ReturnType<typeof sampleInput>>
  target?: Destination
  held?: string
  startNow?: boolean
  timer?: ReturnType<typeof setTimeout>
  opening?: boolean
}

let live: Session | undefined
const ready = () => !live || live.source !== 3 || useRadio.getState().state?.phase === 'live'
function status() {
  if (!live || m.page !== 'input') return ''
  const { owner, source, target } = live
  const { issue, mode, meter } = useSampling.getState()
  if (issue) return issue
  const name = source === 0 ? 'Microphone' : source === 4 ? 'Output to input' : portName(source)
  if (mode === 'opening') return inputNames[source] + ' · Opening…'
  if (mode === 'loading') return 'Loading sample…'
  if (mode === 'recording') {
    const limit = target?.kind === 'drum' ? 12 : 6
    return meter?.started
      ? 'Recording · ' +
          meter.seconds.toFixed(1) +
          ' / ' +
          limit +
          ' s' +
          (meter.peak > 0.99 ? ' · Lower orange' : '')
      : 'Waiting for sound…'
  }
  if (source === 3 && !ready())
    return (
      name + ' · ' + (useRadio.getState().state?.phase === 'failed' ? 'No signal · press green' : 'Tuning…')
    )
  if (target) return (source === 3 ? 'Live · ' : '') + name.slice(0, 34) + ' · Hold a key to sample'
  if (owner === 'panel' && !m.inputFromTape) return name + ' · Select a sampler with Shift + T1'
  return name
}
function refresh() {
  const message = status()
  if (m.inputStatus !== message) {
    m.inputStatus = message
    m.emit()
  }
}
function state(s: Partial<State>) {
  useSampling.setState(s)
  refresh()
}
function release(s: Session) {
  clearTimeout(s.timer)
  s.recorder?.cancel()
  s.recorder = undefined
  if (s.port) {
    engine.connectInput()
    s.port.stop()
    s.port = undefined
  }
  m.recordingSample = false
  m.sampleTrigger = undefined
}
export function closeSampler(error?: string, message?: string) {
  const s = live
  live = undefined
  if (s) release(s)
  quietForMusic('sampler', false)
  useSampling.setState({ mode: 'off', issue: error, message }, true)
  refresh()
  if (s?.owner === 'panel' && error) m.flash(error)
}
function fail(s: Session, e: unknown) {
  if (s === live) closeSampler(captureError(e))
}
async function finish(s: Session, audio: Blob | Error) {
  if (live !== s || !s.target) return
  const { kind, slot, before } = s.target
  const name = portName(s.source)
  state({ mode: 'loading' })
  release(s)
  try {
    if (audio instanceof Error) {
      if (s.owner === 'panel' && m.page === 'input' && before === m.patch) {
        void start({ owner: 'panel', source: s.source, target: s.target })
        m.flash(audio.message)
        return
      }
      throw audio
    }
    const { patch, duration } = await prepareSample(audio, name, kind)
    if (s !== live) return
    // The input screen is non-modal. Leaving it or switching patches during
    // decoding must never replace the new sound under the learner's hands.
    if (before && (m.patch !== before || m.settings.slot[kind] !== slot || m.kind !== kind)) {
      closeSampler('Sound changed. Sample again in the intended slot.')
      return
    }
    if (before) {
      // The instrument's T2–T4 modules survive replacing just the T1 sample.
      const { adsr, effect, fx, fxOn, lfo, mod, modOn, extraCC, play, glide } = before
      Object.assign(patch, { adsr, effect, fx, fxOn, lfo, mod, modOn, extraCC, play, glide })
    }
    closeSampler(
      undefined,
      'Loaded ' +
        duration.toFixed(2) +
        ' seconds in ' +
        (kind === 'drum' ? 'Drum' : 'Synth') +
        ' slot ' +
        (slot + 1) +
        '. Try the keys.',
    )
    m.mode(kind, !before)
    m.chooseSound(slot)
    m.replacePatch(patch)
    m.current = kind === 'drum' ? LOW : 60
    m.syncSound()
    if (before) m.flash('Sampled ' + duration.toFixed(2) + ' s', 800)
  } catch (e) {
    fail(s, e)
  }
}
function begin(s: Session) {
  if (s !== live || !s.recorder || !ready() || useSampling.getState().mode !== 'armed') return
  clearTimeout(s.timer)
  s.recorder.start(m.settings.input[3], m.settings.input[2])
  m.recordingSample = true
  if (s.owner === 'studio' && !s.held) m.sampleTrigger = undefined
  state({ mode: 'recording' })
}
export function startSampleNow() {
  if (live) {
    live.startNow = true
    begin(live)
  }
}
export function stopSample() {
  if (live?.recorder && useSampling.getState().mode === 'recording') {
    live.recorder.stop()
    state({ mode: 'loading' })
  }
}
function gate(s: Session) {
  // Install on the synchronous edge of Mic so a quick press made while the
  // worklet loads is still owned by the sampler, including its key-up.
  m.sampleTrigger = (id) => {
    m.onSampleRelease(id, () => {})
    if (live !== s || s.held || !s.target || m.recordingSample) return
    if (!ready()) {
      m.flash('Wait for a live signal')
      return
    }
    s.held = id
    m.onSampleRelease(id, () => {
      if (live !== s || s.held !== id) return
      s.held = undefined
      if (m.recordingSample) stopSample()
      else m.flash('Wait for input · hold again')
    })
    begin(s)
  }
}
async function arm(s: Session) {
  if (!s.port || !s.target || s.opening || s.recorder) return
  s.opening = true
  try {
    const ctrl = await sampleInput(
      engine.start(),
      s.port.stream,
      s.target.kind === 'drum' ? 12 : 6,
      (meter) => {
        if (live === s) state({ meter })
      },
      (audio) => void finish(s, audio),
    )
    if (live !== s) {
      ctrl.cancel()
      return
    }
    s.recorder = ctrl
    state({ mode: 'armed' })
    if (s.held || s.startNow) begin(s)
    if (!m.recordingSample && (s.source === 0 || s.source === 2)) {
      s.timer = setTimeout(() => {
        if (live === s) closeSampler('Input closed after a minute without a key press.')
      }, 60000)
    }
  } catch (e) {
    fail(s, e)
  }
}
async function start(s: Session) {
  closeSampler()
  if (useDevices.getState().opening || useDevices.getState().tapeStream) closeTapeInput()
  live = s
  stopSpeech()
  quietForMusic('sampler', true)
  state({ owner: s.owner, mode: 'opening', source: s.source })
  if (s.target && !s.startNow) gate(s)
  engine.start()
  try {
    const port = await openPort(s.source, () => fail(s, Error('Audio disconnected.')), s.owner === 'studio')
    if (live !== s) {
      port.stop()
      return
    }
    s.port = port
    // Meter all sources. Never monitor a real microphone or the output bus.
    engine.connectInput(port.stream, m.settings.input[3] / 75, s.source === 1 || s.source === 3, false)
    state({ stream: port.stream, mode: 'monitor' })
    if (s.target) void arm(s)
  } catch (e) {
    fail(s, e)
  }
}
export function studioSample(kind: Voice, slot: number, hold: boolean) {
  const source = m.settings.input[0]
  if (live?.owner === 'studio' && live.source === source && live.port && !live.target) {
    live.target = { kind, slot }
    live.startNow = !hold
    if (hold) gate(live)
    void arm(live)
  } else void start({ owner: 'studio', source, target: { kind, slot }, startNow: !hold })
}
export function monitorStudio() {
  const source = m.settings.input[0]
  if ((source === 1 || source === 3) && !live && !useDevices.getState().tapeStream)
    void start({ owner: 'studio', source })
}
export function closeStudio() {
  if (live?.owner === 'studio') closeSampler()
}

function openPanel() {
  const source = m.settings.input[0]
  const sampler = m.patch.engine === (m.kind === 'drum' ? 'Drum' : 'Sampler')
  if (m.inputFromTape && useDevices.getState().tapeSource === source) return
  const target =
    !m.inputFromTape && sampler
      ? { kind: m.kind, slot: m.settings.slot[m.kind], before: m.patch }
      : undefined
  void start({ owner: 'panel', source, target })
}
// The panel owns the input even when the Jam tool and Settings are unmounted.
// Navigation, a source change, and Stop all invalidate pending device promises.
export function listenToSampler() {
  let before = '',
    gain = -1,
    threshold = -1
  const settings = () => ['sample', 'radio-settings', 'settings'].includes(useUI.getState().modal ?? '')
  let suspended = settings()
  const check = () => {
    const [source, , white, orange] = m.settings.input
    const page = m.page === 'input' && !m.ctrl && !m.browser && !suspended
    const key = page
      ? [m.inputFromTape || m.kind, source, m.patch.engine, m.settings.slot[m.kind]].join(':')
      : ''
    if (key !== before) {
      before = key
      if (page) openPanel()
      else if (live?.owner === 'panel') closeSampler()
    }
    if (live && live.source !== source) closeSampler()
    if (live && (gain !== orange || threshold !== white)) {
      gain = orange
      threshold = white
      live.recorder?.set(gain, threshold)
      if (live.port) engine.setInputGain(gain / 75)
    }
  }
  const changed = () => {
    if (suspended) return
    if (m.page === 'input' && !m.browser && !m.ctrl) openPanel()
    else if (live?.owner === 'studio') closeStudio()
  }
  const unsub = m.subscribe(check)
  const ui = useUI.subscribe(() => {
    if (suspended === settings()) return
    suspended = settings()
    if (suspended) {
      if (live?.owner === 'studio' && useSampling.getState().mode === 'monitor') closeStudio()
    }
    check()
  })
  const line = useAux.subscribe((s, p) => {
    if (s.revision !== p.revision && m.settings.input[0] === 1) changed()
  })
  const radio = useRadio.subscribe((s, p) => {
    if (m.settings.input[0] !== 3) return
    if (!p.band && s.band) changed()
    else if (live && live.source === 3) {
      refresh()
      if (s.state?.phase === 'live' && live.startNow) begin(live)
    }
  })
  const devices = useDevices.subscribe((s, p) => {
    if (s.opening && !p.opening && live) closeSampler()
    if (
      (s.micEnabled !== p.micEnabled && m.settings.input[0] === 0) ||
      (s.usb !== p.usb && m.settings.input[0] === 2)
    )
      changed()
  })
  const cancel = () => closeSampler()
  window.addEventListener('stop-players', cancel)
  return () => {
    unsub()
    line()
    radio()
    devices()
    ui()
    window.removeEventListener('stop-players', cancel)
    cancel()
  }
}
