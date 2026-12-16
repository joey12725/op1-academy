import { practiceRadio, reception, seekStation } from '../audio/radio'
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
let radioSource: ReturnType<typeof practiceRadio> | undefined
let stopTuning: (() => void) | undefined
export function closeTapeInput() {
  sourceNumber++
  const s = useDevices.getState().tapeStream
  stopTuning?.()
  stopTuning = undefined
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
      if (dials[0] !== 3 && reception(dials[1]).signal < 0.08) dials[1] = seekStation(dials[1])
      dials[0] = 3
      radioSource = practiceRadio(engine.start(), false)
      let frequency = dials[1]
      radioSource.tune(frequency)
      stopTuning = machine.subscribe(() => {
        const [source, tune] = machine.settings.input
        if (source !== 3) {
          closeTapeInput()
          return
        }
        if (tune !== frequency) radioSource?.tune((frequency = tune))
      })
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
