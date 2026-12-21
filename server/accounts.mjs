import { createHash, createHmac, hkdfSync, randomBytes } from 'node:crypto'
import { CompactEncrypt, compactDecrypt, createRemoteJWKSet, jwtVerify } from 'jose'
import { get, put, del, BlobPreconditionFailedError } from '@vercel/blob'
import { PublicError } from './local.mjs'

const login = '__Host-academy-login'
const session = '__Host-academy'
const lifetime = 7 * 86400
const random = () => randomBytes(32).toString('base64url')
const googleKeys = createRemoteJWKSet(new URL('https://www.googleapis.com/oauth2/v3/certs'))
const cookies = (req, name) =>
  req.headers
    .get('cookie')
    ?.split(/; */)
    .find((v) => v.startsWith(name + '='))
    ?.slice(name.length + 1)
function cookie(name, value = '', seconds = 0) {
  return name + '=' + value + '; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=' + seconds
}
function redirect(location, ...values) {
  const headers = new Headers({
    location,
    'Cache-Control': 'private, no-store',
    'Referrer-Policy': 'no-referrer',
  })
  for (const value of values) headers.append('Set-Cookie', value)
  return new Response(null, { status: 303, headers })
}
export const privateStore = {
  async read(path) {
    const data = await get(path, { access: 'private', useCache: false })
    if (!data) return null
    if (data.statusCode !== 200) throw Error('Account storage unavailable')
    return { cipher: await new Response(data.stream).text(), revision: data.blob.etag }
  },
  async save(path, cipher, revision) {
    try {
      const result = await put(path, cipher, {
        access: 'private',
        addRandomSuffix: false,
        ...(path.includes('/sessions/') ? { ttlDays: 7 } : {}),
        ...(revision ? { ifMatch: revision } : { allowOverwrite: false }),
      })
      return result.etag
    } catch (error) {
      if (error instanceof BlobPreconditionFailedError || /already exists/i.test(error.message))
        throw new PublicError(409, 'Saved data changed on another device.')
      throw error
    }
  },
  async remove(path) {
    await del(path)
  },
}
export function accounts(env, store = privateStore, exchange = fetch, keys = googleKeys) {
  const origin = env.ACADEMY_ORIGIN
  const ready = !!(
    env.GOOGLE_CLIENT_ID &&
    env.GOOGLE_CLIENT_SECRET &&
    /^[a-f\d]{64}$/i.test(env.ACADEMY_SECRET) &&
    env.BLOB_READ_WRITE_TOKEN &&
    /^https:\/\/[a-z\d.-]+$/.test(origin)
  )
  const callback = origin + '/api/google-callback'
  function derive(context) {
    if (!ready) throw new PublicError(503, 'Account setup is pending.')
    return new Uint8Array(
      hkdfSync('sha256', Buffer.from(env.ACADEMY_SECRET, 'hex'), 'op1-academy.v1', context, 32),
    )
  }
  function seal(scope, data) {
    return new CompactEncrypt(Buffer.from(JSON.stringify(data)))
      .setProtectedHeader({ alg: 'dir', enc: 'A256GCM' })
      .encrypt(derive(scope))
  }
  async function open(scope, cipher) {
    const { plaintext } = await compactDecrypt(cipher, derive(scope), {
      keyManagementAlgorithms: ['dir'],
      contentEncryptionAlgorithms: ['A256GCM'],
    })
    return JSON.parse(Buffer.from(plaintext).toString())
  }
  async function read(uid, name) {
    const path = 'accounts/' + uid + '/' + name
    const entry = await store.read(path)
    if (!entry) return { revision: null, data: null }
    return { revision: entry.revision, data: await open(path, entry.cipher) }
  }
  async function save(uid, name, data, revision) {
    const path = 'accounts/' + uid + '/' + name
    return store.save(path, await seal(path, data), revision)
  }
  async function current(req) {
    const token = cookies(req, session)
    if (!ready || !token) return null
    const user = await open(session, token).catch(() => null)
    if (!user || user.expires <= Date.now()) return null
    const { data } = await read(user.uid, 'sessions/' + user.sid)
    return data?.expires === user.expires ? user : null
  }
  async function oauth(req, url) {
    if (!ready || origin !== url.origin) return redirect('/?account=unavailable')
    if (url.pathname === '/api/google') {
      const state = random(),
        nonce = random(),
        verifier = random()
      const token = await seal(login, { state, nonce, verifier, expires: Date.now() + 600000 })
      const query = new URLSearchParams({
        client_id: env.GOOGLE_CLIENT_ID,
        redirect_uri: callback,
        response_type: 'code',
        scope: 'openid email',
        state,
        nonce,
        code_challenge_method: 'S256',
        code_challenge: createHash('sha256').update(verifier).digest('base64url'),
        prompt: 'select_account',
      })
      return redirect('https://accounts.google.com/o/oauth2/v2/auth?' + query, cookie(login, token, 600))
    }
    const failed = () => redirect('/?account=failed', cookie(login))
    const challenge = await open(login, cookies(req, login)).catch(() => null)
    const code = url.searchParams.get('code')
    if (
      !challenge ||
      challenge.expires <= Date.now() ||
      !code ||
      challenge.state !== url.searchParams.get('state')
    )
      return failed()
    try {
      const r = await exchange('https://oauth2.googleapis.com/token', {
        method: 'POST',
        redirect: 'error',
        signal: AbortSignal.timeout(12000),
        body: new URLSearchParams({
          client_id: env.GOOGLE_CLIENT_ID,
          client_secret: env.GOOGLE_CLIENT_SECRET,
          redirect_uri: callback,
          code,
          code_verifier: challenge.verifier,
          grant_type: 'authorization_code',
        }),
      })
      if (!r.ok) return failed()
      const { id_token } = await r.json()
      const { payload: p } = await jwtVerify(id_token, keys, {
        algorithms: ['RS256'],
        audience: env.GOOGLE_CLIENT_ID,
        issuer: ['https://accounts.google.com', 'accounts.google.com'],
        requiredClaims: ['sub', 'exp', 'iat', 'nonce'],
      })
      if (
        p.nonce !== challenge.nonce ||
        p.email_verified !== true ||
        typeof p.email !== 'string' ||
        !p.sub ||
        (p.azp && p.azp !== env.GOOGLE_CLIENT_ID)
      )
        return failed()
      const uid = createHmac('sha256', derive('identity'))
        .update('google:' + p.sub)
        .digest('hex')
      const sid = random(),
        expires = Date.now() + lifetime * 1000
      await save(uid, 'sessions/' + sid, { expires }, null)
      const token = await seal(session, { uid, email: p.email, sid, expires })
      return redirect('/?account=connected', cookie(login), cookie(session, token, lifetime))
    } catch {
      return failed()
    }
  }
  async function logout(user) {
    if (user) await store.remove('accounts/' + user.uid + '/sessions/' + user.sid)
    return Response.json(
      { ok: true },
      { headers: { 'Set-Cookie': cookie(session), 'Cache-Control': 'private, no-store' } },
    )
  }
  return { ready, origin, oauth, current, logout, read, save, seal, open }
}
