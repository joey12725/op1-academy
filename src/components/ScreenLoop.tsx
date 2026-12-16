import { useEffect, useMemo, useRef, useState } from 'react'
import { Sheet } from './Sheet'
import {
  Camera,
  Cpu,
  ChevronLeft,
  ChevronRight,
  Maximize2,
  LayoutGrid,
  Route,
  MonitorPlay,
  Pause,
  Play,
  RotateCcw,
  Volume2,
  VolumeX,
  MonitorDot,
} from 'lucide-react'
import { playScreen, type ScreenPlayback } from '../audio/screenPlayer'
import { engine } from '../audio/engine'
import { capture } from '../audio/record'
import { breaks, stopName } from '../instrument/signalFlow'
import { dialLimits, dialStep, isSampler, swapLayer } from '../instrument/dialLimits'
import { entryAt, previewTime } from '../instrument/entryMovie'
import { canHear } from '../instrument/screenScore'
import { notify } from '../lib/ui'
import { postScreen, useTutor, quietForMusic } from '../lib/teacher'
import { followLfo } from '../instrument/followLfo'
import { modulationState } from '../audio/targets'
import { drawDisplay } from '../instrument/display'
import { screenPath, pathFrame, pathIndex } from '../instrument/screenPath'
import { screenMovie, type ScreenSpec, type Movie } from '../instrument/movie'
import { screenGroups, encoderColors, playChoices } from '../instrument/displayProtocol.mjs'
import { recipes, type RecipeId } from '../course/recipes'
import { getBook } from '../lib/progress'
import { clockLabels } from '../instrument/clock'
import { recentTurn, settingFraction } from '../instrument/dialTrace'
import { screenSettings } from '../instrument/screenSettings'
import { machine, screenDials } from '../instrument/machine'
import { clamp, mod } from '../lib/music'
import { showRecipe, ui, panel } from '../lib/ui'
import { localSound, rememberSound, withLocalSound } from '../instrument/localSound'
import { ScreenSound, SoundReview } from './ScreenSound'
import { DisplayGallery } from './DisplayGallery'
import { PathPracticeBoard } from './PathPracticeBoard'
import { DialPracticeBoard } from './DialPracticeBoard'
import { canRehearseDial } from '../instrument/dialPractice'
import { OriginalLab } from './OriginalLab'
import { MovePopup } from './MoveReview'
import { recordMoves } from './MoveButton'
import { FilmSource } from './FilmSource'
import { FilmReview, InlineFilm, makePanelLoop } from './ScreenFilm'
import type { ScreenFilm, PanelLoop } from '../instrument/screenFilm'
import { ScreenCompare } from './ScreenCompare'
import { ScreenInstrument } from './ScreenInstrument'
import { EntryPracticeBoard } from './EntryPracticeBoard'
import { StepEditor } from './StepEditor'
import { ModulationOptions } from './ModulationOptions'
import { SequenceOptions } from './SequenceOptions'
import { transposeExample } from '../instrument/register'
import { canEditSteps } from '../instrument/exampleDraft'
import { WalkNav, WalkDraft, useWalk, type WalkControls } from './WalkControls'
import type { Walkthrough } from '../instrument/walkthrough'
import './screen-loop.css'

const reduced = () =>
  getBook().preferences.reduceMotion || window.matchMedia('(prefers-reduced-motion: reduce)').matches
type Playhead = { fraction: number; playing: boolean; speed: number; audioRate?: number }
const present = (spec: ScreenSpec) => (spec.find && !spec.recipe ? screenPath(spec) : screenMovie(spec))
const start = (): Playhead => ({ fraction: reduced() ? 0.72 : 0, playing: !reduced(), speed: 1 })

/** Keep frame updates out of React and the live instrument's store. Each
 * clip owns a clock that is suspended when scrolled out of the chat. */
