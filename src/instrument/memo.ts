import type { Mix } from '../audio/engine'
import type { Quad } from './patches'

export type Memo = { mix: Mix; volumes: number[]; pans: number[] }
const average = (a: number[], b: number[]) => a.map((v, i) => (v + b[i]) * 0.5)
/** Approximate the two-button blend. Effect algorithms are discrete, so retain
 * the first algorithm instead of interpreting its parameters as another one. */
export function blendMemos(a: Memo, b: Memo): Memo {
  const together = a.mix.effect === b.mix.effect
  return {
    mix: {
      volume: (a.mix.volume + b.mix.volume) * 0.5,
      eq: average(a.mix.eq, b.mix.eq) as Quad,
      master: average(a.mix.master, b.mix.master) as Quad,
      effect: a.mix.effect,
      fxOn: a.mix.fxOn,
      fx: together ? (average(a.mix.fx, b.mix.fx) as Quad) : [...a.mix.fx],
    },
    pans: average(a.pans, b.pans),
    volumes: average(a.volumes, b.volumes),
  }
}
