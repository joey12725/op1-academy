import { Parser } from 'htmlparser2'
import { z } from 'zod'
import { PublicError } from './local.mjs'

// Never accept a URL from chat, a provider, a MIDI title or an API result.
// Both network origins and their paths are fixed here.
const search = z
  .object({ title: z.string().trim().min(1).max(140), artist: z.string().trim().max(100).default('') })
  .strict()
const id = z.int().min(1).max(100000000)
const midiOrigin = 'https://bitmidi.com'
export const maxSongBytes = 4 * 1024 * 1024
const unavailable = () =>
  new PublicError(
    502,
    'The catalog did not respond. Try again, import a MIDI file or describe the part to Astra.',
  )
async function read(url, limit, signal, request) {
  const deadline = AbortSignal.timeout(14000)
  try {
    const res = await request(url, {
      signal: signal ? AbortSignal.any([signal, deadline]) : deadline,
      redirect: 'error',
      credentials: 'omit',
      headers: { 'User-Agent': 'OP1Academy/1.0 (+https://github.com/joey12725/op1-academy)' },
    })
    if (!res.ok || !res.body || Number(res.headers.get('content-length')) > limit) {
      await res.body?.cancel()
      throw unavailable()
    }
    const blocks = []
    let size = 0
    for await (const block of res.body) {
      size += block.length
      if (size > limit) throw unavailable()
      blocks.push(block)
    }
    return Buffer.concat(blocks, size)
  } catch {
    throw unavailable()
  }
}
async function metadata(url, signal, request) {
  const data = await read(url, 800000, signal, request)
  try {
    return JSON.parse(data.toString('utf8'))
  } catch {
    throw unavailable()
  }
}
function printable(text) {
  return typeof text === 'string'
    ? text
        .replace(/[\u0000-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]/g, ' ')
        .trim()
        .slice(0, 220)
    : ''
}
const normal = (s) =>
  printable(s)
    .normalize('NFKD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim()
function similarity(title, name) {
  if (!title) return 0
  if (title === name) return 1
  if ((' ' + name + ' ').includes(' ' + title + ' ')) return 0.97
  const t = title.replaceAll(' ', '')
  if (t.length > 3 && name.replaceAll(' ', '').includes(t)) return 0.87
  const words = new Set(title.split(' '))
  const tokens = name.split(' ')
  return (0.76 * tokens.filter((v, i) => words.has(v) && tokens.indexOf(v) === i).length) / words.size
}
export function rankMidi(list, { title, artist }) {
  const unique = new Map()
  const wanted = normal(title),
    by = normal(artist)
  for (const row of list) {
    if (
      !row ||
      !id.safeParse(row.id).success ||
      row.downloadUrl !== '/uploads/' + row.id + '.mid' ||
      unique.has(row.id)
    )
      continue
    const name = printable(row.name)
      .replace(/\.(midi?|kar)$/i, '')
      .trim()
    if (!name) continue
    const names = [name, ...(Array.isArray(row.alternateNames) ? row.alternateNames.slice(0, 10) : [])].map(
      normal,
    )
    const match = Math.max(...names.map((v) => similarity(wanted, v)))
    const recording = Math.max(...names.map((v) => similarity(by, v)))
    if (match < 0.47) continue
    const page = typeof row.slug === 'string' && /^[\w()-]{1,240}$/.test(row.slug) ? row.slug : undefined
    const score =
      match + recording * 0.44 + Math.min(0.025, Math.log1p(Math.max(0, Number(row.plays) || 0)) * 0.001)
    unique.set(row.id, {
      id: row.id,
      name,
      page,
      match: match >= 0.86 && (!by || recording >= 0.74) ? 'title' : 'possible',
      score,
    })
  }
  return [...unique.values()]
    .sort((a, b) => b.score - a.score)
    .slice(0, 16)
    .map(({ score, ...r }) => r)
}
export async function findMidi(input, signal, request = fetch) {
  const query = search.parse(input)
  const phrase = query.title.replaceAll('"', ' ').replace(/\s+/g, ' ').trim()
  const exact = phrase.includes(' ') ? '"' + phrase + '"' : phrase
  const get = async (q) => {
    const url = new URL('/api/midi/search', midiOrigin)
    url.search = new URLSearchParams({ q, pageSize: '80' }).toString()
    const rows = (await metadata(url, signal, request))?.result?.results
    if (!Array.isArray(rows)) throw unavailable()
    return rows.slice(0, 100)
  }
  const rows = await get(exact)
  let matches = rankMidi(rows, query)
  if (!matches.some((r) => r.match === 'title') && !signal?.aborted) {
    const wider = [phrase, query.artist].filter(Boolean).join(' ')
    if (wider !== exact) matches = rankMidi([...rows, ...(await get(wider).catch(() => []))], query)
  }
  return { matches }
}
export async function readMidi(input, signal, request = fetch) {
  const { number } = z.object({ number: id }).strict().parse(input)
  const file = await read(new URL('/uploads/' + number + '.mid', midiOrigin), maxSongBytes, signal, request)
  if (file.length < 22 || file.subarray(0, 4).toString('ascii') !== 'MThd')
    throw new PublicError(422, 'That entry did not return a standard MIDI file. Try another arrangement.')
  return file
}
export async function youtubeTitle(input, signal, request = fetch) {
  const { video } = z
    .object({ video: z.string().regex(/^[\w-]{11}$/) })
    .strict()
    .parse(input)
  const url = new URL('https://www.youtube.com/oembed')
  url.searchParams.set('url', 'https://www.youtube.com/watch?v=' + video)
  url.searchParams.set('format', 'json')
  const info = await metadata(url, signal, request)
  return { title: printable(info.title), artist: printable(info.author_name) }
}
// Public score search. Only a numeric arrangement ID and a short credit
// survive the HTML parser. No remote player markup is rendered in Academy.
const scoreOrigin = 'https://onlinesequencer.net'
export function scoreResults(html, query) {
  const results = new Map()
  let title = '',
    field = '',
    number = 0,
    author = ''
  const save = () => {
    if (!number || !title || results.has(number)) return
    const track = normal(title)
    const match = similarity(normal(query.title), track)
    if (match < 0.47) return
    const recording = similarity(normal(query.artist), track)
    results.set(number, {
      id: number,
      name: printable(title),
      author: printable(author),
      catalog: 'score',
      match: match >= 0.86 && (!query.artist || recording >= 0.74) ? 'title' : 'possible',
      score: match + 0.44 * recording,
    })
  }
  const parser = new Parser({
    onopentag(tag, attrs) {
      if (tag === 'div' && attrs.class === 'sequence-card') {
        save()
        title = ''
        field = ''
        number = 0
        author = ''
      }
      if (tag === 'div' && attrs.class === 'sequence-title') {
        title = attrs.title ?? ''
        field = 'number'
      }
      if (tag === 'div' && attrs.class === 'sequence-author') field = 'author'
      if (tag === 'a' && field === 'number' && /^\/[1-9]\d{0,7}$/.test(attrs.href ?? ''))
        number = Number(attrs.href.slice(1))
      if (tag === 'a' && field === 'author') field = 'authorName'
    },
    ontext(t) {
      if (field === 'authorName') author += t.slice(0, 90)
    },
    onclosetag(tag) {
      if (tag === 'a') field = ''
    },
  })
  parser.end(html)
  save()
  return [...results.values()]
    .sort((a, b) => b.score - a.score)
    .slice(0, 16)
    .map(({ score, ...row }) => row)
}
export async function findScores(input, signal, request = fetch) {
  const query = search.parse(input)
  const get = async (search) => {
    const url = new URL('/sequences', scoreOrigin)
    url.search = new URLSearchParams({ search, sort: '2' }).toString()
    const result = await read(url, 1500000, signal, request)
    return scoreResults(result.toString('utf8'), query)
  }
  const first = await get(query.title)
  if (!query.artist || signal?.aborted || first.some((v) => v.match === 'title')) return { matches: first }
  const other = await get(query.title + ' ' + query.artist).catch(() => [])
  const matches = [...new Map([...other, ...first].map((m) => [m.id, m])).values()]
  return {
    matches: matches.sort((a, b) => Number(b.match === 'title') - Number(a.match === 'title')).slice(0, 16),
  }
}
export async function readScore(input, signal, request = fetch) {
  const { number } = z.object({ number: id }).strict().parse(input)
  const url = new URL('/app/api/get_proto.php', scoreOrigin)
  url.search = new URLSearchParams({ v: '2', id: String(number) }).toString()
  const file = await read(url, maxSongBytes, signal, request)
  if (file.length < 12 || file[0] !== 10)
    throw new PublicError(422, 'No public score data was available for this arrangement.')
  return file
}
// Resolve just the identifier. Numeric scores can still open when their
// HTML title isn't available. Never follow a download URL from markup.
export async function linkedScore(input, signal, request = fetch) {
  const ref = z
    .discriminatedUnion('kind', [
      z.object({ kind: z.literal('score'), id }).strict(),
      z
        .object({
          kind: z.literal('bitmidi'),
          page: z.string().regex(/^[a-z0-9][a-z0-9_()-]{0,230}-(?:mid|midi|kar)$/i),
        })
        .strict(),
    ])
    .parse(input)
  const score = ref.kind === 'score'
  const url = score ? new URL('/' + ref.id, scoreOrigin) : new URL('/' + ref.page, midiOrigin)
  let body
  try {
    body = await read(url, 1300000, signal, request)
  } catch (err) {
    if (!score || signal?.aborted) throw err
  }
  let reading = false,
    title = '',
    number = 0
  if (body) {
    const parser = new Parser({
      onopentag(name, attrs) {
        if (name === 'title' && !title) reading = true
        if (name === 'a' && !score && !number) {
          const hit = attrs.href?.match(/^\/uploads\/(\d{1,9})\.mid$/)
          if (hit && id.safeParse(+hit[1]).success) number = Number(hit[1])
        }
      },
      ontext(s) {
        if (reading && title.length < 270) title += s
      },
      onclosetag(name) {
        if (name === 'title') reading = false
      },
    })
    parser.end(body.toString('utf8'))
  }
  const name = printable(
    title
      .replace(/\s*[-–—]\s*(?:Online Sequencer|Free MIDI\s*[-–—]\s*BitMidi).*$/i, '')
      .replace(/\.(?:midi?|kar)$/i, ''),
  )
  if (score)
    return { catalog: 'score', name: name || 'Online Sequencer ' + ref.id, id: ref.id, match: 'title' }
  if (!number) throw new PublicError(422, 'This page did not list a MIDI file. Try searching by title.')
  return { id: number, name: name || ref.page, page: ref.page, match: 'title' }
}
