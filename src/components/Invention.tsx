import { useState } from 'react'
import { ArrowRight, ChevronDown, Drum, Headphones, Music2, Play, Square } from 'lucide-react'
import type { Lesson } from '../course/course'
import { firstRhythm, melody, rhythmFromLine, tapRhythm, twoEndings, writePitch } from '../course/invention'
import { phraseFromTake } from '../course/patterns'
import { useCapture } from '../audio/record'
import { engine } from '../audio/engine'
import { machine } from '../instrument/machine'
import { stopSpeech } from '../lib/teacher'
import { useTransport, transport, type Backing } from '../lib/transport'
import type { TakeMeta } from '../lib/progress'
import { ui } from '../lib/ui'
import { colorFor, type Phrase } from '../lib/music'
import { useNoteNames } from '../instrument/noteNames'
import { MediaPlayer, useSavedTake } from './Takes'

type Accompaniment = { backing: Backing; genre: number; song?: import('../lessons/band').BandSettings }
function playIdea(phrase: Phrase, band: Accompaniment, bpm = machine.tempo, practice = false) {
  if (transport.live) transport.stop()
  if (!phrase.hits.length) return
  stopSpeech()
  if (machine.running) machine.endSeq()
  if (machine.kind !== phrase.kind) machine.mode(phrase.kind)
  ui({ timer: true, recipe: undefined, custom: undefined })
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
  const compose = ['p4-1', 'p4-2', 'p4-3', 'p4-5'].includes(lesson.id)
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

function TwoEndings({ source, band, close }: { source?: Phrase; band: Accompaniment; close: () => void }) {
  const { noteName } = useNoteNames()
  const [stage, step] = useState(0)
  const [cells, publish] = useState(firstRhythm)
  const [ending, choose] = useState(60)
  const [heard, remember] = useState<number[]>([])
  const [message, say] = useState('')
  const t = useTransport(),
    cap = useCapture()
  const tapping = !!t.options?.onTap
  const blocked = t.live || cap.busy
  const count = cells.filter(Boolean).length
  const playing = t.live && t.beat >= 0 && (tapping || t.mode === 'watch' || t.mode === 'play')
  const first = stage === 3 && playing && t.phrase?.beats === 8 && t.beat < 4
  const lastPitch = first ? (ending === 60 ? 62 : 60) : ending
  const displayed =
    stage >= 2 ? cells.map((n, k) => (k === cells.findLastIndex(Boolean) ? lastPitch : n)) : cells
  const steps = ['Rhythm', 'Pitch', 'Ending', 'Play it']
  const prompt = [
    'Tap a few notes on C. Leave a gap. Edit the squares or play one bar after four clicks. Each “&” is halfway between beats.',
    'Tap two of your notes to raise them to D or E. The rhythm stays the same. Sing the new shape.',
    'Change only the last note. Listen to both. Which feels ready to stop? Choose the ending you like.',
    'Play your rhythm twice. End the first bar on ' +
      (ending === 60 ? 'D' : 'C') +
      ' and the second on ' +
      noteName(ending, false) +
      '. Try it with the lights, then record your own version.',
  ][stage]
  const change = (pattern: number[]) => {
    publish(pattern)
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
          change(tapRhythm(beats))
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
              const next = writePitch(cells, i, stage)
              change(next)
              if (next[i]) engine.play('idea', next[i], 0.8, undefined, 0.23, 'chord')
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
              {!!source?.hits.length && (
                <button className="chip" disabled={blocked} onClick={() => change(rhythmFromLine(source))}>
                  Use my first bar
                </button>
              )}
            </>
          )}
          {stage < 2 ? (
            <button
              className="chip"
              disabled={blocked || !count}
              onClick={() => playIdea(melody(cells), band)}
            >
              <Play />
              Hear it
            </button>
          ) : stage === 2 ? (
            [62, 60].map((n) => (
              <button
                key={n}
                className={'chip' + (heard.length && ending === n ? ' on' : '')}
                aria-pressed={heard.length > 0 && ending === n}
                disabled={blocked}
                onClick={() => hear(n)}
              >
                <Play />
                End on {noteName(n, false)}
              </button>
            ))
          ) : (
            <>
              <button
                className="chip"
                disabled={blocked}
                onClick={() => playIdea(twoEndings(cells, ending), band)}
              >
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
                  onClick={() => playIdea(twoEndings(cells, ending), band, machine.tempo, true)}
                >
                  Practice my two bars
                </button>
              )}
              <button className="chip" disabled={blocked} onClick={close}>
                Close &amp; record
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
                if (stage === 1) change(cells.map((n) => (n ? 60 : 0)))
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
      {count < 2 && !tapping && <span className="micro">Add at least two hits to make a shape.</span>}
    </section>
  )
}