function Player({
  movie,
  head,
  expand,
  locate,
  large = false,
  details = true,
  paired,
  pair,
  walk,
}: {
  walk?: WalkControls
  movie: Movie
  head: Playhead
  expand?: () => void
  locate?: () => void
  large?: boolean
  details?: boolean
  paired?: boolean
  pair?: (next: boolean) => void
}) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const navigation = useRef(walk)
  navigation.current = walk
  const plays = useRef(0)
  const secondCanvas = useRef<HTMLCanvasElement>(null)
  const panelText = useRef<HTMLDivElement>(null)
  const [inline, pairInline] = useState(false)
  const link = paired ?? inline,
    showLink = pair ?? pairInline
  const canFollow =
    movie.guide === 'lfo' && !!movie.request && !['Tremolo', 'LFO off'].includes(movie.title)
  const cue = useRef<HTMLSpanElement>(null)
  const links = useRef<HTMLDivElement>(null)
  const playbar = useRef<HTMLInputElement>(null)
  const [playing, play] = useState(head.playing)
  const [speed, rate] = useState(head.speed)
  const [sound, enable] = useState(false)
  const playback = useRef<ScreenPlayback | undefined>(undefined)
  const mute = () => {
    playback.current?.stop()
    playback.current = undefined
    enable(false)
  }
  const listen = () => {
    if (capture.busy) {
      notify('Finish recording before listening to this example.')
      return
    }
    window.dispatchEvent(new Event('quiet-screen-loops'))
    engine.start()
    head.fraction = 0
    change(true)
    enable(true)
  }
  useEffect(() => {
    if (!sound || !playing) return
    quietForMusic('screen example', true)
    const quiet = () => {
      playback.current?.stop()
      playback.current = undefined
      enable(false)
    }
    const watch = () => {
      if (document.hidden) quiet()
    }
    const observer = new IntersectionObserver((entries) => {
      if (!entries.at(-1)?.isIntersecting) quiet()
    })
    observer.observe(canvas.current!)
    const begin = () => {
      playback.current?.stop()
      try {
        playback.current = playScreen(movie, speed, head.fraction)
        head.audioRate = playback.current ? speed : undefined
        if (!playback.current) {
          quiet()
          notify('This example has no notes.')
        }
      } catch {
        quiet()
        notify('Audio could not start. Try playing a key first.')
      }
    }
    window.addEventListener('stop-players', quiet)
    window.addEventListener('quiet-screen-loops', quiet)
    document.addEventListener('visibilitychange', watch)
    begin()
    return () => {
      observer.disconnect()
      head.audioRate = undefined
      quietForMusic('screen example', false)
      window.removeEventListener('stop-players', quiet)
      window.removeEventListener('quiet-screen-loops', quiet)
      document.removeEventListener('visibilitychange', watch)
      playback.current?.stop()
      playback.current = undefined
    }
  }, [sound, playing, movie, speed, head])
  const redraw = useRef<() => void>(() => {})
  useEffect(() => {
    const element = canvas.current!,
      ctx = element.getContext('2d', { alpha: false })
    if (!ctx) return
    let raf = 0,
      last = 0,
      near = false
    const second = secondCanvas.current?.getContext('2d', { alpha: false })
    const demoInputs = modulationState()
    const paint = () => {
      const seconds = head.fraction * movie.duration
      const frame = movie.sample(seconds, head.audioRate)
      drawDisplay(ctx, seconds * 1000, frame.state, playback.current?.levels?.())
      if (second && panelText.current) {
        const panel = followLfo(frame.state, seconds, demoInputs)
        const caption = panel?.label ?? 'Listen for pitch or volume · no encoder moves'
        if (panel) drawDisplay(second, seconds * 1000, panel.display)
        second.canvas.hidden = !panel
        if (panelText.current.textContent !== caption) panelText.current.textContent = caption
      }
      if ((movie.path || movie.deck) && links.current) {
        const index = movie.path ? pathIndex(movie.path, seconds) : (frame.gesture?.index ?? -1)
        for (const [i, child] of Array.from(links.current.children).entries()) {
          const current = i === index ? 'step' : 'false'
          if (child.getAttribute('aria-current') !== current) child.setAttribute('aria-current', current)
        }
      }
      const label = cue.current!
      if (label.textContent !== frame.cue) label.textContent = frame.cue
      label.dataset.dial = String(frame.dial ?? '')
      playbar.current!.value = String(Math.round(head.fraction * 1000))
      playbar.current!.setAttribute(
        'aria-valuetext',
        seconds.toFixed(1) + ' seconds of ' + movie.duration.toFixed(1),
      )
    }
    redraw.current = paint
    const loop = (now: number) => {
      if (!last || now - last >= 1000 / (large ? 45 : 30) - 1) {
        const before = head.fraction
        // A frame samples the musical clock. Dropping frames must not slow
        // the phrase down. sync() resets last when the screen goes offstage.
        const dt = last ? Math.max(0, now - last) : 0
        const next = playback.current?.position() ?? before + (dt * 0.001 * head.speed) / movie.duration
        const wrapped = next >= 1 || next < before
        head.fraction = next >= 1 ? mod(next, 1) : next
        last = now
        const path = navigation.current
        if (path?.through && wrapped && ++plays.current * movie.duration >= 2.5) {
          if (path.at + 1 < path.steps.length) path.move(path.at + 1, true)
          else path.stop()
          plays.current = 0
        }
        if (path) path.speed.current = head.speed
        paint()
      }
      raf = requestAnimationFrame(loop)
    }
    const sync = () => {
      cancelAnimationFrame(raf)
      last = 0
      if (near && !document.hidden && playing) raf = requestAnimationFrame(loop)
    }
    const observer = new IntersectionObserver((entries) => {
      near = entries.at(-1)?.isIntersecting ?? false
      sync()
    })
    observer.observe(element)
    document.addEventListener('visibilitychange', sync)
    paint()
    return () => {
      cancelAnimationFrame(raf)
      observer.disconnect()
      document.removeEventListener('visibilitychange', sync)
    }
  }, [movie, playing, head, large, link])
  const change = (flag: boolean) => {
    if (!flag) {
      mute()
      navigation.current?.stop()
    }
    head.playing = flag
    play(flag)
  }
  const jump = (fraction: number, keep = false) => {
    if (!keep) change(false)
    head.fraction = clamp(fraction, 0, 0.99999)
    redraw.current()
  }
  const seekMove = (d: number) => {
    if (!movie.entry) return
    const idx = entryAt(movie.entry, head.fraction * movie.duration)
    const dest = mod(idx + d + 1, movie.entry.length + 1) - 1
    jump((dest === -1 ? movie.playAt! : previewTime(movie.entry[dest])) / movie.duration)
  }
  return (
    <div className={'screen-player' + (large ? ' expanded' : '')}>
      <div className="display-heading">
        <b>{movie.title}</b>
        {locate && (
          <button
            type="button"
            className="find-screen"
            aria-pressed={!!movie.path}
            title={movie.path ? 'Go back to the example' : 'Show the buttons that open this page'}
            onClick={locate}
          >
            <Route />
            {movie.path ? 'View example' : 'Find this screen'}
          </button>
        )}
        {expand && (
          <button
            title="Inspect screen"
            aria-label={'Enlarge ' + movie.title + ' animation'}
            onClick={expand}
          >
            <Maximize2 />
          </button>
        )}
      </div>
      <div className="oled-bezel">
        <canvas
          ref={canvas}
          width={large ? 1280 : 640}
          height={large ? 640 : 320}
          role="img"
          aria-label={movie.title + ' · simulated OP-1 display'}
        />
        <div className="screen-transport">
          <button
            title={playing ? 'Pause' : 'Play'}
            aria-label={playing ? 'Pause screen loop' : 'Play screen loop'}
            onClick={() => change(!playing)}
          >
            {playing ? <Pause /> : <Play />}
          </button>
          <button
            title="Start again"
            aria-label="Restart screen loop"
            onClick={() => {
              jump(0, true)
              if (sound) {
                playback.current?.stop()
                playback.current = playScreen(movie, speed, 0)
              }
              change(true)
            }}
          >
            <RotateCcw />
          </button>
          <input
            ref={playbar}
            type="range"
            aria-label="Scrub screen loop"
            min="0"
            max="1000"
            step="1"
            defaultValue={Math.round(1000 * head.fraction)}
            onInput={(e) => jump(e.currentTarget.valueAsNumber / 1000)}
          />
          {canHear(movie) && (
            <button
              aria-label={sound ? 'Mute screen example' : 'Hear screen example'}
              aria-pressed={sound}
              title={sound ? 'Mute example' : 'Hear this example from the start'}
              onClick={sound ? mute : listen}
            >
              {sound ? <Volume2 /> : <VolumeX />}
            </button>
          )}
          <button
            className="loop-rate"
            title="Change playback speed"
            aria-label={'Animation speed ' + speed + '×'}
            onClick={() => {
              head.speed = speed === 1 ? 0.5 : speed === 0.5 ? 0.25 : 1
              rate(head.speed)
            }}
          >
            {speed}×
          </button>
        </div>
      </div>
      <div className="screen-status" aria-live="off">
        <span ref={cue} />
      </div>
      {canFollow && (
        <div className="screen-follow">
          <button className="chip" aria-pressed={link} onClick={() => showLink(!link)}>
            {link ? 'Hide destination' : 'See what it moves'}
          </button>
          {link && (
            <>
              <div ref={panelText} className="follow-label" />
              <canvas
                ref={secondCanvas}
                width={large ? 1280 : 640}
                height={large ? 640 : 320}
                role="img"
                aria-label="Animated LFO destination"
              />
              {['MIDI', 'Element'].includes(movie.title) && (
                <small>Practice input · no connected device needed</small>
              )}
            </>
          )}
        </div>
      )}
      {large && movie.entryIssue && <p className="setting-hint">{movie.entryIssue}</p>}
      {large && movie.entry && (
        <div className="screen-jog">
          <button className="chip" onClick={() => seekMove(-1)}>
            <ChevronLeft />
            Previous move
          </button>
          <button
            className="chip"
            onClick={() => {
              jump(movie.playAt! / movie.duration, true)
              if (playback.current) {
                playback.current.stop()
                playback.current = playScreen(movie, speed, head.fraction)
                head.audioRate = playback.current ? speed : undefined
              }
              change(true)
            }}
          >
            Play result
          </button>
          <button className="chip" onClick={() => seekMove(1)}>
            Next move
            <ChevronRight />
          </button>
        </div>
      )}
      {large && movie.deck && (
        <div ref={links} className="path-jumps" aria-label="Tape gestures">
          {movie.deck.map((step, i) => (
            <button
              type="button"
              key={i}
              title={step.hint}
              onClick={() => jump((step.at + step.lift) / 2 / movie.duration)}
            >
              {step.label}
            </button>
          ))}
        </div>
      )}
      {movie.path && (
        <div ref={links} className="path-jumps" aria-label="Show a move">
          {movie.path.map((part, i) => (
            <button
              type="button"
              key={i}
              title={part.hint}
              onClick={() => jump(pathFrame(part) / movie.duration)}
            >
              {part.label}
            </button>
          ))}
        </div>
      )}
      {large && !movie.entry && !movie.path && (
        <div className="screen-jog">
          <button className="chip" onClick={() => jump(mod(head.fraction - 0.1 / movie.duration, 1))}>
            <ChevronLeft />
            0.1 s
          </button>
          <button className="chip" onClick={() => jump(settingFraction(movie.request))}>
            Hold this setting
          </button>
          <button className="chip" onClick={() => jump(mod(head.fraction + 0.1 / movie.duration, 1))}>
            0.1 s<ChevronRight />
          </button>
        </div>
      )}
      {details && !movie.path && <div className="setup-line">{movie.setup}</div>}
    </div>
  )
}

