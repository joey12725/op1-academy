import { randomUUID } from 'node:crypto'
import { once } from 'node:events'
import { describe, expect, it, vi } from 'vitest'
import { createApp } from '../server/index.mjs'
import { places, radioService } from '../server/radio.mjs'
import { openStation, stationUrl } from '../server/radioStream.mjs'

const signal = new AbortController().signal
const place = {
  name: 'Tokyo',
  region: 'Tokyo',
  country: 'Japan',
  code: 'JP',
  latitude: 35.69,
  longitude: 139.69,
  countryWide: false,
}
const query = { place, mp3: true, aac: true, ogg: false }
function row(name, options = {}) {
  const stationuuid = randomUUID()
  return {
    name,
    stationuuid,
    countrycode: 'JP',
    codec: 'MP3',
    lastcheckok: 1,
    url_resolved: 'https://station.example.org/' + stationuuid,
    ...options,
  }
}

describe('World radio directory', () => {
  it('uses a fixed search host, filters unusable places and offers the wider country', async () => {
    const city = {
      name: 'Tokyo',
      country_code: 'JP',
      country: 'Japan',
      feature_code: 'PPLC',
      admin1: 'Tokyo',
      latitude: 35.69,
      longitude: 139.69,
    }
    const request = vi.fn(async () =>
      Response.json({
        results: [
          { ...city, country_code: 'xx' },
          { ...city, latitude: 190 },
          { ...city, feature_code: 'HLL' },
          city,
          city,
        ],
      }),
    )
    const { places: choices } = await places({ query: 'Tokyo & co' }, signal, request)
    expect(choices).toEqual([place, expect.objectContaining({ countryWide: true, code: 'JP' })])
    expect(request.mock.calls[0][0].origin).toBe('https://geocoding-api.open-meteo.com')
    expect(request.mock.calls[0][0].searchParams.get('name')).toBe('Tokyo & co')
    expect((await places({ query: 'UK' }, signal, request)).places[0].code).toBe('GB')
    await expect(places({ query: 'a', url: 'http://elsewhere' }, signal, request)).rejects.toThrow()
    expect(request).toHaveBeenCalledTimes(1)
  })

  it('labels geography, removes duplicate and unsupported streams, and never returns stream addresses', async () => {
    const local = row('  Night\u0000 FM ', {
      geo_lat: 35.7,
      geo_long: 139.7,
      tags: 'jazz, soul, ambient, pop',
    })
    const request = vi.fn(async () =>
      Response.json([
        row('National'),
        row('Regional', { state: 'Tokyo' }),
        row('Near', { geo_lat: 36.35, geo_long: 139.7, codec: 'AAC+' }),
        local,
        row('Night FM MP3'),
        row('Mirror', { url_resolved: local.url_resolved }),
        row('HLS', { hls: 1 }),
        row('Unavailable', { lastcheckok: 0 }),
        row('No OGG', { codec: 'OGG' }),
        row('Other', { countrycode: 'PH' }),
        row('Private', { url_resolved: 'http://127.0.0.1/' }),
        row('Playlist', { url_resolved: 'https://example.org/station.m3u8' }),
        null,
      ]),
    )
    const service = radioService(request)
    const dial = await service.dial(query, signal)
    expect(dial.stations.map((s) => [s.name, s.area])).toEqual([
      ['Night FM', 'local'],
      ['Near', 'nearby'],
      ['Regional', 'region'],
      ['National', 'country'],
    ])
    expect(dial.stations[0].tags).toBe('jazz · soul · ambient')
    expect(JSON.stringify(dial)).not.toContain('station.example.org')
    expect((await service.dial({ ...query, aac: false }, signal)).stations).toHaveLength(3)
    expect(request).toHaveBeenCalledTimes(1)
    expect(request.mock.calls[0][0].searchParams.get('countrycode')).toBe('JP')
    expect(request.mock.calls[0][1]).toMatchObject({ redirect: 'error', credentials: 'omit' })
    await service.dial({ ...query, refresh: true }, signal)
    expect(request).toHaveBeenCalledTimes(2)
  })

  it('tries another mirror on oversized data and limits a large dial', async () => {
    const request = vi
      .fn(async () => Response.json(Array.from({ length: 105 }, (_, i) => row('Station ' + i))))
      .mockResolvedValueOnce(new Response('[]', { headers: { 'content-length': '9000000' } }))
    const dial = await radioService(request).dial(query, signal)
    expect(dial.stations).toHaveLength(96)
    expect(request.mock.calls[0][0].origin).not.toBe(request.mock.calls[1][0].origin)
    await expect(radioService(async () => Response.json([])).dial(query, signal)).rejects.toMatchObject({
      status: 404,
    })
  })

  it('revalidates saved station IDs after restart and uses a refreshed URL in preference to an old lookup', async () => {
    const station = row('Tokyo 1')
    const old = station.url_resolved
    const request = vi.fn(async () => Response.json([station]))
    const relay = vi.fn()
    const service = radioService(request, relay)
    const tune = { code: 'JP', id: station.stationuuid }
    const { ticket } = await service.tune(tune, signal)
    expect(request.mock.calls[0][0].pathname).toBe('/json/stations/byuuid/' + tune.id)
    expect(relay).not.toHaveBeenCalled()
    await service.stream(ticket, {})
    expect(relay.mock.calls[0][0]).toBe(old)
    station.url_resolved = 'https://new.example.org/fm'
    await service.dial({ ...query, refresh: true }, signal)
    await service.stream((await service.tune(tune, signal)).ticket, {})
    expect(relay.mock.calls[1][0]).toBe(station.url_resolved)
    await expect(service.tune({ ...tune, id: randomUUID() }, signal)).rejects.toMatchObject({ status: 404 })
    await expect(service.tune({ ...tune, code: 'PH' }, signal)).rejects.toMatchObject({ status: 404 })
  })
})

