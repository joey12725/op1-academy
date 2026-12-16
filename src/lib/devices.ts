import { radioReceiver, reception, seekStation } from '../audio/radio'
import { useRadio } from './radio'
import { simulatedInput } from '../audio/simulatedInput'
import { create } from 'zustand'
import { engine } from '../audio/engine'
import { captureError, openInput, stopTracks } from '../audio/record'
import { machine } from '../instrument/machine'
import { getBook } from './progress'
import { notify } from './ui'

type DeviceData = {
  inputs: MediaDeviceInfo[]
  cameras: MediaDeviceInfo[]
  // Local sampler choices survive a trip to Tape, without changing the input for takes.
  samplerPort?: string
  tapeStream?: MediaStream
  radio?: boolean
  opening: boolean
}
export const useDevices = create<DeviceData>(() => ({ inputs: [], cameras: [], opening: false }))
export async function listDevices() {
  const devices = (await navigator.mediaDevices?.enumerateDevices()) ?? []
  useDevices.setState({
    inputs: devices.filter((v) => v.kind === 'audioinput' && v.deviceId),
    cameras: devices.filter((v) => v.kind === 'videoinput' && v.deviceId),
  })
}
let sourceNumber = 0
// The sampler and Tape share one dial. Switching between them closes the
// previous monitor before starting a new one, including a pending station.
let releaseRadio: (() => void) | undefined
export function receiveRadio(monitor: boolean, close: () => void) {
  releaseRadio?.()
  const receiver = radioReceiver(engine.start(), monitor, (state) => useRadio.setState({ state }))
  let frequency = machine.settings.input[1]
  const tune = (retry = false) => receiver.tune(frequency, useRadio.getState().band, retry)
  const onDial = machine.subscribe(() => {
    const [source, n] = machine.settings.input
    if (source !== 3) return close()
    if (n !== frequency) {
      frequency = n
      tune()
    }
  })
  const onBand = useRadio.subscribe((next, prev) => {
    if (next.band !== prev.band) {
      frequency = machine.settings.input[1]
      // Refresh can give the same station ID a working stream address.
      tune(prev.state?.phase === 'failed')
    }
  })
  const hide = () => {
    if (document.hidden) close()
  }
  document.addEventListener('visibilitychange', hide)
  releaseRadio = close
  useRadio.setState({ retry: () => tune(true) })
  tune()
  return {
    stream: receiver.stream,
    stop() {
      document.removeEventListener('visibilitychange', hide)
      onDial()
      onBand()
      releaseRadio = undefined
      receiver.stop()
      useRadio.setState({ retry: undefined })
    },
  }
}
let radioSource: ReturnType<typeof receiveRadio> | undefined
export function closeTapeInput() {
  sourceNumber++
  const s = useDevices.getState().tapeStream
  radioSource?.stop()
  radioSource = undefined
  stopTracks(s)
  engine.connectInput()
  machine.inputEnabled = false
  machine.emit()
  useDevices.setState({ tapeStream: undefined, opening: false, radio: false })
}
export async function toggleTapeInput(radio = false) {
  const { opening, tapeStream, radio: playingRadio } = useDevices.getState()
  if (opening || tapeStream) {
    closeTapeInput()
    if (opening || radio === !!playingRadio) return
  }
  const id = getBook().preferences.audioId
  if (!id && !radio) {
    notify('Choose an audio input in Connect before routing input to Tape.')
    return
  }
  const ticket = ++sourceNumber
  useDevices.setState({ opening: true })
  try {
    const dials = machine.settings.input
    if (radio) {
      if (!useRadio.getState().band && dials[0] !== 3 && reception(dials[1]).signal < 0.08)
        dials[1] = seekStation(dials[1])
      dials[0] = 3
      radioSource = receiveRadio(false, closeTapeInput)
    } else if (simulatedInput(id) || dials[0] > 2) dials[0] = id === 'default' ? Number(machine.lineIn) : 2
    const stream = radioSource?.stream ?? (await openInput(id))
    if (ticket !== sourceNumber) {
      stopTracks(stream)
      return
    }
    engine.connectInput(stream, machine.settings.input[3] / 75, radio)
    machine.inputEnabled = true
    machine.emit()
    useDevices.setState({ tapeStream: stream, opening: false, radio })
    stream.getAudioTracks()[0].onended = () => {
      if (ticket === sourceNumber) closeTapeInput()
    }
  } catch (e) {
    if (ticket === sourceNumber) {
      notify(captureError(e))
      closeTapeInput()
    }
  }
}
