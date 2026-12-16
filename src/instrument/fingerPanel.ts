import { LOW, mod } from '../lib/music'
import { type Layers } from './panelLayers'
import { blue, green, white, red, text } from './oled'

export type FingerMotion = { tick: number; phase: number; strike: number; notes: number[]; next: number[] }
function kit(a: Layers, right: boolean, p?: FingerMotion) {
  const parts = a.items(right ? 'drumb' : 'druma')
  const c = a.c
  const id = right ? 'b' : 'a'
  const notes = p?.notes.map((n) => mod(n - LOW, 12)) ?? []
  const attack = p?.strike ?? 0,
    contact = attack > 0.105
  const nod = p ? Math.sin(((p.tick + p.phase) * Math.PI) / 2) : 0
  // Each side includes six facial poses, two raised arms, and individual
  // impact poses for snare, toms, cymbals and kick. Keep the two clocks
  // independent, including when one player is waiting to replace another.
  const face = !p ? 6 : contact && notes.length > 1 ? 4 : contact ? 5 : nod < -0.35 ? 1 : nod > 0.35 ? 3 : 2
  c.save()
  c.translate(right ? -2 : 4, -1)
  a.shift(parts[face], 0, 2 * nod + 1.6 * attack)
  const down = contact ? notes.filter((n) => n > 1) : []
  const left = down.filter((n) => [2, 4, 6, 8, 9, 10].includes(n))
  const rightHits = down.filter((n) => !left.includes(n))
  if (!left.length) a.shift(parts[16], 0, 2 * nod)
  if (!rightHits.length) a.shift(parts[20], 0, -2 * nod)
  for (const i of [17, 18, 26, 24, 0, 21, 22, 23, 25, 19]) {
    const amount =
      (i === 19 && notes.includes(8)) || (i === 25 && notes.includes(9)) || (i === 0 && notes.includes(2))
    a.shift(parts[i], 0, amount ? attack * 1.8 : 0)
  }
  if (contact) {
    for (const n of new Set(notes.filter((n) => n < 2))) a.paint(id + 'd' + n)
    for (const n of [left[0], rightHits[0]])
      if (n !== undefined) {
        if (n === 10) {
          a.paint(parts[right ? 30 : 28])
          continue
        }
        a.shift(id + 'd' + n, 0, (attack - 1) * 3.5)
      }
  }
  c.restore()
}
function keys(a: Layers, right: boolean, p: FingerMotion | undefined, octave: number) {
  const items = a.items('synth')
  const c = a.c
  const bob = p ? Math.sin(((p.tick + p.phase) * Math.PI) / 2) * 1.6 : 0
  const notes = p?.notes.map((n) => mod(n - LOW, 12)).sort((a, b) => a - b) ?? []
  const strike = p?.strike ?? 0
  const at = right ? 196 : 0
  c.save()
  c.translate(0, 3)
  a.paint(items[+right])
  c.save()
  c.translate(0, bob + strike)
  for (let i = right ? 47 : 27; i < (right ? 68 : 47); i++) a.paint(items[i])
  if (!right) a.paint(items[76])
  c.restore()
  for (let i = 0; i < 12; i++) {
    const hit = notes.includes(i) && strike > 0.1
    a.shift((right ? 'b' : 'a') + 'k' + i, 0, hit ? 1.4 : 0, hit ? green : white)
  }
  a.paint(items[right ? 78 : 77])
  const lo = notes[0],
    hi = notes.at(-1)
  for (const side of [0, 1]) {
    const id = 'h' + (right ? 'b' : 'a') + (side ? 'r' : 'l')
    const key = side === 0 ? lo : hi
    if (key === undefined || strike < 0.09 || (hi === lo && side !== +(lo >= 6))) {
      a.shift(id + 'u', 0, side ? bob : -bob)
    } else {
      const x = at + 17 + key * 8.16
      a.shift(id + 'd', x - at - 16, 2 * (strike - 1))
    }
  }
  if (octave && Math.sign(octave) === (right ? -1 : 1)) {
    text(c, (octave > 0 ? '+' : '') + octave, right ? 221 : 96, 125, 9, green, 'center', 17)
  }
  c.restore()
}
export function panelPlayers(
  a: Layers,
  drums: boolean,
  side: number,
  p: FingerMotion | undefined,
  octave: number,
) {
  if (drums) kit(a, !!side, p)
  else keys(a, !!side, p, octave)
}
export function fingerGrid(
  a: Layers,
  grid: { notes: number[] }[],
  size: number,
  cursor: number,
  swing: number,
  selected: number,
  playing: number[],
  chosen: number[],
  direction: number,
  hold: boolean,
  shift: boolean,
  active: boolean,
  takingOverOnRight: boolean,
) {
  // Background cells, hit marks and cursor are separate shapes.
  a.paint(1)
  for (let i = 0; i < 32; i++) {
    if (i >= size) a.paint('g' + i + 'bg', '#23243b')
    if (grid[i]?.notes.length) a.paint('x' + i, i < size ? white : '#5a5680')
  }
  a.paint('g' + cursor)
  const markers = a.items('swing')
  if (swing !== 50 || shift) {
    a.paint(markers[0])
    a.paint(markers[1])
  }
  a.shift(markers[2], (swing - 50) * 1.45, 0)
  if (direction === 1) {
    const arrows = a.items('replace')
    for (let i = 0; i < 7; i++) a.paint(arrows[i])
    a.paint(takingOverOnRight ? 'right' : 'left')
  } else a.paint(direction === 0 ? 'join' : 12)
  const piano = a.items('keys')
  for (let i = 7; i < piano.length; i++) a.paint(piano[i], blue)
  for (let i = 0; i < 7; i++) {
    const bank = 7 * Math.floor(selected / 7) + i
    const k =
      bank === selected ? white : playing.includes(bank) ? green : chosen.includes(bank) ? red : blue
    a.paint('p' + i, k)
  }
  if (shift) a.paint('rubber')
  if (hold) a.paint('hold')
  if (selected >= 7 || (active && chosen.some((k) => k >= 7))) a.paint('octhigh', blue)
  if (!active && selected < 7 && shift) a.paint('octlow', blue)
  if (shift && selected >= 7) a.paint('octdown')
  else if (shift) a.paint('octup')
}
