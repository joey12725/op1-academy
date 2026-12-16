import { useState, useEffect } from 'react'
import { ChevronDown, Hand, Pause, Play, SkipBack, SkipForward } from 'lucide-react'
import { machine } from './machine'
import { useTransport } from '../lib/transport'
import { engine } from '../audio/engine'
import { stopSpeech } from '../lib/teacher'
import { contrast, contrastHint } from '../course/patterns'
import { clamp, fingerName, type Phrase } from '../lib/music'
import { currentNames } from './noteNames'

export type Freeze = { beat: number; phrase: Phrase; mistake: boolean }
export function motionHint(phrase: Phrase, at: number, wrong: boolean) {
  const { label } = currentNames()
  const drum = phrase.kind === 'drum'
  if (wrong) return contrastHint(phrase)
  const n = phrase.hits.findLast((h) => h.beat <= at) ?? phrase.hits[0]
  const next = phrase.hits.find((h) => h.beat > n.beat && h.hand === n.hand)
  const name = label(n.note, phrase.kind)
  const from = n.finger ?? 2
  const side = n.hand === 'L' ? 'Left' : 'Right'
  const f = side + ' ' + fingerName(from)
  if (n.swap)
    return at < n.beat + n.length * 0.54
      ? f + ' on ' + name + '. Bring the ' + fingerName(n.swap) + ' onto that key.'
      : 'Keep ' +
          name +
          ' sounding with the ' +
          fingerName(n.swap) +
          '. Lift the ' +
          fingerName(from) +
          ' without pressing again.'
  if (phrase.hits.filter((h) => h.beat === n.beat).length > 1)
    return 'Let the fingers arrive together. Try each key separately before playing the whole shape.'
  if (drum) return f + ' on ' + name + '. Keep your other hand close to its next sound.'
  if (!next) return f + ' on ' + name + '. Release gently and listen to the space after it.'
  const delta = (next.note - n.note) * (n.hand === 'L' ? -1 : 1)
  if (from > 1 && next.finger === 1 && delta > 0)
    return f + ' on ' + name + '. Let the thumb pass underneath to ' + label(next.note, 'synth') + '.'
  if (from === 1 && next.finger && next.finger > 1 && delta < 0)
    return (
      f +
      ' on ' +
      name +
      '. Bring the ' +
      fingerName(next.finger) +
      ' over to ' +
      label(next.note, 'synth') +
      '.'
    )
  return (
    f +
    ' on ' +
    name +
    '. Prepare the ' +
    fingerName(next.finger ?? 2) +
    ' for ' +
    label(next.note, phrase.kind) +
    '.'
  )
}
export function HandStudy({
  phrase,
  freeze,
  setFreeze,
}: {
  phrase: Phrase
  freeze?: Freeze
  setFreeze: (f?: Freeze) => void
}) {
  const t = useTransport()
  const [expanded, open] = useState(false)
  const [rate, speed] = useState(0.5)
  const [wrong, compare] = useState(false)
  useEffect(() => {
    if (!t.live) setFreeze()
    compare(false)
  }, [phrase])
  const demo = t.mode === 'watch'
  const busy = t.live && !demo
  const at = demo ? Math.max(0, t.beat) : (freeze?.beat ?? 0)
  const end = Math.max(0.05, phrase.beats - 0.01)
  const line = wrong ? contrast(phrase) : phrase
  const seek = (beat: number, other = wrong) => {
    if (busy) return
    if (demo) t.stop()
    setFreeze({ beat: clamp(beat, 0, end), phrase: other ? contrast(phrase) : phrase, mistake: other })
  }
  const step = (prev: boolean) => {
    const events = line.hits
      .flatMap((h) => (h.swap ? [h.beat, h.beat + h.length * 0.51] : [h.beat]))
      .sort((a, b) => a - b)
    const beat = prev
      ? (events.findLast((n) => n < at - 0.025) ?? 0)
      : (events.find((n) => n > at + 0.025) ?? 0)
    seek(beat)
    for (const h of line.hits.filter((h) => h.beat === beat))
      engine.play(
        'demo:step' + h.note,
        h.note,
        h.velocity ?? 0.8,
        undefined,
        Math.min(0.63, (h.length * 60) / machine.tempo),
      )
  }
  const start = (scale = rate) => {
    if (busy) return
    const offset = at >= end - 0.02 ? 0 : at
    stopSpeech()
    setFreeze()
    t.start({
      mode: 'watch',
      phrase: line,
      click: true,
      bpm: machine.tempo * scale,
      offset,
      mistake: wrong,
      onEnd: () => setFreeze(),
    })
  }
  if (!phrase.hits.length || busy) return null
  return (
    <div className={'motion-study' + (expanded ? ' expanded' : '')}>
      <button
        className="mini-link"
        aria-expanded={expanded}
        onClick={() => {
          open(!expanded)
          if (expanded) {
            setFreeze()
            compare(false)
          }
        }}
      >
        <Hand />
        Study the movement
        <ChevronDown />
      </button>
      {expanded && (
        <>
          <div className="motion-row">
            <button aria-label="Previous movement" className="small-icon" onClick={() => step(true)}>
              <SkipBack />
            </button>
            <button
              aria-label={demo ? 'Pause movement' : 'Play movement'}
              className="motion-play"
              onClick={() => (demo ? seek(at) : start())}
            >
              {demo ? <Pause /> : <Play fill="currentColor" />}
            </button>
            <button aria-label="Next movement" className="small-icon" onClick={() => step(false)}>
              <SkipForward />
            </button>
            <input
              aria-label="Movement position in beats"
              type="range"
              min="0"
              max={end}
              step=".01"
              value={clamp(at, 0, end)}
              onChange={(e) => seek(+e.target.value)}
            />
            <select
              aria-label="Movement speed"
              value={rate}
              onChange={(e) => {
                const r = +e.target.value
                speed(r)
                if (demo) start(r)
              }}
            >
              {[0.25, 0.5, 0.75, 1].map((n) => (
                <option key={n} value={n}>
                  {n}×
                </option>
              ))}
            </select>
          </div>
          <div className="motion-copy">
            <p>{motionHint(phrase, at, wrong || !!t.options?.mistake)}</p>
            <button
              className={'chip' + (wrong ? ' on' : '')}
              aria-pressed={wrong}
              onClick={() => {
                compare(!wrong)
                seek(at, !wrong)
              }}
            >
              {wrong ? 'Show smooth version' : 'Compare mistake'}
            </button>
          </div>
        </>
      )}
    </div>
  )
}
