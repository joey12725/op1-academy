import { randomBytes, randomInt } from 'node:crypto'
import { z } from 'zod'
import { bandSize, countryCode, placeSchema } from '../src/audio/radioDial.mjs'
import { PublicError } from './local.mjs'
import { radioAgent, relayStation, stationUrl } from './radioStream.mjs'

const mirrors = ['de1', 'fi1', 'de2'].map((server) => 'https://' + server + '.api.radio-browser.info')
const names = new Intl.DisplayNames(['en'], { type: 'region' })
const unavailable = () =>
  new PublicError(502, 'The radio directory didn’t respond. Try again or use Practice radio offline.')
async function read(url, max, signal, request, timeout) {
  const res = await request(url, {
    headers: { 'User-Agent': radioAgent, Accept: 'application/json' },
    redirect: 'error',
    credentials: 'omit',
    signal: AbortSignal.any([signal, AbortSignal.timeout(timeout)]),
  })
  if (!res.ok || !res.body || Number(res.headers.get('content-length')) > max) {
    await res.body?.cancel()
    throw unavailable()
  }
  let size = 0
  const parts = []
  for await (const part of res.body) {
    if ((size += part.length) > max) throw unavailable()
    parts.push(part)
  }
  return JSON.parse(Buffer.concat(parts, size).toString('utf8'))
}
const text = (x, n = 80) =>
  typeof x === 'string'
    ? x
        .replace(/[\u0000-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]/g, ' ')
        .replace(/\s+/g, ' ')
        .trim()
        .slice(0, n)
    : ''
