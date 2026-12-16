import { useRef, useEffect, useState } from 'react'
import { MonitorDot, Square, X } from 'lucide-react'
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
  }
  function start() {
    if (session.current || clip) return
    try {
      session.current = captureMoves(
        tick,
        ({ spec, film }) => {
          clear()
          view({ spec, film, start: 0, end: film.duration, offset: 0, speed: 1 })
        },
        (e) => {
          clear()
          notify(e)
        },
      )
      tick(0)
    } catch {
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
          title="Record 8 seconds of display and controls · no audio or camera"
          onClick={start}
        >
          <MonitorDot />
        </button>
      ) : (
        <div className="moving-tools">
          <button
            className="frost"
            aria-label="Stop and review my moves"
            onClick={() => session.current?.finish()}
          >
            <Square fill="currentColor" />
            <span>Display · </span>
            {(8 - time).toFixed(1)} s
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
