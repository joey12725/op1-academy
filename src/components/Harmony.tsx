import { Headphones, Square } from 'lucide-react'
import { changes, chordAt } from '../course/harmony'
import { useTransport } from '../lib/transport'
import { machine } from '../instrument/machine'
import { stopSpeech } from '../lib/teacher'
import { useCapture } from '../audio/record'
import { useNoteNames } from '../instrument/noteNames'

export function Harmony({ practice = false }: { practice?: boolean }) {
  const { noteName } = useNoteNames()
  const t = useTransport(),
    cap = useCapture()
  const active = t.options?.backing === 'chords' && t.beat >= 0
  const sounding = active ? chordAt(t.beat + (t.options?.chordOffset ?? 0)) : -1
  const jamming = t.options?.mode === 'jam' && t.options.loop && active
  const jam = () => {
    if (t.live) {
      t.stop()
      return
    }
    stopSpeech()
    t.start({
      mode: 'jam',
      phrase: { hits: [], kind: 'synth', beats: 8 },
      bpm: machine.tempo,
      loop: true,
      backing: 'chords',
    })
  }
  return (
    <div className="harmony stack">
      <div className="chord-strip">
        {changes.map((c, i) => (
          <div key={i} className={sounding === i ? 'sounding' : ''}>
            <strong>{c.name}</strong>
            <span>{c.notes.map((n) => noteName(n, false)).join(' · ')}</span>
          </div>
        ))}
      </div>
      {practice && (
        <div className="row wrap">
          <button className="chip" onClick={jam} disabled={cap.busy || (t.live && !jamming)}>
            {jamming ? (
              <>
                <Square />
                Stop chords
              </>
            ) : (
              <>
                <Headphones />
                Loop chords
              </>
            )}
          </button>
          <span className="small">
            Two beats each. Hold E across the changes. Where does it rub? Try F for the third chord and D
            for the last.
          </span>
        </div>
      )}
    </div>
  )
}
