import type { Video, ClipId } from '../course/videos'
import type { JamTool } from './ui'
import { read, write } from './storage'

export function parseYoutube(input: string) {
  try {
    const u = new URL(input.trim())
    if (!['https:', 'http:'].includes(u.protocol) || u.username || u.password) return
    const host = u.hostname.replace(/^(www\.|m\.|music\.)/, '')
    if (!['youtu.be', 'youtube.com', 'youtube-nocookie.com'].includes(host)) return
    const path = u.pathname.split('/')
    const id =
      host === 'youtu.be'
        ? path[1]
        : ['live', 'embed', 'shorts'].includes(path[1])
          ? path[2]
          : u.searchParams.get('v')
    if (!id || !/^[-\w]{11}$/.test(id)) return
    const time = u.searchParams.get('t') ?? u.searchParams.get('start') ?? ''
    const parts = time.match(/^(?:(\d+)h)?(?:(\d+)m)?(?:(\d+)s?)?$/)
    const start = parts
      ? Number(parts[1] || 0) * 3600 + Number(parts[2] || 0) * 60 + Number(parts[3] || 0)
      : 0
    return { id, start: Math.min(24 * 3600, start) }
  } catch {
    return
  }
}
export function readPlaylist(input: string) {
  const found = new Map<string, { id: string; start: number }>()
  for (const raw of input.split(/\r?\n/)) {
    const line = raw.trim()
    const video = parseYoutube(line)
    const id = line.match(/^"?([\w-]{11})"?(?:,|$)/)?.[1]
    const v = video ?? (id ? { id, start: 0 } : null)
    if (v) found.set(v.id + '-' + v.start, v)
    if (found.size >= 500) break
  }
  return [...found.values()]
}
export function parseTime(input: string) {
  const match = /^(?:(\d{1,4}):([0-5]?\d)|(\d{1,5}))$/.exec(input.trim())
  if (!match) return
  const n = match[3] ? Number(match[3]) : Number(match[1]) * 60 + Number(match[2])
  return n <= 86400 ? n : undefined
}
export const changes = {
  Left: [
    'Something left',
    'Let a sound disappear in the middle. Play the same part with a new sound on the return.',
  ],
  Returned: [
    'Something returned',
    'Hold back a familiar sound. Return on one, then try returning a beat later.',
  ],
  Brighter: [
    'It got brighter',
    'Soften the top end of the middle section. Bring the brightness back with a different sound.',
  ],
  Busier: [
    'It got busier',
    'Repeat a tiny detail just before the join. Now try the same rhythm with a sound you sampled.',
  ],
  Other: ['Not sure yet', 'Try one short gap and one new answer. Which feels closer to that moment?'],
} as const
export type Change = keyof typeof changes
export type MarkedMove = {
  key: string
  title: string
  video: Video
  clipId?: ClipId
  change: Change
  time: number
  signal: string
  date: number
}
export const marks = () => read<MarkedMove[]>('videoMoves', [])
export function storeMarks(items: MarkedMove[]) {
  if (!write('videoMoves', items)) return false
  window.dispatchEvent(new Event('studio-marks'))
  return true
}
export function labForClip(id: ClipId | 'personal'): JamTool {
  const groups: Partial<Record<JamTool, string[]>> = {
    hands: ['scales', 'fingers', 'melody', 'approach', 'tips', 'strings'],
    synth: ['engines', 'effects', 'sound', 'modulators', 'drone'],
    sample: ['sampling', 'dude', 'otamatone', 'cuckoo'],
    sequence: ['sequences', 'poly', 'syncgear', 'feral', 'instinct'],
    tape: ['tape', 'utilities', 'clip'],
    arrange: ['fear', 'smooth', 'lofi', 'phrasing'],
  }
  return (Object.keys(groups).find((k) => groups[k as JamTool]?.includes(id)) as JamTool) ?? 'beat'
}
