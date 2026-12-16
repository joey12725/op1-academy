import { useEffect, useState, type ReactNode } from 'react'
import { ChevronDown, Headphones, Minus, Plus, X, Pause, Clock3, TimerReset } from 'lucide-react'
import { machine, useMachine } from '../instrument/machine'
import { useTransport, type Backing } from '../lib/transport'
import { timeText } from '../lib/music'
import { setBook, useBook } from '../lib/progress'
import { panel, ui, useUI } from '../lib/ui'

export function Tempo({ onChange }: { onChange?: (n: number) => void }) {
  const m = useMachine(),
    t = useTransport()
  const [draft, setDraft] = useState<string>()
  const update = (n: number) => {
    if (t.live) return
    machine.setBpm(n)
    onChange?.(n)
  }
  return (
    <div className="tempo">
      <button type="button" aria-label="Slower" disabled={t.live} onClick={() => update(m.tempo - 4)}>
        <Minus />
      </button>
      <label>
        <input
          aria-label="Tempo in BPM"
          value={draft ?? m.tempo}
          disabled={t.live}
          style={{ width: Math.max(2.5, String(draft ?? m.tempo).length + 0.3) + 'ch' }}
          type="number"
          min={35}
          max={260}
          step="any"
          onFocus={(e) => e.target.select()}
          onChange={(e) => setDraft(e.target.value)}
          onBlur={() => {
            if (draft && Number.isFinite(+draft)) update(+draft)
            setDraft(undefined)
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter') e.currentTarget.blur()
          }}
        />
        <span>BPM</span>
      </label>
      <button type="button" aria-label="Faster" disabled={t.live} onClick={() => update(m.tempo + 4)}>
        <Plus />
      </button>
    </div>
  )
}
export function BackingPicker({ value, set }: { value: Backing; set: (v: Backing) => void }) {
  return (
    <label className="select-mini">
      <Headphones />
      <select aria-label="Backing part" value={value} onChange={(e) => set(e.target.value as Backing)}>
        <option value="off">No backing</option>
        <option value="bass">Bass</option>
        <option value="drums">Drums</option>
        <option value="both">Full groove</option>
        <option value="chords">Chords · C Am F G</option>
      </select>
      <ChevronDown />
    </label>
  )
}
export function Timer({ id }: { id: string }) {
  const running = useUI((s) => s.timer)
  const elapsed = useBook((s) => s.workTime[id] ?? 0)
  useEffect(() => {
    if (!running) return
    let start = Date.now()
    const timer = setInterval(() => {
      const now = Date.now()
      const secs = Math.min(5, Math.floor((now - start) / 1000))
      if (secs > 0) {
        start = now - start > 5000 ? now : start + secs * 1000
        if (document.visibilityState === 'visible')
          setBook((s) => ({
            activity: s.activity + secs,
            workTime: { ...s.workTime, [id]: (s.workTime[id] ?? 0) + secs },
            lastVisit: now,
          }))
      }
    }, 500)
    return () => clearInterval(timer)
  }, [running, id])
  const displayTime = elapsed >= 1200 ? '+' + timeText(elapsed - 1200) : timeText(1200 - elapsed)
  return (
    <div className="session-time">
      <button
        aria-label={displayTime + ' · ' + (running ? 'Pause session timer' : 'Start session timer')}
        onClick={() => ui({ timer: !running })}
        title="Optional session timer"
      >
        {running ? <Pause /> : <Clock3 />}
        {displayTime}
      </button>
      {elapsed > 0 && !running && (
        <button
          aria-label="Reset session timer"
          onClick={() => setBook((s) => ({ workTime: { ...s.workTime, [id]: 0 } }))}
        >
          <TimerReset />
        </button>
      )}
    </div>
  )
}
export function Toggle({
  title,
  active,
  change,
  description,
}: {
  title: string
  active: boolean
  change: (next: boolean) => void
  description?: string
}) {
  return (
    <button
      className="toggle"
      type="button"
      role="switch"
      aria-checked={active}
      onClick={() => change(!active)}
    >
      <span>
        {title}
        {description && <small>{description}</small>}
      </span>
      <i className={active ? 'checked' : ''} />
    </button>
  )
}
export function DialogBox({
  title,
  sub,
  children,
  large = false,
  onClose,
}: {
  title: string
  sub?: string
  children: ReactNode
  large?: boolean
  onClose?: () => void
}) {
  const close = () => panel()
  useEffect(() => {
    const active = document.activeElement as HTMLElement
    const dialog = document.getElementById('app-dialog') as HTMLDialogElement
    if (!dialog.open) dialog.showModal()
    document.body.classList.add('has-modal')
    return () => {
      dialog.close()
      document.body.classList.remove('has-modal')
      active?.focus?.({ preventScroll: true })
      onClose?.()
    }
  }, [])
  return (
    <dialog
      id="app-dialog"
      aria-label={title}
      className={large ? 'wide' : ''}
      onClick={(e) => {
        if (e.target === e.currentTarget) close()
      }}
      onCancel={(e) => {
        e.preventDefault()
        close()
      }}
    >
      <div className="dialog-surface">
        <header className="between">
          <div>
            {sub && <div className="eyebrow">{sub}</div>}
            <h2>{title}</h2>
          </div>
          <button aria-label="Close" onClick={close} className="icon subtle">
            <X />
          </button>
        </header>
        <div className="modal-inside">{children}</div>
      </div>
    </dialog>
  )
}
