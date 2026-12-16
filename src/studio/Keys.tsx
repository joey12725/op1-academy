import { useEffect, useMemo, useState } from 'react'
import { ArrowRight, Camera, Eye, Headphones, Music, Play, Square } from 'lucide-react'
import {
  scales,
  chords,
  LOW,
  HIGH,
  scalePhrase,
  clamp,
  keyIndex,
  invert,
  colorFor,
  shortcutKeys,
  type Hand as Side,
  type Phrase,
} from '../lib/music'
import { currentNames, useNoteNames } from '../instrument/noteNames'
import { MediaPlayer, useSavedTake } from '../components/Takes'
import { echoPhrase, firstOccupiedBar, echoedPitches } from '../course/invention'
import {
  genres,
  drums,
  phraseFromTake,
  notes,
  gridPhrase,
  makeGrid,
  repeat,
  contrast,
} from '../course/patterns'
import { lessonById } from '../course/course'
import { engine } from '../audio/engine'
import { machine } from '../instrument/machine'
import { useBook, setBook } from '../lib/progress'
import { SameKey } from '../instrument/SameKey'
import { useVisual, visual } from '../instrument/preferences'
import { useUI, ui, panel } from '../lib/ui'
import { useTransport, transport } from '../lib/transport'
import { stopSpeech } from '../lib/teacher'
import { feedback, type Score } from '../lib/scoring'
import { Lane, TimingReport } from '../components/Lane'
import { playJamPhrase, scaleGroove, makeHook } from './state'
import { TwoHomes } from './TwoHomes'
export function chordPhrase(
  root: number,
  name: string,
  inversion: number,
  side: Side,
  broken: boolean,
): Phrase {
  const tones = invert(
    chords[name].map((step) => step + root),
    inversion,
  )
  if (tones.at(-1)! > HIGH && tones[0] - 12 < LOW) {
    // Fold the extension into the available physical range.
    for (let i = 0; i < tones.length; i++) if (tones[i] > HIGH) tones[i] -= 12
    tones.sort((a, b) => a - b)
  }
  const fingers = tones.length === 3 ? [1, inversion === 1 ? 2 : 3, 5] : [1, 2, 3, 5]
  if (side === 'L') fingers.reverse()
  const split = tones.at(-1)! - tones[0] > 12
  return {
    beats: 4,
    kind: 'synth',
    hits: tones.map((n, i) => ({
      note: n,
      beat: broken ? i : 0,
      length: broken ? 0.85 : 2.8,
      hand: split ? (i === 0 ? 'L' : 'R') : side,
      finger: split ? [3, 1, 2, 5][i] : fingers[i],
    })),
  }
}
const presets = ['Scale', 'Chord', 'Short phrase'] as const
export function KeysLab() {
  const hook = useUI((s) => s.jamHook)
  const { noteName } = useNoteNames()
  const [mode, setMode] = useState<(typeof presets)[number]>('Scale')
  const jamDrums = useUI((s) => s.jamDrums)
  const [root, setRoot] = useState(60),
    [side, setSide] = useState<Side>('R')
  const [scale, setScale] = useState('Major'),
    [chord, setChord] = useState('Major'),
    [inversion, setInversion] = useState(0)
  const [broken, breakUp] = useState(false),
    [fragment, setFragment] = useState(0)
  const t = useTransport(),
    v = useVisual()
  const demonstrating = t.live && t.mode !== 'jam'
  const examples = ['Question & answer', 'Thumb under', 'Swap 3 → 1', 'Two hands']
  const phrase = useMemo<Phrase>(() => {
    if (mode === 'Scale') return scalePhrase(root, scale, side)
    if (mode === 'Chord') return chordPhrase(root, chord, inversion, side, broken)
    return [
      notes('C:1 D:2 E:3 . E:3 D:2 C:1 .'),
      notes('D:2 E:3 F:1 G:2 G:2 F:1 E:3 D:2'),
      lessonById('p4-9').phrase,
      lessonById('p3-7').phrase,
    ][fragment]
  }, [mode, root, scale, chord, inversion, side, broken, fragment])
  const show = (demo = false, wrong = false) => {
    let next = phrase
    if (wrong) {
      next = contrast(phrase)
      ui({ jamPhrase: phrase, jamHidden: false })
      machine.mode('synth', true)
      stopSpeech()
      t.start({
        mode: 'watch',
        phrase: next,
        bpm: machine.tempo,
        mistake: true,
        ...(jamDrums ? scaleGroove() : {}),
      })
      return
    }
    if (demo) playJamPhrase(phrase)
    else {
      if (t.mode !== 'jam') t.stop()
      machine.mode('synth', true)
      ui({ jamPhrase: phrase, jamHidden: false, recipe: undefined })
    }
  }
  useEffect(() => {
    if (hook) return
    show()
    return () => {
      if (transport.mode !== 'jam') transport.stop()
    }
  }, [phrase, hook])
  if (hook) return <TwoHomes />
  const keys = mode === 'Scale' ? phrase.hits.slice(0, scales[scale].length) : phrase.hits
  const name = (n: number) => noteName(n, false)
  return (
    <div className="stack">
      <div className="between wrap">
        <div className="segmented">
          <button onClick={() => makeHook()}>
            <Music />
            Make a hook
          </button>
          {presets.map((type) => (
            <button key={type} className={mode === type ? 'selected' : ''} onClick={() => setMode(type)}>
              {type}
            </button>
          ))}
        </div>
        <button
          className={'chip ' + (v.notes ? 'on' : '')}
          aria-pressed={v.notes}
          onClick={() => visual({ notes: !v.notes })}
        >
          <Music />
          Key names
        </button>
      </div>
      <div className="row wrap">
        {mode !== 'Short phrase' ? (
          <>
            <label className="row small">
              Root
              <select value={root} onChange={(e) => setRoot(+e.target.value)}>
                {Array.from({ length: 12 }, (_, i) => (
                  <option key={i} value={LOW + i}>
                    {name(LOW + i)}
                  </option>
                ))}
              </select>
            </label>
            {mode === 'Scale' ? (
              <select aria-label="Scale" value={scale} onChange={(e) => setScale(e.target.value)}>
                {Object.keys(scales).map((n) => (
                  <option key={n}>{n}</option>
                ))}
              </select>
            ) : (
              <>
                <select
                  aria-label="Chord quality"
                  value={chord}
                  onChange={(e) => {
                    setChord(e.target.value)
                    setInversion(0)
                  }}
                >
                  {Object.keys(chords).map((n) => (
                    <option key={n}>{n}</option>
                  ))}
                </select>
                <select
                  aria-label="Inversion"
                  value={inversion}
                  onChange={(e) => setInversion(+e.target.value)}
                >
                  {chords[chord].map((n, i) => (
                    <option key={n} value={i}>
                      {i ? 'Inversion ' + i : 'Root position'}
                    </option>
                  ))}
                </select>
                <label className="check small">
                  <input type="checkbox" checked={broken} onChange={(e) => breakUp(e.target.checked)} />
                  One at a time
                </label>
              </>
            )}
            <select aria-label="Hand" value={side} onChange={(e) => setSide(e.target.value as Side)}>
              <option value="R">Right hand</option>
              <option value="L">Left hand</option>
            </select>
          </>
        ) : (
          <select
            aria-label="Fingering example"
            value={fragment}
            onChange={(e) => setFragment(+e.target.value)}
          >
            {examples.map((n, i) => (
              <option key={n} value={i}>
                {n}
              </option>
            ))}
          </select>
        )}
      </div>
      <div className="finger-strip">
        {keys.map((h, i) => (
          <button
            key={i}
            onClick={() => engine.play('finder', h.note, 0.88, undefined, 0.42)}
            style={{ '--note': colorFor(h.note, 'synth') } as React.CSSProperties}
            title={
              'Play ' +
              noteName(h.note) +
              ' with ' +
              (h.hand === 'R' ? 'right' : 'left') +
              ' finger ' +
              h.finger
            }
          >
            <strong>{name(h.note)}</strong>
            <span>
              {h.hand}
              {h.finger}
              {h.swap ? ' → ' + h.swap : ''}
            </span>
            <kbd>{shortcutKeys[keyIndex(h.note)]}</kbd>
          </button>
        ))}
      </div>
      <SameKey note={keys.find((h) => name(h.note).length > 1)?.note} />
      <p className="small">
        {mode === 'Scale'
          ? 'A scale is a collection of notes played in order. Play just the first three, leave a space, then answer with the same notes in a new order. That’s a melody.'
          : mode === 'Chord'
            ? 'A chord is several notes heard together. Keep the root, switch between major and minor and listen to the middle note. An inversion puts a different note on the bottom.'
            : [
                'Sing the first three notes. Wait one count. Answer the first idea by reversing it. Make a new answer using the same notes.',
                'Let the thumb approach F as the middle finger plays E. Move the whole hand toward the next notes as you cross, then reverse the move on the way down.',
                'Hold E with the middle finger. Bring the thumb onto that same key before lifting the middle finger. Listen for a single, unbroken sound.',
                'Keep low F steady with the left hand. Play the high answers with the right, then try them together.',
              ][fragment]}
      </p>
      <div className="row wrap">
        <button className="btn small ink" onClick={() => (demonstrating ? t.stop() : show(true))}>
          {demonstrating ? (
            <>
              <Square />
              Stop
            </>
          ) : (
            <>
              <Play />
              Demonstrate
            </>
          )}
        </button>
        <button
          type="button"
          className={'chip' + (t.mode === 'jam' ? ' on' : '')}
          aria-pressed={t.mode === 'jam'}
          disabled={t.live && t.mode !== 'jam'}
          onClick={() => {
            if (t.mode === 'jam') {
              t.stop()
              return
            }
            stopSpeech()
            ui({ jamDrums: true })
            t.start({
              mode: 'jam',
              bpm: machine.tempo,
              loop: true,
              phrase: { kind: 'synth', beats: 32, hits: [] },
              ...scaleGroove(),
            })
          }}
        >
          {t.mode === 'jam' ? 'Stop beat' : 'Jam over my beat'}
        </button>
        {t.mode !== 'jam' && (
          <label className="small check">
            <input
              type="checkbox"
              checked={!!jamDrums}
              disabled={t.live}
              onChange={(e) => ui({ jamDrums: e.target.checked })}
            />
            Drums in demos and practice
          </label>
        )}
        <button className="chip" onClick={() => show(true, true)}>
          {mode === 'Chord' && !broken
            ? 'Compare a rolled chord'
            : mode === 'Short phrase' && fragment === 2
              ? 'Hear a double strike'
              : 'Compare a stiff reach'}
        </button>
        <button
          className="chip"
          onClick={() => {
            show()
            panel('camera')
          }}
        >
          <Camera />
          Check my hands
        </button>
      </div>
      <p className="micro">
        L and R mean left and right. Finger 1 is your thumb, 5 your little finger. These are suggested
        positions. Keep your wrist free and adapt the fingering to your reach. Switch on Hands above the
        OP-1 for the moving guide.
      </p>
    </div>
  )
}
export const questions = [
  'Up or down',
  'Intervals',
  'Chord color',
  'Drum voices',
  'Genre',
  'Silent space',
  'Echo a tune',
  'Echo a beat',
] as const
const choose = <T,>(a: T[]) => a[Math.floor(Math.random() * a.length)]
type Prompt = { phrase: Phrase; names: string[]; answer: number; hint: string; why: string; after: string }
export function listeningQuestion(i: number): Prompt {
  const { noteName } = currentNames()
  const root = choose([57, 60, 62, 64])
  const q = {
    phrase: notes('C . D .', 0.5),
    names: [] as string[],
    answer: 0,
    hint: '',
    why: '',
    after: '',
  }
  if (i === 0) {
    q.names = ['Up', 'Down', 'Same pitch']
    q.answer = choose([0, 1, 2])
    q.hint = 'Sing the two pitches back. Which way did the second one move?'
    const gap = [1, -1, 0][q.answer] * choose([2, 4, 5, 7])
    const n = clamp(root, LOW - Math.min(0, gap), HIGH - Math.max(0, gap))
    q.phrase.hits[0].note = n
    q.phrase.hits[1].note = n + gap
    q.why = noteName(n) + ' to ' + noteName(n + gap) + '. Hear the second sound in relation to the first.'
    q.after = 'Answer with a phrase that moves in the opposite direction.'
  } else if (i === 1) {
    q.names = ['Half step', 'Whole step', 'Major third', 'Perfect fifth', 'Octave']
    q.answer = choose([0, 1, 2, 3, 4])
    q.hint =
      'Listen to the distance between the two notes. First try singing them, then find the second note on the OP-1.'
    const gap = [1, 2, 4, 7, 12][q.answer]
    q.phrase.hits[0].note = root
    q.phrase.hits[1].note = root + gap
    q.why =
      'The jump from ' +
      noteName(root) +
      ' to ' +
      noteName(root + gap) +
      ' covers ' +
      gap +
      ' half step' +
      (gap === 1 ? '' : 's') +
      '.'
    q.after = 'Use this jump as the first two notes of a hook.'
  } else if (i === 2) {
    q.names = ['Major', 'Minor', 'Suspended 4th']
    q.answer = choose([0, 1, 2])
    q.hint = 'Listen to the middle voice between a steady bottom and top. Try humming it.'
    q.phrase = chordPhrase(root, ['Major', 'Minor', 'Sus4'][q.answer], 0, 'R', false)
    q.why = [
      'The middle note is four half steps above the root.',
      'The middle note moves one half step below its major position.',
      'The third gives way to a fourth. Try taking the middle note down one step.',
    ][q.answer]
    q.after = 'Play the same two outer notes and move the middle one.'
  } else if (i === 3) {
    q.names = ['Kick', 'Snare', 'Closed hat', 'Open hat', 'Clap']
    q.answer = choose([0, 1, 2, 3, 4])
    q.hint = 'Listen to the start and the length of each hit. Is it low, sharp, short or ringing?'
    q.phrase = drums(['K . K .', 'S . S .', 'H . H .', 'O . O .', 'C . C .'][q.answer])
    q.why = [
      'The low thud marks the ground.',
      'A pitched crack with a noisy tail.',
      'A short, bright tick.',
      'A longer metallic wash.',
      'Several tiny attacks arrive together.',
    ][q.answer]
    q.after = 'Add this sound to a groove once per bar.'
  } else if (i === 4) {
    const list = [2, 3, 1, 5]
    q.names = list.map((i) => genres[i].name)
    q.answer = choose([0, 1, 2, 3])
    q.hint =
      'Which starting pattern does this resemble? Listen for the kick spacing, where the snare falls and how the hats swing. Tempo stays fixed.'
    q.phrase = repeat(gridPhrase(makeGrid(list[q.answer])), 2)
    q.why = genres[list[q.answer]].feel
    q.after = 'Try playing only the kicks. Now make up your own variation.'
  } else if (i === 5) {
    q.names = ['Half a beat', 'One beat', 'Two beats']
    q.answer = choose([0, 1, 2])
    q.hint = 'Count the empty span just before the final low hit. Each short hat marks half a beat.'
    const gap = [0.5, 1, 2][q.answer]
    q.phrase = drums('KH H SH H KH H SH H KH H SH H KH H SH H K . . .')
    q.phrase.hits = q.phrase.hits.filter((h) => h.beat < 8 - gap || h.beat >= 8)
    q.why =
      'The last kick starts bar three. The buildup goes quiet for ' +
      q.names[q.answer].toLowerCase() +
      ' before that return.'
    q.after = 'Play that gap again on Tape. Try a different length on the second pass.'
  } else {
    q.phrase = echoPhrase(i === 6 ? 'synth' : 'drum')
    q.hint =
      i === 6
        ? 'Three or four notes from C, D, E and G. Sing the line, then copy it after the count-in.'
        : 'A one-bar beat with kick, snare and maybe a hat. Tap the rhythm on your leg, then copy it.'
    q.why = 'Listen once more with the keys visible. Where did the notes leave space?'
    q.after = 'Change the last hit to make an answer of your own.'
  }
  return q
}
export function EarLab() {
  const initial = useUI((s) => s.earTask ?? 0)
  const all = useBook((s) => s.takes)
  const [personal, select] = useState(useUI.getState().earSource ?? '')
  const source = all.find((t) => t.id === personal)
  const { take, error } = useSavedTake(source)
  const build = (i: number, takeId: string): Prompt => {
    const sample = all.find((t) => t.id === takeId)
    const prompt = listeningQuestion(i)
    if (!sample) return prompt
    const line = firstOccupiedBar(phraseFromTake(sample))
    return line
      ? {
          ...prompt,
          phrase: line,
          hint:
            'First active bar of “' +
            sample.name +
            '”. Listen to the key events on a reference sound. Then echo the rhythm and pitches. You can compare with the original recording below.',
          why: 'This was your line. Which two hits made it recognizable?',
        }
      : {
          ...prompt,
          hint: 'This recording has no playable keys to compare. Replay the original, stop it, then find one sound at a time by ear.',
        }
  }
  const [index, setIndex] = useState(initial),
    [q, setQ] = useState(() => build(initial, personal))
  const [answered, mark] = useState<number>(),
    [played, setPlayed] = useState(false)
  const [result, setResult] = useState<Score>()
  const [echoed, heardLine] = useState<boolean>()
  const [revealed, reveal] = useState(false)
  const t = useTransport(),
    echo = index >= 6
  const [offset, setOffset] = useState(0)
  const free = useMemo(() => !!source && !firstOccupiedBar(phraseFromTake(source)), [source])
  const fresh = (i: number, id = '') => {
    t.stop()
    ui({ jamPhrase: undefined, jamHidden: true })
    select(id)
    setIndex(i)
    setQ(build(i, id))
    mark(undefined)
    setPlayed(false)
    reveal(false)
    setResult(undefined)
    heardLine(undefined)
    setOffset(0)
  }
  const play = (show = false) => {
    stopSpeech()
    machine.practiceMode(q.phrase.kind)
    ui({ jamPhrase: q.phrase, jamHidden: !show })
    t.start({
      mode: 'watch',
      phrase: q.phrase,
      bpm: machine.tempo,
      click: false,
      onEnd: () => setPlayed(true),
    })
  }
  const record = (ok: boolean) => {
    if (answered !== undefined || result || revealed) return
    setBook((b) => ({ ear: { asked: b.ear.asked + 1, right: b.ear.right + Number(ok) } }))
  }
  const copy = () => {
    machine.practiceMode(q.phrase.kind)
    ui({ jamPhrase: q.phrase, jamHidden: !revealed })
    t.start({
      mode: 'play',
      phrase: q.phrase,
      bpm: machine.tempo,
      click: true,
      count: 4,
      onEnd: (score) => {
        if (score) {
          const copied = echoedPitches(q.phrase, t.played)
          heardLine(copied)
          if (t.played.length) record(copied ?? (score.steady >= score.total * 0.8 && score.extra === 0))
          setResult(score)
        }
      },
    })
  }
  useEffect(
    () => () => {
      if (transport.mode !== 'jam') transport.stop()
    },
    [],
  )
  return (
    <div className="stack">
      <div className="between wrap">
        <h3>Ear training</h3>
        <select value={index} aria-label="Listening exercise" onChange={(e) => fresh(+e.target.value)}>
          {questions.map((name, i) => (
            <option key={name} value={i}>
              {name}
            </option>
          ))}
        </select>
      </div>
      {echo && all.length > 0 && (
        <label className="field small">
          Listen and echo
          <select
            aria-label="Echo source"
            value={personal}
            onChange={(e) => {
              const next = all.find((t) => t.id === e.target.value)
              if (next) machine.setBpm(next.bpm)
              fresh(next ? (next.kind === 'drum' ? 7 : 6) : index, next?.id)
            }}
          >
            <option value="">A new one-bar phrase</option>
            {all.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name}
              </option>
            ))}
          </select>
        </label>
      )}
      <p>{q.hint}</p>
      {take && <MediaPlayer take={take} />}
      {error && <p className="error-message">{error}</p>}
      {free ? (
        <div className="tool-inset stack">
          <p className="small">
            Try it twice. First play the rhythm on a single key. Next change just one pitch. Could you sing
            the difference?
          </p>
          <button className="chip" onClick={() => fresh(index)}>
            Try a generated phrase
          </button>
        </div>
      ) : (
        <>
          <div className="row wrap">
            <button className="btn small ink" onClick={() => (t.live ? t.stop() : play(revealed))}>
              {t.live ? (
                <>
                  <Square />
                  Stop
                </>
              ) : (
                <>
                  <Headphones />
                  {played ? 'Hear again' : 'Listen'}
                </>
              )}
            </button>
            {echo ? (
              <button className="btn small primary" onClick={copy} disabled={!played || t.live}>
                Echo on keys
              </button>
            ) : (
              q.names.map((v, i) => (
                <button
                  className={'chip ' + (answered === i ? 'on' : '')}
                  key={v}
                  disabled={!played || t.live || answered !== undefined || revealed}
                  onClick={() => {
                    record(i === q.answer)
                    mark(i)
                    reveal(true)
                  }}
                >
                  {v}
                </button>
              ))
            )}
            {played && !revealed && (
              <button
                className="text-link"
                disabled={t.live}
                onClick={() => {
                  reveal(true)
                  play(true)
                }}
              >
                <Eye />
                Show me
              </button>
            )}
          </div>
          {echo && result && !t.live && (
            <>
              {echoed !== undefined && (
                <p className="small">
                  {echoed
                    ? 'You found the notes in order.'
                    : 'Hum it again and try the order of the notes slowly.'}
                </p>
              )}
              <TimingReport score={result} />
              <p className="small">
                {echoed && result.steady < result.total
                  ? 'Keep those pitches. Clap only the rhythm, then put the notes back.'
                  : feedback(result, q.phrase, 0, !revealed).text}
              </p>
            </>
          )}
          {echo && t.mode === 'play' && !revealed && <Lane phrase={q.phrase} hidden />}
          {revealed && (
            <div className="tool-inset stack">
              {!echo && (
                <h3>
                  {answered === q.answer ? 'You heard it. ' : 'Listen for this. '}
                  {q.names[q.answer]}
                </h3>
              )}
              <p className="small">{q.why}</p>
              <Lane phrase={q.phrase} offset={offset} onOffset={setOffset} />
              <p className="small">{q.after}</p>
            </div>
          )}
          {(played || revealed) && (
            <button className="text-link" onClick={() => fresh(index)}>
              Next sound
              <ArrowRight />
            </button>
          )}
        </>
      )}
    </div>
  )
}
