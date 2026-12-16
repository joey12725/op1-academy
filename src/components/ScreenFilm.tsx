import { useEffect, useState, useRef, useMemo } from 'react'
import {
  ArrowLeft,
  ChevronLeft,
  ChevronRight,
  Eye,
  Film,
  Maximize2,
  Pause,
  Play,
  Plus,
  RefreshCcw,
  Send,
  Trash2,
  X,
} from 'lucide-react'
import { screenMovie, type ScreenSpec } from '../instrument/movie'
import { moveCaption } from '../instrument/moveFilm'
import { screenPath } from '../instrument/screenPath'
import { drawDisplay } from '../instrument/display'
import { renderTarget } from '../instrument/panelPhoto'
import {
  alignExample,
  exampleTime,
  filmFrame,
  limitPairs,
  togglePair,
  type Pair,
  type PanelLoop,
  type ScreenFilm,
} from '../instrument/screenFilm'
import { ask, cancelReview, postPanelLoop, removePanelLoop, useTutor } from '../lib/teacher'
import { clamp, mod } from '../lib/music'
import { engine } from '../audio/engine'
import { notify } from '../lib/ui'
import './screen-film.css'

export const makePanelLoop = (film: ScreenFilm, spec: ScreenSpec): PanelLoop => ({
  film,
  spec,
  offset: 0,
  speed: 1,
  start: 0,
  end: film.duration,
})
const origin = {
  file: 'Video crop',
  camera: 'Camera crop',
  guest: 'Original OS lab',
  virtual: 'Virtual OP-1',
}
const motion = () => !matchMedia('(prefers-reduced-motion: reduce)').matches
/** One clock for the two displays. The film can have variable frame
 * times. Scrubbing and selecting always refer to captured instants. */
export function useFilm(loop: PanelLoop, sound?: AudioBuffer) {
  const { film, start, end } = loop
  const [seconds, seek] = useState(start)
  const [playing, play] = useState(motion)
  const [rate, speed] = useState(1)
  const box = useRef<HTMLDivElement>(null)
  const at = clamp(seconds, start, end - 0.0001)
  const still = filmFrame(film, at)
  const jump = (t: number) => {
    play(false)
    seek(clamp(t, start, end - 0.0001))
  }
  const move = (d: number) => {
    const index = film.frames.indexOf(still)
    const next = film.frames[index + d]
    if (next && next.at >= start && next.at < end) jump(next.at)
  }
  useEffect(() => {
    if (!playing || !box.current) return
    let raf = 0,
      inView = false,
      offset = at,
      from = 0,
      last = 0
    let speaker: AudioBufferSourceNode | undefined
    const now = () => (sound ? engine.time : performance.now() / 1000)
    const position = () => start + mod(offset - start + (now() - from) * rate, end - start)
    const repeat = (t: number) => {
      if (t - last > (film.origin === 'virtual' ? 12 : 33)) {
        last = t
        seek(position())
      }
      raf = requestAnimationFrame(repeat)
    }
    const stop = () => {
      if (raf) offset = position()
      cancelAnimationFrame(raf)
      raf = 0
      speaker?.stop()
      speaker?.disconnect()
      speaker = undefined
    }
    const sync = () => {
      stop()
      if (!inView || document.hidden) return
      // The same clock drives contact timing and the audible loop. Never
      // feed a replay into the live Tape, MIDI or recording buses.
      if (sound) {
        const context = engine.listen()
        speaker = context.createBufferSource()
        speaker.buffer = sound
        speaker.playbackRate.value = rate
        speaker.loop = true
        speaker.loopStart = start
        speaker.loopEnd = end
        speaker.connect(engine.listeningBus)
        from = context.currentTime
        speaker.start(from, offset)
      } else from = now()
      raf = requestAnimationFrame(repeat)
    }
    const observer = new IntersectionObserver((list) => {
      inView = !!list.at(-1)?.isIntersecting
      sync()
    })
    observer.observe(box.current)
    document.addEventListener('visibilitychange', sync)
    return () => {
      observer.disconnect()
      document.removeEventListener('visibilitychange', sync)
      stop()
    }
  }, [start, end, playing, rate, sound, film.origin])
  return { box, at, still, playing, play, rate, speed, jump, move, start, end }
}