function Choices({
  spec,
  choose,
}: {
  spec: ScreenSpec
  choose: (v: ScreenSpec, showGoal?: boolean) => void
}) {
  const scene = useMemo(() => screenMovie(spec), [spec])
  const { state, dial = 0 } = scene.sample(scene.duration * settingFraction(spec))
  const { labels, values: readings } = screenDials(state)
  const modes = playChoices[spec.screen as keyof typeof playChoices]
  const altControls = [
    'Drum',
    'Sampler',
    'D-Box',
    'D-Synth',
    'Tremolo',
    'Value',
    'Bender',
    'Drive',
  ].includes(spec.screen)
  const limits = (i: number) => dialLimits(spec, i, scene.targets!)
  const slide = (i: number, n: number) => {
    if (!scene.targets) return
    const values = scene.targets.slice() as NonNullable<Movie['targets']>
    if (spec.screen === 'Drive' && spec.shift && i < 2)
      values[1 - i] = Math.min(99, Math.max(0, values[1 - i] + n - values[i]))
    values[i] = n
    choose(
      {
        ...spec,
        values,
        turn: encoderColors[i],
        from: undefined,
        shift: spec.screen === 'Drive' && i > 1 ? false : spec.shift,
      },
      true,
    )
  }
  const isSequence = !!scene.entry || state.page === 'seq'
  const knobs = scene.targets && !spec.recipe
  const type = state.kind
  const guide = spec.recipe ? recipes[spec.recipe as RecipeId] : undefined
  const alt = spec.screen === 'Finger'
  return (
    <div className="display-options">
      {guide && (
        <label>
          Guide step
          <select value={scene.step! + 1} onChange={(e) => choose({ ...spec, step: +e.target.value })}>
            {guide.moves.map((move, i) => (
              <option key={i} value={i + 1}>
                {i + 1}. {move.text.slice(0, 56)}
              </option>
            ))}
          </select>
        </label>
      )}
      {['Finger', 'Pattern', 'Endless'].includes(spec.screen) && !spec.recipe && (
        <div className="row wrap" role="group" aria-label="Sequencer demonstration">
          <button
            className="chip"
            aria-pressed={!spec.enter}
            onClick={() => choose({ ...spec, enter: false })}
          >
            Watch it play
          </button>
          <button
            className="chip"
            disabled={!!scene.entryIssue}
            aria-pressed={!!spec.enter && !scene.entryIssue}
            onClick={() => choose({ ...spec, enter: true })}
          >
            Enter the notes
          </button>
        </div>
      )}
      {screenGroups.Recording.includes(spec.screen) && modes && (
        <label>
          Show on {spec.screen}
          <select
            aria-label="Tape move"
            value={spec.mode ?? modes[0]}
            onChange={(e) => choose({ ...spec, mode: e.target.value })}
          >
            {modes.map((mode) => (
              <option key={mode} value={mode}>
                {mode[0].toUpperCase() + mode.slice(1)}
              </option>
            ))}
          </select>
        </label>
      )}
      {['MIDI controller', 'MIDI channel'].includes(spec.screen) && (
        <div className="row wrap">
          <label>
            MIDI channel
            <select
              value={spec.channel ?? (spec.screen === 'MIDI controller' && spec.turn !== 'green' ? 1 : 4)}
              onChange={(e) =>
                choose({
                  ...spec,
                  channel: +e.target.value,
                  turn: spec.screen === 'MIDI controller' ? 'green' : 'blue',
                })
              }
            >
              {Array.from({ length: 16 }, (_, i) => (
                <option key={i} value={i + 1}>
                  {i + 1}
                </option>
              ))}
            </select>
          </label>
          {spec.screen === 'MIDI controller' && (
            <>
              <label>
                Knobs
                <select
                  value={(spec.relative ?? true) ? 'rel' : 'abs'}
                  onChange={(e) => choose({ ...spec, relative: e.target.value === 'rel', turn: 'blue' })}
                >
                  <option value="rel">REL</option>
                  <option value="abs">ABS</option>
                </select>
              </label>
              <label>
                Arrows
                <select
                  value={spec.octaveKeys ? 'oct' : 'cc'}
                  onChange={(e) => choose({ ...spec, octaveKeys: e.target.value === 'oct', turn: 'white' })}
                >
                  <option value="cc">CC</option>
                  <option value="oct">Octave</option>
                </select>
              </label>
            </>
          )}
        </div>
      )}
      {spec.screen === 'USB charging' && (
        <label>
          USB charging in example
          <select
            value={spec.charging ? 'on' : 'off'}
            onChange={(e) => choose({ ...spec, charging: e.target.value === 'on' })}
          >
            <option value="on">On</option>
            <option value="off">Off</option>
          </select>
        </label>
      )}
      {spec.screen === 'Tempo' && (
        <label>
          Tempo link
          <select value={spec.clock ?? 1} onChange={(e) => choose({ ...spec, clock: +e.target.value })}>
            {clockLabels.map((id, i) => (
              <option key={id} value={i}>
                {id}
              </option>
            ))}
          </select>
        </label>
      )}
      {spec.screen === 'Envelope' && !spec.recipe && (
        <div className="row wrap" role="group" aria-label="Envelope type">
          {(['synth', 'drum'] as const).map((v) => (
            <button
              key={v}
              className="chip"
              aria-pressed={type === v}
              onClick={() => {
                if (type !== v) choose({ screen: 'Envelope', voice: v, turn: spec.turn })
              }}
            >
              {v === 'drum' ? 'Drum · Dynamics' : 'Synth · ADSR'}
            </button>
          ))}
        </div>
      )}
      {isSequence && !spec.recipe && (
        <div className="row wrap">
          {(['drum', 'synth'] as const).map((voice) => (
            <button
              key={voice}
              className="chip"
              aria-pressed={type === voice}
              onClick={() =>
                choose({
                  ...spec,
                  voice,
                  octave: voice === type ? spec.octave : undefined,
                  hits: voice === type ? spec.hits : undefined,
                  second: voice === type ? spec.second : undefined,
                })
              }
            >
              {voice === 'drum' ? 'Drum' : 'Synth'}
            </button>
          ))}
          {type === 'synth' && spec.screen !== 'Sketch' && (
            <label>
              Octave
              <select
                aria-label="Example octave"
                value={spec.octave ?? 0}
                onChange={(e) => choose(transposeExample(spec, +e.target.value) ?? spec)}
              >
                {Array.from({ length: 9 }, (_, i) => (
                  <option value={i - 4} key={i} disabled={!transposeExample(spec, i - 4)}>
                    {i > 4 ? '+' : ''}
                    {i - 4}
                  </option>
                ))}
              </select>
            </label>
          )}
          {modes && (
            <label>
              Play mode
              <select
                value={spec.mode ?? modes[0]}
                onChange={(e) => choose({ ...spec, mode: e.target.value })}
              >
                {modes.map((mode) => (
                  <option key={mode} value={mode}>
                    {mode[0].toUpperCase() + mode.slice(1)}
                  </option>
                ))}
              </select>
            </label>
          )}
          {['Pattern', 'Finger', 'Endless'].includes(spec.screen) && (
            <label>
              Swing
              <select
                value={spec.swing ?? 50}
                onChange={(e) => choose({ ...spec, swing: +e.target.value })}
              >
                {Array.from({ length: 26 }, (_, j) => (
                  <option key={j} value={j + 50}>
                    {j + 50}%
                  </option>
                ))}
              </select>
            </label>
          )}
        </div>
      )}
      {spec.screen === 'Signal flow' && (
        <label>
          Sound path
          <select
            value={spec.silent ?? ''}
            aria-label="Sound path example"
            onChange={(e) =>
              choose({
                screen: 'Signal flow',
                silent: (e.target.value as ScreenSpec['silent']) || undefined,
                bpm: spec.bpm,
              })
            }
          >
            <option value="">Follow the sound</option>
            {breaks.map((point) => (
              <option key={point} value={point}>
                {stopName[point]} at zero
              </option>
            ))}
          </select>
        </label>
      )}
      {knobs && (
        <div className="encoder-choices">
          {labels.map(
            (name, i) =>
              name && (
                <button
                  key={i}
                  className="chip"
                  aria-pressed={dial === i}
                  data-dial={i}
                  onClick={() =>
                    choose({
                      ...spec,
                      turn: encoderColors[i],
                      from: undefined,
                      shift: spec.screen === 'Drive' && i > 1 ? false : spec.shift,
                    })
                  }
                >
                  {name}
                </button>
              ),
          )}
          {altControls && (
            <button
              className="chip"
              aria-pressed={!!spec.shift}
              onClick={() =>
                choose(
                  (isSampler(spec) || spec.screen === 'D-Box' || spec.screen === 'D-Synth') && scene.targets
                    ? swapLayer(spec, scene.targets)
                    : spec.screen === 'Drive'
                      ? {
                          ...spec,
                          shift: !spec.shift,
                          turn: dial > 1 ? 'blue' : spec.turn,
                          from: undefined,
                        }
                      : { ...spec, shift: !spec.shift, values: undefined, from: undefined },
                )
              }
            >
              Shift
            </button>
          )}
        </div>
      )}
      {alt && (
        <div className="setting-hint">
          Hold Shift and turn orange to change how the second key comes in.
        </div>
      )}
      <SequenceOptions spec={spec} scene={scene} choose={choose} />
      {knobs && (
        <details className="display-sliders">
          <summary>Adjust the example</summary>
          {screenGroups.Modulation.includes(spec.screen) && (
            <ModulationOptions spec={spec} patch={state.patch} dial={dial} slide={slide} choose={choose} />
          )}
          {labels.map(
            (label, i) =>
              label && (
                <label data-dial={i} key={i}>
                  <span>{label}</span>
                  <input
                    type="range"
                    aria-label={encoderColors[i] + ' · ' + label}
                    min={limits(i)[0]}
                    max={limits(i)[1]}
                    step={dialStep(spec, i)}
                    value={scene.targets![i]}
                    onChange={(e) => slide(i, e.currentTarget.valueAsNumber)}
                  />
                  <output>{readings[i]}</output>
                </label>
              ),
          )}
          <div className="setting-hint">
            Drag to hold the setting. Restart the loop to watch the change.
          </div>
        </details>
      )}
    </div>
  )
}

