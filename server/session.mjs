import { createHash, randomBytes, randomUUID } from 'node:crypto'
import { createRemoteJWKSet, jwtVerify } from 'jose'
import { setTimeout as pause } from 'node:timers/promises'
import { readLocal, saveLocal, resource, astra, PublicError, saveConfig } from './local.mjs'

const issuer = 'https://auth.openai.com'
const keys = createRemoteJWKSet(new URL(issuer + '/.well-known/jwks.json'))
const dynamicClient = 'dynamic_agent_client'
const scope = 'openid profile email offline_access resource.invoke chatgpt.tokens.use.direct'
const random = () => randomBytes(32).toString('base64url')
const forbidden = () =>
  new PublicError(401, 'ChatGPT sign-in needs to be renewed. Continue with ChatGPT in Settings.')
const activeGrant = (row) => !!row?.access && row?.scopes?.includes('chatgpt.tokens.use.direct')
const registerFile = 'registrations.json'
const load = () => readLocal(registerFile, { accounts: [] })
const save = (data) => saveLocal(registerFile, data)

export async function verifyIdentity(token, { client, nonce, subject }, keyset = keys) {
  const { payload } = await jwtVerify(token, keyset, {
    issuer,
    audience: client,
    algorithms: ['RS256', 'ES256'],
    requiredClaims: ['sub', 'iss', 'exp', 'aud', 'iat'],
  })
  if (
    !payload.sub ||
    (nonce && payload.nonce !== nonce) ||
    (subject && payload.sub !== subject) ||
    (payload.azp && payload.azp !== client)
  )
    throw forbidden()
  return { subject: payload.sub, email: String(payload.email || 'ChatGPT account') }
}

