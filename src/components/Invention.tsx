import { makeHook } from '../studio/state'
import { read, write } from '../lib/storage'
import { useEffect, useState } from 'react'
import { ArrowRight, ChevronDown, Drum, Headphones, Music2, Play, Square } from 'lucide-react'
import type { Lesson } from '../course/course'
import {
  hookGrid,
  savedIdea,
  ideaKeys,
  melody,
  rhythmFromLine,
  tapRhythm,
  twoEndings,
  writePitch,
} from '../course/invention'
import { phraseFromTake } from '../course/patterns'
import { useCapture } from '../audio/record'
import { engine } from '../audio/engine'
import { machine } from '../instrument/machine'
import { stopSpeech } from '../lib/teacher'
import { useTransport, transport } from '../lib/transport'
import type { TakeMeta, Accompaniment } from '../lib/progress'
import { ui } from '../lib/ui'
import { colorFor, type Phrase } from '../lib/music'
import { useNoteNames } from '../instrument/noteNames'
import { MediaPlayer, useSavedTake } from './Takes'

function playIdea(phrase: Phrase, band: Accompaniment, bpm = machine.tempo, practice = false) {
  if (transport.live) transport.stop()
  if (!phrase.hits.length) return
  stopSpeech()
  if (machine.running) machine.endSeq()
  if (machine.kind !== phrase.kind) machine.mode(phrase.kind)
  ui({
    timer: true,
    recipe: undefined,
    custom: undefined,
    ...(band.home ? { jamPhrase: phrase, jamHidden: false, jamNotes: undefined } : {}),
  })
  transport.start({ mode: practice ? 'play' : 'watch', count: practice ? 4 : 0, phrase, bpm, ...band })
}

export function Invention({
  lesson,
  last,
  buildBeat,
  band,
  onClose,
}: {
  band: Accompaniment
  onClose: () => void
  lesson: Lesson
  last?: TakeMeta
  buildBeat?: () => void
}) {
  const t = useTransport(),
    c = useCapture()
  const preview = c.preview?.meta.lesson === lesson.id ? c.preview : undefined
  const [audio, open] = useState(false)
  const { take, error } = useSavedTake(audio && !preview ? last : undefined)
  const source = preview?.meta ?? last
  const own = source ? phraseFromTake(source) : undefined
  const compose = ['p4-1', 'p4-2', 'p4-3', 'p4-4', 'p4-5', 'p4-6'].includes(lesson.id)
  const [show, select] = useState(['p4-1', 'p4-3'].includes(lesson.id))
  return (
    <div className="invention stack">
      <div className="row wrap">
        {t.mode === 'watch' ? (
          <button className="chip" onClick={() => t.stop()}>
            <Square />
            Stop example
          </button>
        ) : (
          <button
            className="chip"
            disabled={c.busy || t.live}
            onClick={() => playIdea(lesson.phrase, band)}
          >
            <Headphones />
            Hear the original
          </button>
        )}
        {source && (
          <button
            className={'chip' + (audio ? ' on' : '')}
            onClick={() => open(!audio)}
            aria-expanded={audio}
            disabled={c.busy}
          >
            <Play />
            My last take
          </button>
        )}
        {source && !!own?.hits.length && (
          <button
            className="chip"
            disabled={c.busy || t.live}
            onClick={() => playIdea(own, band, source.bpm)}
          >
            Show my notes
          </button>
        )}
        {compose && (
          <button
            className="text-link"
            aria-expanded={show}
            disabled={c.busy || t.live}
            onClick={() => select(!show)}
          >
            <Music2 />
            Try two endings
            <ChevronDown />
          </button>
        )}
        {compose && (
          <button className="text-link" disabled={c.busy || t.live} onClick={() => makeHook(lesson)}>
            <Headphones />
            Three notes, two homes
            <ArrowRight />
          </button>
        )}
        {buildBeat && (
          <button className="text-link" disabled={c.busy || t.live} onClick={buildBeat}>
            <Drum />
            Build a beat from silence
            <ArrowRight />
          </button>
        )}
      </div>
      {audio &&
        ((preview ?? take) ? (
          <MediaPlayer take={(preview ?? take)!} />
        ) : (
          <span className="small">{error || 'Opening take…'}</span>
        ))}
      {compose && (
        <div hidden={!show}>
          <TwoEndings
            id={lesson.id}
            keys={ideaKeys(lesson.id)}
            source={own}
            band={band}
            close={() => {
              select(false)
              onClose()
            }}
          />
        </div>
      )}
    </div>
  )
}

