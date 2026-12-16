import { radioReceiver } from '../audio/radio'
import { radioName, useRadio } from './radio'
import { lineName, openLine, useAux } from '../audio/auxiliary'
import { simulatedInput } from '../audio/simulatedInput'
import { read, write } from './storage'
import { create } from 'zustand'
import { engine } from '../audio/engine'
import { captureError, openInput, stopTracks } from '../audio/record'
import { machine } from '../instrument/machine'
import { getBook } from './progress'
import { notify } from './ui'

type DeviceData = {
  inputs: MediaDeviceInfo[]
  cameras: MediaDeviceInfo[]
  tapeSource?: number
  micEnabled: boolean
  usb?: string
  tapeStream?: MediaStream
  radio?: boolean
  opening: boolean
}
export const useDevices = create<DeviceData>(() => ({
  inputs: [],
  cameras: [],
  opening: false,
  micEnabled: read('sampler-mic.1', false),
  usb: read('sampler-usb.1', ''),
}))
export async function listDevices() {
  const devices = (await navigator.mediaDevices?.enumerateDevices()) ?? []
  useDevices.setState({
    inputs: devices.filter((v) => v.kind === 'audioinput' && v.deviceId),
    cameras: devices.filter((v) => v.kind === 'videoinput' && v.deviceId),
  })
}

export function setSamplerMic(v: boolean) {
  useDevices.setState({ micEnabled: v })
  write('sampler-mic.1', v)
}
export function setSamplerUSB(id: string) {
  useDevices.setState({ usb: id })
  write('sampler-usb.1', id)
}
export const usbInput = () => useDevices.getState().usb || getBook().preferences.audioId
export type OpenPort = { stream: MediaStream; stop: () => void }
export const portName = (source: number) => {
  switch (source) {
    case 1:
      return lineName()
    case 2:
      return simulatedInput(usbInput())?.name ?? 'USB audio'
    case 3:
      return radioName(machine.settings.input[1])
    case 4:
      return 'Resample'
    default:
      return 'Found sound'
  }
}
export function setPort(source: number) {
  if (source === 1 || source === 0) machine.setJack(source === 1)
  machine.settings.input[0] = source
  machine.changed()
}

function receiveRadio(close: () => void): OpenPort {
  if (!useRadio.getState().band) throw Error('Choose a location in Settings → Radio.')
  const receiver = radioReceiver(engine.start(), (state) => useRadio.setState({ state }))
  let frequency = machine.settings.input[1]
  const tune = (retry = false) => {
    const { band } = useRadio.getState()
    if (!band) return close()
    receiver.tune(frequency, band, retry)
  }
  const onDial = machine.subscribe(() => {
    const n = machine.settings.input[1]
    if (n !== frequency) {
      frequency = n
      tune()
    }
  })
  const onBand = useRadio.subscribe((next, prev) => {
    if (next.band !== prev.band) {
      frequency = machine.settings.input[1]
      tune(prev.state?.phase === 'failed')
    }
  })
  useRadio.setState({ retry: () => tune(true) })
  tune()
  return {
    stream: receiver.stream,
    stop() {
      onDial()
      onBand()
      receiver.stop()
      useRadio.setState({ retry: undefined })
    },
  }
}
// Line and FM are local Web Audio sources. Opening either must never request
// mic access. USB follows the saved Connect device unless overridden here.
export async function openPort(
  source: number,
  close: () => void,
  explicit = false,
  device?: string,
): Promise<OpenPort> {
  if (source === 1) return openLine(engine.start())
  if (source === 3) return receiveRadio(close)
  if (source === 4) return { stream: engine.stream, stop() {} }
  if (source === 0 && !explicit && !useDevices.getState().micEnabled)
    throw Error('Enable mic in Settings → Sampler.')
  const id = device ?? (source === 0 ? 'default' : usbInput())
  if (!id) throw Error('Choose USB audio in Settings → Sampler.')
  const stream = await openInput(id)
  stream.getAudioTracks().forEach((t) => (t.onended = close))
  return {
    stream,
    stop() {
      stopTracks(stream)
    },
  }
}

let sourceNumber = 0
let tapePort: OpenPort | undefined
let stopWatching: (() => void) | undefined
export function closeTapeInput() {
  sourceNumber++
  stopWatching?.()
  stopWatching = undefined
  tapePort?.stop()
  tapePort = undefined
  if (useDevices.getState().tapeSource === 4) engine.send({ earGain: 0 })
  engine.connectInput()
  machine.inputEnabled = false
  machine.inputPending = false
  useDevices.setState({ tapeStream: undefined, tapeSource: undefined, opening: false, radio: false })
  machine.emit()
}
// No argument = Connect's explicit live input. 'panel' respects the blue encoder.
export async function toggleTapeInput(which: 'panel' | boolean = false) {
  const previous = useDevices.getState()
  const id = getBook().preferences.audioId
  const source = which === 'panel' ? machine.settings.input[0] : which ? 3 : id === 'default' ? 0 : 2
  if (previous.opening || previous.tapeStream) {
    closeTapeInput()
    if (previous.opening || which === 'panel' || previous.tapeSource === source) return
  }
  if (!which && !id) {
    notify('Choose an audio input in Connect first.')
    return
  }
  const ticket = ++sourceNumber
  const close = () => {
    if (ticket === sourceNumber) closeTapeInput()
  }
  if (which !== 'panel') setPort(source)
  const radio = source === 3
  machine.inputPending = true
  useDevices.setState({ opening: true, tapeSource: source })
  const cable = useAux.getState().revision
  let level = machine.settings.input[3]
  const watch = machine.subscribe(() => {
    if (machine.settings.input[0] !== source) return close()
    if (level !== machine.settings.input[3] && source === 4) {
      level = machine.settings.input[3]
      engine.send({ earGain: level / 75 })
    }
  })
  const line = useAux.subscribe((s) => {
    if (source === 1 && s.revision !== cable) close()
  })
  stopWatching = () => {
    watch()
    line()
  }
  try {
    const device = which === false ? id : undefined
    const port = await openPort(source, close, which === false, device)
    if (ticket !== sourceNumber) {
      port.stop()
      return
    }
    tapePort = port
    if (source === 4) engine.send({ earGain: level / 75 })
    else
      engine.connectInput(
        port.stream,
        (machine.settings.input[3] / 75) * (radio ? 0.41 : 1),
        radio || source === 1,
      )
    machine.inputPending = false
    machine.inputEnabled = true
    useDevices.setState({ tapeStream: port.stream, opening: false, radio })
    machine.emit()
  } catch (e) {
    if (ticket === sourceNumber) {
      close()
      const message = captureError(e)
      if (which === 'panel') machine.flash(message)
      else notify(message)
    }
  }
}