export function Controls({ clock }: { clock: ReturnType<typeof useFilm> }) {
  const { playing, play, jump, rate, speed, start, end, at } = clock
  return (
    <div className="screen-transport">
      <button
        aria-label={playing ? 'Pause recording loop' : 'Play recording loop'}
        onClick={() => play(!playing)}
      >
        {playing ? <Pause /> : <Play />}
      </button>
      <input
        type="range"
        aria-label="Recording moment"
        value={at}
        min={start}
        max={end - 0.0001}
        step={0.001}
        onInput={(e) => jump(e.currentTarget.valueAsNumber)}
        onChange={() => {}}
      />
      <button
        className="loop-rate"
        aria-label={'Recording speed ' + rate + '×'}
        onClick={() => speed(rate === 1 ? 0.5 : rate === 0.5 ? 0.25 : 1)}
      >
        {rate}×
      </button>
    </div>
  )
}

export function InlineFilm({ loop, inspect }: { loop: PanelLoop; inspect: () => void }) {
  const clock = useFilm(loop)
  const busy = useTutor((s) => s.busy)
  return (
    <div
      className="inline-screen film-inline"
      role="group"
      aria-label="My display recording"
      ref={clock.box}
    >
      <div className="display-heading">
        <b>
          {loop.spec.screen} · {(loop.end - loop.start).toFixed(1)} s
        </b>
        <button
          className="find-screen"
          title={
            loop.film.origin === 'virtual'
              ? 'Replay controls on the instrument'
              : 'Compare recording with the example'
          }
          onClick={() => {
            clock.play(false)
            inspect()
          }}
        >
          <Maximize2 />
          {loop.film.origin === 'virtual' ? 'Replay moves' : 'Compare'}
        </button>
        <button
          title="Remove session clip"
          aria-label="Remove display recording"
          disabled={busy}
          onClick={() => removePanelLoop(loop)}
        >
          <Trash2 />
        </button>
      </div>
      <div className="oled-bezel">
        <img src={clock.still.url} alt="My cropped recording" width={400} height={200} />
        <Controls clock={clock} />
      </div>
      {clock.still.motion && <div className="move-readout">{moveCaption(clock.still)}</div>}
      <div className="setting-hint">Private loop · clears on reload</div>
    </div>
  )
}

function Example({ movie, seconds }: { movie: ReturnType<typeof screenMovie>; seconds: number }) {
  const ref = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    const c = ref.current?.getContext('2d')
    if (c) drawDisplay(c, seconds * 1000, movie.sample(seconds).state)
  }, [movie, seconds])
  return <canvas ref={ref} aria-label="Example in motion" role="img" width={800} height={400} />
}

