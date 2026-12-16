import type { PartRole } from './midi'
import type { LessonSource } from './types'
import type { Take } from '../audio/record'

export type BuilderTab = 'describe' | 'song' | 'video'
export type RequestSeed = {
  tab: BuilderTab
  question: string
  role: PartRole
  title?: string
  artist?: string
  link?: string
  videoTitle?: string
  bookmark?: LessonSource['bookmark']
  source?: LessonSource
  take?: Take
  savedBars?: { record: import('./types').PersonalStudy; track: number }
}
const youtube =
  /\b(?:(?:https?:)?\/\/)?(?:(?:m|music|www)\.)?(?:youtube(?:-nocookie)?\.com\/(?:watch\?[^\s<>"']+|(?:shorts|live|embed)\/[\w-]{11}[^\s<>"']*)|youtu\.be\/[\w-]{11}[^\s<>"']*)/i
export function readTime(value: string) {
  const s = value.trim()
  if (/^\d{1,4}(?::[0-5]?\d){0,2}(?:\.\d+)?$/.test(s))
    return s.split(':').reduce((n, v) => n * 60 + Number(v), 0)
  const m = s.match(/^(?:(\d+)h)?(?:(\d+)m)?(?:(\d+(?:\.\d+)?)s?)?$/i)
  if (!m || !s) return
  return +(m[1] || 0) * 3600 + +(m[2] || 0) * 60 + +(m[3] || 0)
}
export function youtubeLink(text: string) {
  const hit = text.match(youtube)?.[0]?.replace(/[\].,!?)]*$/, '')
  if (!hit) return
  try {
    const u = new URL('https://' + hit.replace(/^(?:https?:)?\/\//i, ''))
    if (!/^(?:(?:m|www|music)\.)?(?:youtube(?:-nocookie)?\.com|youtu\.be)$/.test(u.hostname)) return
    const id = u.pathname === '/watch' ? u.searchParams.get('v') : u.pathname.split('/').pop()
    if (!id || !/^[\w-]{11}$/.test(id)) return
    const raw = u.searchParams.get('t') || u.searchParams.get('start') || u.hash.replace(/^#(?:t=)?/, '')
    const at = readTime(raw) ?? 0
    return { id, at: Math.min(360000, at), address: videoURL(id, at) }
  } catch {
    return
  }
}
export const videoURL = (id: string, at = 0) =>
  'https://www.youtube.com/watch?v=' + id + (at ? '&t=' + Math.floor(at) + 's' : '')
export const removeLinks = (q: string) =>
  q
    .replace(new RegExp(youtube, 'gi'), '')
    .replace(/https?:\/\/\S+/gi, '')
    .trim()
    .slice(0, 2200)
export function roleFrom(text: string): PartRole {
  const focus = text.replace(/\b(with|against|over|after)\b.+$/i, '')
  const primary = (words: string): PartRole | undefined => {
    if (/\b(?:melody|lead line|lead part|hook)\b/i.test(words)) return 'Melody'
    if (/\b(?:bass(?:line|lines)?|sub.?bass)\b/i.test(words)) return 'Bass'
    if (/\b(?:drum(?:s|ming)?|percussion|percussive|kits?|kick|backbeat|snare|hi.?hats?)\b/i.test(words))
      return 'Drums'
    if (/\b(?:chords?|harmony|voicings?)\b/i.test(words)) return 'Chords'
    if (/\b(?:sections?|drops?|arrange(?:ment)?|build.?up|transitions?|energy curves?)\b/i.test(words))
      return 'Arrangement'
    if (/\b(?:sampl(?:e|ing|er)|sound design|patch|preset|filter|envelope|sound)\b/i.test(words))
      return 'Sound'
  }
  return (
    primary(focus) ?? primary(text) ?? (/\b(?:beats?|groove|rhythms?)\b/i.test(focus) ? 'Drums' : 'Melody')
  )
}
const cleanTitle = (s: string) =>
  s
    .trim()
    .replace(/^[“"']|[”"'.?!]+$/g, '')
    .trim()
export function catalogLink(text: string) {
  for (const [raw] of text.matchAll(/https?:\/\/[^\s<>"']+/gi)) {
    try {
      const url = new URL(raw.replace(/[.,!?\]]+$/, ''))
      if (url.username || url.password || url.port) continue
      const host = url.hostname.replace(/^www\./, '')
      const path = url.pathname.replace(/\/$/, '').slice(1)
      if (host === 'onlinesequencer.net' && /^[1-9]\d{0,8}$/.test(path) && +path <= 100000000)
        return {
          address: 'https://onlinesequencer.net/' + path,
          ref: { kind: 'score' as const, id: +path },
        }
      if (host === 'bitmidi.com' && /^[a-z0-9][a-z0-9_()-]{0,230}-(?:mid|midi|kar)$/i.test(path))
        return { address: 'https://bitmidi.com/' + path, ref: { kind: 'bitmidi' as const, page: path } }
    } catch {
      continue
    }
  }
}
export function lessonRequest(text: string, explicit = false): RequestSeed | undefined {
  const link = youtubeLink(text),
    score = catalogLink(text)
  const q = removeLinks(text)
  const role = roleFrom(q)
  const seed = { role, question: q }
  const lesson =
    /\b(?:(?:make|create|plan|build|write|design|give|generate|save|craft|prepare)\b.{0,60}\blesson\b|(?:can i (?:have|get)|i(?:'d|’d)? (?:like|want|need))\b.{0,12}\blesson\b|lesson (?:on|for|about|from|based on))|^lesson\b/i.test(
      q,
    )
  const play =
    /\b(?:(?:teach|show) me(?: how to)?|(?:want to |let me |help me )?learn(?: how to)?|help me|I (?:want|would like) to|how (?:do|can) I)\s+(?:to\s+)?play(?:ing)?\s+(.+)/i.exec(
      q,
    )
  const music = /\b(?:midi (?:of|to|for)|track by|tune by|a cover of|the song|song called)\b/i.test(q)
  if (
    score &&
    (explicit || !q || lesson || play || /\b(teach|learn|play|study|use|break down|practice)\b/i.test(q))
  )
    return {
      ...seed,
      tab: 'song',
      title: score.address,
      bookmark: link ? { video: link.id, at: link.at } : undefined,
    }
  if (
    link &&
    (explicit || !q || lesson || play || /\b(teach|learn|play|recreate|break down|practice)\b/i.test(q))
  )
    return { ...seed, tab: 'video', link: link.address }
  let what = cleanTitle(
    play?.[1] ??
      q.replace(
        /^.*?\b(?:lesson(?:\s+based)?\s+(?:on|for|in|from|about)(?:\s+(?:how to )?(?:playing|play))?|teach me|show me|learn to play|learn|play)\s+/i,
        '',
      ),
  )
  what = what
    .replace(
      /^(?:(?:the|a) )?(?:(?:melody|hook|riff|chords?|drums?|drum part|bass ?line|bass|beat|intro) (?:from|for|to|in|of|on) )?(?:(?:the |a )?(?:song|track|tune) )?/i,
      '',
    )
    .replace(/\s+(?:on (?:my |the |an )?op[ -]?1|please)(?:[.?!]|$)/i, '')
    .trim()
  what = what
    .replace(
      /^(?:find|get|look up|search for)?\s*(?:the |a )?(?:midi|music|a lesson) (?:to|of|for|about)\s+/i,
      '',
    )
    .replace(/^(?:song )?called\s+/i, '')
  const split = what.match(/^(.+?)\s+by\s+(?!ear\b|hand\b|myself\b|changing\b|playing\b|adding\b)(.+)$/i)
  const dash = what.match(/^(.+?)\s+[-—–]\s+(.+)$/)
  const quote = q.match(/[“"]([^”"]{2,100})[”"]/)
  const asked =
    lesson ||
    play ||
    /\b(?:learn|teach me|practice|find (?:the |a )?midi|show me (?:the )?(?:melody|riff|drums?|chords?|bass ?line) (?:from|in|of|for))\b/i.test(
      q,
    )
  const likely = askSong(what, !!play || /^[\p{Lu}\d]/u.test(what))
  if ((asked || explicit) && (music || quote || split || dash || likely) && what) {
    const title = cleanTitle(quote?.[1] ?? split?.[1] ?? dash?.[2] ?? what).slice(0, 140)
    const artist = cleanTitle(split?.[2] ?? dash?.[1] ?? '').slice(0, 100)
    return { ...seed, tab: 'song', title, artist }
  }
  if (explicit || lesson) return { ...seed, tab: 'describe' }
}
function askSong(name: string, play: boolean) {
  return (
    play &&
    name.split(/\s+/).length <= 8 &&
    !/^(?:a|an|my|the|this|that|these|some|it|more)\b/i.test(name) &&
    !/\b(?:major|minor|scales?|staccato|legato|octaves?|again|this|that|slower|swing|steps?|accents?|song|chops?|grooves?|sound|hands?|build|create|make|drops?|arrange|riffs?|pentatonic|melody|phrases?|chords?|beats?|jam|drums?|bass|arpeggios?|notes?|rhythm|faster|slower|time|music|keys?|hands?|synth|samples?|tape|op.?1|sequencer|pattern)\b/i.test(
      name,
    )
  )
}
// A search suggestion, never music evidence. Strip only common video
// descriptors. Keep e.g. artist credits and parenthesized song subtitles.
export function scoreFromVideo(
  title: string,
  request: string,
  role: PartRole,
  video: string | undefined,
  at: number,
): RequestSeed {
  const explicit = lessonRequest(removeLinks(request))
  const cleaned = title
    .replace(
      /\s*[[(](?=[^\])]*(?:official|video|remaster(?:ed)?|lyric|live at|audio|4K|HD|visuali[sz]er))[^\])]*[\])]/gi,
      ' ',
    )
    .replace(/\s+\|\s+.*$/, '')
    .replace(/\s+/g, ' ')
    .trim()
  const split = cleaned.match(/^(.{1,100}?)\s+[-–—]\s+(.+)$/)
  const named = explicit?.tab === 'song' && !!explicit.artist
  return {
    tab: 'song',
    role,
    question: removeLinks(request),
    artist: (named ? explicit.artist : (split?.[1] ?? ''))?.slice(0, 100),
    title: (named ? explicit.title : (split?.[2] ?? (cleaned || explicit?.title || '')))?.slice(0, 140),
    link: video ? videoURL(video, at) : undefined,
    videoTitle: title.slice(0, 190),
    bookmark: video ? { video, at } : undefined,
  }
}
