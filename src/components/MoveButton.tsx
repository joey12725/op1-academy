import { useRef, useEffect, useState } from 'react'
import { MonitorDot, Square, X, Volume2 } from 'lucide-react'
import { maxMoveSeconds } from '../instrument/displayProtocol.mjs'
import { useBook } from '../lib/progress'
import { engine } from '../audio/engine'
import { makeRecorder } from '../audio/record'
import { captureMoves } from '../instrument/moveFilm'
import type { PanelLoop } from '../instrument/screenFilm'
import { notify, panel } from '../lib/ui'
import './move-button.css'

import { MovePopup } from './MoveReview'
export const recordMoves = () => {
  const button = document.querySelector<HTMLButtonElement>('.instrument [data-move-button]')
  if (button) {
    panel()
    button.closest('.instrument')?.scrollIntoView({ block: 'nearest' })
    button.click()
  } else notify('Show the playable instrument first.')
}
export function MoveButton() {
  const [clip, view] = useState<PanelLoop>()
  const sound = useBook((s) => s.preferences.moveSound)
  const [withSound, liveSound] = useState(false)
  const [finishing, wait] = useState(false)
  const [time, tick] = useState<number>()
  const session = useRef<ReturnType<typeof captureMoves>>(undefined)
  useEffect(
    () => () => {
      session.current?.cancel()
    },
    [],
  )
  const clear = () => {
    session.current = undefined
    tick(undefined)
    wait(false)
  }
  function start() {
    if (session.current || clip) return
    let audio: ReturnType<typeof makeRecorder> | undefined
    let cancelled = false
    let audioStart = 0
    if (sound) {
      try {
        // The existing virtual output bus. Never open an input device here.
        audio = makeRecorder(engine.mixStream)
        audioStart = engine.time
        audio.start()
      } catch {
        audio = undefined
        notify('Sound recording is unavailable. Recording the panel only.')
      }
    }
    liveSound(!!audio)
    const discard = () => {
      cancelled = true
      if (audio) void audio.stop().catch(() => {})
    }
    try {
      const panel = captureMoves(
        tick,
        async ({ spec, film }) => {
          wait(true)
          if (audio) {
            const bytes = await audio
              .stop()
              .then((file) => file.arrayBuffer())
              .catch(() => undefined)
            if (bytes?.byteLength) film.sound = bytes
            else film.soundUnavailable = true
          }
          if (cancelled) return
          clear()
          view({ spec, film, start: 0, end: film.duration, offset: 0, speed: 1 })
        },
        (e) => {
          discard()
          clear()
          notify(e)
        },
        audio ? () => engine.time - audioStart : undefined,
      )
      if (!cancelled)
        session.current = {
          finish: panel.finish,
          cancel: () => {
            panel.cancel()
            discard()
          },
        }
    } catch {
      discard()
      clear()
      notify('Unable to record the virtual screen.')
    }
  }
  return (
    <>
      {time === undefined ? (
        <button
          className="frost icon move-button"
          aria-label="Record virtual OP-1 moves"
          data-move-button
          title={
            'Record up to 3 minutes of display and controls ' +
            (sound ? 'with virtual audio' : 'without sound')
          }
          onClick={start}
        >
          <MonitorDot />
        </button>
      ) : (
        <div className="moving-tools">
          <button
            className="frost"
            aria-label="Stop and review my moves"
            disabled={finishing}
            title={
              withSound
                ? 'Recording the display, controls and instrument mix'
                : 'Recording the display and controls'
            }
            onClick={() => session.current?.finish()}
          >
            <Square fill="currentColor" />
            {withSound && <Volume2 aria-label="With sound" />}
            {finishing
              ? 'Finishing…'
              : Math.floor(time / 60) +
                ':' +
                String(Math.floor(time % 60)).padStart(2, '0') +
                ' / ' +
                maxMoveSeconds / 60 +
                ':00'}
          </button>
          <button
            className="frost icon"
            aria-label="Discard move recording"
            onClick={() => {
              session.current?.cancel()
              clear()
            }}
          >
            <X />
          </button>
        </div>
      )}
      {clip && <MovePopup loop={clip} close={() => view(undefined)} />}
    </>
  )
}
