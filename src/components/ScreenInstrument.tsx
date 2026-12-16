import { PlaceControl } from '../instrument/PlaceControl'
import { backdrop } from '../instrument/places'
import { useEffect, useRef, useState } from 'react'
import { HandMenu } from '../instrument/HandMenu'
import { Hand, Music2, RotateCcw, SlidersHorizontal } from 'lucide-react'
import { movieActor } from '../instrument/movieActor'
import type { Movie } from '../instrument/movie'
import { flatModel } from '../instrument/flat'
import type { Model, SceneState } from '../instrument/model'
import { clamp } from '../lib/music'
import { useVisual } from '../instrument/preferences'

export type PanelInteraction = {
  showHands?: boolean
  live?: boolean
  hold?: (id: string, down: boolean, source: string) => void
  volume?: boolean
  pose: (hands: boolean, notes: boolean) => SceneState
  tap: (id: string) => void
  turn: (index: number, delta: number) => void
}
export function ScreenInstrument({
  movie,
  head,
  interaction,
  replay,
}: {
  movie: Movie
  head: { fraction: number; playing: boolean; audioRate?: number }
  interaction?: PanelInteraction
  replay?: PanelInteraction['pose']
}) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const [hands, show] = useState(true),
    [notes, label] = useState(useVisual.getState().notes)
  const [flat, top] = useState(false)
  const [appearance, configure] = useState(false)
  const orbit = useRef<{ pitch: number; yaw: number } | undefined>(undefined)
  const [turned, setTurned] = useState(false)
  // Rerender even when a paused example is being inspected.
  const { place } = useVisual()
  const settings = useRef({ movie, head, hands, notes, interaction, replay })
  settings.current = { movie, head, hands, notes, interaction, replay }
  useEffect(() => {
    const surface = canvas.current!
    let fresh = true,
      spatial = false
    let turn: { pointer: number; x: number; y: number } | undefined
    let original = { pitch: 0.25, yaw: 0 }
    let stopped = false,
      model: Model | undefined,
      raf = 0,
      last = 0
    const resize = () => {
      const { width, height } = surface.getBoundingClientRect()
      if (width && height) {
        model?.resize(width, height)
        fresh = true
      }
    }
    const observer = new ResizeObserver(resize)
    observer.observe(surface)
    let visible = true
    const visibility = new IntersectionObserver((entries) => {
      visible = !!entries.at(-1)?.isIntersecting
      if (visible) fresh = true
    })
    visibility.observe(surface)
    let previous: typeof settings.current | undefined,
      lastFraction = -1,
      settleUntil = 0
    const render = (t: number) => {
      if (stopped || !model) return
      raf = requestAnimationFrame(render)
      if (!visible || document.hidden || t - last < (settings.current.head.playing ? 8 : 24)) return
      const { movie, head, hands, notes, interaction, replay } = settings.current
      if (fresh || previous !== settings.current || lastFraction !== head.fraction) {
        fresh = false
        settleUntil = t + 770
        lastFraction = head.fraction
        previous = settings.current
      }
      if (!interaction?.live && t > settleUntil) return
      const pose = replay
        ? replay(hands, notes)
        : interaction
          ? interaction.pose(hands, notes)
          : movieActor(movie, head.fraction * movie.duration, hands, notes, head.audioRate)
      original = { pitch: pose.pitch, yaw: pose.yaw }
      model.update(
        orbit.current ? { ...pose, ...orbit.current } : pose,
        t,
        clamp((t - last) / 1000, 0.001, 0.1),
        head.playing,
      )
      last = t
    }
    const pick = (x: number, y: number) => {
      const rect = surface.getBoundingClientRect()
      return model?.pick((x - rect.left) / rect.width, (y - rect.top) / rect.height)
    }
    const drags = new Map<number, { at: number; index: number; moved: boolean }>()
    const held = new Map<number, { key: string; release: NonNullable<PanelInteraction['hold']> }>()
    const release = (id: number) => {
      const active = held.get(id)
      if (active) active.release(active.key, false, 'touch:' + id)
      held.delete(id)
    }
    const releaseAll = () => {
      drags.clear()
      turn = undefined
      for (const id of held.keys()) release(id)
    }
    const down = (event: PointerEvent) => {
      const board = settings.current.interaction
      if (event.button !== 0) return
      const key = board && pick(event.clientX, event.clientY)
      if (!board || !key) {
        if (spatial && !turn && !drags.size && !held.size) {
          event.preventDefault()
          surface.setPointerCapture(event.pointerId)
          turn = { pointer: event.pointerId, x: event.clientX, y: event.clientY }
          surface.style.cursor = 'grabbing'
        }
        return
      }
      event.preventDefault()
      if (/^k[0-3]$/.test(key) || (board.volume && key === 'volume')) {
        surface.setPointerCapture(event.pointerId)
        drags.set(event.pointerId, {
          at: event.clientX - event.clientY,
          index: key === 'volume' ? 4 : Number(key[1]),
          moved: false,
        })
      } else if (board.hold) {
        surface.setPointerCapture(event.pointerId)
        held.set(event.pointerId, { key, release: board.hold })
        board.hold(key, true, 'touch:' + event.pointerId)
      } else board.tap(key)
    }
    const move = (event: PointerEvent) => {
      if (turn?.pointer === event.pointerId) {
        const camera = orbit.current ?? original
        orbit.current = {
          yaw: clamp(camera.yaw + (event.clientX - turn.x) * 0.005, -0.84, 0.84),
          pitch: clamp(camera.pitch + (event.clientY - turn.y) * 0.009, 0, 1.18),
        }
        turn.x = event.clientX
        turn.y = event.clientY
        fresh = true
        setTurned(true)
        return
      }
      const board = settings.current.interaction
      if (!board) return
      const grip = drags.get(event.pointerId)
      if (!grip) {
        const id = pick(event.clientX, event.clientY)
        surface.style.cursor = id ? (id.startsWith('k') ? 'ns-resize' : 'pointer') : spatial ? 'grab' : ''
        return
      }
      const steps = Math.trunc((event.clientX - event.clientY - grip.at) / 10)
      if (steps) {
        grip.moved = true
        board.turn(grip.index, steps)
        grip.at += steps * 10
      }
    }
    const up = (event: PointerEvent) => {
      if (turn?.pointer === event.pointerId) {
        turn = undefined
        surface.style.cursor = 'grab'
      }
      release(event.pointerId)
      const grip = drags.get(event.pointerId)
      if (grip && !grip.moved && grip.index < 4 && event.type === 'pointerup')
        settings.current.interaction?.tap('k' + grip.index)
      drags.delete(event.pointerId)
    }
    const wheel = (event: WheelEvent) => {
      const board = settings.current.interaction
      if (!board || !event.deltaY) return
      const key = pick(event.clientX, event.clientY)
      if (!key || (!/^k[0-3]$/.test(key) && !(key === 'volume' && board.volume))) return
      event.preventDefault()
      board.turn(key === 'volume' ? 4 : Number(key[1]), -Math.sign(event.deltaY))
    }
    surface.addEventListener('pointerdown', down)
    surface.addEventListener('pointermove', move)
    surface.addEventListener('pointerup', up)
    surface.addEventListener('pointercancel', up)
    window.addEventListener('blur', releaseAll)
    surface.addEventListener('lostpointercapture', up)
    surface.addEventListener('wheel', wheel, { passive: false })
    const setup = async () => {
      const gl = surface.getContext('webgl2', {
        alpha: true,
        antialias: true,
        powerPreference: 'low-power',
      })
      if (gl) {
        spatial = true
        surface.style.cursor = 'grab'
        const { createModel } = await import('../instrument/model')
        if (stopped) return
        model = createModel(surface, gl, () => {
          fresh = true
        })
      } else {
        top(true)
        model = flatModel(surface)
      }
      resize()
      raf = requestAnimationFrame(render)
    }
    void setup()
    return () => {
      stopped = true
      surface.removeEventListener('pointerdown', down)
      surface.removeEventListener('pointermove', move)
      surface.removeEventListener('pointerup', up)
      surface.removeEventListener('pointercancel', up)
      window.removeEventListener('blur', releaseAll)
      releaseAll()
      surface.removeEventListener('lostpointercapture', up)
      surface.removeEventListener('wheel', wheel)
      observer.disconnect()
      visibility.disconnect()
      cancelAnimationFrame(raf)
      model?.destroy()
    }
  }, [])
  return (
    <section
      className="screen-instrument"
      data-place={place}
      style={backdrop(place)}
      aria-label="Instrument demonstration"
    >
      <div className="row">
        {turned && (
          <button
            type="button"
            className="chip"
            aria-label="Reset demonstration angle"
            title="Reset demonstration angle"
            onClick={() => {
              orbit.current = undefined
              setTurned(false)
            }}
          >
            <RotateCcw />
          </button>
        )}
        <PlaceControl demo />
        {!flat && (
          <button
            className="chip"
            disabled={interaction?.showHands === false}
            onClick={() => show(!hands)}
            aria-pressed={hands && interaction?.showHands !== false}
          >
            <Hand />
            Hands
          </button>
        )}
        {!flat && interaction?.showHands !== false && (
          <button
            type="button"
            className="chip hand-control"
            aria-label="Hand appearance"
            title="Hand appearance"
            aria-expanded={appearance}
            onClick={() => {
              show(true)
              configure((v) => !v)
            }}
          >
            <SlidersHorizontal />
          </button>
        )}
        <button className="chip" onClick={() => label(!notes)} aria-pressed={notes}>
          <Music2 />
          Notes
        </button>
      </div>
      {appearance && <HandMenu close={() => configure(false)} />}
      <canvas
        ref={canvas}
        role="img"
        style={{ touchAction: interaction ? 'none' : 'pan-y' }}
        title={
          flat ? undefined : interaction ? 'Drag the background to rotate' : 'Drag to rotate the instrument'
        }
        aria-label={
          movie.title + (interaction ? ' · practice on a separate OP-1' : ' controls on a virtual OP-1')
        }
      />
    </section>
  )
}
