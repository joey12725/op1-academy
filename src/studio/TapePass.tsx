import { useEffect, useMemo, useState } from 'react'
import { Cable, ChevronDown, Play, Square, Volume2 } from 'lucide-react'
import { mappedKeys, partPhrase, type TapePart } from '../course/transfer'
import { genres } from '../course/patterns'
import { machine, useMidi } from '../instrument/machine'
import { useTransport, transport } from '../lib/transport'
import { type Phrase } from '../lib/music'
import { useNoteNames } from '../instrument/noteNames'
import { panel, ui } from '../lib/ui'
import { stopSpeech } from '../lib/teacher'

export function TapePass({
  drums,
  genre,
  open,
  show,
}: {
  drums: Phrase
  genre: number
  open: boolean
  show: (v: boolean) => void
}) {
  const { label } = useNoteNames()
  const [part, pick] = useState<TapePart>('drums'),
    [bars, length] = useState(4)
  const [state, status] = useState<'idle' | 'running' | 'done'>('idle')
  const t = useTransport(),
    midi = useMidi()
  const active = !!t.options?.midiPass
  const line = useMemo(() => partPhrase(part, bars, drums, genre), [part, bars, drums, genre])
  const mapping = mappedKeys(line, midi.prefs)
  const bpm = t.options?.midiPass ? t.options.bpm : machine.tempo
  useEffect(() => {
    const stop = () => {
      if (transport.options?.midiPass) transport.stop()
    }
    const hide = () => {
      if (document.hidden) stop()
    }
    document.addEventListener('visibilitychange', hide)
    return () => {
      stop()
      document.removeEventListener('visibilitychange', hide)
    }
  }, [])
  function start() {
    const route = midi.route
    if (!route || !line.hits.length) return
    stopSpeech()
    machine.mode(line.kind, true)
    ui({ jamPhrase: line, jamHidden: false, recipe: undefined })
    status('running')
    t.start({ mode: 'watch', phrase: line, bpm, count: 4, midiPass: route, onEnd: () => status('done') })
  }
  const beat = t.beat
  return (
    <div className="stack">
      <div>
        <button
          className={'chip ' + (open ? 'on' : '')}
          aria-expanded={open}
          onClick={() => {
            if (active) t.stop()
            show(!open)
            status('idle')
          }}
        >
          <Cable />
          Play a part on my OP-1
          <ChevronDown />
        </button>
      </div>
      {open && (
        <div className="tool-inset stack tape-pass">
          <div className="between wrap">
            <strong>One pass to the instrument</strong>
            <button className="text-link" disabled={active} onClick={() => panel('connect')}>
              {midi.output
                ? (midi.output.name || 'MIDI out') + ' · Ch ' + midi.prefs.channel
                : 'Connect MIDI output'}
            </button>
          </div>
          <div className="row wrap">
            <select
              aria-label="Part for OP-1"
              value={part}
              disabled={active}
              onChange={(e) => {
                pick(e.target.value as TapePart)
                status('idle')
              }}
            >
              <option value="drums">Audible drum rows</option>
              <option value="bass">Bass · {genres[genre]?.name}</option>
              <option value="chords">C · Am · F · G</option>
            </select>
            <select
              aria-label="Length of MIDI pass"
              disabled={active}
              value={bars}
              onChange={(e) => {
                length(+e.target.value)
                status('idle')
              }}
            >
              {[1, 2, 4, 8, 16].map((n) => (
                <option key={n} value={n}>
                  {n} {n === 1 ? 'bar' : 'bars'}
                </option>
              ))}
            </select>
            <span className="micro">
              {bpm} BPM · {Math.round((bars * 240) / bpm)} s
            </span>
          </div>
          <p className="small">
            Choose{' '}
            {part === 'drums'
              ? 'Drum and a kit'
              : part === 'bass'
                ? 'Synth and a bass sound'
                : 'Synth and a polyphonic sound'}{' '}
            on the OP-1. Turn its sequencer off. With Tape stopped, try the keys below. Only notes travel
            over MIDI. The sound comes from your OP-1.
          </p>
          <div className="row wrap">
            {mapping.map((k) => (
              <button
                className="chip"
                disabled={!midi.output || active}
                key={k.note}
                onClick={() => midi.sendNote(k.note, 0.55, 0, 0.23, line.kind)}
              >
                <Volume2 />
                {label(k.note, line.kind, true)} · {k.output}
              </button>
            ))}
            {!mapping.length && <span className="small">Add a drum hit or unmute a row first.</span>}
          </div>
          {mapping.some((k) => k.collision) && (
            <p className="small">
              Two parts use the same MIDI key. Try them, then map different keys under Connect OP-1.
            </p>
          )}
          <details>
            <summary>Keep the part on real Tape</summary>
            <ol className="small">
              <li>
                Back up anything you want to keep. Tape overdubs on existing sounds and has no general undo.
              </li>
              <li>
                Match {bpm} BPM. Press Tape and select an empty stretch on T1–T4. Leave room for {bars}{' '}
                {bars === 1 ? 'bar' : 'bars'} plus a little extra. Check the record level with orange.
                Switch the loop off.
              </li>
              <li>
                Start the pass below. The four clicks play on your computer. Press REC + Play on the OP-1 on
                the next one, when the notes start. The two clocks are independent.
              </li>
              <li>
                Press Stop on the OP-1 at the end. Rewind, check the first hit, and loop it. Switch sounds
                and play your answer over the recording.
              </li>
            </ol>
          </details>
          <div className="row wrap">
            {active ? (
              <button className="btn small ink" onClick={() => t.stop()}>
                <Square />
                Stop MIDI pass
              </button>
            ) : (
              <button
                className="btn small primary"
                onClick={start}
                disabled={!midi.output || !line.hits.length}
              >
                <Play />
                Count in & send notes
              </button>
            )}
            {active ? (
              <strong className="mono">
                {beat < 0
                  ? 'Get ready · ' + (5 + Math.floor(beat)) + ' / 4'
                  : 'Bar ' +
                    (Math.floor(beat / 4) + 1) +
                    ' of ' +
                    bars +
                    ' · beat ' +
                    ((Math.floor(beat) % 4) + 1)}
              </strong>
            ) : (
              <span role="status" className="small">
                {state === 'idle'
                  ? 'Recording stays in your hands.'
                  : state === 'done'
                    ? 'Pass complete. Press Stop if Tape is recording.'
                    : 'Pass stopped. Check Tape on your OP-1.'}
              </span>
            )}
          </div>
        </div>
      )}
    </div>
  )
}
