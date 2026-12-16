import { test, expect } from 'vitest'
import { authorLesson, validateLesson, lessonPrompt, readLesson } from '../server/lesson.mjs'
import {
  linkedScore,
  readMidi,
  readScore,
  findMidi,
  findScores,
  rankMidi,
  youtubeTitle,
} from '../server/catalog.mjs'
import { invented, scoreFile, soloLine } from './music-example'
import { wave } from '../src/audio/files'
const question = 'Can you teach this part?'
const ask = { question, role: 'Melody', source: { kind: 'request', title: 'Home exercise' } }
const locked = { ...invented.phrase, kind: 'synth', patch: 1, alternate: 0, transpose: 0, octave: 0 }
const image = { url: 'data:image/jpeg;base64,/9j/BBBB', seconds: 1 }
const audioURL = async (rate = 24000) =>
  'data:audio/wav;base64,' + Buffer.from(await wave([soloLine()], rate).arrayBuffer()).toString('base64')
test('the author sees a selection of stills, audio and notes only when present and within the clip', async () => {
  const audio = await audioURL()
  const source = { ...ask, source: { kind: 'clip', title: 'My jam' } }
  const req = validateLesson({
    ...source,
    audio,
    frames: [image],
    observations: [{ seconds: 1, pitch: 64 }],
  })
  const prompt = lessonPrompt(req)
  expect(prompt.input[0].content.map((v) => v.type)).toEqual([
    'input_text',
    'input_audio',
    'input_text',
    'input_image',
  ])
  expect(prompt.input[0].content[1].audio_url).toEqual(audio)
  expect(prompt.input[0].content[0].text).not.toContain('base64')
  expect(
    lessonPrompt(validateLesson({ ...source, frames: [image] })).input[0].content.map((v) => v.type),
  ).toEqual(['input_text', 'input_text', 'input_image'])
  const wrong = await audioURL(44100)
  for (const invalid of [
    { audio: wrong },
    { audio: audio.slice(0, -4) },
    { frames: [image, image] },
    { frames: [{ ...image, url: 'https://example.org/foo' }] },
    { audio, frames: [{ ...image, seconds: 5 }] },
    { audio, observations: [{ seconds: 4.2 }] },
    { observations: [{ seconds: 1 }] },
    { action: 'listen' },
    { action: 'revise', target: locked, prior: invented.outline, audio },
    { audio, video: 'https://example.org/' },
  ])
    expect(() => validateLesson({ ...source, ...invalid })).toThrow()
  await expect(authorLesson(req, undefined, { mode: 'chatgpt', audioCapable: true })).rejects.toThrow(
    'audio-capable',
  )
})
test('no audio means no marked audio span. The author cannot substitute another part on a locked revision', async () => {
  const answer = JSON.stringify({ ...invented, phrase: { ...invented.phrase, from: 0.4, to: 2.9 } })
  const req = validateLesson(ask)
  expect(readLesson(answer, req).region).toBeUndefined()
  const clip = validateLesson({ ...ask, audio: await audioURL() })
  expect(readLesson(answer, clip).region).toEqual({ from: 0.4, to: 2.9 })
  for (const timing of [{}, { from: 0.1, to: 9 }, { from: 2, to: 0.4 }, { from: 1, to: 1.01 }]) {
    expect(() =>
      readLesson(JSON.stringify({ ...invented, phrase: { ...invented.phrase, ...timing } }), clip),
    ).toThrow()
  }
  const edit = validateLesson({ ...ask, prior: invented.outline, target: locked, action: 'revise' })
  const out = readLesson(answer, edit)
  for (const key of ['phrase', 'patch', 'alternate', 'region']) expect(out[key]).toBeUndefined()
  expect(out.screens[0].screen).toBe('FM')
  expect(out.outline.title).toEqual(invented.outline.title)
  expect(() => validateLesson({ ...ask, role: 'Drums', target: locked })).toThrow()
  expect(() => validateLesson({ ...ask, source: { kind: 'midi', title: 'Score' } })).toThrow()
  expect(() =>
    readLesson(
      JSON.stringify({ ...invented, outline: { ...invented.outline, listen: 'https://example.org/' } }),
      req,
    ),
  ).toThrow()
  expect(() =>
    readLesson(
      JSON.stringify({
        ...invented,
        phrase: {
          ...invented.phrase,
          hits: [
            { beat: 0, note: 24, length: 1 },
            { beat: 3, note: 96, length: 0.1 },
          ],
        },
      }),
      req,
    ),
  ).toThrow()
})
test('catalog results are ranked by title and artist. Only the matching numeric ID can be opened', async () => {
  const query = { title: 'Hôtel Train', artist: 'Mel' }
  const good = {
    name: 'Mel - Hotel Train.mid',
    id: 13,
    downloadUrl: '/uploads/13.mid',
    slug: 'mel-hotel-train-mid',
  }
  const other = { name: 'Hotel Train', id: 1, downloadUrl: '/uploads/1.mid' }
  const forged = { ...good, id: 23, downloadUrl: 'https://example.org/23.mid' }
  const list = [other, forged, { ...good, id: 55 }, good, good]
  expect(rankMidi(list, query).map((r) => r.id)).toEqual([13, 1])
  const urls = []
  const { matches } = await findMidi(query, undefined, async (url, init) => {
    urls.push(url.toString())
    expect(init).toMatchObject({ redirect: 'error', credentials: 'omit' })
    return Response.json({ result: { results: urls.length === 1 ? [other] : list } })
  })
  expect(urls).toHaveLength(2)
  expect(urls.every((v) => v.startsWith('https://bitmidi.com/api/midi/search?'))).toBe(true)
  expect(matches[0]).toMatchObject({ id: 13, match: 'title', page: good.slug })
  let count = 0
  const f = async (u) => {
    count++
    expect(u.toString()).toBe('https://bitmidi.com/uploads/13.mid')
    return new Response(scoreFile())
  }
  for (const untrusted of [{ number: '13' }, { number: -13 }, { number: 13, url: 'extra' }])
    await expect(readMidi(untrusted, undefined, f)).rejects.toThrow()
  expect(count).toBe(0)
  expect((await readMidi({ number: 13 }, undefined, f)).length).toBe(scoreFile().length)
  await expect(readMidi({ number: 13 }, undefined, async () => new Response('not midi'))).rejects.toThrow(
    'standard MIDI',
  )
  await expect(
    readMidi(
      { number: 13 },
      undefined,
      async () => new Response(scoreFile(), { headers: { 'content-length': '5000000' } }),
    ),
  ).rejects.toThrow()
})
test('community arrangements and video titles never provide fetch destinations or markup', async () => {
  const query = { title: 'Bells', artist: 'Explorers' }
  const { matches } = await findScores(query, undefined, async (u) => {
    expect(u.origin).toBe('https://onlinesequencer.net')
    const title = u.searchParams.get('search')
    const artist = title.includes('Explorers')
    return new Response(
      '<div class="sequence-card"><div class="sequence-title" title="' +
        title +
        '"><a href="/' +
        (artist ? '49' : '51') +
        '">Name</a></div><div class="sequence-author"><a href="/user">Maker</a></div></div>',
    )
  })
  expect(matches[0]).toMatchObject({ id: 49, author: 'Maker', catalog: 'score' })
  expect(matches[1].id).toBe(51)
  await expect(
    readScore({ number: 49 }, undefined, async (u) => {
      expect(u.searchParams.get('id')).toBe('49')
      return new Response('<html></html>')
    }),
  ).rejects.toThrow('score data')
  const title = await youtubeTitle({ video: 'abcd1234EFG' }, undefined, async (u) => {
    expect(u.searchParams.get('url')).toBe('https://www.youtube.com/watch?v=abcd1234EFG')
    return Response.json({ title: ' Tiny jam ', html: 'player', author_name: 'Producer' })
  })
  expect(title).toEqual({ title: 'Tiny jam', artist: 'Producer' })
})
test('open a score by canonical ID or catalog page with no arbitrary URL or markup returned', async () => {
  const calls = []
  const fetcher = async (url) => {
    calls.push(url.href)
    return new Response(
      url.hostname === 'bitmidi.com'
        ? '<title>Porch Light.mid — Free MIDI — BitMidi</title><a href="https://elsewhere.invalid/3.mid">Download</a><a href="/uploads/557.mid">Music</a>'
        : '<title>Porch Light - Online Sequencer</title>',
    )
  }
  for (const item of [
    { kind: 'bitmidi', page: '../other-mid' },
    { kind: 'score', id: '3' },
    { kind: 'score', id: 44, url: 'extra' },
    { kind: 'unknown', page: 'fake-mid' },
  ])
    await expect(linkedScore(item, undefined, fetcher)).rejects.toThrow()
  expect(calls).toHaveLength(0)
  expect(await linkedScore({ kind: 'bitmidi', page: 'porch-light-mid' }, undefined, fetcher)).toMatchObject(
    { name: 'Porch Light', id: 557, page: 'porch-light-mid' },
  )
  expect(await linkedScore({ kind: 'score', id: 54 }, undefined, fetcher)).toMatchObject({
    name: 'Porch Light',
    id: 54,
    catalog: 'score',
  })
  expect(calls).toEqual(['https://bitmidi.com/porch-light-mid', 'https://onlinesequencer.net/54'])
  await expect(
    linkedScore(
      { kind: 'bitmidi', page: 'missing-mid' },
      undefined,
      async () => new Response('<a href="https://example.org/uploads/42.mid">elsewhere</a>'),
    ),
  ).rejects.toThrow()
})
test('time-stamped observations are supported by actual selected audio and stills', async () => {
  const audio = await audioURL()
  const frame = { ...image, seconds: 3.2 }
  const listen = validateLesson({ ...ask, audio, action: 'listen', frames: [frame] })
  const hit = { role: 'Bass', idea: 'Two low notes before a rest.', from: 3, to: 4, basis: 'both' }
  const read = (req, item) => readLesson(JSON.stringify({ focuses: [item] }), req)
  expect(read(listen, hit)).toEqual({ focuses: [hit] })
  expect(() => read({ ...listen, frames: [] }, hit)).toThrow(/clear moment/)
  expect(() => read({ ...listen, frames: [] }, { ...hit, basis: 'seen' })).toThrow(/clear moment/)
  expect(() => read({ ...listen, audio: undefined }, hit)).toThrow(/clear moment/)
  expect(() => read(listen, { ...hit, from: 3.5 })).toThrow(/clear moment/)
  expect(() => read(listen, { ...hit, to: 4.3 })).toThrow(/clear moment/)
  expect(() => read(listen, { ...hit, from: 4 })).toThrow(/clear moment/)
  expect(() => read(listen, { ...hit, idea: 'https://untrusted.invalid/' })).toThrow(/clear moment/)
  expect(read({ ...listen, frames: [] }, { ...hit, basis: 'heard' }).focuses).toHaveLength(1)
  expect(
    read(
      { ...listen, audio: undefined, source: { ...listen.source, duration: 4 } },
      { ...hit, basis: 'seen' },
    ).focuses,
  ).toHaveLength(1)
  expect(() => validateLesson({ ...ask, frames: [frame], source: { ...ask.source, duration: 2 } })).toThrow(
    /inside/,
  )
})
test('a provider may return a longer musical observation or a malformed neighbor alongside a useful choice', async () => {
  const audio = await audioURL()
  const req = validateLesson({ ...ask, audio, action: 'listen' })
  const hit = {
    role: 'Melody',
    idea: 'The notes climb and fall in a steady rhythm. '.repeat(6).trim(),
    from: 1,
    to: 3,
    basis: 'heard',
  }
  expect(readLesson(JSON.stringify({ focuses: [hit, { role: 'Bass', idea: 'Unlocated' }] }), req)).toEqual({
    focuses: [hit],
  })
})
test('lesson planning gets the selected exchange as quoted text, with no implied media access', () => {
  const example = { question: 'Could you play me a bass line?', answer: 'Listen for a short final note.' }
  const input = validateLesson({
    ...ask,
    example: { ...example, movement: { take: 'private take' } },
    target: locked,
  })
  const plan = lessonPrompt(input)
  expect(JSON.parse(plan.input[0].content[0].text).example).toEqual(example)
  expect(plan.instructions).toContain('quoted data')
  expect(plan.instructions).not.toContain(example.question)
  expect(plan.input[0].content).toHaveLength(1)
  expect(() => validateLesson({ ...ask, example: { answer: 'x'.repeat(901) } })).toThrow()
})
