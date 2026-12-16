import type { Visuals } from './preferences'
import { body } from './layout'

// Original OP-1, manual 1.2 p.46. Model units follow the key centres.
// Adult reference lengths: Pheasant, Bodyspace (2nd ed.), table 5.1.
// The two CC0 rigs were prepared with different wrist landmarks. Rescale
// each uniformly, keeping its own proportions and phalange lengths.
export const mmPerUnit = 282 / body.w
type Size = Pick<Visuals, 'style' | 'handScale'>
export const handLength = ({ style, handScale }: Size) => ((style === 'male' ? 189 : 174) * handScale) / 100
export const rigScale = (size: Size) =>
  ((1000 / mmPerUnit) * handLength(size)) / (size.style === 'male' ? 189 : 192)
