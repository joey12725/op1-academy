import { Parser } from 'htmlparser2'
import type { PanelPart, PanelLibrary } from './panelLayers'

// The OS drawing sheets are sets of overlapping parts, not screenshots.
// Parse only geometry from the checked local update. Nothing in the file
// becomes DOM, CSS, a URL, a font file, a script or an external resource.
export const sheets = [
  'opfont',
  'ok',
  'pattern',
  'simple',
  'endless',
  'sketch',
  'tombola',
  'tape',
  'mixer',
  'eq',
  'master',
  'album',
  'tempo',
  'signalflow',
  'micline',
  'fmpopup',
  'in',
  'adsr',
  'playmode',
  'dynaenv',
  'sampler',
  'drum2',
  'dbox',
  'drw',
  'st',
  'ftwo',
  'fm',
  'cls',
  'pls',
  'pd',
  'dsynth',
  'slump',
  'id',
  'mmmf',
  'grid',
  'delay',
  'bode',
  'mllp',
  'ptch',
  'iter',
  't10',
  'midilfo',
  'bendlfo',
  'singlelfo',
  'rndlfo',
  'cranklfo',
  'duallfo',
  'reroutelfo',
  'octave',
  'presetbrowser',
  'com',
  'clock',
  'tune',
  'help',
  'save',
  'tapeconfig',
  'rymd',
]
type Props = Record<string, string>
const pathText = /^[0-9aAcCeEhHlLmMqQsStTvVzZ.,+\-\s]*$/
function number(s: string | undefined, standard = 0) {
  const n = Number(s)
  return Number.isFinite(n) && Math.abs(n) <= 10000 ? n : standard
}
function paint(s: string | undefined) {
  if (!s) return
  if (/^#[A-Fa-f0-9]{6}$/.test(s)) return s
  return ''
}
function geometry(tag: string, p: Props) {
  const a = (key: string) => number(p[key])
  if (tag === 'path') return p.d && p.d.length < 65000 && pathText.test(p.d) ? p.d : undefined
  if (tag === 'line') return 'M' + a('x1') + ' ' + a('y1') + 'L' + a('x2') + ' ' + a('y2')
  if (tag === 'polyline' || tag === 'polygon') {
    if (!p.points || p.points.length > 65000 || !/^[0-9eE.,+\-\s]+$/.test(p.points)) return
    return 'M' + p.points.trim() + (tag === 'polygon' ? 'Z' : '')
  }
  if (tag === 'rect') {
    const x = a('x'),
      y = a('y'),
      w = a('width'),
      h = a('height')
    if (w <= 0 || h <= 0) return
    const r = Math.min(w / 2, h / 2, Math.max(a('rx'), a('ry')))
    if (!r) return 'M' + x + ' ' + y + 'h' + w + 'v' + h + 'h' + -w + 'Z'
    const corner = 'a' + r + ' ' + r + ' 0 0 1 '
    return (
      'M' +
      (x + r) +
      ' ' +
      y +
      'h' +
      (w - 2 * r) +
      corner +
      r +
      ' ' +
      r +
      'v' +
      (h - 2 * r) +
      corner +
      -r +
      ' ' +
      r +
      'h' +
      (2 * r - w) +
      corner +
      -r +
      ' ' +
      -r +
      'v' +
      (2 * r - h) +
      corner +
      r +
      ' ' +
      -r +
      'Z'
    )
  }
  if (tag === 'circle' || tag === 'ellipse') {
    const x = a('cx'),
      y = a('cy'),
      r = a('r') || a('rx'),
      t = a('r') || a('ry')
    if (r <= 0 || t <= 0) return
    const arc = 'a' + r + ' ' + t + ' 0 1 0 '
    return 'M' + (x - r) + ' ' + y + arc + 2 * r + ' 0' + arc + -2 * r + ' 0Z'
  }
}
type Brush = Pick<PanelPart, 'fill' | 'stroke' | 'weight' | 'cap' | 'join'>
export function panelSheet(data: string) {
  const root: PanelPart = { kids: [] }
  const stack: (PanelPart | undefined)[] = [root]
  let count = 0
  const parser = new Parser(
    {
      onopentag(tag, p) {
        const parent = stack.at(-1)
        if (++count > 12000 || stack.length > 60) throw Error('Unexpected screen drawing.')
        if (
          !parent ||
          !['svg', 'g', 'line', 'path', 'circle', 'ellipse', 'rect', 'polygon', 'polyline'].includes(tag)
        ) {
          stack.push(undefined)
          return
        }
        const brush: Brush = {
          fill: paint(p.fill) ?? parent.fill ?? '#000000',
          stroke: paint(p.stroke) ?? parent.stroke,
          weight: number(p['stroke-width'], parent.weight ?? 1),
          cap:
            p['stroke-linecap'] === 'round'
              ? 'round'
              : p['stroke-linecap'] === 'square'
                ? 'square'
                : parent.cap,
          join:
            p['stroke-linejoin'] === 'round'
              ? 'round'
              : p['stroke-linejoin'] === 'bevel'
                ? 'bevel'
                : parent.join,
        }
        const part: PanelPart = { ...brush }
        if (p.id && p.id.length <= 100) part.name = p.id.replaceAll('_x5F_', '_')
        if (p.opacity !== undefined) part.alpha = Math.min(1, Math.max(0, number(p.opacity, 1)))
        if (p.display === 'none') part.hide = true
        if (p.transform?.startsWith('matrix(')) {
          const m = p.transform
            .slice(7, -1)
            .trim()
            .split(/[,\s]+/)
            .map((n) => number(n))
          if (m.length === 6) part.matrix = m as PanelPart['matrix']
        }
        if (p['stroke-dasharray']) {
          const dash = p['stroke-dasharray']
            .trim()
            .split(/[,\s]+/)
            .map((n) => number(n))
          if (dash.length <= 8 && dash.every((n) => n > 0)) part.dash = dash
        }
        if (tag === 'svg' || tag === 'g') part.kids = []
        else part.path = geometry(tag, p)
        parent.kids?.push(part)
        stack.push(part)
      },
      onclosetag() {
        stack.pop()
      },
    },
    { xmlMode: true, decodeEntities: false },
  )
  parser.end(data)
  return root.kids![0]
}
export function panelLibrary(entries: Map<string, Uint8Array>) {
  const result: PanelLibrary = {}
  for (const key of sheets) {
    const svg = entries.get('content/display/' + key + '.svg')
    if (!svg || svg.length > 500000) continue
    const part = panelSheet(new TextDecoder().decode(svg))
    if (part?.kids?.length) result[key] = part
  }
  return result
}