export function FilmReview({
  initial,
  back,
  finish,
  posted = false,
  retry,
}: {
  initial: PanelLoop
  back: () => void
  finish: () => void
  posted?: boolean
  retry?: () => void
}) {
  const [loop, set] = useState(initial)
  const { spec, film, speed, offset, start, end } = loop
  const clock = useFilm(loop)
  const { still } = clock
  const movie = useMemo(() => (spec.find ? screenPath(spec) : screenMovie(spec)), [spec])
  const example = exampleTime(movie.duration, still.at, offset, speed)
  const [pairs, mark] = useState<Pair[]>([])
  const [review, check] = useState(false)
  const [error, show] = useState('')
  const [sending, send] = useState(false)
  const [question, edit] = useState('What changes differently on my display? Show one move I can try.')
  const busy = useTutor((s) => s.busy),
    configured = useTutor((s) => !!s.config?.teacher)
  const chosen = pairs.some((item) => item.at === still.at)
  const align = (desired: number, ratio = speed) => {
    clock.play(false)
    set({ ...loop, speed: ratio, offset: alignExample(movie.duration, still.at, desired, ratio) })
  }
  const pin = () => {
    clock.jump(still.at)
    const target = renderTarget(movie, example).url
    mark(togglePair(pairs, { crop: still.url, target, at: still.at, seconds: example }))
  }
  const compare = async () => {
    if (!pairs.length || !configured || busy || sending || !question.trim()) return
    send(true)
    show('')
    const reply = await ask(question, undefined, {
      displayCheck: { visual: spec, pairs },
      localFilm: posted ? undefined : loop,
    })
    if (reply) finish()
    else show(useTutor.getState().error || 'Screen comparison cancelled.')
    send(false)
  }
  if (review)
    return (
      <div className="film-review">
        <div className="between wrap">
          <button className="chip" disabled={sending} onClick={() => check(false)}>
            <ArrowLeft />
            Adjust moments
          </button>
          <b>
            Review {pairs.length} {pairs.length === 1 ? 'pair' : 'pairs'} before sending
          </b>
        </div>
        <p>
          Only these images, their times, example settings and your question go to the teacher. Check the
          crop for anything private.
        </p>
        <div className="film-pairs">
          {pairs.map((pair, i) => (
            <div key={pair.at} className="film-pair">
              <b>{i + 1}</b>
              <div>
                <img src={pair.target} alt={'Example ' + (i + 1)} />
                <span>Example · {pair.seconds.toFixed(2)} s</span>
              </div>
              <div>
                <img src={pair.crop} alt={'Crop ' + (i + 1)} />
                <span>Mine · {pair.at.toFixed(2)} s</span>
              </div>
              <button
                className="icon"
                disabled={sending}
                aria-label={'Remove pair ' + (i + 1)}
                onClick={() => {
                  mark(togglePair(pairs, pair))
                  if (pairs.length === 1) check(false)
                }}
              >
                <X />
              </button>
            </div>
          ))}
        </div>
        <textarea
          value={question}
          onChange={(e) => edit(e.target.value)}
          aria-label="Ask about screen motion"
          disabled={sending}
          maxLength={3000}
          rows={2}
        />
        {!!error && (
          <p role="alert" className="error-message">
            {error}
          </p>
        )}
        <div className="between wrap">
          <small className="setting-hint">
            {configured
              ? 'No audio, source video or chat history.'
              : 'Set up a teacher in Settings to send.'}
          </small>
          {sending ? (
            <button className="chip" onClick={cancelReview}>
              Cancel review
            </button>
          ) : (
            <button
              className="btn primary small"
              disabled={!configured || busy || !question.trim()}
              onClick={compare}
            >
              <Send />
              Send {pairs.length} {pairs.length === 1 ? 'pair' : 'pairs'} to Astra
            </button>
          )}
        </div>
      </div>
    )
  return (
    <div className="film-review" ref={clock.box}>
      <div className="between wrap">
        <button className="chip" onClick={back}>
          <ArrowLeft />
          {posted ? 'Back to chat' : 'Back to example'}
        </button>
        {retry && (
          <button className="chip" onClick={retry}>
            <RefreshCcw />
            New recording
          </button>
        )}
      </div>
      <div className="film-comparison">
        <section>
          <div>
            <b>{movie.title}</b>
            <span>{example.toFixed(2)} s</span>
          </div>
          <div className="oled-bezel">
            <Example movie={movie} seconds={example} />
            <div className="screen-transport">
              <span>Align</span>
              <input
                type="range"
                aria-label="Align example"
                min={0}
                max={movie.duration - 0.001}
                step={0.001}
                value={example}
                onInput={(e) => align(e.currentTarget.valueAsNumber)}
                onChange={() => {}}
              />
            </div>
          </div>
          <div className="row wrap">
            <label>
              Example rate{' '}
              <select
                aria-label="Example rate"
                value={speed}
                onChange={(e) => align(example, Number(e.currentTarget.value))}
              >
                {[0.5, 0.75, 1, 1.25, 1.5, 2].map((n) => (
                  <option key={n} value={n}>
                    {n}×
                  </option>
                ))}
              </select>
            </label>
            <button className="chip" onClick={() => set({ ...loop, speed: 1, offset: 0 })}>
              Reset sync
            </button>
          </div>
        </section>
        <section>
          <div>
            <b>{origin[film.origin]}</b>
            <span>{still.at.toFixed(2)} s</span>
          </div>
          <div className="oled-bezel">
            <img src={still.url} alt="Recording frame" />
            <Controls clock={clock} />
          </div>
          <div className="row wrap">
            <button className="chip" aria-label="Previous recorded frame" onClick={() => clock.move(-1)}>
              <ChevronLeft />
            </button>
            <button className="chip" aria-label="Next recorded frame" onClick={() => clock.move(1)}>
              <ChevronRight />
            </button>
            <button
              className="chip"
              aria-pressed={chosen}
              disabled={!chosen && pairs.length === limitPairs}
              onClick={pin}
            >
              {chosen ? <X /> : <Plus />}
              {chosen ? 'Unmark' : 'Mark pair'}
            </button>
          </div>
        </section>
      </div>
      <p className="setting-hint">
        Pause on a change in your clip. Move Align to the same action in the example. Mark up to six pairs.
        Each mark keeps both pictures as they are now.
      </p>
      <div className="row wrap">
        <strong>
          {pairs.length} / {limitPairs}
        </strong>
        {pairs.map((item, i) => (
          <button
            className="chip film-pin"
            key={item.at}
            onClick={() => {
              clock.jump(item.at)
              set({ ...loop, offset: alignExample(movie.duration, item.at, item.seconds, speed) })
            }}
          >
            <img src={item.crop} alt="" />
            {i + 1} · {item.at.toFixed(2)} s
          </button>
        ))}
        {!!pairs.length && (
          <button className="chip" onClick={() => mark([])}>
            Clear marks
          </button>
        )}
      </div>
      {!posted && (
        <details>
          <summary>Trim local loop · {(end - start).toFixed(2)} s</summary>
          <div className="row wrap">
            <button
              className="chip"
              disabled={still.at + 0.25 >= end}
              onClick={() => {
                clock.play(false)
                set({ ...loop, start: still.at })
                mark(pairs.filter((p) => p.at >= still.at))
              }}
            >
              Start here
            </button>
            <button
              className="chip"
              disabled={still.at - 0.25 <= start}
              onClick={() => {
                const end = film.frames[film.frames.indexOf(still) + 1]?.at ?? film.duration
                clock.play(false)
                set({ ...loop, end })
                mark(pairs.filter((p) => p.at < end))
              }}
            >
              End here
            </button>
            <button className="chip" onClick={() => set({ ...loop, start: 0, end: film.duration })}>
              Reset trim
            </button>
          </div>
        </details>
      )}
      <footer className="between wrap">
        {!posted ? (
          <button
            className="chip"
            disabled={busy}
            onClick={() => {
              if (postPanelLoop(loop)) {
                notify('Local loop added. It clears on reload.')
                finish()
              }
            }}
          >
            <Film />
            Add private loop to chat
          </button>
        ) : (
          <span />
        )}
        <button
          className="btn primary small"
          disabled={!pairs.length || busy}
          onClick={() => {
            clock.play(false)
            check(true)
          }}
        >
          <Eye />
          Review pairs {pairs.length > 0 ? '(' + pairs.length + ')' : ''}
        </button>
      </footer>
      <div className="setting-hint">
        This loop stays in the open tab. Nothing is sent until you press Send in review.
      </div>
    </div>
  )
}
