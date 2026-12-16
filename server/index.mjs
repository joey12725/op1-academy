import { linkedScore, findMidi, readMidi, youtubeTitle, findScores, readScore } from './catalog.mjs'
import { emulatorAsset, emulatorStatus, installEmulator } from './emulator.mjs'
import { createServer } from 'node:http'
import { readFile, stat } from 'node:fs/promises'
import { extname, resolve, join, sep } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { randomBytes } from 'node:crypto'
import { ZodError } from 'zod'
import { chapters, cachedChapter } from './guide.mjs'
import { saveConfig, PublicError } from './local.mjs'
import { authorization, callback, pickAccount, signOut, accountStatus } from './session.mjs'
import { status, teach, speak, transcribe } from './teacher.mjs'
import { authorLesson } from './lesson.mjs'
import { radioService } from './radio.mjs'

const root = fileURLToPath(new URL('../', import.meta.url))
const build = join(root, 'dist')
const slugs = new Set(chapters.map((c) => c.slug))
const types = {
  '.txt': 'text/plain; charset=utf-8',
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.json': 'application/json',
  '.ico': 'image/x-icon',
  '.glb': 'model/gltf-binary',
}
const missing = () => new PublicError(404, 'Not found.')
function end(res, code, content, type) {
  res.writeHead(code, { 'Content-Type': type })
  res.end(content)
}
function json(res, content, code = 200) {
  end(res, code, JSON.stringify(content), 'application/json; charset=utf-8')
}
function redirect(res, url) {
  res.writeHead(303, { Location: String(url), 'Cache-Control': 'no-store' })
  res.end()
}
async function body(req, max = 32768) {
  const tooBig = () => new PublicError(413, 'The recording is too large. Try a shorter take.')
  if (Number(req.headers['content-length']) > max) throw tooBig()
  let size = 0
  const chunks = []
  for await (const chunk of req) {
    if ((size += chunk.length) > max) throw tooBig()
    chunks.push(chunk)
  }
  return Buffer.concat(chunks)
}
async function data(req, max) {
  if (req.headers['content-type']?.split(';')[0] !== 'application/json')
    throw new PublicError(415, 'Expected a JSON body.')
  try {
    return JSON.parse((await body(req, max)).toString())
  } catch (e) {
    if (e instanceof SyntaxError) throw new PublicError(400, 'Invalid JSON.')
    throw e
  }
}
export async function localGuide(slug) {
  if (!slugs.has(slug)) throw missing()
  const text = await cachedChapter(slug)
  if (!text) throw new PublicError(404, 'Chapter not downloaded.')
  return text
}
async function staticAsset(req, res, path) {
  let name
  try {
    name = decodeURIComponent(path)
  } catch {
    throw missing()
  }
  if (
    !['GET', 'HEAD'].includes(req.method) ||
    !/^\/(?:(?:assets|hands)\/[\w.-]+|places\/(?:thumbs\/[a-z]+\.webp|[a-z]+\.(?:glb|webp))|op1\/(?:speaker\.js|core\.worker\.js|OP1EMU-LICENSE\.txt)|[\w.-]*)$/.test(
      name,
    )
  )
    throw missing()
  const file = resolve(build, '.' + (name === '/' ? '/index.html' : name))
  const type = types[extname(file)]
  if (!file.startsWith(build + sep) || !type) throw missing()
  let bytes
  try {
    bytes = await readFile(file)
  } catch {
    throw missing()
  }
  if (name.startsWith('/assets/')) res.setHeader('Cache-Control', 'public, max-age=31536000, immutable')
  res.setHeader('Content-Length', bytes.length)
  end(res, 200, req.method === 'HEAD' ? '' : bytes, type)
}
function cookie(req, name) {
  return (req.headers.cookie || '')
    .split(';')
    .map((v) => v.trim())
    .find((v) => v.startsWith(name + '='))
    ?.slice(name.length + 1)
}
function secureHeaders(res, dev) {
  res.setHeader('X-Content-Type-Options', 'nosniff')
  res.setHeader('X-Frame-Options', 'DENY')
  res.setHeader('Cross-Origin-Resource-Policy', 'same-origin')
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin')
  res.setHeader('Permissions-Policy', 'camera=(self), microphone=(self), midi=(self), geolocation=()')
  res.setHeader('Cache-Control', 'no-store')
  if (!dev)
    res.setHeader(
      'Content-Security-Policy',
      "default-src 'self'; script-src 'self'; connect-src 'self' blob:; style-src 'self' 'unsafe-inline'; img-src 'self' blob: data:; font-src 'self'; media-src 'self' blob: data:; worker-src 'self' blob:; frame-src https://www.youtube-nocookie.com; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'",
    )
}
export function createApp({
  dev = false,
  providers = { teach, speak, transcribe },
  radio = radioService(),
} = {}) {
  const pending = new Map(),
    tickets = new Map()
  let activeRequests = 0
  const run = async (req, res) => {
    const port = req.socket.localPort
    const origin = 'http://127.0.0.1:' + port
    const expected = '127.0.0.1:' + port
    const { host } = req.headers
    const method = req.method
    const raw = req.url || '/'
    if (host === 'localhost:' + port && method === 'GET' && raw === '/') return redirect(res, origin + '/')
    if (host !== expected || !raw.startsWith('/') || raw.startsWith('//') || raw.includes('\\'))
      throw new PublicError(403, 'Open Academy on 127.0.0.1.')
    const url = new URL(raw, origin)
    if (url.origin !== origin) throw missing()
    const path = url.pathname
    if (path.startsWith('/radio/stream/')) {
      if (
        method !== 'GET' ||
        !/^\/radio\/stream\/[\w-]{32}$/.test(path) ||
        (req.headers.origin && req.headers.origin !== origin) ||
        (req.headers['sec-fetch-site'] && req.headers['sec-fetch-site'] !== 'same-origin') ||
        (req.headers['sec-fetch-dest'] !== 'audio' && req.headers['x-academy'] !== '1')
      )
        throw missing()
      return radio.stream(path.slice('/radio/stream/'.length), res)
    }
    if (path.startsWith('/runtime/op1/')) {
      if (method !== 'GET') throw missing()
      const { bytes, type } = await emulatorAsset(path.slice('/runtime/op1/'.length))
      return end(res, 200, bytes, type)
    }
    if (path === '/op1/core.worker.js')
      res.setHeader(
        'Content-Security-Policy',
        `default-src 'none'; script-src ${origin}/runtime/op1/ 'wasm-unsafe-eval'; connect-src ${origin}/runtime/op1/; worker-src 'none'; base-uri 'none'; frame-ancestors 'none'`,
      )
    if (path.startsWith('/auth/')) {
      if (method !== 'GET') throw missing()
      res.setHeader('Referrer-Policy', 'no-referrer')
      const binding = cookie(req, 'op1-login')
      if (path === '/auth/go') {
        const t = tickets.get(url.searchParams.get('ticket'))
        if (!t || !binding || t.pending.binding !== binding || Date.now() - t.pending.created > 45000)
          throw missing()
        tickets.delete(url.searchParams.get('ticket'))
        pending.set(t.pending.state, t.pending)
        return redirect(res, t.url)
      }
      if (path === '/auth/callback') {
        const state = url.searchParams.get('state')
        const attempt = pending.get(state)
        if (!attempt || !binding || attempt.binding !== binding)
          throw new PublicError(400, 'Sign-in attempt expired or unknown. Return to Academy Settings.')
        pending.delete(state)
        res.setHeader('Set-Cookie', 'op1-login=; Path=/auth/; Max-Age=0; HttpOnly; SameSite=Lax')
        try {
          await callback(url.searchParams, attempt, binding)
          return redirect(res, '/?signin=ok')
        } catch {
          return redirect(res, '/?signin=failed')
        }
      }
      throw missing()
    }
    if (!path.startsWith('/api/')) {
      if (app.vite) return app.vite.middlewares(req, res, () => end(res, 404, 'Not found', 'text/plain'))
      return staticAsset(req, res, path)
    }
    if (
      req.headers['x-academy'] !== '1' ||
      (req.headers.origin && req.headers.origin !== origin) ||
      (req.headers['sec-fetch-site'] && !['same-origin', 'none'].includes(req.headers['sec-fetch-site']))
    )
      throw new PublicError(403, 'This request must come from OP1 Academy.')
    if (method === 'GET') {
      if (path === '/api/emulator') return json(res, await emulatorStatus())
      if (path === '/api/status') return json(res, status())
      if (path.startsWith('/api/guide/')) return json(res, { text: await localGuide(path.slice(11)) })
      if (path === '/api/guide-search') {
        const q = (url.searchParams.get('q') || '').toLowerCase().trim().slice(0, 100)
        if (q.length < 2) return json(res, { matches: [] })
        const found = await Promise.all(
          [...slugs].map(async (slug) =>
            (await localGuide(slug).catch(() => '')).toLowerCase().includes(q) ? slug : null,
          ),
        )
        return json(res, { matches: found.filter(Boolean) })
      }
      throw missing()
    }
    if (method !== 'POST') throw missing()
    if (path === '/api/emulator') {
      const input = await data(req)
      if (input?.install !== true || Object.keys(input).length !== 1)
        throw new PublicError(400, 'Choose Install engine in Academy.')
      return json(res, await installEmulator())
    }
    if (path === '/api/settings') {
      const input = await data(req)
      if (input?.mode === 'chatgpt' && !accountStatus().hasAccount)
        throw new PublicError(409, 'Sign in to a ChatGPT account first.')
      return json(res, status(saveConfig(input)))
    }
    if (path === '/api/sign-in') {
      const input = await data(req)
      for (const [k, a] of pending) if (Date.now() - a.created > 600000) pending.delete(k)
      for (const [k, t] of tickets) if (Date.now() - t.pending.created > 45000) tickets.delete(k)
      if (pending.size + tickets.size > 12) throw new PublicError(429, 'Finish a pending sign-in first.')
      const auth = authorization(port, input?.id)
      const ticket = randomBytes(24).toString('base64url')
      tickets.set(ticket, auth)
      res.setHeader(
        'Set-Cookie',
        'op1-login=' + auth.pending.binding + '; Path=/auth/; Max-Age=600; HttpOnly; SameSite=Lax',
      )
      return json(res, { path: '/auth/go?ticket=' + ticket })
    }
    if (path === '/api/sign-out') return json(res, await signOut((await data(req)).id))
    if (path === '/api/account') {
      pickAccount((await data(req)).id)
      return json(res, status())
    }
    if (activeRequests >= 5)
      throw new PublicError(429, 'Let the current requests finish before trying again.')
    const abort = new AbortController()
    res.on('close', () => {
      if (!res.writableEnded) abort.abort()
    })
    activeRequests++
    try {
      if (path === '/api/radio-places') return json(res, await radio.places(await data(req), abort.signal))
      if (path === '/api/radio-dial') return json(res, await radio.dial(await data(req), abort.signal))
      if (path === '/api/radio-tune') return json(res, await radio.tune(await data(req), abort.signal))
      if (path === '/api/find-scores') return json(res, await findScores(await data(req), abort.signal))
      if (path === '/api/score-file')
        return end(res, 200, await readScore(await data(req), abort.signal), 'application/octet-stream')
      if (path === '/api/linked-score') return json(res, await linkedScore(await data(req), abort.signal))
      if (path === '/api/find-midi') return json(res, await findMidi(await data(req), abort.signal))
      if (path === '/api/midi-file')
        return end(res, 200, await readMidi(await data(req), abort.signal), 'audio/midi')
      if (path === '/api/video-title') return json(res, await youtubeTitle(await data(req), abort.signal))
      if (path === '/api/lesson')
        return json(
          res,
          await (providers.authorLesson ?? authorLesson)(await data(req, 20500000), abort.signal),
        )
      if (path === '/api/teacher')
        return json(res, await providers.teach(await data(req, 20500000), abort.signal))
      if (path === '/api/speech')
        return end(res, 200, await providers.speak(await data(req), abort.signal), 'audio/mpeg')
      if (path === '/api/transcribe') {
        const type = req.headers['content-type'] || ''
        if (!type.startsWith('multipart/form-data'))
          throw new PublicError(400, 'Include a voice recording.')
        const buffer = await body(req, 6700000)
        const form = await new Response(buffer, { headers: { 'content-type': type } })
          .formData()
          .catch(() => {
            throw new PublicError(400, 'Could not open the recording.')
          })
        return json(
          res,
          await providers.transcribe(form.get('file'), form.get('cleanup') === 'true', abort.signal),
        )
      }
      throw missing()
    } finally {
      activeRequests--
    }
  }
  const app = createServer((req, res) => {
    secureHeaders(res, dev)
    void run(req, res).catch((e) => {
      if (res.destroyed || res.writableEnded) return
      if (e instanceof PublicError) return json(res, { error: e.message }, e.status)
      if (e instanceof ZodError)
        return json(
          res,
          { error: 'Some values were outside the supported range. Check your input and try again.' },
          400,
        )
      json(res, { error: 'Academy could not complete this request. Please try again.' }, 500)
    })
  })
  return app
}
export async function launch() {
  const dev = process.argv.includes('--dev')
  const port = Number(process.env.PORT || (dev ? 4318 : 4317))
  if (!Number.isSafeInteger(port) || port <= 0 || port > 65535)
    throw new Error('Choose a valid local PORT.')
  const app = createApp({ dev })
  if (dev) {
    const { createServer } = await import('vite')
    app.vite = await createServer({
      root,
      server: { middlewareMode: true, ws: { server: app } },
      appType: 'spa',
    })
  } else if (!(await stat(join(build, 'index.html')).catch(() => false)))
    throw new Error('Run npm run build before npm start.')
  app.listen(port, '127.0.0.1', () => console.log('OP1 Academy · http://127.0.0.1:' + port + '/'))
  return app
}
if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) await launch()
