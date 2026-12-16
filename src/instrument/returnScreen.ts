import { recipes } from '../course/recipes'
import { type LoopSource } from '../audio/arrange'
import { type ReturnMix } from '../audio/returnMix'
import { exampleScreen } from './exampleScreen'
import { demonstrate } from './demonstration'
import { clamp } from '../lib/music'
import type { DisplayState } from './machine'

export function returnScreen(mix: ReturnMix, s: LoopSource) {
  const move = recipes.memo.moves[0]
  const base = exampleScreen({ move, gesture: demonstrate(move, 0, true), seconds: 0 })!
  const multi = mix.key === 's7'
  const grouped = mix.parts > 4
  const screen: DisplayState = { ...base, page: multi ? 'mixer' : 'tape', tab: 0, tempo: 60 / mix.unit }
  const tape = screen.tape
  tape.loop = true
  const span = mix.beats / 3
  tape.outPoint = span * mix.unit
  return (beat: number, held: boolean, live: boolean) => {
    tape.playing = live && beat >= 0 && beat < mix.beats
    tape.break = held && !multi && tape.playing
    tape.position = Math.max(0, beat % span) * mix.unit
    tape.peaks.fill(0)
    for (let track = 0; track < 4; track++) {
      const selected = track === (grouped ? 0 : mix.track)
      const down = held && (mix.remove ? selected : !selected)
      tape.volumes[track] = track >= (grouped ? 2 : mix.parts) || down ? 0 : 80
    }
    if (tape.playing)
      for (const [i, stem] of s.stems.entries()) {
        const slot = grouped ? (i === mix.track ? 0 : 1) : i
        if (!tape.volumes[slot]) continue
        const t = s.start + (tape.position % s.seconds) - (stem.offset ?? 0)
        const index = Math.round(t * stem.rate)
        let level = 0
        for (let k = index; k < index + 0.035 * stem.rate; k += 8)
          level = Math.max(level, Math.abs(stem.mono[k] ?? 0))
        tape.peaks[slot] = Math.max(tape.peaks[slot], clamp(level * (stem.gain ?? 1) * 1.7))
      }
    return screen
  }
}
