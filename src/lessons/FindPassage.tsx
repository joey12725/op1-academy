import { useEffect, useMemo, useState } from 'react'
import { Headphones, Square } from 'lucide-react'
import { instrumentName, type MidiSong } from './midi'
import type { Location } from './locate'
import { scoreReference, section, type PartSettings } from './passage'
import { referencePart, useListen } from './listen'

// Browsing is reversible. A comparison never edits the active score,
// its companions or the selected notes. "Use" is the only commit.
export function FindPassage({
  song,
  clip,
  pick,
  choose,
}: {
  song: MidiSong
  clip: Blob
  pick: PartSettings
  choose: (next: PartSettings) => void
}) {
  const [hits, show] = useState<Location[]>()
  const [which, select] = useState(0)
  const player = useListen()
  useEffect(() => {
    show(undefined)
    select(0)
    let worker: Worker
    try {
      worker = new Worker(new URL('./locate.worker.ts', import.meta.url), { type: 'module' })
      worker.onmessage = ({ data }: MessageEvent<Location[]>) => {
        show(data)
        worker.terminate()
      }
      worker.onerror = () => {
        show([])
        worker.terminate()
      }
      worker.postMessage({ song, clip })
    } catch {
      show([])
    }
    return () => worker?.terminate()
  }, [song, clip])
  const hit = hits?.[which]
  const preview = useMemo(() => {
    if (!hit) return
    // An identifiable melody can locate a section for a drum lesson.
    // Never change the learner's selected musical role as a side effect.
    const follow =
      hit.track !== undefined && (pick.role === 'Melody' || pick.role === 'Bass' || pick.role === 'Sound')
    const next = {
      ...pick,
      first: hit.first,
      bars: hit.bars,
      track: follow ? hit.track! : pick.track,
      reduction: follow ? (hit.line ?? pick.reduction) : pick.reduction,
    }
    const { first, right, p } = section(song, next)
    const part = scoreReference(song, p, first.beat, right)
    return { next, name: instrumentName(p), audio: part ? referencePart(part) : undefined }
  }, [song, pick, hit])
  if (!hits)
    return (
      <span className="micro" role="status">
        Finding similar bars on this device…
      </span>
    )
  if (!preview || !hit)
    return (
      <span className="micro">
        No clear match in this excerpt. Move along the bar strip to look by ear.
      </span>
    )
  const { next, audio } = preview
  const end = next.first + next.bars
  const bars = next.bars === 1 ? 'bar ' + end : 'bars ' + (next.first + 1) + '–' + end
  const same =
    next.first === pick.first &&
    next.bars === pick.bars &&
    next.track === pick.track &&
    next.reduction === pick.reduction
  return (
    <section className="my-moment passage-finder" aria-label="Find the excerpt in this score">
      <div className="between wrap">
        <b>Is this the part you heard?</b>
        {hits.length > 1 && (
          <div className="row">
            {hits.map((item, i) => (
              <button
                key={i}
                type="button"
                className="chip"
                aria-pressed={which === i}
                onClick={() => {
                  player.stop()
                  select(i)
                }}
              >
                Bar {item.first + 1}
              </button>
            ))}
          </div>
        )}
      </div>
      <p className="small">
        {hit.basis === 'line' ? 'Similar melody' : 'Similar changes in the music'} · {preview.name} · {bars}
        . {hit.shift !== 0 ? 'The key may be different. ' : ''}
        {audio
          ? 'Listen for the rhythm and where the notes turn.'
          : 'Try a different instrument part here.'}
      </p>
      <div className="row wrap">
        {audio && (
          <button
            className="chip"
            type="button"
            aria-pressed={player.pair}
            onClick={() => (player.pair ? player.stop() : player.compare(clip, audio))}
          >
            {player.pair ? (
              <>
                <Square />
                Stop comparison
              </>
            ) : (
              <>
                <Headphones />
                Hear excerpt then score
              </>
            )}
          </button>
        )}
        <button
          type="button"
          className="chip"
          disabled={same}
          onClick={() => {
            player.stop()
            choose(next)
          }}
        >
          {same ? 'Selected · ' : 'Use '}
          {bars}
        </button>
      </div>
      {player.problem && <p role="alert">{player.problem}</p>}
      <small>
        Local suggestion ·{' '}
        {hit.basis === 'sound'
          ? 'Uses pitch changes from up to 12 seconds of audio.'
          : 'Follows a single line, even if the tempo changes.'}
      </small>
    </section>
  )
}
