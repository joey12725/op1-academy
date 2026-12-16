import { machine } from '../instrument/machine'
import { getBook } from '../lib/progress'
import { stopSpeech } from '../lib/teacher'
import { transport } from '../lib/transport'
import { notify, panel, useUI } from '../lib/ui'
import { capture, captureError, getTake } from './record'

let player: HTMLAudioElement | undefined
let ticket = 0
const selected = () => (machine.settings.album ? 'Side B' : 'Side A')
const sides = (side: string) => getBook().takes.filter((t) => t.lesson === 'album' && t.guide === side)
export function stopAlbum() {
  ticket++
  if (!player) return
  const current = player
  player = undefined
  const url = current.src
  current.onended = current.onerror = null
  current.pause()
  // Abort pending range reads before releasing the URL, including an
  // immediate T2 → T3 while the browser is still loading the first frame.
  current.removeAttribute('src')
  current.load()
  URL.revokeObjectURL(url)
  machine.albumPlaying = false
  machine.albumPosition = 0
  machine.emit()
}
export async function recordAlbum() {
  if (capture.recording && machine.albumRecording) {
    await capture.finish()
    if (useUI.getState().jam !== 'tape' || useUI.getState().page !== 'jam') panel('album')
    return
  }
  if (capture.preview) {
    panel('album')
    return
  }
  if (capture.busy) {
    notify('Finish your current recording first.')
    return
  }
  const name = selected()
  stopAlbum()
  stopSpeech()
  transport.stop()
  if (
    await capture.arm({
      lesson: 'album',
      intent: 'Stereo master, ' + name,
      guide: name,
      source: '',
      name: name + ' · ' + (sides(name).length + 1),
      maxSeconds: 360,
    })
  ) {
    machine.albumRecording = true
    machine.albumPosition = 0
    machine.emit()
    capture.begin()
    if (useUI.getState().modal === 'album') panel()
  } else if (capture.error) notify(capture.error)
}
export async function playAlbum() {
  if (capture.busy) {
    notify('Stop recording before playing a side.')
    return
  }
  stopAlbum()
  stopSpeech()
  transport.stop()
  const side = selected(),
    request = ticket
  try {
    const fresh = capture.preview
    const saved = sides(side).sort((a, b) => b.date - a.date)[0]
    const take =
      fresh?.meta.lesson === 'album' && fresh.meta.guide === side
        ? fresh.audio
        : saved
          ? await getTake(saved.id)
          : undefined
    if (request !== ticket || side !== selected() || capture.busy) return
    if (!take) {
      notify(side + ' is empty. Use T1 to record a pass.')
      return
    }
    if (machine.tape.playing) machine.stopTape()
    const audio = new Audio(URL.createObjectURL(take))
    player = audio
    const done = () => {
      if (request === ticket) stopAlbum()
    }
    audio.onended = done
    audio.onerror = () => {
      if (request === ticket) {
        notify('Could not play this side.')
        done()
      }
    }
    const frame = () => {
      if (request !== ticket) return
      machine.albumPosition = audio.currentTime
      if (!audio.ended) requestAnimationFrame(frame)
    }
    await audio.play()
    if (request !== ticket) return
    machine.albumPlaying = true
    machine.emit()
    frame()
  } catch (e) {
    if (request === ticket) {
      stopAlbum()
      notify(captureError(e))
    }
  }
}
