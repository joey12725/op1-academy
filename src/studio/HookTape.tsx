import { useMemo } from 'react'
import { tempoOf, type LoopSource, type Section } from '../audio/arrange'
import { ScreenLoop } from '../components/ScreenLoop'
import { encoderColors } from '../instrument/displayProtocol.mjs'
import type { ScreenSpec } from '../instrument/movie'
import { homeName } from '../course/homes'
import { cueBars, endingStart } from './workshop'

export function HookTape({ loop, sections }: { loop: LoopSource; sections: Section[] }) {
  const [start, thin, back] = sections
  const index = thin?.mute.find((i) => !start.mute.includes(i) && !back?.mute.includes(i)) ?? -1
  const color = encoderColors[index]
  const levels = useMemo<ScreenSpec>(
    () => ({
      screen: 'Levels',
      track: index + 1,
      bpm: 96,
      turn: color,
      from: 70,
      values: [70, 70, loop.stems.length > 2 ? 70 : 0, loop.stems.length > 3 ? 70 : 0],
      trace: [
        [0, 70],
        [420, 70],
        [900, 0],
        [2400, 0],
        [2920, 70],
      ],
    }),
    [color, index, loop.stems.length],
  )
  if (!loop.hook) return null
  const ending = endingStart(sections)
  const low = homeName(loop.hook.low)
  const [, leave, restore] = cueBars(sections)
  return (
    <div className="tool-inset stack hook-tape">
      <b>Play your sketch on the OP-1</b>
      <p className="small">
        The sketch lives in Academy. Back up your tape first. Set {Math.round(tempoOf(loop))} BPM on the
        OP-1 and record each part on a separate empty track. Loop the {loop.bars} bars.
      </p>
      <div className="row wrap">
        {loop.stems.map((stem, i) => (
          <span className="chip" key={i}>
            T{i + 1} · {stem.name} · {encoderColors[i]}
          </span>
        ))}
      </div>
      <p className="small">
        Play the low {low} one octave below the {low} in your three keys. Hold it for most of each bar.{' '}
        {loop.hook.recordedDrums &&
          'If the kit only exists in the browser, record its sounds into the drum sampler first.'}
      </p>
      {ending && (
        <p>
          At bar {ending}, turn down T1 with blue. Press Synth and play your new ending over the other
          parts. Stop Tape when it feels finished.
        </p>
      )}
      {color && back && loop.stems[index] && (
        <>
          <p>
            Press Mixer, then T1. Remember the {color} level for {loop.stems[index].name}. Turn it down at
            bar {leave} and bring it back at bar {restore}.
          </p>
          <details>
            <summary>Show the {color} dial in Mixer</summary>
            <p className="small">
              A short example at 96 BPM. Match the move at your tempo and return to your own level.
            </p>
            <ScreenLoop spec={levels} guide />
          </details>
        </>
      )}
    </div>
  )
}
