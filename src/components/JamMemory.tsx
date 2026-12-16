import { useEffect, useRef, useState } from 'react'
import { History, Square } from 'lucide-react'
import { rememberJam } from '../audio/keepPlaying'
import { captureError, useCapture } from '../audio/record'
import { bufferSeconds, type SliceRequest } from '../audio/recent'
import { quietForMusic } from '../lib/teacher'
import { useUI, ui, notify, stopEverything } from '../lib/ui'
import { timeText } from '../lib/music'

type Recorder = Awaited<ReturnType<typeof rememberJam>>
type Source = Parameters<typeof rememberJam>[0]

export function JamMemory({ input, includeBacking, lesson, project }: Source) {
  const c = useCapture(),
    modal = useUI((s) => s.modal)
  const [options, show] = useState(false)
  const [bars, pick] = useState<SliceRequest['bars']>(4)
  const [elapsed, tick] = useState<number>()
  const [saving, working] = useState(false)
  const controller = useRef<AbortController | undefined>(undefined)
  const recorder = useRef<Recorder | undefined>(undefined)
  const close = () => {
    controller.current?.abort()
    controller.current = undefined
    recorder.current = undefined
    quietForMusic('memory', false)
    tick(undefined)
    working(false)
    show(false)
  }
  useEffect(() => {
    const hide = () => {
      if (document.hidden) close()
    }
    window.addEventListener('stop-players', close)
    window.addEventListener('pagehide', close)
    document.addEventListener('visibilitychange', hide)
    return () => {
      window.removeEventListener('stop-players', close)
      window.removeEventListener('pagehide', close)
      document.removeEventListener('visibilitychange', hide)
      close()
    }
  }, [input, includeBacking, lesson, project, c.busy, c.preview, modal])
  const enable = async () => {
    if (controller.current || c.busy || c.preview || modal) return
    const current = new AbortController()
    controller.current = current
    quietForMusic('memory', true)
    tick(0)
    try {
      const handle = await rememberJam(
        { input, includeBacking, lesson, project },
        tick,
        () => {
          if (!current.signal.aborted) {
            close()
            notify('Jam memory stopped. Check your audio input.')
          }
        },
        current.signal,
      )
      if (!current.signal.aborted) recorder.current = handle
    } catch (e) {
      if (!current.signal.aborted) {
        close()
        notify(captureError(e))
      }
    }
  }
  const keep = async () => {
    const current = controller.current
    if (!recorder.current || !current || saving) return
    try {
      working(true)
      await recorder.current.take(bars, useUI.getState().jamIntent ?? '')
      if (!c.preview) return
      close()
      stopEverything()
      ui({ modal: 'review', reviewId: undefined })
    } catch (e) {
      if (!current.signal.aborted) {
        working(false)
        notify(captureError(e))
      }
    }
  }
  if (c.busy || c.preview || modal) return null
  if (elapsed !== undefined)
    return (
      <div className="memory-live row wrap" aria-label="Jam memory active" role="group">
        <span className="row micro">
          <span className="red-dot" />
          {input ? 'Input' : 'Virtual'} · {timeText(elapsed)}
        </span>
        <select
          aria-label="Bars to catch"
          value={bars}
          onChange={(e) => pick(Number(e.target.value) as SliceRequest['bars'])}
        >
          {[1, 2, 4, 8].map((n) => (
            <option key={n} value={n}>
              {n} {n === 1 ? 'bar' : 'bars'}
            </option>
          ))}
        </select>
        <button className="btn small ink" disabled={saving || elapsed < 0.25} onClick={keep}>
          Catch last {bars} {bars === 1 ? 'bar' : 'bars'}
        </button>
        <button className="chip" onClick={close}>
          <Square />
          Stop &amp; forget
        </button>
      </div>
    )
  return (
    <>
      <button className="chip" aria-expanded={options} onClick={() => show(!options)}>
        <History />
        Jam memory
      </button>
      {options && (
        <div className="memory-consent stack">
          <p className="small">
            Play first, decide what to keep later. Remember up to {bufferSeconds} seconds from{' '}
            {input ? 'your selected audio input (this may be a microphone)' : 'the virtual OP-1'}
            {includeBacking ? ' with the backing track' : ''} and your key presses on this device.
          </p>
          <p className="small">
            Catch complete bars with a beat running, or the most recent seconds at your tempo. Changing
            inputs, hiding this tab or leaving Jam clears the buffer. You choose what to save or send.
          </p>
          <div className="row wrap">
            <button className="btn small ink" onClick={enable}>
              Enable for this jam
            </button>
            <button className="chip" onClick={close}>
              Cancel
            </button>
          </div>
        </div>
      )}
    </>
  )
}