export function TwoEndings({
  source,
  band,
  close,
  keys,
  id,
  send,
}: {
  source?: Phrase
  band: Accompaniment
  close: () => void
  keys: number[]
  id: string
  send?: (phrase: Phrase) => void
}) {
  const { noteName } = useNoteNames()
  const storeKey = 'two-endings.' + id
  const [draft] = useState(() => savedIdea(read(storeKey, null), keys))
  const [previous, backup] = useState<typeof draft>()
  const fromKeys = source && send ? hookGrid(source, keys) : undefined
  const [stage, step] = useState(draft.stage)
  const [cells, publish] = useState(draft.cells)
  const [ending, choose] = useState(draft.ending)
  const [heard, remember] = useState<number[]>(draft.heard)
  useEffect(() => {
    write(storeKey, { cells, stage, ending, heard })
  }, [storeKey, cells, stage, ending, heard])
  const [message, say] = useState('')
  const t = useTransport(),
    cap = useCapture()
  const tapping = !!t.options?.onTap
  const blocked = t.live || cap.busy
  const count = cells.filter(Boolean).length
  const playing = t.live && t.beat >= 0 && (tapping || t.mode === 'watch' || t.mode === 'play')
  const first = stage === 3 && playing && t.phrase?.beats === 8 && t.beat < 4
  const root = keys[0],
    name = (n: number) => noteName(n, false)
  const rhythm = cells.map((n) => (n ? root : 0))
  const last = cells.findLastIndex(Boolean)
  const original = cells[last] ?? root
  const final = ending ?? original
  const both = twoEndings(cells, final, original)
  const displayed =
    stage === 0 ? rhythm : stage >= 2 && !first ? cells.map((n, k) => (k === last ? final : n)) : cells
  const steps = ['Rhythm', 'Pitch', 'Ending', 'Play it']
  const prompt = [
    'Tap a few notes on ' +
      name(root) +
      '. Leave a gap. Edit the squares or play a bar after four clicks. Each “&” is halfway between beats.',
    'Tap a colored square to cycle through ' +
      keys.map(name).join(', ') +
      '. Change two pitches. Sing the new shape.',
    'Your first bar ends on ' +
      name(original) +
      '. Listen to two possible answers. Choose the one you like.',
    'Keep the first bar. ' +
      (original === final
        ? 'Repeat it exactly, then try a different touch.'
        : final
          ? 'End the second on ' + name(final) + ' instead of ' + name(original) + '.'
          : 'Leave the final hit out the second time.') +
      ' Play it with the lights, then by ear.',
  ][stage]
  const change = (pattern: number[]) => {
    publish(pattern)
    choose(undefined)
    remember([])
    say('')
  }
  const tap = () => {
    if (tapping) {
      t.stop()
      return
    }
    stopSpeech()
    machine.mode('synth', true)
    const beats: number[] = []
    ui({ timer: true, recipe: undefined })
    say('')
    t.start({
      mode: 'jam',
      phrase: { kind: 'synth', beats: 4, hits: [] },
      bpm: machine.tempo,
      count: 4,
      click: true,
      ...band,
      onTap: (beat) => {
        if (beat >= -0.2 && beat < 4) {
          beats.push(beat)
          change(tapRhythm(beats, root).map((n, k) => (n ? cells[k] || root : 0)))
        }
      },
      onEnd: () =>
        say(
          beats.length
            ? 'Your taps, moved to the nearest half beat.'
            : 'No key presses came through. Try the squares or a MIDI keyboard.',
        ),
    })
  }
  const hear = (note: number) => {
    choose(note)
    remember([...new Set([...heard, note])])
    playIdea(melody(cells, note), band)
  }
  return (
    <section className="two-endings stack" aria-label="One rhythm, two endings">
      <div className="between wrap">
        <strong>One rhythm, two endings</strong>
        <span className="micro">
          {stage + 1} / 4 · {steps[stage]}
        </span>
      </div>
      <p className="small">{prompt}</p>
      {fromKeys && (
        <div className="row wrap">
          <button
            className="chip"
            disabled={blocked}
            onClick={() => {
              backup({ cells, stage, ending, heard })
              change(fromKeys.cells)
              step(1)
              say(
                'Your bar ' +
                  fromKeys.bar +
                  ', rounded to half beats.' +
                  (fromKeys.omitted
                    ? ' Left out ' + fromKeys.omitted + ' outside the three keys or sharing a square.'
                    : '') +
                  ' Your recording is unchanged.',
              )
            }}
          >
            Use my first bar
          </button>
          {previous && (
            <button
              className="text-link"
              disabled={blocked}
              onClick={() => {
                publish(previous.cells)
                step(previous.stage)
                choose(previous.ending)
                remember(previous.heard)
                backup(undefined)
                say('')
              }}
            >
              Restore grid
            </button>
          )}
        </div>
      )}
      {stage >= 2 && band.backing === 'chords' && (
        <p className="small">
          Chords change every two beats. The first bar ends over A minor and the second over G. A C can feel
          unfinished over G. Switch the backing off to compare the endings on their own.
        </p>
      )}
      <div className="melody-cells">
        {displayed.map((note, i) => (
          <button
            key={i}
            aria-label={'Slot ' + (i + 1) + ' · ' + (note ? noteName(note) : 'rest')}
            className={playing && Math.floor((t.beat % 4) * 2) === i ? 'now' : ''}
            style={note ? { backgroundColor: colorFor(note, 'synth') + '44' } : undefined}
            disabled={blocked || stage > 1 || (stage === 1 && !note)}
            onClick={() => {
              const next = writePitch(cells, i, stage, keys)
              change(next)
              if (next[i]) {
                if (machine.kind !== 'synth') machine.mode('synth', true)
                engine.play('idea', next[i], 0.8, undefined, 0.23)
              }
            }}
          >
            <small>{i % 2 ? '&' : i / 2 + 1}</small>
            <b>{note ? noteName(note, false) : '–'}</b>
          </button>
        ))}
      </div>
      {message && (
        <span className="micro" role="status">
          {message}
        </span>
      )}
      <div className="between wrap">
        <div className="row wrap">
          {stage === 0 && (
            <>
              <button className="chip" disabled={blocked && !tapping} onClick={tap}>
                {!tapping
                  ? 'Tap my rhythm'
                  : t.beat < 0
                    ? 'Count ' + Math.ceil(-t.beat)
                    : 'Tap now · ' + (Math.floor(t.beat) + 1)}
              </button>
              {!send && !!source?.hits.length && (
                <button
                  className="chip"
                  disabled={blocked}
                  onClick={() => change(rhythmFromLine(source, root))}
                >
                  Use my first bar
                </button>
              )}
            </>
          )}
          {stage < 2 ? (
            <button
              className="chip"
              disabled={blocked || !count}
              onClick={() => playIdea(melody(stage === 0 ? rhythm : cells), band)}
            >
              <Play />
              Hear it
            </button>
          ) : stage === 2 ? (
            [...keys, 0].map((n) => (
              <button
                key={n}
                className={'chip' + (heard.length && ending === n ? ' on' : '')}
                aria-pressed={heard.length > 0 && ending === n}
                disabled={blocked}
                onClick={() => hear(n)}
              >
                <Play />
                {n ? 'End on ' + name(n) : 'Leave a gap'}
              </button>
            ))
          ) : (
            <>
              <button className="chip" disabled={blocked} onClick={() => playIdea(both, band)}>
                <Play />
                Hear both bars
              </button>
              {t.mode === 'play' ? (
                <button className="chip" onClick={() => t.stop()}>
                  <Square />
                  Stop practice
                </button>
              ) : (
                <button
                  className="chip"
                  disabled={blocked}
                  onClick={() => playIdea(both, band, machine.tempo, true)}
                >
                  Practice my two bars
                </button>
              )}
              {send && (
                <button type="button" className="chip" disabled={blocked} onClick={() => send(both)}>
                  Send to Endless
                </button>
              )}
              <button className="chip" disabled={blocked} onClick={close}>
                {send ? 'Back to playing' : 'Close & record'}
              </button>
            </>
          )}
        </div>
        <div className="row wrap">
          {!!stage && (
            <button
              className="text-link"
              disabled={blocked}
              onClick={() => {
                step(stage - 1)
              }}
            >
              Back
            </button>
          )}
          {stage < 3 && (
            <button
              className="chip"
              disabled={blocked || count < 2 || (stage === 2 && heard.length < 2)}
              onClick={() => {
                say('')
                step(stage + 1)
              }}
            >
              {steps[stage + 1]}
              <ArrowRight />
            </button>
          )}
        </div>
      </div>
      {stage === 3 && (
        <span className="small">
          This idea stays here for next time.{' '}
          {send ? 'Endless uses 16 steps at 1/8.' : 'Use Record take to capture yourself playing it.'}
        </span>
      )}
      {count < 2 && !tapping && <span className="micro">Add at least two hits to make a shape.</span>}
    </section>
  )
}
