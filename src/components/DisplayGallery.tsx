import { useState, useEffect, useRef } from 'react'
import { ArrowLeft, Search, X } from 'lucide-react'
import { screenGroups } from '../instrument/displayProtocol.mjs'
import { searchDisplays, type DisplayCard } from '../instrument/displayIndex'
import { screenMovie, type ScreenSpec } from '../instrument/movie'
import { drawDisplay } from '../instrument/display'
import './display-gallery.css'

function Preview({ card }: { card: DisplayCard }) {
  const ref = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    const el = ref.current!,
      button = el.closest('button')!
    const ctx = el.getContext('2d', { alpha: false })
    if (!ctx) return
    // Draw only visible cards. No video files, audio contexts, MIDI or
    // background animation loops when the student is scanning the list.
    let film: ReturnType<typeof screenMovie> | undefined
    let raf = 0,
      start = 0,
      last = 0,
      visible = false,
      pointer = false,
      focus = false
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)')
    const paint = (now = 0) => {
      if (!visible || document.hidden) return
      film ??= screenMovie(card.spec)
      if (!start) start = now
      const playing = (focus || pointer) && !reduced.matches
      if (playing) raf = requestAnimationFrame(paint)
      if (playing && now && now - last < 45) return
      last = now
      const t = playing
        ? ((now - start) * 0.001) % film.duration
        : film.duration *
          (card.spec.screen === 'Spring' ? 0.72 : card.spec.screen.endsWith(' off') ? 0.48 : 0.46)
      drawDisplay(ctx, t * 1000, film.sample(t).state)
    }
    const sync = () => {
      cancelAnimationFrame(raf)
      start = last = 0
      paint()
    }
    const on = () => {
        pointer = true
        sync()
      },
      off = () => {
        pointer = false
        sync()
      }
    const active = () => {
        focus = true
        sync()
      },
      inactive = () => {
        focus = false
        sync()
      }
    const observer = new IntersectionObserver((entries) => {
      visible = !!entries.at(-1)?.isIntersecting
      sync()
    })
    observer.observe(el)
    button.addEventListener('pointerenter', on)
    button.addEventListener('pointerleave', off)
    button.addEventListener('focus', active)
    button.addEventListener('blur', inactive)
    document.addEventListener('visibilitychange', sync)
    reduced.addEventListener('change', sync)
    return () => {
      cancelAnimationFrame(raf)
      observer.disconnect()
      button.removeEventListener('pointerenter', on)
      button.removeEventListener('pointerleave', off)
      button.removeEventListener('focus', active)
      button.removeEventListener('blur', inactive)
      document.removeEventListener('visibilitychange', sync)
      reduced.removeEventListener('change', sync)
    }
  }, [card])
  return <canvas ref={ref} width={480} height={240} aria-hidden />
}

export function DisplayGallery({ choose, back }: { choose: (s: ScreenSpec) => void; back: () => void }) {
  const [term, search] = useState('')
  const [group, filter] = useState('')
  const scroll = useRef<HTMLDivElement>(null)
  const cards = searchDisplays(term, group)
  const categories = Object.keys(screenGroups)
  useEffect(() => {
    if (scroll.current) scroll.current.scrollTop = 0
  }, [term, group])
  const clear = () => {
    search('')
    filter('')
  }
  return (
    <div className="display-gallery">
      <div className="gallery-tools">
        <button className="chip" onClick={back}>
          <ArrowLeft />
          Back
        </button>
        <label>
          <Search />
          <input
            autoFocus
            type="search"
            value={term}
            aria-label="Search OP-1 screens"
            placeholder="Try monkeys or cow…"
            onChange={(e) => search(e.target.value)}
          />
        </label>
      </div>
      <div className="row wrap gallery-tags">
        {['', ...categories].map((name) => (
          <button key={name} className="chip" aria-pressed={group === name} onClick={() => filter(name)}>
            {name || 'All'}
          </button>
        ))}
      </div>
      <div className="gallery-list" ref={scroll}>
        {!cards.length && (
          <div className="gallery-empty">
            <p>
              {group ? 'No match in ' + group + '.' : 'No matching screen.'} Try one word, like “drum” or
              “spring”.
            </p>
            <button className="chip" onClick={clear}>
              <X />
              Clear filters
            </button>
          </div>
        )}
        {categories.map((name) => {
          const selection = cards.filter((c) => c.category === name)
          return (
            selection.length > 0 && (
              <section key={name}>
                <h4>{name}</h4>
                <div className="gallery-grid">
                  {selection.map((card) => (
                    <button
                      key={card.label}
                      type="button"
                      aria-label={'Open ' + card.label}
                      title={card.tip}
                      onClick={() => choose({ ...card.spec })}
                    >
                      <Preview card={card} />
                      <strong>{card.label}</strong>
                      <small>{card.tip}</small>
                    </button>
                  ))}
                </div>
              </section>
            )
          )
        })}
      </div>
    </div>
  )
}
