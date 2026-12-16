import { useRef, useEffect, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { X, MonitorPlay } from 'lucide-react'
import './screen-loop.css'

export function Sheet({
  title,
  children,
  close,
  wide,
}: {
  title: string
  children: ReactNode
  close: () => void
  wide?: boolean
}) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    if (ref.current) ref.current.scrollTop = 0
  }, [title])
  useEffect(() => {
    const el = ref.current!
    el.showModal()
    return () => el.close()
  }, [])
  return createPortal(
    <dialog
      ref={ref}
      className={'display-sheet' + (wide ? ' with-instrument' : '')}
      aria-label={title}
      onCancel={(e) => {
        e.preventDefault()
        close()
      }}
      onKeyDown={(e) => e.stopPropagation()}
      onClick={(e) => {
        if (e.target === e.currentTarget) close()
      }}
    >
      <div>
        <header className="between">
          <h3>
            <MonitorPlay />
            {title}
          </h3>
          <button className="icon" aria-label="Close screen viewer" onClick={close}>
            <X />
          </button>
        </header>
        {children}
      </div>
    </dialog>,
    document.body,
  )
}
