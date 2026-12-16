import { useMemo, useState } from 'react'
import { ScreenLoop } from '../components/ScreenLoop'
import { lessonScreens, noteScreen, stepSections } from './local'
import type { StudyWork } from './types'
export function Panel({ study }: { study: StudyWork }) {
  const t = study.target
  const [bar, set] = useState(0)
  const [setup, enter] = useState(false)
  const parts = useMemo(() => stepSections(t), [t])
  const view = useMemo(() => {
    const settings = lessonScreens(study)
    const score = noteScreen(t, Math.min(parts.length - 1, bar))
    return { score, settings: { visual: settings[0], nextScreens: settings.slice(1) } }
  }, [study, t, bar, parts])
  const target = setup && view.score ? view.score : view.settings.visual
  return (
    <div className="my-panel">
      <div className="row wrap">
        <button type="button" className="chip" aria-pressed={!setup} onClick={() => enter(false)}>
          Set up the sound
        </button>
        <button type="button" className="chip" aria-pressed={setup} onClick={() => enter(true)}>
          Enter the notes
        </button>
        {setup && parts.length > 1 && (
          <select aria-label="Show step entry for" value={bar} onChange={(e) => set(+e.target.value)}>
            {parts.map((section, i) => (
              <option key={i} value={i}>
                Bar {section.bar}
                {section.split ? ' · part ' + section.part : ''}
              </option>
            ))}
          </select>
        )}
      </div>
      {setup && (
        <p className="small">
          {view.score
            ? 'A sixteenth-note sketch of the attacks. Use your ear for the precise lengths and feel.'
            : 'There are no playable steps in this section.'}
        </p>
      )}
      {target && (!setup || view.score) && (
        <ScreenLoop spec={target} owner={setup ? undefined : view.settings} />
      )}
    </div>
  )
}
