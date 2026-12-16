import { lookup } from 'node:dns/promises'
import { request as http } from 'node:http'
import { request as https } from 'node:https'
import { isIP } from 'node:net'
import { pipeline } from 'node:stream/promises'
import ipaddr from 'ipaddr.js'
import { PublicError } from './local.mjs'

export const radioAgent = 'OP1Academy/1.0 (+https://github.com/joey12725/op1-academy)'
const unavailable = () =>
  new PublicError(502, 'This station isn’t broadcasting a playable stream. Try another station.')

// The directory is crowdsourced. Treat its addresses and every redirect as untrusted.
// Accept ordinary streaming ports only. Reject local names and non-public IPs even
// when an address is written as an integer, mapped IPv6, or a DNS alias.
function publicAddress(address) {
  if (!isIP(address) || address.includes('%')) return false
  const ip = ipaddr.parse(address)
  return ip.range() === 'unicast' && (ip.kind() === 'ipv4' || (ip.parts[0] & 0xe000) === 0x2000)
}
function hostname(url) {
  return url.hostname.replace(/^\[|\]$/g, '')
}
export function stationUrl(value, base) {
  if (typeof value !== 'string' || !value || value.length > 2048) return
  try {
    const url = new URL(value, base)
    const host = hostname(url)
    if (
      !['http:', 'https:'].includes(url.protocol) ||
      url.username ||
      url.password ||
      (url.port && !/^8\d{3}$/.test(url.port)) ||
      (isIP(host)
        ? !publicAddress(host)
        : !host.includes('.') ||
          /\.(?:local|localhost|home|internal|arpa|test|invalid|onion)\.?$/i.test(host)) ||
      /\.(?:m3u8?|pls|asx|xspf)$/i.test(url.pathname)
    )
      return
    url.hash = ''
    return url
  } catch {
    return
  }
}
export async function stationAddresses(url, resolve = lookup) {
  const host = hostname(url)
  const found = isIP(host) ? [{ address: host, family: isIP(host) }] : await resolve(host, { all: true })
  if (!found.length || !found.every(({ address }) => publicAddress(address))) throw unavailable()
  return found
}

function connect(url, addresses, signal) {
  // Keep the real host for TLS and the Host header, but never resolve again.
  // No shared connection pool, redirects, request headers or cookies.
  return new Promise((resolve, reject) => {
    const request = url.protocol === 'https:' ? https : http
    const req = request(
      url,
      {
        agent: false,
        signal,
        lookup(_host, options, callback) {
          if (options.all) callback(null, addresses)
          else callback(null, addresses[0].address, addresses[0].family)
        },
        headers: {
          'User-Agent': radioAgent,
          Accept: 'audio/*',
          'Icy-MetaData': '0',
          'Accept-Encoding': 'identity',
        },
      },
      resolve,
    )
    req.on('error', reject)
    req.setTimeout(12500, () => req.destroy(unavailable()))
    req.end()
  })
}

const types = new Map([
  ['audio/mpeg', 'audio/mpeg'],
  ['audio/mp3', 'audio/mpeg'],
  ['audio/x-mpeg', 'audio/mpeg'],
  ['audio/aac', 'audio/aac'],
  ['audio/aacp', 'audio/aac'],
  ['audio/x-aac', 'audio/aac'],
  ['audio/ogg', 'audio/ogg'],
  ['application/ogg', 'audio/ogg'],
  ['audio/opus', 'audio/ogg'],
])

export async function openStation(target, signal, resolve = lookup, dial = connect) {
  let url = stationUrl(target)
  for (let redirects = 0; url && redirects <= 4; redirects++) {
    signal.throwIfAborted()
    const addresses = await stationAddresses(url, resolve)
    signal.throwIfAborted()
    const upstream = await dial(url, addresses, signal)
    const headers = upstream.headers
    if ([301, 302, 303, 307, 308].includes(upstream.statusCode)) {
      upstream.destroy()
      url = stationUrl(headers.location, url)
      continue
    }
    const type = types.get(headers['content-type']?.split(';')[0].trim().toLowerCase())
    if (
      upstream.statusCode !== 200 ||
      !type ||
      Number(headers['icy-metaint']) > 0 ||
      (headers['content-encoding'] && headers['content-encoding'] !== 'identity')
    ) {
      upstream.destroy()
      break
    }
    return { upstream, type }
  }
  throw unavailable()
}

// Pipe only the encoded audio. In particular, never forward remote headers,
// metadata, redirects, or a playlist for the browser to follow.
export async function relayStation(target, res, onPlay) {
  const controller = new AbortController()
  const abort = () => controller.abort()
  const deadline = setTimeout(abort, 10000)
  res.once('close', abort)
  let counted
  try {
    const { upstream, type } = await openStation(target, controller.signal)
    clearTimeout(deadline)
    const start = Date.now()
    res.writeHead(200, { 'Content-Type': type, 'Accept-Ranges': 'none' })
    // Only count a sustained listen, never the stations crossed in a sweep.
    counted = setTimeout(onPlay, 3500)
    await pipeline(
      upstream,
      async function* (input) {
        let bytes = 0
        for await (const chunk of input) {
          bytes += chunk.length
          if (bytes > 512000 + 128 * (Date.now() - start)) throw unavailable()
          yield chunk
        }
      },
      res,
      { signal: controller.signal },
    )
  } catch {
    if (!res.headersSent) throw unavailable()
    res.destroy()
  } finally {
    clearTimeout(deadline)
    clearTimeout(counted)
    abort()
  }
}
