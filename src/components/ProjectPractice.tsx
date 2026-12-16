import { useState } from 'react'
import { ArrowRight, Check, ChevronDown, Disc3, Ear, Music2, Radio, Mic, FolderOpen } from 'lucide-react'
import { sessions, challenges, type PiecePlan, type Piece } from '../course/pieces'
import { timeText } from '../lib/music'
import { useBook, type TakeMeta } from '../lib/progress'
import { navigate, ui, useUI } from '../lib/ui'
import { openPiece, editPiece, tryPiece, planTime, finishPiece } from '../lib/pieceSession'
import { marks, changes } from '../lib/video'
import { Timer } from './Controls'
import { MediaPlayer, useSavedTake } from './Takes'

export function ProjectPractice() {
  const independent = useUI((s) => s.independent)
  const p = useBook((s) => s.piece)
  const pieces = useBook((s) => s.pieces)
  if (!independent || !p)
    return (
      <div className="course-piece between wrap">
        <button className="text-link" onClick={() => openPiece()}>
          <Disc3 />
          {p ? 'Continue “' + p.name + '”' : 'Make an independent piece'}
          <ArrowRight />
        </button>
        <span className="micro">
          {p ? sessions[p.stage][0] : 'Five flexible sessions · bring a loop or start by ear'}
        </span>
        {pieces.length > 0 && (
          <button className="mini-link" onClick={() => navigate('takes')}>
            {pieces.length} finished
          </button>
        )}
      </div>
    )
  return <ProjectPlan p={p} />
}
function Readback({ meta }: { meta?: TakeMeta }) {
  const { take, error } = useSavedTake(meta)
  return take ? (
    <MediaPlayer take={take} />
  ) : error ? (
    <p role="alert" className="small">
      {error}
    </p>
  ) : null
}
function TakePicker({
  field,
  p,
  caption,
}: {
  field: 'source' | 'material' | 'performance'
  p: PiecePlan
  caption: string
}) {
  const takes = useBook((s) => s.takes)
  const current = takes.find((t) => t.id === p[field])
  return (
    <div className="stack">
      {takes.length > 0 && (
        <label className="field small">
          {caption}
          <select
            value={current?.id ?? ''}
            onChange={(e) => editPiece({ [field]: e.target.value || undefined })}
          >
            <option value="">Choose a saved take…</option>
            {takes.map((t) => (
              <option value={t.id} key={t.id}>
                {t.name} · {timeText(t.seconds)}
                {t.keeper ? ' ★' : ''}
              </option>
            ))}
          </select>
        </label>
      )}
      {p[field] && !current && (
        <span className="micro">
          That recording is no longer here. Pick another or import the original.
        </span>
      )}
      <Readback meta={current} />
    </div>
  )
}
function ProjectPlan({ p }: { p: PiecePlan }) {
  const takes = useBook((s) => s.takes)
  const [title, prompt, query] = sessions[p.stage]
  const stage = (i: number) => {
    ui({ timer: false })
    editPiece({ stage: i })
  }
  const performance = takes.find((t) => t.id === p.performance)
  const source = takes.find((t) => t.id === p.source)
  const moments = marks().slice(0, 36)
  const chooser = (name: 'move' | 'reflection' | 'next' | 'goal', caption: string, placeholder: string) => (
    <label className="field small">
      {caption}
      <input
        maxLength={250}
        value={p[name]}
        onChange={(e) => editPiece({ [name]: e.target.value })}
        placeholder={placeholder}
      />
    </label>
  )
  return (
    <section className="project-plan card stack">
      <div className="between wrap">
        <div className="row wrap">
          <span className="eyebrow">Independent piece</span>
          <input
            className="piece-name"
            aria-label="Piece name"
            value={p.name}
            maxLength={90}
            onChange={(e) => editPiece({ name: e.target.value })}
          />
        </div>
        <div className="row wrap">
          <Timer id={planTime(p)} />
          <button className="chip" onClick={() => ui({ independent: false, timer: false })}>
            Back to course
          </button>
        </div>
      </div>
      <div className="piece-steps">
        {['Catch', 'Borrow', 'Develop', 'Perform', 'Listen'].map((text, i) => (
          <button aria-pressed={p.stage === i} key={text} onClick={() => stage(i)}>
            {i + 1} · {text}
          </button>
        ))}
      </div>
      <div className="piece-copy">
        <div className="stack">
          <h2>{title}</h2>
          <p>{prompt}</p>
          <p className="small">{query}</p>
          {p.stage === 0 && (
            <>
              <TakePicker p={p} field="source" caption="Listen to a take" />
              <div className="row wrap">
                <button className="chip" onClick={() => ui({ modal: 'import' })}>
                  <FolderOpen />
                  Import audio
                </button>
                <button className="chip" onClick={() => ui({ modal: 'record', clipSource: undefined })}>
                  <Mic />
                  Record OP-1
                </button>
              </div>
              {!!moments.length && (
                <label className="field small">
                  Or borrow a moment from the Library
                  <select
                    value=""
                    onChange={(e) => {
                      const v = moments.find((m) => m.key === e.target.value)
                      if (v) editPiece({ move: (changes[v.change][0] + '. ' + v.signal).slice(0, 250) })
                    }}
                  >
                    <option value="">My saved moments…</option>
                    {moments.map((m) => (
                      <option key={m.key} value={m.key}>
                        {m.title} · {timeText(m.time)}
                      </option>
                    ))}
                  </select>
                </label>
              )}
              {chooser('move', 'The detail I want to keep', 'A quick double hit before the pause…')}
              <div className="row wrap">
                <button className="btn small ink" onClick={() => tryPiece('ear')}>
                  <Ear />
                  {source?.notes.length ? 'Echo my take' : 'Try an ear exercise'}
                </button>
                <button className="chip" onClick={() => navigate('library', { library: 'videos' })}>
                  Watch a jam
                </button>
              </div>
            </>
          )}
          {p.stage === 1 && (
            <>
              {chooser('move', 'Keep one thing', 'A rhythm, a gap, the shape of a tune…')}
              <button className="btn small ink" onClick={() => tryPiece('jam')}>
                <Radio />
                Play an answer
              </button>
            </>
          )}
          {(p.stage === 1 || p.stage === 2) && (
            <TakePicker p={p} field="material" caption="My new idea or loop" />
          )}
          {p.stage === 2 && (
            <div className="row wrap">
              <button className="btn small ink" onClick={() => tryPiece('arrange')}>
                Work on the return
                <ArrowRight />
              </button>
              <button className="chip" onClick={() => tryPiece('jam')}>
                <Radio />
                Play over my loop
              </button>
            </div>
          )}
          {p.stage >= 3 && (
            <>
              <TakePicker p={p} field="performance" caption="My performance" />
              <div className="row wrap">
                <button className="chip" onClick={() => tryPiece('record')}>
                  <Radio />
                  Record in Jam
                </button>
                <button className="chip" onClick={() => ui({ modal: 'import' })}>
                  Import audio
                </button>
                {p.stage === 3 && (
                  <button className="text-link" onClick={() => tryPiece('arrange')}>
                    Rehearse the ending
                  </button>
                )}
              </div>
            </>
          )}
          {p.stage === 4 && (
            <>
              <label className="field small">
                Where did you play?
                <select
                  value={p.origin}
                  onChange={(e) => editPiece({ origin: e.target.value as PiecePlan['origin'] })}
                >
                  <option value="unknown">Leave unmarked</option>
                  <option value="hardware">My OP-1</option>
                  <option value="virtual">Virtual instrument</option>
                  <option value="mixed">A mix of tools</option>
                </select>
              </label>
              {chooser('reflection', 'What worked?', 'At 0:42, the gap before the bass came back…')}
              {chooser(
                'next',
                'What should the next piece teach you?',
                'I want to land the last beat without a guide.',
              )}
              {!performance && (
                <p className="micro">Choose a saved performance to add it to your finished pieces.</p>
              )}
            </>
          )}
        </div>
        <div className="piece-constraint stack">
          <label className="field small">
            Change one thing this time
            <select
              aria-label="Project challenge"
              value={p.constraint}
              onChange={(e) => editPiece({ constraint: +e.target.value })}
            >
              {challenges.map(([name], i) => (
                <option key={name} value={i}>
                  {name}
                </option>
              ))}
            </select>
          </label>
          <p className="small">{challenges[p.constraint][1]}</p>
          {chooser('goal', 'My own challenge', 'What do I want to get better at?')}
          {p.stage > 1 && p.move && <p className="small">Bring back “{p.move}” once.</p>}
          <p className="micro">
            Each step can fill one visit. Try 3 minutes listening, 4 trying a change, 11 making music and 2
            deciding what to keep. Start anywhere.
          </p>
        </div>
      </div>
      <div className="between wrap">
        <span className="micro">The plan saves on this device.</span>
        {p.stage === 4 ? (
          <button className="btn primary" disabled={!performance} onClick={finishPiece}>
            <Check />
            Finish this piece
          </button>
        ) : (
          <button className="btn primary" onClick={() => stage(p.stage + 1)}>
            {sessions[p.stage + 1][0]}
            <ArrowRight />
          </button>
        )}
      </div>
    </section>
  )
}

