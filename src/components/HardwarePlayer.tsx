import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  ChevronLeft,
  ChevronRight,
  Hand,
  Pause,
  Play,
  RotateCcw,
  Repeat1,
  Volume2,
  VolumeX,
} from 'lucide-react'
import { hardwareDemo, type HardwareContent, type HardwareDemo, type Cue } from '../instrument/hardwareDemo'
import { drawDisplay } from '../instrument/display'
import { startShow } from '../audio/handPlayer'
import { clamp, timeText } from '../lib/music'
import { quietForMusic } from '../lib/teacher'
import { ScreenInstrument } from './ScreenInstrument'
import { PathPracticeBoard } from './PathPracticeBoard'
import { Sheet } from './Sheet'
import './hardware-player.css'

type Props = { content: HardwareContent; close: () => void; autoplay: boolean }
export function HardwarePlayer({ content, close, autoplay }: Props) {
  const demo = useMemo(() => hardwareDemo(content), [content])
  return (
    <Sheet wide title={content.title ?? 'Watch the hands'} close={close}>
      {demo ? (
        <Player demo={demo} autoplay={autoplay} />
      ) : (
        <p>This example has no playable steps. Ask Astra for a specific control or phrase.</p>
      )}
    </Sheet>
  )
}
function Player({ demo, autoplay }: { demo: HardwareDemo; autoplay: boolean }) {
  const { cues, duration } = demo
  const [head] = useState(() => ({ fraction: 0, playing: false, audioRate: 1 }))
  const [live, playing] = useState(false)
  const [speed, change] = useState(1)
  const [sound, toggle] = useState(true)
  const [index, select] = useState(0)
  const [loop, repeat] = useState(false)
  const [practice, rehearse] = useState<Cue>()
  const [finished, finish] = useState(false)
  const [error, warn] = useState('')
  const audio = useRef<ReturnType<typeof startShow> | undefined>(undefined)
  const oled = useRef<HTMLCanvasElement>(null)
  const slider = useRef<HTMLInputElement>(null)
  const label = useRef<HTMLOutputElement>(null)
  const caption = useRef<HTMLDivElement>(null)
  const focus = useRef(index)
  const repeatCue = useRef<Cue | undefined>(undefined)
  const current = cues[index]
  const freeze = useCallback(() => {
    audio.current?.stop()
    audio.current = undefined
    head.playing = false
    playing(false)
  }, [head])
  const seek = useCallback(
    (at: number) => {
      const t = clamp(at, 0, duration)
      head.fraction = t / duration
      const { i, time, movie } = demo.at(t)
      if (focus.current !== i) select((focus.current = i))
      const frame = movie.sample(time, head.audioRate)
      const ctx = oled.current?.getContext('2d')
      if (ctx) drawDisplay(ctx, 1000 * time, frame.state)
      if (slider.current) slider.current.value = String(t)
      if (label.current) label.current.value = timeText(t) + ' / ' + timeText(duration)
      if (caption.current) {
        const text = frame.gesture ? frame.cue.replace(/^\d+\/\d+ · /, '') : frame.cue
        caption.current.textContent = text === cues[i].hint ? '' : text
      }
    },
    [demo, duration, head, cues],
  )
  const play = useCallback(
    (at: number, rate: number, on: boolean) => {
      audio.current?.stop()
      try {
        window.dispatchEvent(new Event('quiet-screen-loops'))
        quietForMusic('hands', true)
        head.audioRate = rate
        seek(at)
        audio.current = startShow(demo, at, rate, on)
        playing((head.playing = true))
        finish(false)
        warn('')
      } catch {
        freeze()
        warn('Sound could not start. Press Play or choose mute.')
      }
    },
    [demo, head, seek, freeze],
  )
  useEffect(() => {
    let handle = 0
    const run = () => {
      if (!audio.current) return
      const t = audio.current.time()
      const edge = repeatCue.current
      if (edge && t >= edge.until) {
        play(edge.from, head.audioRate, sound)
        return
      }
      seek(t)
      if (t >= duration - 0.00001) {
        freeze()
        finish(true)
      }
    }
    const frame = () => {
      if (head.playing) run()
      handle = requestAnimationFrame(frame)
    }
    const quiet = () => {
      if (document.hidden) freeze()
    }
    handle = requestAnimationFrame(frame)
    window.addEventListener('stop-players', freeze)
    document.addEventListener('visibilitychange', quiet)
    return () => {
      cancelAnimationFrame(handle)
      window.removeEventListener('stop-players', freeze)
      document.removeEventListener('visibilitychange', quiet)
    }
  }, [duration, freeze, head, play, seek, sound])
  useEffect(() => {
    quietForMusic('hands', true)
    seek(0)
    if (autoplay && !document.hidden) play(0, 1, true)
    return () => {
      audio.current?.stop()
      audio.current = undefined
      head.playing = false
      quietForMusic('hands', false)
    }
  }, [autoplay, head, play, seek])
  useEffect(() => {
    if (!practice) seek(head.fraction * duration)
  }, [practice, seek, head, duration])
  function go(at: number) {
    if (loop) repeatCue.current = demo.at(at).cue
    finish(false)
    if (head.playing) play(at, speed, sound)
    else seek(at)
  }
  if (practice?.scene.spec)
    return (
      <PathPracticeBoard
        spec={practice.scene.spec}
        back={() => rehearse(undefined)}
        result={() => {
          rehearse(undefined)
          go(practice.from)
        }}
      />
    )
  const target = current.scene.movie.path
    ? current
    : cues.findLast((c) => c.scene.movie.path && c.scene.spec && !c.scene.spec.recipe)
  const count = demo.layers.length
  return (
    <div className="hand-show">
      <div className="watch-stage">
        <ScreenInstrument
          movie={current.scene.movie}
          head={head}
          replay={(hands, notes) => demo.pose(head.fraction * duration, hands, notes, speed)}
        />
        <div className="watch-card">
          <canvas width="640" height="320" ref={oled} aria-label="Simulated OP-1 display" />
          <div>
            <span className="watch-phase">
              {current.phase} · {index + 1} / {cues.length}
            </span>
            <h4>{current.label}</h4>
            <p>{current.hint}</p>
            <div className="watch-now" ref={caption} />
          </div>
        </div>
      </div>
      <div className="watch-bar">
        <button
          className="watch-play"
          aria-label={
            live ? 'Pause demonstration' : finished ? 'Replay demonstration' : 'Play demonstration'
          }
          onClick={() => (live ? freeze() : play(finished ? 0 : head.fraction * duration, speed, sound))}
        >
          {live ? <Pause /> : finished ? <RotateCcw /> : <Play />}
        </button>
        <button
          className="chip"
          title="Previous step"
          aria-label="Previous step"
          disabled={!index}
          onClick={() => go(cues[index - 1].from)}
        >
          <ChevronLeft />
        </button>
        <button
          className="chip"
          title="Next step"
          aria-label="Next step"
          disabled={index + 1 === cues.length}
          onClick={() => go(cues[index + 1].from)}
        >
          <ChevronRight />
        </button>
        <input
          type="range"
          aria-label="Demonstration position"
          ref={slider}
          min={0}
          max={duration}
          step={0.001}
          defaultValue={0}
          onPointerDown={freeze}
          onChange={(e) => {
            freeze()
            finish(false)
            const t = e.currentTarget.valueAsNumber
            if (loop) repeatCue.current = demo.at(t).cue
            seek(t)
          }}
        />
        <output ref={label} />
        <button
          className="chip"
          aria-label="Repeat step"
          title="Repeat step"
          aria-pressed={loop}
          onClick={() => {
            repeat(!loop)
            repeatCue.current = loop ? undefined : current
            if (!loop && finished) play(current.from, speed, sound)
          }}
        >
          <Repeat1 />
        </button>
        <button
          className="chip"
          aria-label={sound ? 'Mute demonstration' : 'Hear demonstration'}
          onClick={() => {
            toggle(!sound)
            if (live) play(head.fraction * duration, speed, !sound)
          }}
        >
          {sound ? <Volume2 /> : <VolumeX />}
        </button>
        <select
          aria-label="Demonstration speed"
          value={speed}
          onChange={(e) => {
            const next = Number(e.target.value)
            change(next)
            if (live) play(head.fraction * duration, next, sound)
          }}
        >
          {[0.25, 0.5, 0.75, 1, 1.25, 1.5, 2].map((v) => (
            <option key={v} value={v}>
              {v}×
            </option>
          ))}
        </select>
      </div>
      <div className="watch-steps">
        <select
          aria-label="Jump to step"
          value={index}
          onChange={(e) => go(cues[Number(e.target.value)].from)}
        >
          {cues.map((c, i) => (
            <option key={i} value={i}>
              {i + 1} · {c.label} · {timeText(c.from)}
            </option>
          ))}
        </select>
        <p className="setting-hint">
          {count
            ? 'Simulated Tape · ' + demo.layers.map((l) => 'T' + (l.track + 1) + ' ' + l.name).join(' + ')
            : 'Simulation'}{' '}
          · Your OP-1 and recordings stay untouched.
        </p>
        {target && (
          <button
            className="chip"
            onClick={() => {
              freeze()
              rehearse(target)
            }}
          >
            <Hand /> Try {target.scene.spec?.screen} yourself
          </button>
        )}
      </div>
      {!!demo.plan.conflicts.length && (
        <p className="setting-hint">
          Some overlapping controls have no comfortable grip. Follow the lit keys for those moments.
        </p>
      )}
      {error && <p role="alert">{error}</p>}
    </div>
  )
}
