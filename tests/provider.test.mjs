import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { mkdtempSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { generateKeyPair, SignJWT } from 'jose'

const temp = mkdtempSync(join(tmpdir(), 'academy-test-'))
vi.stubEnv('OP1_ACADEMY_HOME', temp)
vi.stubEnv('OP1_ACADEMY_GUIDE', temp)
vi.stubEnv('OP1_ACADEMY_EMULATOR', temp)
const { createApp } = await import('../server/index.mjs')
const { astra, changedConfig, endpoint, getConfig } = await import('../server/local.mjs')
const { cleanResponse, prompt, readResponse, validateMedia, speak, teach, transcribe } =
  await import('../server/teacher.mjs')
const { authorization, validateCallback, verifyIdentity } = await import('../server/session.mjs')
const { cachedChapter, referenceFor } = await import('../server/guide.mjs')
const config = {
  ...getConfig(),
  baseUrl: 'http://127.0.0.1:51986/v1',
  apiKey: 'fake-unit-test-token',
  elevenKey: 'only-in-test',
}
const media = 'data:audio/wav;base64,' + 'A'.repeat(100)
const image = 'data:image/jpeg;base64,/9j/AAAA'
const example = {
  question: 'Which count has the sharp sound?',
  audio: media,
  frames: [{ url: image, seconds: 0.3 }],
}
const server = createApp()
let url = ''
beforeAll(async () => {
  writeFileSync(
    join(temp, 'sequencers.txt'),
    '7.3 Endless sequencer\nUse Endless to recall notes.\n7.4 Tombola sequencer\nSet gravity and a rebound.\n7.9 Finger sequencer\nWhite keys choose patterns.\n7.10 Finger functionality\nDrum uses two gorillas.',
  )
  await new Promise((resolve, reject) => {
    server.once('error', reject)
    server.listen(0, '127.0.0.1', resolve)
  })
  url = 'http://127.0.0.1:' + server.address().port
})
afterEach(() => vi.unstubAllGlobals())
afterAll(async () => {
  await new Promise((resolve) => server.close(resolve))
  rmSync(temp, { recursive: true, force: true })
  vi.unstubAllEnvs()
})
const request = (path, body, headers = {}) =>
  fetch(url + '/api/' + path, {
    method: body ? 'POST' : 'GET',
    headers: { 'X-Academy': '1', 'Content-Type': 'application/json', ...headers },
    body: body ? JSON.stringify(body) : undefined,
    redirect: 'manual',
  })

describe('Local service', () => {
  it('requires an explicit install and exposes no route for guest files', async () => {
    expect(await (await request('emulator')).json()).toMatchObject({ ready: false })
    for (const name of ['nand.bin', 'otp.bin', 'bootrom.bin', 'op1emu-web.wasm']) {
      expect((await fetch(url + '/runtime/op1/' + name)).status).toBe(404)
    }
    expect((await request('emulator', { install: true, file: 'nand.bin' })).status).toBe(400)
    expect((await request('emulator', { install: false })).status).toBe(400)
    expect(
      (await request('emulator', { install: true }, { 'X-Academy': '', Origin: 'https://elsewhere.test' }))
        .status,
    ).toBe(403)
  })
  it('accepts loopback HTTP and remote HTTPS without credentials embedded in the URL', () => {
    expect(endpoint('http://[::1]:8080/v1/')).toBe('http://[::1]:8080/v1')
    expect(endpoint('https://music.example/v1/')).toBe('https://music.example/v1')
    for (const url of [
      'http://remote.example/v1',
      'https://name:pass@test.example/v1',
      'https://test.example?key=123',
      'file:///secret',
    ])
      expect(() => endpoint(url)).toThrow()
  })
  it('associates the provider key only with its original endpoint', () => {
    expect(() => changedConfig(config, { baseUrl: 'https://elsewhere.example/v1' })).toThrow(/new key/)
    expect(changedConfig(config, { clearApi: true })).not.toHaveProperty('apiKey')
    expect(changedConfig(config, { apiKey: '' }).apiKey).toBe(config.apiKey)
  })
  it('limits calls to this browser origin and rejects untyped bodies', async () => {
    expect((await fetch(url + '/api/status')).status).toBe(403)
    expect((await request('settings', {}, { Origin: 'https://unrelated.example' })).status).toBe(403)
    expect((await request('settings', {}, { 'Content-Type': 'text/plain' })).status).toBe(415)
    const r = await request('status')
    expect(r.headers.get('cache-control')).toBe('no-store')
    expect(r.headers.get('content-security-policy')).toContain("frame-ancestors 'none'")
  })
  it('never returns saved keys, exposes settings files or sends them to a different endpoint', async () => {
    expect(
      (
        await request('settings', {
          apiKey: config.apiKey,
          elevenKey: config.elevenKey,
          baseUrl: config.baseUrl,
        })
      ).status,
    ).toBe(200)
    const data = await (await request('status')).json()
    expect(data).toMatchObject({ teacher: true, speech: true, transcription: true, hasKey: true })
    expect(JSON.stringify(data)).not.toContain(config.apiKey)
    expect(JSON.stringify(data)).not.toContain(config.elevenKey)
    if (process.platform !== 'win32')
      expect(statSync(join(temp, 'providers.json')).mode & 0o777).toBe(0o600)
    expect((await fetch(url + '/providers.json')).status).toBe(404)
    expect((await request('settings', { baseUrl: 'https://different.example' })).status).toBe(400)
    expect((await request('guide/providers')).status).toBe(404)
  })
  it('reads search hits only from the local manual manifest', async () => {
    const r = await request('guide-search?q=tombola')
    expect(await r.json()).toEqual({ matches: ['sequencers'] })
    expect((await referenceFor({ question: 'How do I use Tombola?' }))[0].heading).toContain('Tombola')
    expect((await referenceFor({ question: 'How do the two monkeys work?' }))[0].heading).toContain('7.10')
    expect(await cachedChapter('../other')).toBeUndefined()
    expect(await referenceFor({ question: 'How do I make a melody?' })).toEqual([])
  })
})
describe('ChatGPT sign-in', () => {
  it('uses a bound, expiring PKCE flow', () => {
    const { url, pending } = authorization(4317)
    expect(url.origin).toBe('https://auth.openai.com')
    expect(url.searchParams.get('code_challenge_method')).toBe('S256')
    expect(url.searchParams.get('resource')).toBe('https://api.openai.com/v1')
    expect(url.searchParams.get('redirect_uri')).toBe('http://127.0.0.1:4317/auth/callback')
    expect(url.href).not.toContain(pending.verifier)
    const q = new URLSearchParams({ code: 'example-code', state: pending.state, client_id: 'client-abc' })
    expect(validateCallback(q, pending, pending.binding)).toMatchObject({ client: 'client-abc' })
    expect(() => validateCallback(q, pending, 'wrong-cookie')).toThrow()
    expect(() => validateCallback(q, { ...pending, created: 0 }, pending.binding)).toThrow()
    q.append('state', pending.state)
    expect(() => validateCallback(q, pending, pending.binding)).toThrow()
  })
  it('validates identity signature, audience, subject, expiration and nonce', async () => {
    const { publicKey, privateKey } = await generateKeyPair('RS256')
    const sign = (exp = '2m') =>
      new SignJWT({ email: 'fake@example.com', nonce: 'right-nonce' })
        .setProtectedHeader({ alg: 'RS256' })
        .setIssuedAt()
        .setIssuer('https://auth.openai.com')
        .setSubject('learner')
        .setAudience('abc')
        .setExpirationTime(exp)
        .sign(privateKey)
    const token = await sign()
    const expected = { client: 'abc', subject: 'learner', nonce: 'right-nonce' }
    await expect(verifyIdentity(token, expected, publicKey)).resolves.toMatchObject({ subject: 'learner' })
    for (const patch of [{ client: 'other' }, { subject: 'wrong' }, { nonce: 'incorrect' }])
      await expect(verifyIdentity(token, { ...expected, ...patch }, publicKey)).rejects.toThrow()
    await expect(verifyIdentity(await sign('0s'), expected, publicKey)).rejects.toThrow()
    await expect(
      verifyIdentity(token, expected, (await generateKeyPair('RS256')).publicKey),
    ).rejects.toThrow()
  })
  it('redirects only the browser that requested the sign-in and consumes a ticket once', async () => {
    const r = await request('sign-in', {})
    const { path } = await r.json()
    expect(path).toMatch(/^\/auth\/go\?ticket=/)
    const cookie = r.headers.get('set-cookie')
    expect(cookie).toMatch(/HttpOnly/)
    const opts = { redirect: 'manual', headers: { cookie: cookie.split(';')[0] } }
    const authorized = await fetch(url + path, opts)
    expect(new URL(authorized.headers.get('location')).origin).toBe('https://auth.openai.com')
    expect((await fetch(url + path, opts)).status).not.toBe(303)
  })
})
describe('Teacher and media', () => {
  it('sends raw sound and selected camera frames only when attached', () => {
    const req = validateMedia(example)
    const body = prompt(req)
    expect(body.input[0].content.map((x) => x.type)).toEqual([
      'input_text',
      'input_audio',
      'input_text',
      'input_image',
    ])
    expect(body.input[0].content[1].audio_url).toBe(media)
    expect(prompt(validateMedia({ question: 'What is a drop?' })).input[0].content).toHaveLength(1)
    expect(() =>
      validateMedia({ ...example, frames: [{ url: 'https://somewhere.example/face.jpg', seconds: 0 }] }),
    ).toThrow()
    expect(() => validateMedia({ ...example, audio: undefined })).toThrow()
    expect(() => validateMedia({ ...example, audio: 'data:text/plain;base64,QQ==' })).toThrow()
  })
  it('keeps unsupported media off plan and text-only connections', async () => {
    const fake = vi.fn()
    vi.stubGlobal('fetch', fake)
    for (const cfg of [
      { ...config, mode: 'chatgpt' },
      { ...config, audioCapable: false },
    ])
      await expect(teach(example, undefined, cfg)).rejects.toThrow(/audio-capable/i)
    expect(fake).not.toHaveBeenCalled()
  })
  it('validates playable actions, keeping the response if a suggested demo is invalid', () => {
    const demo = {
      type: 'demo',
      label: 'Play',
      phrase: {
        kind: 'synth',
        beats: 4,
        hits: [
          { note: 60, beat: 2, length: 1 },
          { note: 64, beat: 0, length: 0.5 },
        ],
      },
    }
    const run = (action) =>
      cleanResponse(
        JSON.stringify({ reply: 'Try a gap.', action, tone: '[unknown]' }),
        validateMedia(example),
      )
    const visual = (data) =>
      cleanResponse(
        JSON.stringify({ reply: 'Watch this.', action: demo, visual: data }),
        validateMedia(example),
      ).visual
    expect(visual({ screen: 'finger', mode: 'fill-in', voice: 'drum', data: '<svg />' })).toEqual({
      screen: 'Finger',
      mode: 'fill in',
      voice: 'drum',
    })
    expect(visual({ screen: 'Pattern', hits: [{ step: 0, note: 53 }] })).toBeUndefined()
    expect(visual({ recipe: 'tape', step: 3 })).toEqual({ screen: 'Guide', recipe: 'tape', step: 3 })
    const walkthrough = (nextScreens) =>
      cleanResponse(
        JSON.stringify({ reply: 'Turn orange.', visual: { screen: 'Finger' }, nextScreens }),
        validateMedia(example),
      )
    expect(walkthrough([{ screen: 'Finger', mode: 'fill-in', html: 'untrusted' }]).nextScreens).toEqual([
      { screen: 'Finger', mode: 'fill in' },
    ])
    expect(
      walkthrough([{ screen: 'Finger' }, { screen: 'broken' }, { screen: 'Tape' }]).nextScreens,
    ).toBeUndefined()
    expect(walkthrough(Array(5).fill({ screen: 'Finger' })).nextScreens).toBeUndefined()
    expect(run(demo).action.phrase.hits[0].note).toBe(64)
    expect(
      run({ ...demo, phrase: { ...demo.phrase, hits: [{ note: 100, beat: 0, length: 1 }] } }).action,
    ).toBeUndefined()
    expect(run({ type: 'url', label: 'Leave' })).toMatchObject({
      reply: 'Try a gap.',
      tone: 'warmly',
      grounding: 'Audio + 1 hand frames',
    })
  })
  it('requests Astra without provider storage and keeps errors free of response bodies', async () => {
    const fake = vi
      .fn()
      .mockResolvedValueOnce(Response.json({ output_text: 'Listen to the low hit.' }))
      .mockResolvedValueOnce(new Response('some sensitive detail', { status: 429 }))
    vi.stubGlobal('fetch', fake)
    const result = await teach(example, undefined, config)
    expect(result.reply).toBe('Listen to the low hit.')
    expect(fake.mock.calls[0][0]).toBe(config.baseUrl + '/responses')
    const options = fake.mock.calls[0][1]
    expect(options.redirect).toBe('error')
    expect(JSON.parse(options.body)).toMatchObject({ model: astra, store: false })
    await expect(teach(example, undefined, config)).rejects.toThrow(/usage limit/)
  })
  it('requires a complete SSE stream before presenting advice', async () => {
    const stream = (text) => new Response(text, { headers: { 'content-type': 'text/event-stream' } })
    const delta = 'data: {"type":"response.output_text.delta","delta":"Hi"}\r\n\r\n'
    await expect(
      readResponse(stream(delta + 'data: {"type":"response.completed","response":{}}\n\n')),
    ).resolves.toBe('Hi')
    await expect(readResponse(stream(delta))).rejects.toThrow(/early/)
  })
  it('keeps spoken questions when optional transcript cleanup is unavailable', async () => {
    const fake = vi
      .fn()
      .mockResolvedValueOnce(Response.json({ text: 'My OP-1.' }))
      .mockResolvedValueOnce(new Response('', { status: 404 }))
    vi.stubGlobal('fetch', fake)
    const heard = await transcribe(new Blob(['voice'], { type: 'audio/webm' }), true, undefined, config)
    expect(heard).toEqual({ text: 'My OP-1.', cleaned: false })
    expect(fake.mock.calls[0][0]).toBe(config.baseUrl + '/audio/transcriptions')
    expect(JSON.parse(fake.mock.calls[1][1].body).model).toBe(config.cleanupModel)
  })
  it('uses the configured ElevenLabs voice and one approved tone tag', async () => {
    const fake = vi
      .fn()
      .mockResolvedValue(new Response('mp3', { headers: { 'Content-Type': 'audio/mpeg' } }))
    vi.stubGlobal('fetch', fake)
    await speak({ text: '[extra] OP-1', tone: 'curious' }, undefined, config)
    expect(fake.mock.calls[0][0]).toContain(config.voiceId)
    expect(JSON.parse(fake.mock.calls[0][1].body)).toMatchObject({
      model_id: 'eleven_v4_turbo',
      text: '[curious]  O P one',
    })
  })
})
describe('camera review consent boundaries', () => {
  const overview = { phase: 'overview', duration: 12 }
  const detail = { phase: 'detail', duration: 12, center: 5 }
  const frames = Array.from({ length: 18 }, (_, i) => ({ seconds: 4.1 + i / 10, url: image }))
  it('only accepts a single request for more frames from an opted-in overview', () => {
    const req = validateMedia({ ...example, motion: overview })
    expect(prompt(req).instructions).toContain('inspect_motion')
    expect(cleanResponse('{"inspect_motion":5}', req)).toEqual({ inspect_motion: 5 })
    expect(cleanResponse('{"reply":"I can only see a wall."}', req).reply).toContain('wall')
    expect(() => cleanResponse('{"inspect_motion":14}', req)).toThrow(/outside/)
    expect(() => cleanResponse('{"inspect_motion":1}', validateMedia(example))).toThrow()
    expect(() =>
      cleanResponse('{"inspect_motion":5}', validateMedia({ ...example, frames, motion: detail })),
    ).toThrow()
  })
  it('enforces the frame budget and timestamp bounds before sending to the provider', () => {
    expect(() => validateMedia({ ...example, frames })).toThrow()
    expect(() => validateMedia({ ...example, frames, motion: overview })).toThrow()
    expect(() => validateMedia({ ...example, frames: undefined, motion: overview })).toThrow()
    expect(() => validateMedia({ ...example, frames: [...frames].reverse(), motion: detail })).toThrow()
    expect(() => validateMedia({ ...example, motion: { ...detail, center: 13 } })).toThrow()
    expect(() => validateMedia({ ...example, motion: detail })).toThrow()
    expect(() => validateMedia({ ...example, frames, motion: { ...detail, center: 10 } })).toThrow()
    expect(() =>
      validateMedia({ ...example, frames, motion: { ...detail, source: 'another-video' } }),
    ).toThrow()
    const req = validateMedia({ ...example, frames, motion: detail })
    expect(prompt(req).input[0].content.filter((f) => f.type === 'input_image')).toHaveLength(18)
    expect(cleanResponse('{"reply":"Try a smaller reach."}', req).grounding).toMatch(/motion.*18/)
  })
})
describe('musical exchanges', () => {
  const trade = {
    beats: 4,
    bpm: 84,
    kind: 'drum',
    evidence: 'keys',
    opening: [{ note: 53, beat: 0.1, length: 0.2 }],
    choices: [{ change: 'echo', cue: 'Repeat the low sound.' }],
  }
  it('keeps the first bar in the client and permits only an offered change', () => {
    const req = validateMedia({ question: 'How could I answer?', context: { trade } })
    expect(prompt(req).instructions).toContain('trade.opening')
    expect(cleanResponse('{"reply":"Another kick","change":"echo"}', req).turn).toEqual({ change: 'echo' })
    expect(() => cleanResponse('{"reply":"Shift it","change":"shift"}', req)).toThrow()
    expect(() => validateMedia({ ...example, context: { trade } })).toThrow()
  })
  it('only accepts an audio answer inside a four-beat window in the requested voice', () => {
    const req = validateMedia({
      question: 'How could I answer?',
      audio: media,
      context: { trade: { beats: 4, bpm: 120, evidence: 'audio', kind: 'drum' } },
    })
    const response = (kind = 'drum', beat = 3, length = 0.5) =>
      JSON.stringify({
        reply: 'Keep the gap',
        answer: { kind, beats: 4, hits: [{ beat, length, note: 55 }] },
      })
    expect(cleanResponse(response(), req).turn.answer.kind).toBe('drum')
    expect(() => cleanResponse(response('synth'), req)).toThrow()
    expect(() => cleanResponse(response('drum', 3.9, 0.6), req)).toThrow()
    expect(() => cleanResponse('{"reply":"No","change":"echo"}', req)).toThrow()
  })
})
describe('two stills for one OP-1 screen check', () => {
  const jpeg = 'data:image/jpeg;base64,/9j/' + 'a'.repeat(90)
  const displayCheck = {
    visual: { screen: 'Finger', untrusted: 'ignored' },
    seconds: 2.4,
    target: jpeg,
    crop: jpeg + 'b',
  }
  const check = { question: 'Which mode?', displayCheck }
  it('orders the simulated example before the cropped photo and keeps private context out', () => {
    const req = validateMedia(check)
    expect(req.displayCheck.visual).toEqual({ screen: 'Finger' })
    const body = prompt(req)
    const content = body.input[0].content
    expect(content.map((v) => v.type)).toEqual([
      'input_text',
      'input_text',
      'input_image',
      'input_text',
      'input_image',
    ])
    expect(content[2].image_url).toBe(jpeg)
    expect(content[4].image_url).toBe(jpeg + 'b')
    expect(body.instructions).toContain('two still images')
    expect(body.instructions).not.toContain('No camera images')
    expect(cleanResponse('{"reply":"Compare the arrows."}', req)).toMatchObject({
      grounding: 'Screen crop + example',
      visual: { screen: 'Finger' },
    })
  })
  it('keeps ordered display pairs together and allows a wrapped or slowed reference clock', () => {
    const { visual, ...images } = displayCheck
    const a = { ...images, at: 0.125 },
      b = { ...images, at: 1.257, seconds: 0.31, target: jpeg + 'c', crop: jpeg + 'd' }
    const input = (pairs) => ({ ...check, displayCheck: { visual, pairs } })
    const req = validateMedia(input([a, b]))
    const body = prompt(req)
    const content = body.input[0].content
    expect(content.filter((x) => x.type === 'input_image').map((x) => x.image_url)).toEqual([
      a.target,
      a.crop,
      b.target,
      b.crop,
    ])
    expect(content[5].text).toContain('0.310')
    expect(content[7].text).toContain('1.257')
    expect(body.instructions).toContain('ordered pairs')
    expect(cleanResponse('{"reply":"Listen for the return."}', req).grounding).toBe('2 display comparisons')
    for (const list of [
      [],
      [a, a],
      [b, a],
      [{ ...a, at: 8.1 }],
      [{ ...a, source: 'private' }],
      [{ ...a, crop: 'file:///video' }],
      Array.from({ length: 7 }, (_, i) => ({ ...a, at: i })),
    ])
      expect(() => validateMedia(input(list))).toThrow()
    expect(() => validateMedia({ ...input([a]), displayCheck: { ...displayCheck, pairs: [a] } })).toThrow()
  })
  it('rejects remote references, unknown screens, or extra media and history', () => {
    for (const bad of [
      { target: 'https://example.org/source.jpg' },
      { crop: 'file:///camera.jpg' },
      { visual: { screen: 'Bad' } },
      { crop: jpeg.repeat(12000) },
    ]) {
      expect(() => validateMedia({ ...check, displayCheck: { ...displayCheck, ...bad } })).toThrow()
    }
    for (const bad of [
      { audio: 'data:audio/wav;base64,' + 'a'.repeat(90) },
      { history: [{ role: 'student', text: 'secret' }] },
      { context: { keys: [] } },
    ]) {
      expect(() => validateMedia({ ...check, ...bad })).toThrow()
    }
  })
})
it('limits virtual panel reviews to selected ordered moments and treats them as simulator evidence', () => {
  const jpeg = 'data:image/jpeg;base64,/9j/' + 'A'.repeat(100)
  const a = { at: 0.72, caption: 'Sequencer list · Shift + Seq', frame: jpeg }
  const b = { at: 1.1, caption: 'Finger · F3 + G3', frame: jpeg + 'b' }
  const input = (moves) => ({ question: 'Why both patterns?', displayCheck: { moves } })
  const late = { ...b, at: 179.75 }
  expect(validateMedia(input([a, late])).displayCheck.moves[1]).toEqual(late)
  const req = validateMedia(input([a, b]))
  const body = prompt(req)
  const fields = body.input[0].content
  expect(fields.map((i) => i.type)).toEqual([
    'input_text',
    'input_text',
    'input_image',
    'input_text',
    'input_image',
  ])
  expect(fields[1].text).toContain('0.720 seconds · Sequencer list · Shift + Seq')
  expect(fields[3].text).toContain('Finger · F3 + G3')
  expect(fields[4].image_url).toBe(b.frame)
  expect(body.instructions).toContain('virtual OP-1, in order')
  expect(body.instructions).not.toContain('two still images')
  expect(cleanResponse('{"reply":"Try holding Shift."}', req).grounding).toBe('Virtual OP-1 · 2 moments')
  for (const moves of [
    [],
    [b, a],
    [b, b],
    [{ ...b, at: 180.01 }],
    [{ ...b, frame: 'https://example.org/1.jpg' }],
    [{ ...a, eventLog: [] }],
    Array.from({ length: 7 }, (_, i) => ({ ...a, at: i })),
  ])
    expect(() => validateMedia(input(moves))).toThrow()
  for (const extra of [
    { history: [{ role: 'teacher', text: 'old message' }] },
    { context: { patch: 'example' } },
    { frames: [] },
  ])
    expect(() => validateMedia({ ...input([a]), ...extra })).toThrow()
})

describe('Astra performs a complete setup with hands', () => {
  const req = { context: {}, question: 'you do it I want to watch you do it on the op1' }
  const parse = (value) => cleanResponse(JSON.stringify({ reply: 'Watch.', ...value }), req)
  const song = {
    kind: 'synth',
    beats: 8,
    hits: [
      { beat: 4, length: 0.4, note: 66 },
      { beat: 0, length: 0.5, note: 61 },
    ],
  }
  it('validates the whole demonstration and remembers its ordering without allowing commands or media URLs', () => {
    const hardware = {
      bpm: 80,
      steps: [
        { screen: 'String', turn: 'green', from: 56, values: [51, 20, 54, 68], url: 'not media' },
        { phrase: song },
        { screen: 'Endless', length: 16, enter: true, hits: [{ step: 1, note: 61 }] },
        { screen: 'Tape', track: 3, bars: 2 },
        { screen: 'Loop', mode: 'loop a take' },
        { screen: 'Pattern', voice: 'drum', length: 16 },
        { screen: 'Tape', track: 4, bars: 2 },
      ],
    }
    const a = parse({ hardware })
    expect(a.showHands).toBe(true)
    expect(a.showIssue).toBeUndefined()
    expect(a.hardware.steps).toHaveLength(7)
    expect(a.hardware.steps[0].url).toBeUndefined()
    expect(a.hardware.steps[1].phrase.hits.map((h) => h.note)).toEqual([61, 66])
    expect(a.hardware.steps[3]).toMatchObject({ track: 3, bars: 2 })
    expect(parse({ hardware: true }).showHands).toBe(true)
    expect(parse({}).showHands).toBe(true)
    const ordinary = cleanResponse('{"reply":"Listen.","visual":{"screen":"String"}}', {
      ...req,
      question: 'How does String work?',
    })
    expect(ordinary.showHands).toBe(false)
    const unwanted = cleanResponse(
      JSON.stringify({ reply: 'Watch.', hardware, visual: { screen: 'String' } }),
      { ...req, question: 'Just the screen, no hands please.' },
    )
    expect(unwanted.showHands).toBe(false)
    expect(unwanted.hardware).toBeUndefined()
    expect(unwanted.visual.screen).toBe('String')
  })
  it('accepts a long playthrough, guards its budget and never silently skips one invalid screen', () => {
    const phrase = { phrase: song, repeat: 16 }
    expect(parse({ hardware: { steps: Array(4).fill(phrase) } }).hardware.steps).toHaveLength(4)
    for (const steps of [
      [],
      Array(5).fill(phrase),
      [{ screen: 'String' }, { screen: 'Field only' }, phrase],
      [{ ...phrase, repeat: 17 }],
      [{ screen: 'Tape', track: 5 }],
      [{ screen: 'Tape', bars: 33 }],
      [{ screen: 'Loop', mode: 'invent' }],
      Array(49).fill({ screen: 'Drum' }),
    ]) {
      const a = parse({ hardware: { steps } })
      expect(a.hardware).toBeUndefined()
      expect(a.showIssue).toContain('OP-1')
    }
    const extended = parse({
      visual: { screen: 'String' },
      nextScreens: Array(7).fill({ screen: 'Envelope' }),
    })
    expect(extended.hardware.steps).toHaveLength(8)
    expect(extended.nextScreens).toBeUndefined()
  })
})
