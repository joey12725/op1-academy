import type { Hand } from './music'
// One-octave ascending choices, beginning at the low end of the keyboard.
// The first and last fingers are adjusted for a turn at the octave.
const standard = ['12312345', '54321321'] as const
const major = [
  standard,
  ['23123412', '32143213'],
  standard,
  ['31234123', '32143213'],
  standard,
  ['12341234', '54321321'],
  ['23412312', '43213214'],
  standard,
  ['34123123', '32143213'],
  standard,
  ['41231234', '32143213'],
  ['12312345', '43214321'],
] as const
const black = (n: number) => [1, 3, 6, 8, 10].includes(n % 12)
export function fingering(root: number, steps: number[], hand: Hand, scale: string) {
  const k = ((root % 12) + 12) % 12
  if (scale === 'Major') return Array.from(major[k][hand === 'R' ? 0 : 1], Number)
  const notes = steps.map((s) => root + s)
  if (scale === 'Chromatic') {
    return notes.map((n) => (black(n) ? 3 : black(n + (hand === 'R' ? 1 : -1)) ? 1 : 2))
  }
  if (scale === 'Natural minor' || scale === 'Harmonic minor') {
    if ([0, 2, 4, 7, 9].includes(k)) return Array.from(standard[hand === 'R' ? 0 : 1], Number)
    if (k === 11) return Array.from(hand === 'R' ? '12312345' : '43214321', Number)
    if (k === 5) return Array.from(hand === 'R' ? '12341234' : '54321321', Number)
  }
  // For modes and sparse scales, choose a comfortable set of groups. Prefer natural
  // fingers over black keys and crossings after the third or fourth finger.
  const pitches = hand === 'R' ? notes : notes.slice().reverse()
  let groups: { path: number[]; cost: number }[] = [1, 2, 3, 4].map((f) => ({
    path: [f],
    cost: black(pitches[0]) ? (f === 1 ? 12 : (f - 2) * 0.65) : f === 1 ? 0 : 5,
  }))
  for (let i = 1; i < pitches.length; i++) {
    const next: { path: number[]; cost: number }[] = []
    for (const g of groups) {
      const prev = g.path.at(-1)!
      const gap = Math.abs(pitches[i] - pitches[i - 1])
      for (let f = 1; f <= 5; f++) {
        const under = f === 1 && (prev === 3 || prev === 4 || prev === 2)
        if (!under && f <= prev) continue
        if (f === 5 && i < pitches.length - 1) continue
        let penalty = under
          ? (prev === 2 ? 4 : 1) + (gap >= 3 ? 1.5 : 0)
          : Math.abs(f - prev - (gap > 2 ? 2 : 1)) * 0.84
        if (black(pitches[i]) && (f === 1 || f === 5)) penalty += 7
        if (i === pitches.length - 1 && !black(pitches[i])) penalty += (5 - f) * 0.75
        next.push({ path: [...g.path, f], cost: g.cost + penalty })
      }
    }
    groups = next.sort((a, b) => a.cost - b.cost).slice(0, 48)
  }
  const digits = groups[0].path
  return hand === 'R' ? digits : digits.reverse()
}