async function tokenRequest(fields) {
  const r = await fetch(issuer + '/api/accounts/oauth/token', {
    method: 'POST',
    body: new URLSearchParams({ ...fields, resource }),
    signal: AbortSignal.timeout(20000),
    redirect: 'error',
  })
  if (!r.ok) throw forbidden()
  return r.json()
}
function credentials(data, previous) {
  if (
    typeof data.access_token !== 'string' ||
    !Number.isFinite(+data.expires_in) ||
    +data.expires_in <= 0 ||
    String(data.token_type).toLowerCase() !== 'bearer'
  )
    throw forbidden()
  const scopes = data.scope?.split(/\s+/) ?? previous?.scopes ?? []
  if (!scopes.includes('chatgpt.tokens.use.direct'))
    throw new PublicError(
      403,
      'This registration has no ChatGPT plan permission. Reconnect to grant access.',
    )
  return {
    access: data.access_token,
    refresh: data.refresh_token ?? previous?.refresh,
    identity: data.id_token ?? previous?.identity,
    expires: Date.now() + data.expires_in * 1000,
    scopes,
  }
}
export function authorization(port, id) {
  const db = load()
  if (!db.host) {
    db.host = 'urn:uuid:' + randomUUID()
    save(db)
  }
  const previous = db.accounts.find((a) => a.id === id)
  if (id && !previous) throw forbidden()
  const pending = {
    nonce: random(),
    state: random(),
    verifier: random(),
    binding: random(),
    created: Date.now(),
    client: previous?.client,
    prior: id,
    subject: previous?.subject,
    callback: 'http://127.0.0.1:' + port + '/auth/callback',
  }
  const url = new URL(issuer + '/api/accounts/authorize')
  const params = {
    client_id: pending.client ?? dynamicClient,
    ext_agent_host_id: db.host,
    redirect_uri: pending.callback,
    response_type: 'code',
    nonce: pending.nonce,
    state: pending.state,
    scope,
    resource,
    code_challenge_method: 'S256',
    code_challenge: createHash('sha256').update(pending.verifier).digest('base64url'),
    ...(!previous ? { agent_name_hint: 'OP1 Academy' } : {}),
    ...(previous?.identity ? { id_token_hint: previous.identity } : {}),
  }
  url.search = new URLSearchParams(params)
  return { pending, url }
}
export function validateCallback(query, pending, binding) {
  if (
    !pending ||
    !binding ||
    pending.binding !== binding ||
    pending.state !== query.get('state') ||
    Date.now() - pending.created > 600000 ||
    query.has('error') ||
    query.getAll('state').length !== 1 ||
    query.getAll('code').length !== 1 ||
    query.getAll('client_id').length > 1
  )
    throw forbidden()
  const client = query.get('client_id') ?? pending.client,
    code = query.get('code')
  if (
    !client ||
    !code ||
    client === dynamicClient ||
    (pending.client && pending.client !== client) ||
    !/^[\w.-]{5,256}$/.test(client)
  )
    throw forbidden()
  return { client, code }
}
export async function callback(query, pending, binding) {
  const { client, code } = validateCallback(query, pending, binding)
  const data = await tokenRequest({
    grant_type: 'authorization_code',
    client_id: client,
    code,
    code_verifier: pending.verifier,
    redirect_uri: pending.callback,
  })
  const identity = await verifyIdentity(data.id_token, {
    client,
    nonce: pending.nonce,
    subject: pending.subject,
  })
  const auth = credentials(data)
  const db = load()
  const existing = db.accounts.find((a) => a.client === client)
  if (existing && (existing.subject !== identity.subject || existing.id !== pending.prior))
    throw forbidden()
  if (pending.prior && !existing) throw forbidden()
  const id = existing?.id ?? randomUUID()
  const account = { id, client, ...identity, ...auth, number: existing?.number ?? db.accounts.length + 1 }
  db.accounts = [...db.accounts.filter((a) => a.id !== id), account]
  db.current = id
  save(db)
  saveConfig({ mode: 'chatgpt' })
  return id
}
export function accountStatus() {
  const db = load()
  const accounts = db.accounts.map((row) => ({
    id: row.id,
    label: row.email + ' · ' + row.number,
    connected: activeGrant(row),
  }))
  const current = accounts.find((a) => a.id === db.current)
  return { accounts, active: current?.id, hasAccount: !!current?.connected, user: current?.label }
}
const renewing = new Map()
export async function access() {
  const db = load(),
    a = db.accounts.find((row) => row.id === db.current)
  if (!activeGrant(a)) throw forbidden()
  if (a.expires > Date.now() + 90000) return a.access
  if (!a.refresh) throw forbidden()
  if (renewing.has(a.id)) return renewing.get(a.id)
  const promise = (async () => {
    const data = await tokenRequest({
      grant_type: 'refresh_token',
      client_id: a.client,
      refresh_token: a.refresh,
    })
    if (data.id_token) await verifyIdentity(data.id_token, { client: a.client, subject: a.subject })
    const next = credentials(data, a)
    const fresh = load(),
      row = fresh.accounts.find((x) => x.id === a.id)
    if (!row || row.refresh !== a.refresh) throw forbidden()
    Object.assign(row, next)
    save(fresh)
    if (fresh.current !== a.id) throw forbidden()
    return row.access
  })()
  renewing.set(a.id, promise)
  try {
    return await promise
  } finally {
    renewing.delete(a.id)
  }
}
export function pickAccount(id) {
  const db = load()
  if (!activeGrant(db.accounts.find((a) => a.id === id))) throw forbidden()
  db.current = id
  save(db)
  saveConfig({ mode: 'chatgpt' })
}
export async function signOut(id) {
  if (renewing.has(id)) await renewing.get(id).catch(() => {})
  const db = load(),
    row = db.accounts.find((a) => a.id === id)
  if (!row) throw forbidden()
  const { client, subject, email, number, refresh } = row
  db.accounts = db.accounts.map((a) => (a.id === id ? { id, client, subject, email, number } : a))
  if (db.current === id) delete db.current
  save(db)
  let revoked = !refresh
  for (let i = 0; i < 2 && !revoked; i++) {
    try {
      if (i) await pause(650)
      const res = await fetch(issuer + '/api/accounts/oauth/revoke', {
        method: 'POST',
        body: new URLSearchParams({ client_id: client, token: refresh, token_type_hint: 'refresh_token' }),
        signal: AbortSignal.timeout(5500),
        redirect: 'error',
      })
      if (res.status === 200) revoked = true
      else if (res.status < 500) break
    } catch {
      /* Clear locally even if the provider is unreachable. */
    }
  }
  return { revoked }
}
