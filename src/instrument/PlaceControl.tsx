import { Check, Image as Picture } from 'lucide-react'
import { useId, useRef } from 'react'
import { backdrop, places, type Place } from './places'
import { useVisual, visual } from './preferences'
import './places.css'

export function PlaceChoices({ close }: { close?: () => void }) {
  const chosen = useVisual((v) => v.place)
  return (
    <div className="place-choices" role="group" aria-label="Environment">
      {(Object.keys(places) as Place[]).map((id) => (
        <button
          type="button"
          key={id}
          aria-pressed={chosen === id}
          onClick={() => {
            visual({ place: id })
            close?.()
          }}
        >
          <span className="place-view" style={backdrop(id, true)}>
            {chosen === id && <Check aria-hidden />}
          </span>
          {places[id].label}
        </button>
      ))}
    </div>
  )
}

export function PlaceControl({ demo = false }: { demo?: boolean }) {
  const id = useId(),
    menu = useRef<HTMLDivElement>(null),
    button = useRef<HTMLButtonElement>(null)
  const chosen = useVisual((v) => v.place)
  return (
    <>
      <button
        ref={button}
        type="button"
        className={demo ? 'chip place-trigger' : 'frost icon place-trigger'}
        aria-label="Choose environment"
        title={'Environment · ' + places[chosen].label}
        popoverTarget={id}
        onClick={(e) => {
          const pos = e.currentTarget.getBoundingClientRect(),
            el = menu.current!
          el.style.setProperty('--anchor-x', pos.right + 'px')
          el.style.setProperty('--anchor-y', pos.bottom + 8 + 'px')
        }}
      >
        <Picture />
      </button>
      <div
        id={id}
        ref={menu}
        popover="auto"
        className="place-popover"
        onToggle={(e) => {
          if (e.newState === 'open')
            menu.current?.querySelector<HTMLElement>('[aria-pressed=true]')?.focus({ preventScroll: true })
        }}
      >
        <strong>Environment</strong>
        <PlaceChoices
          close={() => {
            menu.current?.hidePopover()
            button.current?.focus({ preventScroll: true })
          }}
        />
      </div>
    </>
  )
}