const normal = (x) =>
  x
    .normalize('NFKD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[^\p{N}\p{L}]+/gu, ' ')
    .trim()
const querySchema = z.object({ query: z.string().trim().min(2).max(100) }).strict()
const stationId = z.uuid()
const tuneSchema = z.object({ code: countryCode, id: stationId }).strict()
const dialRequest = z
  .object({
    place: placeSchema,
    refresh: z.boolean().optional(),
    mp3: z.boolean(),
    aac: z.boolean(),
    ogg: z.boolean(),
  })
  .strict()
const country = (code) => ({
  name: names.of(code),
  region: '',
  code,
  country: names.of(code),
  latitude: 0,
  longitude: 0,
  countryWide: true,
})

export async function places(body, signal, request = fetch) {
  const { query } = querySchema.parse(body)
  const short = { uk: 'GB', usa: 'US', us: 'US', uae: 'AE' }[query.toLowerCase()]
  if (typeof short === 'string') return { places: [country(short)] }
  const url = new URL('https://geocoding-api.open-meteo.com/v1/search')
  url.search = new URLSearchParams({
    name: query.replace(/,\s*UK$/i, ', United Kingdom'),
    count: '10',
    language: 'en',
    format: 'json',
  })
  try {
    const data = await read(url, 120000, signal, request, 7000)
    const found = new Map()
    if (/^[A-Z]{2}$/.test(query) && names.of(query) !== query) found.set(query, country(query))
    for (const item of data.results ?? []) {
      const code = item?.country_code
      if (!countryCode.safeParse(code).success) continue
      if (/^PCL/.test(item.feature_code)) {
        found.set(code, country(code))
        continue
      }
      if (!/^(PPL|ADM|LCTY|ISL)/.test(item.feature_code)) continue
      const place = placeSchema.safeParse({
        name: text(item.name),
        region: text(item.admin1),
        code,
        country: text(item.country) || names.of(code),
        latitude: item.latitude,
        longitude: item.longitude,
        countryWide: false,
      })
      if (!place.success) continue
      const key = [code, place.data.region, place.data.name].join('/')
      if (!found.has(key)) found.set(key, place.data)
    }
    const results = [...found.values()].slice(0, 7)
    if (results.length && !found.has(results[0].code)) results.push(country(results[0].code))
    return { places: results }
  } catch {
    throw new PublicError(502, 'Place search is unavailable. Try a suggested city or use Practice radio.')
  }
}

const codecs = new Map([
  ['MP3', 'MP3'],
  ['AAC', 'AAC'],
  ['AAC+', 'AAC'],
  ['OGG', 'OGG'],
  ['OPUS', 'OGG'],
])
function station(row, code) {
  const codec = codecs.get(row?.codec)
  if (
    !codec ||
    row.countrycode !== code ||
    row.hls ||
    !row.lastcheckok ||
    !stationId.safeParse(row.stationuuid).success
  )
    return
  const url = stationUrl(row.url_resolved || row.url)
  const name = text(row.name, 96)
  if (!url || !name) return
  const region = text(row.state)
  const tags = text(
    text(row.tags, 240)
      .split(',')
      .map((t) => t.trim())
      .filter(Boolean)
      .slice(0, 3)
      .join(' · '),
  )
  return {
    id: row.stationuuid,
    code,
    name,
    region,
    tags,
    codec,
    url: url.href,
    lat: row.geo_lat,
    lon: row.geo_long,
  }
}
function km(place, s) {
  if (!Number.isFinite(s.lat) || !Number.isFinite(s.lon) || Math.abs(s.lat) > 90 || Math.abs(s.lon) > 180)
    return Infinity
  const r = Math.PI / 180
  const a =
    Math.sin(((s.lat - place.latitude) * r) / 2) ** 2 +
    Math.cos(place.latitude * r) * Math.cos(s.lat * r) * Math.sin(((s.lon - place.longitude) * r) / 2) ** 2
  return 12742 * Math.asin(Math.min(1, Math.sqrt(a)))
}
const areas = ['local', 'nearby', 'region', 'country']
// Listings often lack a city or a map pin. Prefer nearby coordinates and names,
// keep regional matches separate, and explicitly label wider fallbacks.
export function stationList(rows, { place, mp3, aac, ogg }) {
  const town = normal(place.name)
  const region = normal(place.region)
  const ranked = []
  let order = 0
  for (const s of rows) {
    if ((!mp3 && s.codec === 'MP3') || (!aac && s.codec === 'AAC') || (!ogg && s.codec === 'OGG')) continue
    let area = 3
    if (!place.countryWide) {
      const distance = km(place, s)
      const state = normal(s.region)
      const named = town && (' ' + normal(s.name) + ' ').includes(' ' + town + ' ')
      if (distance <= 40 || (distance === Infinity && (named || (state === town && state !== region))))
        area = 0
      else if (distance <= 150 || named) area = 1
      else if (region && (state === region || state === town)) area = 2
    }
    // Keep the directory's popularity order, with a small preference for
    // encrypted MP3 streams that play across browsers.
    const rank = order++ + (s.url.startsWith('https:') ? 0 : 12) + (s.codec === 'MP3' ? 0 : 6)
    ranked.push({ s, area, rank })
  }
  ranked.sort((a, b) => a.area - b.area || a.rank - b.rank)
  const seen = new Set()
  const results = []
  for (const { s, area } of ranked) {
    if (!place.countryWide && area >= 2 && results.length >= bandSize && results[0].area !== areas[area])
      break
    const key = normal(s.name.replace(/\b(?:mp3|aac|ogg|\d+\s*kbps)\b/gi, ''))
    if (seen.has(key) || seen.has(s.url)) continue
    seen.add(key)
    seen.add(s.url)
    const { id, name, region, tags, codec } = s
    results.push({ id, name, region, tags, codec, area: areas[area] })
    if (results.length === 6 * bandSize) break
  }
  return results
}

async function directory(code, filter, signal, request) {
  const start = randomInt(mirrors.length)
  for (let i = 0; i < mirrors.length; i++) {
    signal.throwIfAborted()
    const origin = mirrors[(start + i) % mirrors.length]
    const url = new URL(filter.id ? '/json/stations/byuuid/' + filter.id : '/json/stations/search', origin)
    if (!filter.id)
      url.search = new URLSearchParams({
        countrycode: code,
        hidebroken: 'true',
        order: 'clickcount',
        reverse: 'true',
        limit: '4000',
        ...filter,
      })
    try {
      const list = await read(url, 8000000, signal, request, 8500)
      if (!Array.isArray(list)) continue
      const rows = new Map()
      for (const raw of list) {
        const s = station(raw, code)
        if (s) rows.set(s.id, s)
      }
      return { rows, origin, until: Date.now() + 30 * 60000 }
    } catch {
      // Mirrors are independently hosted. A single outage needn't break the dial.
    }
  }
  throw unavailable()
}

// One bounded cache per local Academy server. Audio elements cannot set
// X-Academy, so the protected POST issues a short-lived opaque stream ticket.
export function radioService(request = fetch, relay = relayStation) {
  const cache = new Map()
  const tickets = new Map()
  let playing = 0
  async function load(code, filter, signal, refresh = false) {
    const key = code + JSON.stringify(filter)
    const saved = cache.get(key)
    if (!refresh && saved && saved.until > Date.now()) return saved
    const list = await directory(code, filter, signal, request)
    cache.delete(key)
    if (cache.size >= 8) cache.delete(cache.keys().next().value)
    cache.set(key, list)
    return list
  }
  return {
    places: (body, signal) => places(body, signal, request),
    async dial(body, signal) {
      const input = dialRequest.parse(body)
      const { code, region, name, countryWide } = input.place
      // A nationwide US response alone can be 15 MB. For the largest
      // directories query the region and station names, not every transmitter.
      const regional = !countryWide && (code === 'US' || code === 'DE')
      const filters = regional
        ? [{ state: region || name }, { name }]
        : [countryWide ? { limit: '450' } : {}]
      const lists = await Promise.all(filters.map((f) => load(code, f, signal, input.refresh)))
      const rows = new Map(lists.flatMap((list) => [...list.rows]))
      let stations = stationList(rows.values(), input)
      if (regional && stations.length < bandSize) {
        const national = await load(code, { limit: '450' }, signal, input.refresh)
        for (const [id, row] of national.rows) rows.set(id, row)
        stations = stationList(rows.values(), input)
      }
      if (!stations.length)
        throw new PublicError(
          404,
          'No compatible broadcasts here. Try another place or use Practice radio.',
        )
      return { place: input.place, stations }
    },
    async tune(body, signal) {
      const { code, id } = tuneSchema.parse(body)
      // A refresh or a different place can contain a newer address for the
      // same station than a previous by-UUID lookup.
      const cached = [...cache.values()]
        .reverse()
        .find((list) => list.until > Date.now() && list.rows.get(id)?.code === code)
      // A saved dial works after a local service restart without reloading
      // the entire country or trusting a saved address.
      const { rows, origin } = cached ?? (await load(code, { id }, signal))
      const row = rows.get(id)
      if (!row)
        throw new PublicError(
          404,
          'This station has left the directory. Try the next one or refresh the stations.',
        )
      const key = randomBytes(24).toString('base64url')
      for (const [k, t] of tickets) if (t.until <= Date.now()) tickets.delete(k)
      if (tickets.size >= 32) tickets.delete(tickets.keys().next().value)
      tickets.set(key, { row, origin, until: Date.now() + 60000 })
      return { ticket: key }
    },
    async stream(key, res) {
      const t = tickets.get(key)
      if (!t || t.until <= Date.now()) throw new PublicError(404, 'Tune in again.')
      tickets.delete(key)
      if (playing >= 3) throw new PublicError(429, 'Stop another station first.')
      playing++
      try {
        await relay(t.row.url, res, () => {
          const url = new URL('/json/url/' + t.row.id, t.origin)
          void read(url, 12000, new AbortController().signal, request, 4000).catch(() => {})
        })
      } finally {
        playing--
      }
    },
  }
}