describe('radio relay', () => {
  it('refuses private addresses, credentials, unusual ports and playlists', () => {
    for (const u of [
      'http://localhost/',
      'http://printer.local./',
      'http://2130706433',
      'http://0x7f000001',
      'http://192.168.1.2:8000',
      'http://[::ffff:10.0.0.1]',
      'http://[fd00::1]',
      'http://[::1]',
      'http://169.254.169.254',
      'http://100.64.0.1',
      'https://user@host.example.org/live',
      'http://station.example.org:3000',
      'file:///tmp/track',
      'https://fm.example.org/a.pls?test=1',
    ])
      expect(stationUrl(u), u).toBeUndefined()
    expect(stationUrl('http://fm.example.org:8080/a#b')?.href).toBe('http://fm.example.org:8080/a')
  })

  it('pins validated DNS and rechecks redirects even for mixed public/private answers', async () => {
    const publicIp = { address: '8.8.8.8', family: 4 }
    const resolve = vi
      .fn()
      .mockResolvedValueOnce([publicIp])
      .mockResolvedValueOnce([publicIp, { address: '10.0.0.1', family: 4 }])
    const redirect = {
      statusCode: 302,
      headers: { location: 'https://other.example.org/live' },
      destroy: vi.fn(),
    }
    const dial = vi.fn(async () => redirect)
    await expect(openStation('https://fm.example.org/a', signal, resolve, dial)).rejects.toMatchObject({
      status: 502,
    })
    expect(dial).toHaveBeenCalledTimes(1)
    expect(dial.mock.calls[0][1]).toEqual([publicIp])
    expect(redirect.destroy).toHaveBeenCalledOnce()
    expect(resolve.mock.calls.map(([host]) => host)).toEqual(['fm.example.org', 'other.example.org'])
  })

  it('accepts a direct audio response and closes HTML, metadata and compressed responses', async () => {
    const resolve = async () => [{ address: '8.8.8.8', family: 4 }]
    const url = 'https://fm.example.org/live'
    for (const headers of [
      { 'content-type': 'text/html' },
      { 'content-type': 'audio/mpeg', 'icy-metaint': '200' },
      { 'content-type': 'audio/aac', 'content-encoding': 'gzip' },
    ]) {
      const destroy = vi.fn()
      await expect(
        openStation(url, signal, resolve, async () => ({ statusCode: 200, headers, destroy })),
      ).rejects.toThrow()
      expect(destroy).toHaveBeenCalledOnce()
    }
    const result = await openStation(url, signal, resolve, async () => ({
      statusCode: 200,
      headers: { 'content-type': 'audio/aacp; charset=utf-8' },
    }))
    expect(result.type).toBe('audio/aac')
  })

  it('protects the local API and permits exactly one same-origin play per opaque ticket', async () => {
    const station = row('My station')
    const request = vi.fn(async () => Response.json([station]))
    const relay = vi.fn(async (url, res, played) => {
      expect(url).toBe(station.url_resolved)
      res.writeHead(200, { 'Content-Type': 'audio/mpeg' })
      res.end('encoded')
      played()
    })
    const app = createApp({ radio: radioService(request, relay) })
    app.listen(0, '127.0.0.1')
    await once(app, 'listening')
    try {
      const base = 'http://127.0.0.1:' + app.address().port
      const headers = { 'X-Academy': '1', 'Content-Type': 'application/json' }
      const tune = { code: 'JP', id: station.stationuuid }
      const post = (body, h = headers) =>
        fetch(base + '/api/radio-tune', { method: 'POST', headers: h, body: JSON.stringify(body) })
      expect((await post(tune, {})).status).toBe(403)
      expect((await post({ ...tune, url: station.url_resolved })).status).toBe(400)
      expect(request).not.toHaveBeenCalled()
      const { ticket } = await (await post(tune)).json()
      expect(ticket).toMatch(/^[\w-]{32}$/)
      const stream = base + '/radio/stream/' + ticket
      expect((await fetch(stream)).status).toBe(404)
      expect(
        (await fetch(stream, { headers: { ...headers, origin: 'https://elsewhere.example.org' } })).status,
      ).toBe(404)
      expect((await fetch(stream, { method: 'POST', headers })).status).toBe(404)
      expect(relay).not.toHaveBeenCalled()
      const response = await fetch(stream, { headers })
      expect(response.headers.get('cache-control')).toBe('no-store')
      expect(await response.text()).toBe('encoded')
      expect((await fetch(stream, { headers })).status).toBe(404)
      expect(relay).toHaveBeenCalledOnce()
      expect(request.mock.calls.at(-1)[0].pathname).toBe('/json/url/' + tune.id)
    } finally {
      await new Promise((resolve) => app.close(resolve))
    }
  })
})
