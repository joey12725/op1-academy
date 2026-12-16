import { useEffect, useState, useRef } from 'react'
import { ArrowRight, Headphones, Repeat2, Square } from 'lucide-react'
import type { Focus, Prepared } from './author'
import type { ExcerptData } from './media'
import { useListen } from './listen'

const evidence = { heard: 'Heard', seen: 'Seen in stills', both: 'Heard and seen' }
const when = (item: Focus) => item.from.toFixed(2) + '–' + item.to.toFixed(2) + ' s'

export function FocusChoice({
  input,
  choices,
  choose,
  open,
}: {
  input: Prepared
  choices: Focus[]
  choose: (f: Focus) => void
  open: (value: boolean) => void
}) {
  const [chosen, pick] = useState<Focus>()
  const [preview, set] = useState<ExcerptData>()
  const [problem, report] = useState('')
  const current = useRef<AbortController>(undefined)
  const player = useListen()
  const area = useRef<HTMLElement>(null)
  useEffect(() => {
    if (chosen) area.current?.scrollIntoView({ block: 'center' })
  }, [chosen, preview])
  useEffect(
    () => () => {
      current.current?.abort()
      open(false)
    },
    [open],
  )
  const listen = (f: Focus) => {
    if (input.preview) player.play('moment', input.preview, f, 3)
  }
  const inspect = async (f: Focus) => {
    if (!input.narrow) return
    const controller = new AbortController()
    current.current?.abort()
    current.current = controller
    open(true)
    pick(f)
    set(undefined)
    report('')
    listen(f)
    try {
      const clip = await input.narrow(f, controller.signal)
      if (!controller.signal.aborted) set(clip)
    } catch {
      if (!controller.signal.aborted)
        report('Could not open this moment. Try another or trim the excerpt yourself.')
    }
  }
  const back = () => {
    current.current?.abort()
    player.stop()
    pick(undefined)
    open(false)
  }
  if (!chosen)
    return (
      <div className="my-results">
        {choices.map((s, i) => (
          <button type="button" key={i} onClick={() => void inspect(s)}>
            <b>{s.role}</b>
            <span>
              {s.idea}
              <small>
                {evidence[s.basis]} · {when(s)} in your excerpt
              </small>
            </span>
            <Headphones />
          </button>
        ))}
      </div>
    )
  const playing = player.playing === 'moment'
  const seconds = chosen.to - chosen.from
  const stills = preview?.frames ?? []
  const nearest = playing
    ? stills.reduce(
        (near, f, i) =>
          Math.abs(f.seconds - player.fraction * seconds) <
          Math.abs(stills[near].seconds - player.fraction * seconds)
            ? i
            : near,
        0,
      )
    : -1
  return (
    <section ref={area} className="my-moment my-stack" aria-label="Check this moment">
      <div className="between wrap">
        <strong>Is this the moment?</strong>
        <small>
          {when(chosen)} · {evidence[chosen.basis]}
        </small>
      </div>
      <p>{chosen.idea}</p>
      {stills.length > 0 && (
        <div className="moment-stills">
          {stills.map((f, i) => (
            <img
              alt={'Still at ' + f.seconds.toFixed(2) + ' s'}
              src={f.url}
              key={i}
              className={nearest === i ? 'current' : ''}
            />
          ))}
        </div>
      )}
      {preview?.issue && <small>{preview.issue}</small>}
      {problem && <span role="alert">{problem}</span>}
      {player.problem && <span role="alert">{player.problem}</span>}
      <progress aria-label="Moment playback" value={playing ? player.fraction : 0} max={1} />
      <div className="row wrap">
        <button type="button" className="chip" onClick={() => listen(chosen)}>
          {playing ? (
            <>
              <Square /> Stop loop
            </>
          ) : (
            <>
              <Repeat2 /> Hear three times
            </>
          )}
        </button>
        <button type="button" className="mini-link" onClick={back}>
          Try another
        </button>
        <button
          type="button"
          className="btn ink"
          disabled={!preview}
          onClick={() => {
            if (!preview) return
            player.stop()
            open(false)
            input.confirm?.(chosen, preview)
            choose(chosen)
          }}
        >
          Use this moment <ArrowRight />
        </button>
      </div>
      <p className="small">
        Check this shorter selection before sending it. Your original recording stays here.
      </p>
    </section>
  )
}
