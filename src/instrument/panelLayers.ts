import type { Pen } from './oled'
import { create } from 'zustand'
import { read, write } from '../lib/storage'

export type PanelPart = {
  name?: string
  path?: string
  kids?: PanelPart[]
  fill?: string
  stroke?: string
  weight?: number
  alpha?: number
  cap?: CanvasLineCap
  join?: CanvasLineJoin
  matrix?: [number, number, number, number, number, number]
  dash?: number[]
  hide?: boolean
}
export type PanelLibrary = Record<string, PanelPart>
const option = 'library.useDrawings'
export const useDrawings = create<{ panels: PanelLibrary; enabled: boolean }>(() => ({
  panels: {},
  enabled: read(option, true),
}))
export function setDrawings(enabled: boolean) {
  write(option, enabled)
  useDrawings.setState({ enabled })
}
type Ref = string | number | PanelPart | undefined
type Tint = string | { fill?: string; stroke?: string; alpha?: number; weight?: number }
const cached = new WeakMap<PanelPart, Path2D>()
function draw(c: Pen, p: PanelPart, ink?: Tint) {
  const held = p.matrix || p.dash || p.alpha !== undefined
  if (held) c.save()
  if (p.alpha !== undefined) c.globalAlpha *= p.alpha
  if (p.matrix) c.transform(...p.matrix)
  if (p.dash) c.setLineDash(p.dash)
  if (p.kids) {
    for (const kid of p.kids) if (!kid.hide) draw(c, kid, ink)
  } else if (p.path) {
    let path = cached.get(p)
    if (!path) {
      path = new Path2D(p.path)
      cached.set(p, path)
    }
    const fill = typeof ink === 'string' ? p.fill && ink : (ink?.fill ?? p.fill)
    const stroke = typeof ink === 'string' ? p.stroke && ink : (ink?.stroke ?? p.stroke)
    if (fill) {
      c.fillStyle = fill
      c.fill(path)
    }
    if (stroke) {
      c.lineWidth = typeof ink === 'object' ? (ink.weight ?? p.weight ?? 1) : (p.weight ?? 1)
      c.lineJoin = p.join ?? 'miter'
      c.lineCap = p.cap ?? 'butt'
      c.strokeStyle = stroke
      c.stroke(path)
    }
  }
  if (held) c.restore()
}
const names = new WeakMap<PanelPart, Map<string, PanelPart>>()
function lookup(p: PanelPart) {
  let map = names.get(p)
  if (!map) {
    const table = new Map<string, PanelPart>()
    const list = (s: PanelPart) => {
      if (s.name) table.set(s.name, s)
      s.kids?.forEach(list)
    }
    list(p)
    names.set(p, table)
    map = table
  }
  return map
}

export class Layers {
  private names: Map<string, PanelPart>
  constructor(
    readonly c: Pen,
    readonly root: PanelPart,
  ) {
    this.names = lookup(root)
  }
  part(ref: Ref) {
    return typeof ref === 'string'
      ? this.names.get(ref)
      : typeof ref === 'number'
        ? this.root.kids?.[ref]
        : ref
  }
  items(ref?: Ref) {
    return (ref === undefined ? this.root : this.part(ref))?.kids ?? []
  }
  paint(ref: Ref, ink?: Tint) {
    const p = this.part(ref)
    if (!p) return
    this.c.save()
    if (typeof ink === 'object' && ink.alpha !== undefined) this.c.globalAlpha *= ink.alpha
    draw(this.c, p, ink)
    this.c.restore()
  }
  shift(ref: Ref, x: number, y: number, ink?: Tint) {
    this.c.save()
    this.c.translate(x, y)
    this.paint(ref, ink)
    this.c.restore()
  }
  turn(ref: Ref, x: number, y: number, radians: number, ink?: Tint) {
    this.c.save()
    this.c.translate(x, y)
    this.c.rotate(radians)
    this.c.translate(-x, -y)
    this.paint(ref, ink)
    this.c.restore()
  }
}
export function sheet(c: Pen, name: string) {
  const { panels, enabled } = useDrawings.getState()
  if (!enabled) return
  const root = panels[name]
  return root && new Layers(c, root)
}
// The original glyphs share a 20 mm grid with a 30 mm baseline interval.
// Normalize their strokes once into the same ten-unit box as the built-in
// alphabet. Punctuation that has no matching glyph uses the ordinary path.
const fonts = new WeakMap<PanelPart, Map<string, Path2D>>()
function letterPaths(root: PanelPart) {
  const result = new Map<string, Path2D>()
  const grid = ['ABCDEFGHI', 'JKLMNOPQR', 'STUVXYZ01', '23456789/', '+-=*', '!?  W']
  const pitch = (72 * 20) / 25.4
  const paths = lookup(root)
  for (const [row, letters] of grid.entries())
    for (const [col, key] of Array.from(letters).entries()) {
      if (key === ' ') continue
      const ref = /[A-Z]/.test(key)
        ? key.toLowerCase()
        : '_x' + key.charCodeAt(0).toString(16).toUpperCase() + '_'
      const part = paths.get(ref)
      if (!part) continue
      const s = 10 / pitch
      const center =
        key === 'W'
          ? 4.5
          : '1I!'.includes(key)
            ? 0
            : 'AMT4'.includes(key)
              ? 3
              : 'V'.includes(key)
                ? 3.24
                : 2.5
      const out = new Path2D()
      const matrix = new DOMMatrix([s, 0, 0, s, 3 - center + 10.2 * s - 10 * col, 25 - row * 15])
      const add = (p: PanelPart) => {
        // Exclude registration rectangles around punctuation.
        if (p.path && p.stroke?.toLowerCase() !== '#ffff00') out.addPath(new Path2D(p.path), matrix)
        p.kids?.forEach(add)
      }
      add(part)
      result.set(key, out)
    }
  fonts.set(root, result)
  return result
}
export function panelLetters() {
  const { panels, enabled } = useDrawings.getState()
  if (!enabled || !panels.opfont || typeof DOMMatrix === 'undefined') return
  return fonts.get(panels.opfont) ?? letterPaths(panels.opfont)
}
