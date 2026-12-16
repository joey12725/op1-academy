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
  chat?: import('./fromChat').ChatExample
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
    /\b(?:(?:turn|make|create|plan|build|write|design|give|generate|save|craft|prepare)\b.{0,60}\blesson\b|(?:can i (?:have|get)|i(?:'d|’d)? (?:like|love|want|need))\b.{0,12}\blesson\b|lesson (?:on|for|about|from|based on))|^lesson\b/i.test(
      q,
    )
  const play =
    /\b(?:(?:teach|show) me(?: how to)?|(?:want to |let me |help me )?learn(?: how to)?|help me|I (?:want|would like) to|how (?:do|can) I)\s+(?:to\s+)?play(?:ing)?\s+(.+)/i.exec(
      q,
    )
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
  const subject = songSubject(q, play?.[1])
  const asked =
    lesson ||
    play ||
    /\b(?:learn|teach me|practi[cs]e|find (?:the |a )?midi|(?:show me|work on) (?:the )?(?:melody|riff|lead|hook|intro|drums?|chords?|bass(?: ?line)?) (?:from|in|of|for|to))\b/i.test(
      q,
    )
  if ((asked || explicit) && subject) return { ...seed, tab: 'song', ...subject }
  if (explicit || lesson) return { ...seed, tab: 'describe' }
}

// Keep the student's whole question in the lesson. Only the editable search
// fields are shortened here, before any catalog request has been made.
const partPrefix =
  /^(?:(?:the|a|an|main|opening|first|second|iconic|original|synth|keyboard|piano|guitar) )*(?:(?:synth|drums?|drum machine|bass|percussion|lead|melody|vocal|rhythm|chord|hi-hat|snare|kick) )?(?:melody|lead|hook|riff|line|chords?|drums?|part|parts|pattern|groove|bass ?line|bass|beat|intro|break|solo|bridge|chorus|verse|drop|ending|progression|synth|arp(?:eggio)?|instrumental) (?:from|for|to|in|of|on) /i
const requestPrefix =
  /^.*?\b(?:lesson(?: based)? (?:on|for|in|from|about|around)|teach me|show me|work on|learn(?: to play)?|practi[cs]e|play)\s+/i
const songIntro =
  /^(?:(?:the |a )?(?:song|track|tune|cover|piece) (?:called|named|of)|(?:the|a) (?:song|track|tune|cover|piece))\s+/i
const followup =
  /(?:[.!?]\s+(?=(?:can|i|we|let|could|focus|start|please|show|use|try|then|and|teach)\b)|\s+(?=and (?:make|create|give|build|teach|show|find|learn|then|start|help)\b|(?:starting|start|begin|beginning) with\b|with (?:just|only|a beginner|a simple|no |an easier)\b|(?:with (?:an? )?)?focus(?:ed|ing)? on\b)|[,:]\s*(?=especially\b|(?:the )?(?:bass|drums?|melody|chords?|intro|chorus)\b|please\b|(?:i |can |could |show |teach |make |focusing |for |starting )))/i
const gear =
  /\s+(?:(?:on|for|using|with) (?:my |the |an )?(?:original )?(?:teenage engineering )?op[ ‑–-]?1|(?:on|using|with) (?:the |an? )?(?:endless|finger|pattern|sketch|tombola|arpeggio)(?: sequencer)?|please|for (?:an? )?(?:complete |total )?beginners?|at \d{2,3}\s*bpm)(?:[.?!]|$|,|\s+(?:and |please))/i
const technique =
  /\b(?:major|minor|scales?|staccato|legato|octaves?|again|this|that|slower|swing|steps?|accents?|song|chops?|grooves?|sound|hands?|build|create|make|drops?|arrange(?:ment)?|riffs?|pentatonic|melody|phrases?|chords?|beats?|jam|drums?|bass|arpeggios?|notes?|rhythms?|faster|time|music|keys?|synth|sampl(?:es?|ing|er)|tape|op.?1|sequencers?|pattern|triplets?|eighths?|sixteenths?|syncopation|polyrhythms?|piano|keyboards?|guitar|ear training|dynamics|meter|velocity|finger(?:s|ing)?|properly|better|smoothly|evenly|quietly|loudly|together|alone|left|right|backbeats?|timing|tempo|bpm|tutorial|program|soundtrack|exercise|help|writing|intervals?|inversions?|modes?|harmony|transitions?|synthesis|improvis(?:e|ation)|technique|fills?|loops?|exercises?|house|techno|trance|jazz|blues|disco|rock music|dubstep|trap|shuffle|fast|slow|buzz|funk|hip[- ]?hop|lessons?|warm[- ]?ups?)\b/i
function songSubject(question: string, playing?: string) {
  const q = question.replace(/\s+/g, ' ').trim()
  const midi = /\b(?:midi(?: file)?|sheet music|score) (?:of|to|for)\s+(.+)/i.exec(q)
  const body = (midi?.[1] ?? playing ?? q.replace(requestPrefix, '')).replace(/\s+/g, ' ').trim()
  let value = body.replace(/^(?:how to |to )?play(?:ing)?\s+/i, '')
  const part = value.match(partPrefix)?.[0]
  if (part) value = value.slice(part.length)
  else if (
    /\b(?:song|tune|track|bass(?: ?line)?|hook|melody|beat|riff|drums?) (?:just )?like /i.test(value)
  )
    value = value.replace(/^.*?\blike /i, '')
  const named = songIntro.test(value)
  value = value.replace(songIntro, '').replace(/^(?:called|named)\s+/i, '')
  // A quoted sound inside a creative brief ("chop the 'shh'...") is
  // not a song credit. Only accept quotes at the start of the subject.
  const quoted = /^(?:[“"]([^”"]{1,140})[”"]|['‘](.{1,140}?)['’](?=\s|[.?!,]|$))/.exec(value)
  const quote = quoted?.[1] ?? quoted?.[2]
  const rest = quoted ? value.slice(quoted[0].length) : value
  const short = rest
    .split(followup, 1)[0]
    .split(gear, 1)[0]
    .replace(/\s*\((?:drums?|bass(?:line)?|melody|lead|chords?|piano|intro|chorus|hook)\)\s*[?!.]?$/i, '')
    .trim()
  // Quoted titles can themselves contain "by" or an artist-like dash.
  const words = cleanTitle(quote ? 'Title ' + short : short)
  const by = words.match(
    /^(.+)\s+by\s+(?!me$|ear\b|hand\b|myself\b|feel\b|changing\b|playing\b|adding\b|listening\b)(.+)$/i,
  )
  const dash = words.match(/^(.+?)\s+[-—–]\s+(.+)$/)
  const possessive =
    by || dash || quote ? undefined : words.match(/^(.{2,70}?)['’]s\s+([“"]?[\p{Lu}\d].*)$/u)
  const title = cleanTitle(quote ?? by?.[1] ?? dash?.[2] ?? possessive?.[2] ?? words)
  const artist = cleanTitle(by?.[2] ?? dash?.[1] ?? possessive?.[1] ?? '')
  if (
    !title ||
    /^(?:a song|my song|this song|my own song|something|anything|one of those|a piece)$/i.test(title)
  )
    return
  if (
    !quote &&
    !artist &&
    /^(?:it|that|this|one|me|you|my|that part|your last (?:reply|example|answer))$/i.test(title)
  )
    return
  if (named && !quote && !artist && /^(?:with|that|about|in|for|using|where|on|from)\b/i.test(title)) return
  if (
    !by &&
    !dash &&
    !possessive &&
    !midi &&
    /^(?:this|that|my|the last|a previous|an earlier|our)\b/i.test(title) &&
    /\b(?:we|just|played|sent|made|shared|earlier|above|before|you|discussed)\b/i.test(title)
  )
    return
  if (quote && /^\s*(?:from|in|using|with)\s+(?:a |the |an |my )/i.test(rest)) return
  const explicit = !!(by || dash || possessive || midi || named)
  const quotedSong =
    !!quote && !/^(?:the )?(?:money beat|kick|snare|triplets?|[a-g]#? (?:major|minor))$/i.test(quote)
  const capital = /^[\p{Lu}\d]/u.test(title)
  const direct = !!playing || part || /\bteach me\s+/i.test(q)
  const likely =
    (direct || capital) &&
    title.split(/\s+/).length <= 9 &&
    !/^(?:my|this|that|these|some|it|more|what|where|which|how|your|in|with|over|by|using|on|from|why|to|through|something|anything|about|everything about|and|just|for|without|into|another|our|playing|writing|making|designing|faster|back)\b/i.test(
      title,
    ) &&
    (!/^(?:a|an|the)\b/i.test(title) || /^(?:A|An|The)\s+[\p{Lu}\d]/u.test(title) || part) &&
    (!technique.test(title) ||
      title === 'Time' ||
      (part &&
        capital &&
        title.split(' ').length === 1 &&
        !/^(?:chords?|piano|guitar|drums?|scales?)$/i.test(title)))
  if (!explicit && !quotedSong && !likely) return
  const focus =
    part &&
    /\b(?:lead|riff|melody|vocals?|hook|bass(?:line)?|drums?|beat|rhythm|chords?|percussion|snare|kick|hi-hat|drop)\b/i.test(
      part,
    )
      ? part
      : undefined
  return {
    title: title.slice(0, 140),
    artist: artist.slice(0, 100),
    ...(focus ? { role: roleFrom(focus) } : {}),
  }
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
