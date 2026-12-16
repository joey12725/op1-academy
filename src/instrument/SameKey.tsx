import { pitchClasses, mod } from '../lib/music'
import { namesFor, otherKey } from './noteNames'
import { useVisual, visual } from './preferences'

// Keep a teacher's original words visible. A mismatch is an opportunity
// to teach enharmonic equivalents without silently changing a saved lesson.
export function SameKey({ text, note }: { text?: string; note?: number }) {
  const accidentals = useVisual((v) => v.accidentals)
  const other = accidentals === 'flat' ? 'sharp' : 'flat'
  const match = text ? otherKey(text, accidentals) : undefined
  const index = match?.index ?? (note === undefined ? -1 : mod(note, 12))
  if (index < 0 || !pitchClasses[index].includes('♯')) return null
  const written = namesFor({ accidentals: other }).noteName(index, false)
  const shown = namesFor({ accidentals }).noteName(index, false)
  return (
    <div className="same-key small">
      <span>
        <b>{written}</b> and <b>{shown}</b> share one key.
      </span>
      <button type="button" className="mini-link" onClick={() => visual({ accidentals: other })}>
        {other === 'flat' ? 'Use flats' : 'Use sharps'}
      </button>
    </div>
  )
}
