import { useEffect, useState, type RefObject } from 'react'
import { Check, Pin, Focus, ChevronLeft, ChevronRight } from 'lucide-react'
import type { Take } from '../audio/record'
import { extractFrames, excerptMeta, still, type CameraFrame, type ReviewRange } from '../audio/signal'

export type FrameChoice = { key: string; images: CameraFrame[]; overview: boolean }
export function frameKey(t: Take, r?: ReviewRange) {
  return [t.meta.id, r?.start ?? 0, r?.end ?? t.meta.seconds].join('_')
}
type Props = {
  take: Take
  range?: ReviewRange
  replay?: RefObject<HTMLVideoElement | null>
  pick: (v: FrameChoice) => void
}
export function ReviewFrames({ take, range, replay, pick }: Props) {
  const [shots, show] = useState<CameraFrame[]>([])
  const [selected, choose] = useState<CameraFrame[]>([])
  const [message, say] = useState('')
  const key = frameKey(take, range)
  const [focus, setFocus] = useState<number>()
  const low = range?.start ?? 0,
    high = range?.end ?? take.meta.seconds
  const focusHere = (overview = false) => {
    const v = replay?.current
    if (!v) return
    v.pause()
    if (!overview && (v.currentTime < low || v.currentTime >= high)) {
      say('Pause the video inside your excerpt and try again.')
      return
    }
    const next = overview ? undefined : v.currentTime - low
    if (next === focus) return
    change([])
    show([])
    setFocus(next)
  }
  const nudge = (direction: number) => {
    const v = replay?.current
    if (!v) return
    v.pause()
    v.currentTime = Math.min(high - 0.04, Math.max(low, v.currentTime + direction * 0.1))
  }
  function change(images: CameraFrame[], overview = false) {
    const ordered = [...images].sort((a, b) => a.seconds - b.seconds)
    choose(ordered)
    pick({ key, images: ordered, overview })
    say('')
  }
  useEffect(() => {
    if (!take.video) return
    const cancel = new AbortController()
    const meta = excerptMeta(take.meta, range)
    const video = take.video
    const timer = setTimeout(() => {
      void extractFrames(
        video,
        meta.seconds,
        meta.notes.map((n) => n.time),
        range?.start,
        cancel.signal,
        focus,
      )
        .then((list) => {
          if (!cancel.signal.aborted) {
            show(list)
            change(list, focus === undefined)
          }
        })
        .catch(() => {
          if (!cancel.signal.aborted)
            say('Could not read the frames. Try pinning a paused frame or switch to audio only.')
        })
    }, 140)
    return () => {
      clearTimeout(timer)
      cancel.abort()
    }
  }, [key, focus])
  const toggle = (item: CameraFrame) => {
    if (selected.includes(item)) change(selected.filter((f) => f !== item))
    else if (selected.length >= 10) say('Remove one frame before adding another.')
    else change([...selected, item])
  }
  const pin = () => {
    const video = replay?.current
    if (!video) return
    video.pause()
    const seconds = video.currentTime - (range?.start ?? 0)
    if (seconds < 0 || video.currentTime >= (range?.end ?? take.meta.seconds)) {
      say('Pause the video inside your excerpt and try again.')
      return
    }
    try {
      const item = still(video, seconds)
      const rest = shots.filter((f) => Math.abs(f.seconds - seconds) > 0.01)
      const next = selected.filter((f) => rest.includes(f))
      if (next.length >= 10) {
        say('Remove a frame first. You can send up to ten.')
        return
      }
      const spare = rest.filter((f) => !next.includes(f)).slice(-(15 - next.length))
      show([...next, ...spare, item].sort((a, b) => a.seconds - b.seconds))
      change([...next, item])
    } catch (e) {
      say((e as Error).message)
    }
  }
  return (
    <div className="frame-picker stack">
      {replay && (
        <div className="hand-focus">
          <div className="row wrap">
            <label className="row small">
              Replay speed
              <select
                aria-label="Camera replay speed"
                defaultValue="1"
                onChange={(e) => {
                  if (replay.current) replay.current.playbackRate = +e.target.value
                }}
              >
                {[0.25, 0.5, 0.75, 1].map((speed) => (
                  <option value={speed} key={speed}>
                    {speed}×
                  </option>
                ))}
              </select>
            </label>
            <button
              className="chip"
              type="button"
              aria-label="Go back 0.1 seconds"
              onClick={() => nudge(-1)}
            >
              <ChevronLeft />
              0.1 s
            </button>
            <button
              className="chip"
              type="button"
              aria-label="Go forward 0.1 seconds"
              onClick={() => nudge(1)}
            >
              0.1 s<ChevronRight />
            </button>
          </div>
          <p className="micro">
            Pause at a finger change. Focus replaces your selection with frames a tenth of a second apart.
            The audio stays the same.
          </p>
          <div className="row wrap">
            <button className="chip" type="button" onClick={() => focusHere()}>
              <Focus />
              Focus on this movement
            </button>
            {focus !== undefined && (
              <button type="button" className="text-link" onClick={() => focusHere(true)}>
                Spread across clip
              </button>
            )}
          </div>
        </div>
      )}
      <div className="between wrap">
        <span className="micro">
          {shots.length
            ? selected.length + ' selected · Tap a frame to include or omit it'
            : message
              ? 'No frames selected'
              : 'Preparing local stills…'}
        </span>
        <button type="button" className="mini-link" disabled={!shots.length && !message} onClick={pin}>
          <Pin />
          Pin from replay
        </button>
      </div>
      {!!shots.length && (
        <div className="stills">
          {shots.map((item, i) => {
            const stamp = (item.seconds + (range?.start ?? 0)).toFixed(2) + ' s'
            return (
              <button
                type="button"
                key={i}
                aria-label={'Frame ' + (i + 1) + ' at ' + stamp}
                aria-pressed={selected.includes(item)}
                onClick={() => toggle(item)}
              >
                <img src={item.url} alt="" />
                <span>
                  {selected.includes(item) && <Check />}
                  {stamp}
                </span>
              </button>
            )
          })}
        </div>
      )}
      {message && (
        <p role="alert" className="small">
          {message}
        </p>
      )}
      {!selected.length && !!shots.length && (
        <p className="small">Choose a frame or uncheck the box for audio only.</p>
      )}
    </div>
  )
}
