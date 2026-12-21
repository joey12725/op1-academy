import { Readable } from 'node:stream'
import { z } from 'zod'
import { accounts } from './accounts.mjs'
import { PublicError, defaults, changedConfig, resource } from './local.mjs'
import { status, teach, speak, transcribe } from './teacher.mjs'
import { authorLesson } from './lesson.mjs'
import { findScores, readScore, linkedScore, findMidi, readMidi, youtubeTitle } from './catalog.mjs'
import { radioService } from './radio.mjs'
import { openStation } from './radioStream.mjs'

const noCache = { 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff' }
const json = (data, status = 200) => Response.json(data, { status, headers: noCache })
const binary = (body, type) => new Response(body, { headers: { ...noCache, 'Content-Type': type } })
const hostedDefaults = () => ({ ...defaults(), cleanupModel: 'gpt-4.1-mini' })
const describe = (c) => status(c, { accounts: [], hasAccount: false, canSignIn: false })
const record = z.record(z.string(), z.unknown())
const changes = z
  .object({
    revision: z.string().min(1).max(160).nullable(),
    data: z
      .object({
        version: z.literal(1),
        journal: record,
        dialogue: z.record(z.string(), z.array(record)),
        view: record,
        lessons: z.array(record),
        videoMoves: z.array(record),
        videos: z.array(record),
      })
      .strict(),
  })
  .strict()
const radio = radioService()
const services = new Map(
  Object.entries({
    'find-scores': findScores,
    'linked-score': linkedScore,
    'find-midi': findMidi,
    'video-title': youtubeTitle,
    'radio-places': radio.places,
    'radio-dial': radio.dial,
  }),
)
async function station(body, signal) {
  // Re-resolve only a directory ID. Never take a stream URL from a browser.
  let result
  const dial = radioService(fetch, async (target) => {
    const timeout = AbortSignal.any([signal, AbortSignal.timeout(55000)])
    const { upstream, type } = await openStation(target, timeout)
    const start = Date.now()
    async function* limited() {
      let bytes = 0
      try {
        for await (const chunk of upstream) {
          bytes += chunk.length
          if (bytes > 512000 + 128 * (Date.now() - start)) break
          yield chunk
        }
      } finally {
        upstream.destroy()
      }
    }
    result = binary(Readable.toWeb(Readable.from(limited(), { objectMode: false })), type)
  })
  const { ticket } = await dial.tune(body, signal)
  await dial.stream(ticket)
  if (!result) throw new PublicError(502, 'Radio unavailable.')
  return result
}
export function hosted(auth = accounts(process.env)) {
  async function handle(req) {
    const url = new URL(req.url),
      path = url.pathname.slice(5),
      signal = req.signal
    const get = req.method === 'GET'
    if (get && (path === 'google' || path === 'google-callback')) return auth.oauth(req, url)
    const origin = req.headers.get('origin'),
      site = req.headers.get('sec-fetch-site')
    const stream = get && path === 'radio-stream'
    if (
      (origin && origin !== url.origin) ||
      (site && site !== 'same-origin') ||
      (!stream && req.headers.get('x-academy') !== '1') ||
      (!get && origin !== url.origin)
    )
      return json({ error: 'Open Academy in the same browser tab.' }, 403)
    const enabled = auth.ready && url.origin === auth.origin
    const user = enabled ? await auth.current(req) : null
    if (get && path === 'profile') {
      if (!user) return json({ ready: enabled })
      const { uid, email } = user
      return json({ ready: true, user: { uid, email }, ...(await auth.read(uid, 'profile')) })
    }
    if (!stream && (req.headers.get('x-academy-user') || '') !== (user?.uid || ''))
      return json({ error: 'Your sign-in changed. Reload this page.' }, 401)
    if (path === 'logout' && req.method === 'POST') return auth.logout(user)
    if (get && path === 'emulator') return json({ ready: false })
    if (get && path === 'guide-search') return json({ matches: [] })
    if (get && path.startsWith('guide/')) return json({ text: '' })
    if (get && path === 'status' && !user) return json(describe(hostedDefaults()))
    if (!user) return json({ error: 'Sign in with Google to use this feature.' }, 401)
    const uid = user.uid
    if (stream) {
      const ticket = await auth.open('station', url.searchParams.get('ticket')).catch(() => null)
      if (ticket?.uid !== uid || ticket.until < Date.now()) return json({ error: 'Tune in again.' }, 403)
      return station({ code: ticket.code, id: ticket.id }, signal)
    }
    if (!get && req.method !== 'POST') return json({ error: 'Use POST.' }, 405)
    if (get && path !== 'status') return json({ error: 'Unavailable here.' }, 404)
    const body = get || path === 'transcribe' ? undefined : await req.json()
    if (path === 'profile') {
      const { revision, data } = changes.parse(body)
      if (Buffer.byteLength(JSON.stringify(data)) > 3800000)
        return json({ error: 'Your saved work exceeds the account limit. Export a copy first.' }, 413)
      return json({ revision: await auth.save(uid, 'profile', data, revision) })
    }
    if (path === 'radio-tune') {
      const { code, id } = z.object({ code: z.string().length(2), id: z.uuid() }).parse(body)
      return json({ ticket: await auth.seal('station', { uid, code, id, until: Date.now() + 60000 }) })
    }
    if (services.has(path)) return json(await services.get(path)(body, signal))
    if (path === 'score-file') return binary(await readScore(body, signal), 'application/octet-stream')
    if (path === 'midi-file') return binary(await readMidi(body, signal), 'audio/midi')
    const saved = await auth.read(uid, 'providers')
    const config = { ...hostedDefaults(), ...saved.data, mode: 'api', baseUrl: resource }
    switch (path) {
      case 'status':
        return json(describe(config))
      case 'settings': {
        const next = changedConfig(config, body)
        if (next.mode !== 'api' || next.baseUrl !== resource)
          return json({ error: 'Use the OpenAI API endpoint.' }, 400)
        await auth.save(uid, 'providers', next, saved.revision)
        return json(describe(next))
      }
      case 'teacher':
        return json(await teach(body, signal, config))
      case 'lesson':
        return json(await authorLesson(body, signal, config))
      case 'speech':
        return binary(await speak(body, signal, config), 'audio/mpeg')
      case 'transcribe': {
        const form = await req.formData()
        return json(await transcribe(form.get('file'), form.get('cleanup') === 'true', signal, config))
      }
      default:
        return json({ error: 'Unavailable here.' }, 404)
    }
  }
  return async (req) => {
    try {
      return await handle(req)
    } catch (e) {
      if (e instanceof PublicError) return json({ error: e.message }, e.status)
      if (e instanceof z.ZodError || e instanceof SyntaxError)
        return json({ error: 'Check your input and try again.' }, 400)
      return json({ error: 'Academy could not complete this request. Try again.' }, 503)
    }
  }
}
