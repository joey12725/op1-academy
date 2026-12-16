import { ArrowRight, Headphones, Repeat2, Square } from 'lucide-react'
import { type BeatGrid } from '../course/patterns'
import { jamBacking, useDesk, setDesk } from './state'
import { useTransport } from '../lib/transport'
import { useCapture } from '../audio/record'

export const buildPrompts = [
  [
    'Where is one?',
    'Tap the outlined square on the kick row. Listen. This low sound tells you where the bar starts.',
  ],
  [
    'How often should it crack?',
    'Try snares on beats 2 and 4. Then try a single snare on beat 3. Same tempo. Which feels slower?',
  ],
  [
    'Make it lean',
    'Keep that first kick. Add a second one just before or after beat 3. Does it pull you forward or make you wait?',
  ],
  [
    'Open two gaps',
    'Fill the “and” between each pair of beats with a hat. Remove two hats by tapping their squares. Listen for the holes.',
  ],
  [
    'What did you keep?',
    'Compare with the first version. Which hit would you miss? Play one new sound along with the version you like, then record a pass.',
  ],
]
export function suggested(stage: number, row: number, step: number) {
  if (stage === 0) return row === 0 && step === 0
  if (stage === 1) return row === 1 && [4, 8, 12].includes(step)
  if (stage === 2) return row === 0 && [7, 9].includes(step)
  if (stage === 3) return row === 2 && step % 4 === 2
  return false
}
export function BeatBuilder({
  stage,
  advance,
  remember,
  swap,
  hasA,
  close,
  transfer,
}: {
  stage: number
  advance: (n: number) => void
  remember: (grid: BeatGrid) => void
  swap: () => void
  hasA: boolean
  close: () => void
  transfer: () => void
}) {
  const { grid } = useDesk(),
    t = useTransport(),
    c = useCapture()
  const playing = t.mode === 'jam' && !!t.options?.grid
  const [title, body] = buildPrompts[stage]
  const set = (row: number, steps: number[]) => {
    const rows = grid.rows.map((r, i) => (i === row ? r.map((_, k) => steps.includes(k)) : r))
    setDesk({ grid: { ...grid, rows } })
    if (!playing && !c.busy) jamBacking()
  }
  const has = (row: number, n: number) => grid.rows[row].filter(Boolean).length >= n
  const hats = grid.rows[2]
  const gaps = [2, 6, 10, 14].filter((i) => !hats[i]).length
  const allFour = stage === 3 && !gaps
  const ready = [has(0, 1), has(1, 1), has(0, 2), has(2, 1), true][stage]
  const next = () => {
    if (stage === 1) remember(structuredClone(grid))
    if (stage === 4) {
      close()
      return
    }
    advance(stage + 1)
    if (!playing && !c.busy) jamBacking()
  }
  return (
    <section className="beat-builder stack" aria-label="Build from silence">
      <div className="between wrap">
        <strong>{title}</strong>
        <span className="micro">Decision {Math.min(4, stage + 1)} / 4</span>
        <button className="text-link" onClick={close}>
          Hide guide
        </button>
      </div>
      <p className="small">{body}</p>
      <div className="between wrap">
        <div className="row wrap">
          {stage === 1 && (
            <>
              <button className="chip" onClick={() => set(1, [4, 12])}>
                Snare on 2 &amp; 4
              </button>
              <button className="chip" onClick={() => set(1, [8])}>
                Only on 3
              </button>
            </>
          )}
          {stage === 2 && (
            <>
              <button className="chip" onClick={() => set(0, [0, 7])}>
                Before 3
              </button>
              <button className="chip" onClick={() => set(0, [0, 9])}>
                After 3
              </button>
            </>
          )}
          {stage === 3 && (
            <button className="chip" onClick={() => set(2, [2, 6, 10, 14])}>
              Add four hats
            </button>
          )}
          {stage === 3 && hats.some(Boolean) && (
            <span className="small" role="status">
              {allFour
                ? 'All four hats are playing. Tap two lit squares on the hat row to make space.'
                : gaps === 1
                  ? 'One gap. Tap a second hat or keep this rhythm.'
                  : gaps === 2
                    ? 'Two gaps. Which one makes you want to move?'
                    : 'Hear how the empty beats feel.'}
            </span>
          )}
          {stage === 4 && (
            <button className="chip" disabled={c.busy} onClick={transfer}>
              Play on my OP-1
              <ArrowRight />
            </button>
          )}
          {stage >= 2 && hasA && (
            <button className="chip" onClick={swap}>
              <Repeat2 />
              Compare with A
            </button>
          )}
          <button
            className="chip"
            disabled={c.busy || !has(0, 1)}
            onClick={() => (playing ? t.stop() : jamBacking())}
          >
            {playing ? (
              <>
                <Square />
                Pause
              </>
            ) : (
              <>
                <Headphones />
                Listen
              </>
            )}
          </button>
        </div>
        <button className="btn small ink" disabled={!ready} onClick={next}>
          {allFour
            ? 'Keep all four hats'
            : ['Add a snare', 'Keep A & vary', 'Try hats', 'Listen back', 'Keep this grid'][stage]}
          <ArrowRight />
        </button>
      </div>
    </section>
  )
}