function Inspector({
  initial,
  initialSound = localSound(initial),
  close,
  add,
  browse,
  head,
  walk,
}: {
  walk?: WalkControls
  initial: ScreenSpec
  initialSound?: AudioBuffer
  close: () => void
  add?: (v: ScreenSpec, next?: ScreenSpec[]) => void
  browse?: boolean
  head?: Playhead
}) {
  const [{ spec, goal, initialStep, run, clip }, changeView] = useState({
    spec: initial,
    clip: initialSound,
    goal: false,
    initialStep: initial,
    run: walk?.tick,
  })
  if (initialStep !== initial || run !== walk?.tick)
    changeView({ spec: initial, goal: false, initialStep: initial, run: walk?.tick, clip: initialSound })
  const post = useMemo(() => (clip ? rememberSound({ ...spec }, clip) : spec), [spec, clip])
  const [draft, steps] = useState<ScreenSpec[]>([])
  const saving =
    draft.length > 0 &&
    (JSON.stringify(draft.at(-1)) !== JSON.stringify(spec) || localSound(draft.at(-1)) !== clip)
      ? [...draft, post]
      : draft.length
        ? draft
        : [post]
  const change = (
    next: ScreenSpec,
    goal = false,
    sound = next.screen === spec.screen ? clip : undefined,
  ) => {
    // Editing a knob or its destination makes a new exercise. Do not
    // attach the old trace to a different parameter.
    const editTrace = spec.trace && next.trace === spec.trace && next !== spec
    walk?.stop()
    changeView({
      spec: editTrace ? { ...next, trace: undefined } : next,
      clip: sound,
      goal,
      initialStep: initial,
      run: walk?.tick,
    })
  }
  const [current] = useState(() => (browse ? screenSettings(machine) : undefined))
  const [recent] = useState(() => (browse ? recentTurn.example() : undefined))
  const onRecent = !!recent && !!spec.trace && JSON.stringify(spec) === JSON.stringify(recent.spec)
  const onCurrent = !!current && JSON.stringify(spec) === JSON.stringify(current.spec)
  const [gallery, browsePictures] = useState(false)
  const [linked, showLinked] = useState(false)
  const [showInstrument, toggle] = useState(Boolean(initial.find))
  const [original, emulate] = useState(false)
  const [still, freeze] = useState('')
  const [film, recordFilm] = useState<ScreenFilm | 'source'>()
  const [comparing, compare] = useState(false)
  const [audition, reviewAudio] = useState(false)
  const [editing, edit] = useState(false)
  const [rehearsal, rehearse] = useState(false)
  const movie = useMemo(() => withLocalSound(present(spec), clip), [spec, clip])
  const playhead = useMemo(
    () =>
      goal
        ? { fraction: settingFraction(spec), playing: false, speed: 1 }
        : spec === initial && head
          ? head
          : start(),
    [initial, spec, head, goal],
  )
  const guide = movie.guide
  const launch = () => {
    close()
    if (!guide) return
    showRecipe(guide)
    if (movie.step) ui({ step: movie.step })
  }
  if (gallery)
    return (
      <Sheet wide title="Browse by picture" close={() => browsePictures(false)}>
        <DisplayGallery
          back={() => browsePictures(false)}
          choose={(item) => {
            change(item)
            browsePictures(false)
          }}
        />
      </Sheet>
    )
  if (film) {
    const back = () => recordFilm(undefined)
    return (
      <Sheet title={'Compare motion · ' + spec.screen} wide close={back}>
        {film === 'source' ? (
          <FilmSource back={back} accept={recordFilm} />
        ) : (
          <FilmReview
            initial={makePanelLoop(film, spec)}
            back={back}
            finish={close}
            retry={film.origin === 'guest' ? undefined : () => recordFilm('source')}
          />
        )}
      </Sheet>
    )
  }
  if (original)
    return (
      <Sheet wide title="Original OS lab" close={() => emulate(false)}>
        <OriginalLab
          movie={movie}
          back={() => emulate(false)}
          record={(clip) => {
            emulate(false)
            recordFilm(clip)
          }}
          freeze={(image) => {
            freeze(image)
            emulate(false)
            compare(true)
          }}
        >
          <Player movie={movie} head={playhead} large />
        </OriginalLab>
      </Sheet>
    )
  if (audition && clip)
    return (
      <Sheet title="Review sample for Astra" close={() => reviewAudio(false)}>
        <SoundReview spec={spec} sound={clip} back={() => reviewAudio(false)} finish={close} />
      </Sheet>
    )
  if (comparing)
    return (
      <Sheet wide title={'Compare my screen · ' + movie.title} close={() => compare(false)}>
        <ScreenCompare
          movie={movie}
          spec={spec}
          fraction={playhead.fraction}
          initialCrop={still}
          motion={() => recordFilm('source')}
          back={() => compare(false)}
          finish={close}
        />
      </Sheet>
    )
  if (rehearsal && (movie.path || movie.deck))
    return (
      <Sheet
        wide
        title={movie.deck ? 'Practice ' + movie.title : 'Find it yourself'}
        close={() => rehearse(false)}
      >
        <PathPracticeBoard
          deck={!!movie.deck}
          spec={spec}
          back={() => rehearse(false)}
          result={() => {
            rehearse(false)
            change({ ...spec, find: false })
          }}
        />
      </Sheet>
    )
  if (rehearsal && canRehearseDial(movie))
    return (
      <Sheet wide title={'Practice ' + spec.screen} close={() => rehearse(false)}>
        <DialPracticeBoard
          movie={movie}
          close={() => rehearse(false)}
          use={(next) => {
            change(next)
            rehearse(false)
          }}
        />
      </Sheet>
    )
  if (rehearsal)
    return (
      <Sheet wide title={'Practice ' + spec.screen} close={() => rehearse(false)}>
        <EntryPracticeBoard
          spec={spec}
          close={() => rehearse(false)}
          edit={() => {
            rehearse(false)
            edit(true)
          }}
          player={(movie, head) => <Player movie={movie} head={head} large details={false} />}
        />
      </Sheet>
    )
  if (editing)
    return (
      <Sheet wide title={'Edit ' + spec.screen + ' steps'} close={() => edit(false)}>
        <StepEditor
          spec={spec}
          cancel={() => edit(false)}
          apply={(value) => {
            change(value)
            edit(false)
          }}
          player={(movie, head) => <Player movie={movie} head={head} large details={false} />}
        />
      </Sheet>
    )
  return (
    <Sheet wide={showInstrument} title={browse ? 'OP-1 screens' : 'Inspect screen'} close={close}>
      {browse && (
        <div className="screen-select">
          <select
            aria-label="Choose an OP-1 screen"
            value={spec.recipe ? 'guide-' + spec.recipe : spec.screen}
            onChange={(e) => {
              const value = e.target.value
              change(
                value.startsWith('guide-')
                  ? { screen: 'Guide', recipe: value.slice(6), step: 1 }
                  : { screen: value },
              )
            }}
          >
            {Object.entries(screenGroups).map(([name, screens]) => (
              <optgroup key={name} label={name}>
                {screens.map((id) => (
                  <option key={id} value={id}>
                    {id}
                  </option>
                ))}
              </optgroup>
            ))}
            <optgroup label="Hardware walkthroughs">
              {Object.entries(recipes).map(([id, recipe]) => (
                <option key={id} value={'guide-' + id}>
                  {recipe.title}
                </option>
              ))}
            </optgroup>
          </select>
          <button
            className="chip"
            title="Find an OP-1 screen by its drawing"
            onClick={() => browsePictures(true)}
          >
            <LayoutGrid />
            Browse by picture
          </button>
          {current && (
            <button
              className="chip"
              title={'Preview ' + current.spec.screen + ' with your virtual settings'}
              onClick={() =>
                change(current.spec, false, isSampler(current.spec) ? engine.sample : undefined)
              }
              aria-pressed={onCurrent}
            >
              Use virtual settings
            </button>
          )}
          {document.querySelector('.instrument [data-move-button]') && (
            <button
              type="button"
              className="chip"
              onClick={() => {
                close()
                recordMoves()
              }}
              title="Capture the simulator for eight seconds, without audio"
            >
              <MonitorDot />
              Record my moves
            </button>
          )}
          {recent && (
            <button className="chip" aria-pressed={onRecent} onClick={() => change(recent.spec)}>
              Replay last turn
            </button>
          )}
          {!clip && onCurrent && current && <div className="setting-hint">{current.detail}</div>}
          {!clip && onRecent && recent && <div className="setting-hint">{recent.detail}</div>}
        </div>
      )}
      {walk && <WalkNav walk={walk} />}
      <div className="screen-inspection">
        {showInstrument && <ScreenInstrument movie={movie} head={playhead} />}
        <div>
          <Player
            key={JSON.stringify(spec) + '-' + walk?.tick}
            walk={walk}
            movie={movie}
            head={playhead}
            large
            locate={
              !spec.recipe
                ? () => {
                    if (!movie.path) toggle(true)
                    change({ ...spec, find: !spec.find })
                  }
                : undefined
            }
            paired={linked}
            pair={showLinked}
          />
          {movie.path ? (
            <p className="setting-hint">
              Tap a move to hold it. Your list may start in a different place. Use the highlighted name.
              This copy leaves your sounds and recordings untouched.
            </p>
          ) : (
            <>
              <Choices spec={spec} choose={change} />
              {isSampler(spec) && (
                <ScreenSound
                  key={spec.screen}
                  spec={spec}
                  audition={(v) => change(v)}
                  sound={clip}
                  review={() => {
                    walk?.stop()
                    playhead.playing = false
                    reviewAudio(true)
                  }}
                  pause={() => window.dispatchEvent(new Event('quiet-screen-loops'))}
                  select={(sound) => {
                    walk?.stop()
                    changeView({
                      spec: { ...spec },
                      initialStep: initial,
                      goal: false,
                      run: walk?.tick,
                      clip: sound,
                    })
                  }}
                />
              )}
            </>
          )}
        </div>
      </div>
      <footer className="between wrap">
        <button className="chip" aria-pressed={showInstrument} onClick={() => toggle(!showInstrument)}>
          {showInstrument ? 'Screen only' : 'Show on instrument'}
        </button>
        <button
          className="chip"
          onClick={() => {
            walk?.stop()
            playhead.playing = false
            freeze('')
            compare(true)
          }}
        >
          <Camera />
          Compare my screen
        </button>
        {(movie.path ||
          movie.deck ||
          (canEditSteps(spec.screen) && !movie.entryIssue) ||
          canRehearseDial(movie)) && (
          <button
            className="chip"
            onClick={() => {
              if (capture.busy) {
                notify('Finish the take before practicing on this copy.')
                return
              }
              walk?.stop()
              rehearse(true)
            }}
          >
            {movie.path ? 'Find it yourself' : 'Try these moves'}
          </button>
        )}
        {!movie.path && canEditSteps(spec.screen) && (
          <button className="chip" onClick={() => edit(true)}>
            Edit steps
          </button>
        )}
        {guide && (
          <button className="chip" onClick={launch}>
            Related guide
          </button>
        )}
        {add && (browse || spec !== initial) && (
          <button
            className="btn small primary"
            onClick={() => {
              add(saving[0], saving.slice(1))
              close()
            }}
          >
            Add to chat
          </button>
        )}
      </footer>
      {add && browse && <WalkDraft draft={draft} set={steps} spec={post} />}
      <div className="setting-hint">
        Local preview · only the settings and notes go into your next question.
      </div>
      <button
        className="guest-link"
        onClick={() => {
          if (capture.busy) {
            notify('Finish recording before opening the emulator.')
            return
          }
          playhead.playing = false
          emulate(true)
        }}
      >
        <Cpu />
        Original OS lab
      </button>
    </Sheet>
  )
}

