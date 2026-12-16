import { useState } from 'react'
import { Film, Headphones, Pause, Play } from 'lucide-react'
import type { Listener } from './listen'
import type { CloseLook } from './movement'
import type { LessonSource } from './types'

export function MovementReplay({
  looks,
  clip,
  player,
  history,
}: {
  looks?: CloseLook[]
  clip?: Blob
  player: Listener
  history?: LessonSource['inspections']
}) {
  const [index, setIndex] = useState(0)
  const [pick, setPick] = useState<number>()
  const segments =
    history ?? looks?.filter((l) => l.frames.length).map((l) => ({ ...l, count: l.frames.length }))
  if (!segments?.length) return null
  const current = segments[index] ?? segments[0]
  const frames = looks?.find((l) => l.center === current.center)?.frames
  const id = 'closer-' + index
  const active = player.playing === id
  const at = active ? current.from + player.fraction * (current.to - current.from) : current.center
  const best =
    frames?.reduce((k, f, i) => (Math.abs(f.seconds - at) < Math.abs(frames[k].seconds - at) ? i : k), 0) ??
    0
  const selected = active ? best : (pick ?? best)
  const frame = frames?.[selected]
  const stamp = (seconds: number) => seconds.toFixed(2) + ' s'
  return (
    <details
      className="my-movement"
      onToggle={(e) => {
        if (!e.currentTarget.open && active) player.stop()
      }}
    >
      <summary>
        <Film />
        Astra looked closer · {segments.map((s) => stamp(s.center)).join(' and ')}
      </summary>
      <div className="my-stack">
        {segments.length > 1 && (
          <div className="segmented">
            {segments.map((s, i) => (
              <button
                type="button"
                className={i === index ? 'selected' : ''}
                key={s.center}
                onClick={() => {
                  player.stop()
                  setIndex(i)
                  setPick(undefined)
                }}
              >
                {stamp(s.center)}
              </button>
            ))}
          </div>
        )}
        <span className="small">
          {current.count} frames · {stamp(current.from)} to {stamp(current.to)} in your excerpt
        </span>
        {frame && frames && (
          <>
            <div className="my-movement-shot">
              <img src={frame.url} alt={'Closer frame at ' + stamp(frame.seconds)} />
              <span>{stamp(frame.seconds)}</span>
            </div>
            <input
              type="range"
              min={0}
              max={frames.length - 1}
              step={1}
              aria-label="Movement frame"
              aria-valuetext={stamp(frame.seconds)}
              value={selected}
              onChange={(ev) => {
                if (active) player.stop()
                setPick(+ev.target.value)
              }}
            />
          </>
        )}
        {clip && (
          <button
            type="button"
            className="chip"
            onClick={() => player.play(id, clip, { from: current.from, to: current.to })}
          >
            {active ? (
              <>
                <Pause />
                Stop replay
              </>
            ) : frame ? (
              <>
                <Play />
                Replay movement
              </>
            ) : (
              <>
                <Headphones />
                Hear this moment
              </>
            )}
          </button>
        )}
        <span className="small">
          {frame
            ? 'Scrub through the stills Astra saw. These extra pictures clear when you leave this view.'
            : 'Only the times of the closer looks were kept.'}
        </span>
      </div>
    </details>
  )
}
