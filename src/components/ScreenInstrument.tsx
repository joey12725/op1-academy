import { useEffect, useRef, useState } from 'react'
import { Hand, Music2 } from 'lucide-react'
import { movieActor } from '../instrument/movieActor'
import type { Movie } from '../instrument/movie'
import { flatModel } from '../instrument/flat'
import type { Model } from '../instrument/model'
import { clamp } from '../lib/music'
import { useVisual } from '../instrument/preferences'

export function ScreenInstrument({
  movie,
  head,
}: {
  movie: Movie
  head: { fraction: number; playing: boolean }
}) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const [hands, show] = useState(true),
    [notes, label] = useState(useVisual.getState().notes)
  const [flat, top] = useState(false)
  const settings = useRef({ movie, head, hands, notes })
  settings.current = { movie, head, hands, notes }
  useEffect(() => {
    const surface = canvas.current!
    let stopped = false,
      model: Model | undefined,
      raf = 0,
      last = 0
    const resize = () => {
      const { width, height } = surface.getBoundingClientRect()
      if (width && height) model?.resize(width, height)
    }
    const observer = new ResizeObserver(resize)
    observer.observe(surface)
    const render = (t: number) => {
      if (stopped || !model) return
      raf = requestAnimationFrame(render)
      if (t - last < 26) return
      const { movie, head, hands, notes } = settings.current
      const pose = movieActor(movie, head.fraction * movie.duration, hands, notes)
      model.update(pose, t, clamp((t - last) / 1000, 0.001, 0.1))
      last = t
    }
    const setup = async () => {
      const gl = surface.getContext('webgl2', {
        alpha: true,
        antialias: true,
        powerPreference: 'low-power',
      })
      if (gl) {
        const { createModel } = await import('../instrument/model')
        if (stopped) return
        model = createModel(surface, gl)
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
      observer.disconnect()
      cancelAnimationFrame(raf)
      model?.destroy()
    }
  }, [])
  return (
    <section className="screen-instrument" aria-label="Instrument demonstration">
      <div className="row">
        {!flat && (
          <button className="chip" onClick={() => show(!hands)} aria-pressed={hands}>
            <Hand />
            Hands
          </button>
        )}
        <button className="chip" onClick={() => label(!notes)} aria-pressed={notes}>
          <Music2 />
          Notes
        </button>
      </div>
      <canvas ref={canvas} role="img" aria-label={movie.title + ' controls on a virtual OP-1'} />
    </section>
  )
}
