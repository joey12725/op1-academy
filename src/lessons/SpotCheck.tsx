import { useEffect, useState } from 'react'
import { Headphones } from 'lucide-react'
import { decodePcmWave } from '../audio/files'
import { analyze } from '../audio/signal'
import { useNoteNames } from '../instrument/noteNames'
import { inspectLine } from './hearing'
import { playable, useListen } from './listen'
import { oneDifference, type Spot } from './spot'
import type { PersonalStudy } from './types'

// Work against the exact interval the learner can audition. Keep the
// result out of the saved lesson until the learner chooses an edit.
export function useSpot(study: PersonalStudy, clip?: Blob) {
  const [result, set] = useState<{ study: PersonalStudy; clip: Blob; spot: Spot }>()
  useEffect(() => {
    const { source, target } = study
    if (
      !clip ||
      study.archived ||
      study.matchedAt ||
      source.keyed ||
      target.kind !== 'synth' ||
      (source.kind !== 'youtube' && source.kind !== 'clip')
    )
      return
    let live = true
    void clip
      .arrayBuffer()
      .then((data) => {
        if (!live) return
        const audio = decodePcmWave(data)
        if (audio?.rate !== 24000) return
        const { from, to } = source.region ?? { from: 0, to: audio.mono.length / audio.rate }
        const part = audio.mono.subarray(Math.round(from * audio.rate), Math.round(to * audio.rate))
        const attacks = analyze(part, audio.rate).onsetMs.map((n) => n / 1000)
        const spot = oneDifference(target, inspectLine(part, attacks), from, to)
        if (spot) set({ study, clip, spot })
      })
      .catch(() => {}) // Unsupported reference formats still have the manual editor.
    return () => {
      live = false
    }
  }, [study, clip])
  return result?.study === study && result.clip === clip ? result.spot : undefined
}

export function SpotCheck({
  spot,
  study,
  clip,
  accept,
  close,
}: {
  spot: Spot
  study: PersonalStudy
  clip: Blob
  accept: () => void
  close: () => void
}) {
  const { label } = useNoteNames()
  const player = useListen()
  const [alternative, choose] = useState(false)
  const { index, change, proposed, before, after, region } = spot
  const was = label(study.target.hits[index].note, 'synth', true)
  const key = label(proposed.hits[index].note, 'synth', true)
  const question =
    change === 'add'
      ? 'Try adding ' + key + ' before note ' + (index + 1) + '.'
      : change === 'omit'
        ? 'Try leaving out note ' + (index + 1) + ' (' + was + ').'
        : 'Try ' + key + ' in place of ' + was + ' on note ' + (index + 1) + '.'
  const hear = (edit: boolean) => {
    if (player.pair) player.stop()
    if (!player.pair || edit !== alternative) {
      choose(edit)
      player.compare(clip, playable(edit ? after : before), region)
    }
  }
  return (
    <div className="my-stack my-sub">
      <b className="row">
        <Headphones />
        Check this spot by ear
      </b>
      <p className="small">
        {question} This is a local pitch estimate. Listen for the same shape in the clip and on the keys.
      </p>
      <div className="row wrap">
        <button
          type="button"
          className="chip"
          aria-pressed={player.pair && !alternative}
          onClick={() => hear(false)}
        >
          {player.pair && !alternative ? 'Stop current' : 'Clip → current'}
        </button>
        <button
          type="button"
          className="chip"
          aria-pressed={player.pair && alternative}
          onClick={() => hear(true)}
        >
          {player.pair && alternative ? 'Stop suggestion' : 'Clip → suggestion'}
        </button>
        <button type="button" className="btn ink small" onClick={accept}>
          Try this edit
        </button>
        <button type="button" className="mini-link" onClick={close}>
          Keep editing by hand
        </button>
      </div>
      {player.pair && (
        <span role="status" className="micro">
          {player.playing === 'clip'
            ? 'Your clip'
            : player.playing === 'pause'
              ? '…'
              : alternative
                ? 'Suggestion'
                : 'Current study'}
        </span>
      )}
      {player.problem && <p role="alert">{player.problem}</p>}
    </div>
  )
}
