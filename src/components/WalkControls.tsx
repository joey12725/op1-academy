import { useMemo, useRef, useState } from 'react'
import { ChevronLeft, ChevronRight, ListPlus, ListVideo, Repeat1, X } from 'lucide-react'
import { localSound } from '../instrument/localSound'
import type { ScreenSpec } from '../instrument/movie'
import { tabLabel, screenLabel, walkFor, viewedStep, type Walkthrough } from '../instrument/walkthrough'
import './walk.css'

export type WalkControls = {
  at: number
  steps: ScreenSpec[]
  move: (i: number, run?: boolean) => void
  through: boolean
  stop: () => void
  tick: number
  speed: { current: number }
}

export function useWalk(first: ScreenSpec, owner?: Walkthrough) {
  const key = JSON.stringify([first, owner?.nextScreens, !!owner])
  const walk = useMemo(() => {
    const [visual, nextScreens, multiple] = JSON.parse(key)
    return walkFor({ visual, nextScreens }, !multiple)
  }, [key])
  const [state, set] = useState({ walk, at: walk.first, tick: 0, through: false })
  const speed = useRef(1)
  if (state.walk !== walk) set({ walk, at: walk.first, tick: state.tick + 1, through: false })
  const at = state.walk === walk ? state.at : walk.first
  const { steps } = walk
  const current = steps[at]
  const controls: WalkControls | undefined =
    steps.length > 1
      ? {
          at,
          steps,
          speed,
          through: state.through,
          tick: state.tick,
          move(i, run = false) {
            if (i < 0 || i >= steps.length) return
            if (owner) viewedStep(owner, i)
            set((old) => ({ walk, at: i, through: run, tick: old.tick + 1 }))
          },
          stop() {
            set((old) => (old.through ? { ...old, through: false } : old))
          },
        }
      : undefined
  return { current, controls }
}

export function WalkNav({ walk }: { walk: WalkControls }) {
  const { steps, at, through, move, stop } = walk
  return (
    <div className="walk-nav" role="group" aria-label="Animated steps">
      <div>
        <button disabled={at === 0} aria-label="Previous screen" onClick={() => move(at - 1)}>
          <ChevronLeft />
        </button>
        <div className="walk-count">
          <span aria-live="polite">
            Step {at + 1} of {steps.length}
          </span>
          <button
            className="walk-run"
            aria-pressed={through}
            onClick={() => (through ? stop() : move(0, true))}
            title={through ? 'Keep looping this step' : 'Start at step 1 and advance after each loop'}
          >
            {through ? (
              <>
                <Repeat1 />
                Stay here
              </>
            ) : (
              <>
                <ListVideo />
                Play steps
              </>
            )}
          </button>
        </div>
        <button disabled={at === steps.length - 1} aria-label="Next screen" onClick={() => move(at + 1)}>
          <ChevronRight />
        </button>
      </div>
      <div className="walk-buttons">
        {steps.map((step, i) => {
          const label = 'Step ' + (i + 1) + ' · ' + screenLabel(step)
          const short = tabLabel(steps, step)
          return (
            <button
              type="button"
              aria-current={at === i ? 'step' : undefined}
              aria-label={label}
              key={i}
              title={label}
              onClick={() => move(i)}
            >
              <b>{i + 1}</b>
              {short && <span>{short}</span>}
            </button>
          )
        })}
      </div>
    </div>
  )
}

export function WalkDraft({
  draft,
  set,
  spec,
}: {
  draft: ScreenSpec[]
  set: (steps: ScreenSpec[]) => void
  spec: ScreenSpec
}) {
  const same =
    draft.length > 0 &&
    JSON.stringify(draft.at(-1)) === JSON.stringify(spec) &&
    localSound(draft.at(-1)) === localSound(spec)
  return (
    <div className="walk-draft">
      {draft.length > 0 && (
        <div>
          {draft.map((item, i) => (
            <button
              key={i}
              className="chip"
              title="Remove step"
              aria-label={'Remove step ' + (i + 1)}
              onClick={() => set(draft.filter((_, k) => k !== i))}
            >
              <b>{i + 1}</b>
              {screenLabel(item)}
              <X />
            </button>
          ))}
        </div>
      )}
      {draft.length < 4 && (
        <button className="chip" onClick={() => set([...draft, spec])} disabled={same}>
          <ListPlus />
          Save step {draft.length + 1}
        </button>
      )}
      <span className="setting-hint">
        {draft.length
          ? same
            ? 'Change a setting or pick the next screen above.'
            : 'This screen goes last when you add to chat.'
          : 'Combine up to five screens in one walkthrough.'}
      </span>
    </div>
  )
}
