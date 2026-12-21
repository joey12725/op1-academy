import { it, expect } from 'vitest'
import { generateKeyPair, SignJWT } from 'jose'
import { accounts } from '../server/accounts.mjs'
import { hosted } from '../server/cloud.mjs'
import { PublicError } from '../server/local.mjs'
import { createHash, randomBytes } from 'node:crypto'

const origin = 'https://academy.example'
const env = {
  ACADEMY_ORIGIN: origin,
  ACADEMY_SECRET: randomBytes(32).toString('hex'),
  GOOGLE_CLIENT_ID: 'client',
  GOOGLE_CLIENT_SECRET: 'test',
  BLOB_READ_WRITE_TOKEN: 'fake',
}
const fixture = async () => {
  const blobs = new Map<string, { cipher: string; revision: string }>()
  const store = {
    async read(path: string) {
      return blobs.get(path) ?? null
    },
    async save(path: string, cipher: string, expected: string | null) {
      if ((blobs.get(path)?.revision ?? null) !== expected) throw new PublicError(409, 'Conflict')
      const revision = crypto.randomUUID()
      blobs.set(path, { cipher, revision })
      return revision
    },
    async remove(path: string) {
      blobs.delete(path)
    },
  }
  const pair = await generateKeyPair('RS256')
  let nonce = '',
    challenge = '',
    sub = ''
  const exchange = async (_: unknown, options: any) => {
    const form = options.body
    expect(form.get('redirect_uri')).toBe(origin + '/api/google-callback')
    expect(createHash('sha256').update(form.get('code_verifier')).digest('base64url')).toBe(challenge)
    const token = await new SignJWT({ nonce, email: sub + '@example.com', email_verified: true })
      .setSubject(sub)
      .setAudience(env.GOOGLE_CLIENT_ID)
      .setIssuer('https://accounts.google.com')
      .setIssuedAt()
      .setExpirationTime('1m')
      .setProtectedHeader({ alg: 'RS256' })
      .sign(pair.privateKey)
    return Response.json({ id_token: token })
  }
  const handler = hosted(accounts(env, store as never, exchange as never, pair.publicKey as never))
  function request(path: string, cookie = '', uid = '', body?: object, source = origin) {
    return handler(
      new Request(origin + '/api/' + path, {
        method: body ? 'POST' : 'GET',
        headers: { 'X-Academy': '1', origin: source, 'X-Academy-User': uid, cookie },
        body: body ? JSON.stringify(body) : undefined,
      }),
    )
  }
  async function login(name: string, bad = '') {
    sub = name
    const start = await request('google')
    const params = new URL(start.headers.get('location')!).searchParams
    expect(params.get('code_challenge_method')).toBe('S256')
    nonce = bad === 'nonce' ? 'wrong' : params.get('nonce')!
    challenge = params.get('code_challenge')!
    const callback = await request(
      'google-callback?code=ok&state=' + (bad === 'state' ? 'wrong' : params.get('state')),
      start.headers.get('set-cookie')!.split(';')[0],
    )
    if (bad) {
      expect(callback.headers.get('location')).toBe('/?account=failed')
      return { uid: '', cookie: '' }
    }
    expect(callback.headers.get('location')).toBe('/?account=connected')
    const session = callback.headers.getSetCookie().find((v: string) => v.startsWith('__Host-academy='))!
    expect(session).toContain('HttpOnly; Secure; SameSite=Lax')
    const cookie = session.split(';')[0]
    const { user } = await (await request('profile', cookie)).json()
    expect(user.email).toBe(name + '@example.com')
    return { cookie, uid: user.uid }
  }
  return { request, login, blobs }
}
it('rejects incorrect OAuth state or nonce, cross-origin changes, stale tabs and revoked sessions', async () => {
  const { request, login } = await fixture()
  await login('someone', 'state')
  await login('someone', 'nonce')
  const { cookie, uid } = await login('someone')
  expect((await request('settings', cookie, uid, {}, 'https://other.example')).status).toBe(403)
  expect((await request('settings', cookie, 'another-account', {})).status).toBe(401)
  expect((await request('logout', cookie, uid, {})).status).toBe(200)
  expect((await request('status', cookie, uid)).status).toBe(401)
  expect((await request('settings', '', '', {})).status).toBe(401)
})
it('isolates encrypted keys and profile data between people, supports another device, preserves competing saves', async () => {
  const { request, login, blobs } = await fixture()
  const a = await login('alice'),
    b = await login('bob'),
    again = await login('alice')
  const api = async (user: typeof a, path: string, body?: object) =>
    request(path, user.cookie, user.uid, body)
  const key = 'provider-' + randomBytes(20).toString('hex')
  const saved = await api(a, 'settings', { apiKey: key, elevenKey: key })
  expect(await saved.json()).toMatchObject({ hasKey: true, speech: true })
  expect(
    (await api(a, 'settings', { baseUrl: 'https://malicious.example/v1', apiKey: 'different' })).status,
  ).toBe(400)
  expect((await api(a, 'settings', { mode: 'chatgpt' })).status).toBe(400)
  const cfg = await (await api(again, 'status')).json()
  expect(cfg.hasKey).toBe(true)
  expect(JSON.stringify(cfg)).not.toContain(key)
  expect((await (await api(b, 'status')).json()).hasKey).toBe(false)
  const data = {
    version: 1,
    journal: { intro: false },
    dialogue: { jam: [{ text: 'private chat' }] },
    lessons: [],
    view: {},
    videoMoves: [],
    videos: [],
  }
  const first = await api(a, 'profile', { revision: null, data })
  const { revision } = await first.json()
  expect(revision).toBeTruthy()
  expect(await (await api(again, 'profile')).json()).toMatchObject({ data, revision })
  expect((await (await api(b, 'profile')).json()).data).toBeNull()
  expect((await api(a, 'profile', { revision, data })).status).toBe(200)
  expect((await api(again, 'profile', { revision, data })).status).toBe(409)
  const disk = JSON.stringify([...blobs])
  for (const text of [key, 'private chat', 'alice@example.com']) expect(disk).not.toContain(text)
  expect(await (await api(a, 'settings', { clearApi: true, clearEleven: true })).json()).toMatchObject({
    hasKey: false,
    speech: false,
  })
})
it('leaves guest practice available without deployment secrets', async () => {
  const serve = hosted(accounts({}))
  const req = (path: string) =>
    serve(new Request(origin + '/api/' + path, { headers: { 'X-Academy': '1' } }))
  expect(await (await req('profile')).json()).toEqual({ ready: false })
  expect(await (await req('status')).json()).toMatchObject({
    teacher: false,
    hasKey: false,
    canSignIn: false,
  })
  expect((await req('google')).headers.get('location')).toBe('/?account=unavailable')
})