export function ScreenLoop({
  spec,
  add,
  guide = false,
  owner,
}: {
  owner?: Walkthrough
  spec: ScreenSpec
  add?: (v: ScreenSpec, next?: ScreenSpec[]) => void
  guide?: boolean
}) {
  const [expanded, expand] = useState(false)
  const { current: source, controls: walk } = useWalk(spec, owner)
  const [flip, togglePath] = useState<ScreenSpec>()
  const current = useMemo(
    () => (flip === source ? { ...source, find: !source.find } : source),
    [source, flip],
  )
  const bound = localSound(walk?.at ? owner?.nextScreens?.[walk.at - 1] : spec)
  const scene = useMemo(
    () => (current ? withLocalSound(present(current), bound) : undefined),
    [current, bound],
  )
  const head = useMemo(
    () =>
      walk
        ? { ...start(), ...(walk.through ? { playing: true, fraction: 0 } : {}), speed: walk.speed.current }
        : start(),
    [scene, walk?.tick],
  )
  const key = JSON.stringify(current) + '-' + walk?.tick
  if (!scene) return null
  return (
    <div className="inline-screen" role="group" aria-label={scene.title + ' animation'}>
      {expanded ? (
        <>
          <div className="display-in-use">Screen enlarged</div>
          <Inspector
            initial={current}
            initialSound={bound}
            close={() => expand(false)}
            add={add}
            head={head}
            walk={walk}
          />
        </>
      ) : (
        <>
          {walk && <WalkNav walk={walk} />}
          <Player
            key={key}
            movie={scene}
            head={head}
            walk={walk}
            details={!guide}
            locate={
              !current.recipe
                ? () => {
                    walk?.stop()
                    togglePath(flip === source ? undefined : source)
                  }
                : undefined
            }
            expand={() => expand(true)}
          />
          {isSampler(current) && (
            <div className="sample-warning">{bound ? 'My sample · this tab only' : 'Practice sound'}</div>
          )}
        </>
      )}
    </div>
  )
}