export function PieceBar() {
  const p = useBook((s) => s.piece)
  const { independent, workshop, jam } = useUI()
  if (!independent || workshop || !p) return null
  return (
    <div className="piece-return stack">
      <div className="between wrap">
        <strong>
          {p.name} · {sessions[p.stage][0]}
        </strong>
        {jam !== 'arrange' && <Timer id={planTime(p)} />}
        <button className="text-link" onClick={() => openPiece()}>
          Back to piece
          <ArrowRight />
        </button>
      </div>
      <span className="small">{p.move || challenges[p.constraint][1]}</span>
    </div>
  )
}
export function FinishedPieces() {
  const pieces = useBook((s) => s.pieces)
  const p = useBook((s) => s.piece)
  if (!pieces.length && !p) return null
  return (
    <section className="stack">
      <div className="between wrap">
        {!!pieces.length && <h2>Finished pieces</h2>}
        <button className="text-link" onClick={() => openPiece()}>
          <Music2 />
          {p ? 'Continue ' + p.name : 'Start another piece'}
          <ArrowRight />
        </button>
      </div>
      {pieces.map((piece, i) => (
        <Finished key={piece.id} piece={piece} first={i === 0} />
      ))}
    </section>
  )
}
function Finished({ piece: p, first }: { piece: Piece; first: boolean }) {
  const [show, select] = useState(first)
  const meta = useBook((s) => s.takes.find((t) => t.id === p.performance))
  return (
    <article className="finished-piece stack">
      <button className="between" aria-expanded={show} onClick={() => select(!show)}>
        <strong>{p.name}</strong>
        <span className="micro">
          {new Date(p.finished).toLocaleDateString()} ·{' '}
          {meta ? timeText(meta.seconds) : 'Audio unavailable'}
        </span>
        <ChevronDown />
      </button>
      {show && (
        <>
          <p className="small">
            {challenges[p.constraint][0]} ·{' '}
            {p.origin === 'hardware'
              ? 'OP-1'
              : p.origin === 'virtual'
                ? 'Virtual'
                : p.origin === 'mixed'
                  ? 'Mixed tools'
                  : 'Origin unmarked'}
          </p>
          <Readback meta={meta} />
          {p.reflection && <p>“{p.reflection}”</p>}
          {p.next && <p className="small">Next time · {p.next}</p>}
        </>
      )}
    </article>
  )
}
