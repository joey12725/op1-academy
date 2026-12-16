import { useEffect, useRef, useState } from 'react'
import { Play, Pause, X } from 'lucide-react'
import { useBlobURL } from '../lib/useBlobURL'
import type { ReviewRange } from '../audio/signal'

/** Local replay exists only for the lifetime of the unsaved clip. */
export function MovementReplay({ video, movement }: { video: Blob; movement: ReviewRange }) {
  const [open, setOpen] = useState(false)
  const [playing, setPlaying] = useState(false)
  const [speed, setSpeed] = useState(0.5)
  const ref = useRef<HTMLVideoElement>(null)
  const url = useBlobURL(open ? video : undefined)
  const { start, end } = movement
  const range = start.toFixed(2) + '–' + end.toFixed(2) + ' s'
  useEffect(() => {
    const v = ref.current
    if (!v || !url || !playing) return
    let id = 0
    const tick = () => {
      if (v.currentTime >= end) {
        v.pause()
        v.currentTime = start
        return
      }
      id = requestAnimationFrame(tick)
    }
    tick()
    return () => cancelAnimationFrame(id)
  }, [url, playing, start, end])
  function play(v: HTMLVideoElement) {
    if (v.currentTime < start || v.currentTime >= end || v.ended) v.currentTime = start
    v.playbackRate = speed
    void v.play().catch(() => setPlaying(false))
  }
  return open ? (
    <div className="movement-replay">
      <video
        ref={ref}
        muted
        playsInline
        aria-label="Local movement replay"
        src={url}
        onLoadedMetadata={(event) => play(event.currentTarget)}
        onPause={() => setPlaying(false)}
        onPlay={() => setPlaying(true)}
      />
      <div className="row wrap">
        <button
          className="mini-link"
          onClick={() => {
            const v = ref.current
            if (v) playing ? v.pause() : play(v)
          }}
        >
          {playing ? <Pause /> : <Play />}
          {playing ? 'Pause' : 'Replay'}
        </button>
        <select
          value={speed}
          aria-label="Movement replay speed"
          onChange={(event) => {
            setSpeed(+event.target.value)
            if (ref.current) ref.current.playbackRate = +event.target.value
          }}
        >
          <option value="0.25">¼×</option>
          <option value="0.5">½×</option>
          <option value="1">1×</option>
        </select>
        <button
          aria-label="Close movement replay"
          className="mini-link"
          onClick={() => {
            setOpen(false)
            setPlaying(false)
          }}
        >
          <X />
        </button>
      </div>
      <div className="micro">Local replay · {range}</div>
    </div>
  ) : (
    <button className="mini-link" onClick={() => setOpen(true)}>
      <Play />
      Replay the movement · {range}
    </button>
  )
}