export function ChatFilm({ loop }: { loop: PanelLoop }) {
  const [open, show] = useState(false)
  const close = () => show(false)
  if (open && loop.film.origin === 'virtual') return <MovePopup loop={loop} close={close} posted />
  return open ? (
    <Sheet title={'Compare motion · ' + loop.spec.screen} wide close={close}>
      <FilmReview initial={loop} back={close} finish={close} posted />
    </Sheet>
  ) : (
    <InlineFilm loop={loop} inspect={() => show(true)} />
  )
}

export function DisplayActions({ sampler = false }: { sampler?: boolean } = {}) {
  const busy = useTutor((s) => s.busy)
  const [shown, open] = useState<ScreenSpec>()
  const [gallery, browsePictures] = useState(false)
  const last = recentTurn.example()
  const current = screenSettings(
    sampler
      ? Object.create(machine, {
          page: { value: machine.kind },
          tab: { value: 0 },
          browser: { value: undefined },
        })
      : machine,
  )
  if (gallery)
    return (
      <Sheet wide title="Browse by picture" close={() => browsePictures(false)}>
        <DisplayGallery
          back={() => browsePictures(false)}
          choose={(item) => {
            open(item)
            browsePictures(false)
          }}
        />
      </Sheet>
    )
  return (
    <>
      <div className="between wrap display-actions">
        <div className="row wrap">
          {!sampler && (
            <button
              className="chip"
              title="Find an OP-1 screen by its drawing"
              onClick={() => browsePictures(true)}
            >
              <LayoutGrid />
              Browse by picture
            </button>
          )}{' '}
          {current && (
            <button className="chip" onClick={() => open(current.spec)}>
              <MonitorPlay />
              {sampler ? 'Animate this sample' : 'Animate this screen'}
            </button>
          )}
          {!sampler && (
            <button
              className="chip"
              onClick={recordMoves}
              title="8 seconds of virtual display and controls · no camera or audio"
            >
              Record my moves
            </button>
          )}
          {last && !sampler && (
            <button className="chip" onClick={() => open(last.spec)}>
              <RotateCcw />
              Replay last turn
            </button>
          )}
        </div>
        {!sampler && <small>Preview before adding to chat</small>}
      </div>
      {shown && (
        <Inspector
          initial={shown}
          initialSound={
            isSampler(shown) && !!shown.otherPair && !shown.trace && machine.patch.engine === shown.screen
              ? engine.sample
              : undefined
          }
          browse
          close={() => open(undefined)}
          add={
            busy
              ? undefined
              : (spec, next) => {
                  postScreen(spec, next)
                  panel()
                  ui({ showTeacher: true })
                  notify('Added to chat locally. Ask Astra when you’re ready.')
                  requestAnimationFrame(() => {
                    const chat = document.getElementById('astra-coach')
                    chat?.scrollIntoView({ block: 'nearest' })
                    if (matchMedia('(min-width: 981px)').matches)
                      chat?.querySelector('textarea')?.focus({ preventScroll: true })
                  })
                }
          }
        />
      )}
    </>
  )
}

export function ScreenPicker({
  add,
  disabled,
}: {
  add: (v: ScreenSpec, next?: ScreenSpec[]) => void
  disabled: boolean
}) {
  const [open, set] = useState(false)
  const [first] = useState<ScreenSpec>({ screen: 'Finger' })
  return (
    <>
      <button
        type="button"
        className="icon"
        aria-label="Show an OP-1 screen in chat"
        title="OP-1 screen animations"
        disabled={disabled}
        onClick={() => set(true)}
      >
        <MonitorPlay />
      </button>
      {open && (
        <Inspector initial={first} close={() => set(false)} browse add={disabled ? undefined : add} />
      )}
    </>
  )
}
