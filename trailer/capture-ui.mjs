// Film the real chat and course pages. Astra's lines are scripted here, and the
// browser answers /api/teacher itself, so no account or provider is contacted.
import { chromium } from '@playwright/test'
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import { resolve } from 'node:path'
const work = process.env.TRAILER_WORK ?? resolve(import.meta.dirname, '.work')
const out = resolve(work, 'ui')
mkdirSync(out, { recursive: true })
const path = process.env.CHROMIUM_PATH ?? '/opt/pw-browsers/chromium'
const only = process.argv[2]
const browser = await chromium.launch({
  executablePath: existsSync(path) ? path : undefined,
  args: [
    '--enable-unsafe-swiftshader',
    '--use-angle=swiftshader',
    '--autoplay-policy=no-user-gesture-required',
  ],
})
const url = process.env.ACADEMY_URL ?? 'http://127.0.0.1:4317/'
const manifest = {}
// The bar of the film's score where the player is heard alone. Same as song.ts.
const listen = 58
const print = async (wav, from, seconds) =>
  execFileSync(
    'ffmpeg',
    ['-y', '-loglevel', 'error', '-f', 'f32le', '-ar', '48000', '-ac', '2'].concat([
      '-ss',
      String(from),
      '-t',
      String(seconds),
      '-i',
      resolve(work, 'keys.f32'),
      '-ac',
      '1',
      wav,
    ]),
  )
async function open(replies, size = { width: 1600, height: 900 }, scale = 3, ...setup) {
  const page = await browser.newPage({ viewport: size, deviceScaleFactor: scale })
  page.on('pageerror', (e) => console.error(e.message))
  for (const f of setup) await page.addInitScript(f, f === slowly ? slow : undefined)
  await page.route('**/api/status', (r) =>
    r.fulfill({
      json: { teacher: true, audio: true, audioCapable: true, mode: 'api', model: 'gpt-6.3-astra' },
    }),
  )
  let turn = 0
  let release
  page.answer = () => release?.()
  await page.route('**/api/teacher', async (r) => {
    await new Promise((done) => (release = done))
    await r.fulfill({ json: replies[turn++] })
  })
  await page.goto(url)
  await page.waitForTimeout(1500)
  return page
}
const tab = (p, name) =>
  p.locator('nav[aria-label="Main"]').getByRole('button', { name, exact: true }).click()
async function chat(name, p, question, before) {
  const panel = p.getByLabel('Astra music teacher')
  let i = 0
  const shots = (manifest[name] = [])
  const snap = async (tag) => {
    const file = name + '-' + String(i++).padStart(3, '0') + '.jpg'
    await panel.screenshot({
      path: resolve(out, file),
      type: 'jpeg',
      quality: 93,
      animations: 'disabled',
      caret: 'hide',
    })
    shots.push({ file, tag })
  }
  await snap('empty')
  const field = p.getByLabel('Ask Astra', { exact: true })
  if (!before) {
    for (let n = 3; n < question.length + 3; n += 3) {
      await field.fill(question.slice(0, n))
      await snap('type')
    }
    await field.press('Enter')
  } else await before(snap)
  await p.waitForTimeout(500)
  await snap('busy')
  p.answer()
  await p.waitForTimeout(1500)
  // Close the full-screen hands player. The film stages that part itself.
  const dialog = p.getByRole('dialog')
  if (await dialog.count()) await p.keyboard.press('Escape')
  await p.waitForTimeout(400)
  // Read from the question down to the example, in small steps.
  const log = await panel.evaluateHandle((el) =>
    [...el.querySelectorAll('*')].find(
      (n) => n.scrollHeight > n.clientHeight + 40 && /auto|scroll/.test(getComputedStyle(n).overflowY),
    ),
  )
  const range = await log.evaluate((el) => (el ? el.scrollHeight - el.clientHeight : 0)).catch(() => 0)
  for (let n = 0; n <= 14; n++) {
    await log.evaluate(
      (el, top) => el && ((el.style.scrollBehavior = 'auto'), (el.scrollTop = top)),
      (range * n) / 14,
    )
    await snap('reply')
  }
}
// Slow the page's own clocks, so that software rendering can film it smoothly.
const slow = 9
const slowly = (slow) => {
  const now = performance.now.bind(performance),
    date = Date.now.bind(Date),
    zero = date()
  performance.now = () => now() / slow
  Date.now = () => Math.round(zero + (date() - zero) / slow)
  const timeout = window.setTimeout.bind(window),
    interval = window.setInterval.bind(window),
    raf = window.requestAnimationFrame.bind(window)
  window.setTimeout = (f, ms = 0, ...a) => timeout(f, ms * window.pace, ...a)
  window.setInterval = (f, ms = 0, ...a) => interval(f, ms * window.pace, ...a)
  window.requestAnimationFrame = (f) => raf((t) => f(t / slow))
  window.pace = 1
  const base = Object.getPrototypeOf(AudioContext.prototype)
  const time = Object.getOwnPropertyDescriptor(base, 'currentTime')
  Object.defineProperty(base, 'currentTime', {
    get() {
      return time.get.call(this) / slow
    },
  })
}
const midiPort = () => {
  const input = { id: 'in', name: 'OP-1', state: 'connected', onmidimessage: null }
  const output = { id: 'out', name: 'OP-1', state: 'connected', send() {}, clear() {} }
  const access = {
    inputs: new Map([['in', input]]),
    outputs: new Map([['out', output]]),
    onstatechange: null,
  }
  window.receive = (data) => input.onmidimessage?.({ data, timeStamp: performance.now() })
  Object.defineProperty(navigator, 'requestMIDIAccess', { value: async () => access })
}
const connect = async (p) => {
  await p.getByRole('button', { name: 'Connect OP-1', exact: true }).click()
  await p.getByRole('button', { name: 'Enable MIDI', exact: true }).click()
  await p.waitForTimeout(400)
  await p.locator('dialog').getByRole('button', { name: /Done/ }).click()
}
/** Film a practice run while a player presses the right keys over MIDI. */
async function run(name, p, beats) {
  const shots = (manifest[name] = [])
  await p.evaluate((slow) => {
    window.pace = slow
    // Press each key as its tile lights, a touch late, as a person would.
    let last
    setInterval(() => {
      const tile = document.querySelector('.lane .note-tile.playing')
      const id = tile && tile.getAttribute('aria-label')
      if (id === last) return
      last = id
      if (!id) return
      const note = window.pitch(id)
      window.receive([144, note, 100])
      setTimeout(() => window.receive([128, note, 0]), 130)
    }, 3)
  }, slow)
  await p.getByRole('button', { name: 'Start practice', exact: true }).click()
  for (let i = 0; ;) {
    const beat = await p.evaluate(() => {
      const el = document.querySelector('.lane .playhead')
      return el ? (parseFloat(el.style.left) / 100) * 8 : 0
    })
    if (shots.length && (beat >= beats || beat < shots.at(-1).beat - 1)) break
    if (beat < 0.02) {
      await p.waitForTimeout(60)
      continue
    }
    const file = name + '-' + String(i++).padStart(3, '0') + '.jpg'
    await p.screenshot({ path: resolve(out, file), type: 'jpeg', quality: 90, caret: 'hide' })
    shots.push({ file, beat })
  }
}
// "Beat 2, Snare" or "Beat 3.5, D♯ 4", back to a MIDI note.
const pitch = () => {
  window.pitch = (id) => {
    const name = id.split(', ')[1]
    if (/kick/i.test(name)) return 53
    if (/snare/i.test(name)) return 55
    const [, letter, sharp, octave] = name.match(/([A-G])(♯|#| sharp)? ?(\d)?/)
    return 12 * (Number(octave ?? 4) + 1) + 'C D EF G A B'.indexOf(letter) + (sharp ? 1 : 0)
  }
}
const lessonReply = {
  outline: {
    title: 'Blinding Lights: the hook',
    skill: 'A melody that waits',
    idea: 'The hook waits before it speaks. Learn the wait first.',
    listen: 'Tap the gap before the first note.',
    tryIt: 'Hum it, then find the first three keys.',
    takeA: 'Play it as written.',
    takeB: 'Leave out the last note.',
    identity: 'A late entry and a long last note.',
    patchWhy: 'A bright, steady sound.',
    transfer: 'Try the same rhythm on a bass.',
    adaptation: 'The top line, on one hand.',
    recipe: 'endless',
    genre: 2,
  },
  screens: [
    { screen: 'FM', find: true },
    { screen: 'Envelope', turn: 'blue' },
  ],
  patch: 0,
  alternate: 1,
}
const lessonWriter = (p) => p.route('**/api/lesson', (r) => r.fulfill({ json: lessonReply }))
const still = async (p, name, file) => {
  await p.screenshot({ path: resolve(out, file + '.jpg'), type: 'jpeg', quality: 93, caret: 'hide' })
  ;(manifest[name] ??= []).push({ file: file + '.jpg' })
}
const jobs = {
  // The first lesson of the course, played on the computer keyboard's MIDI twin.
  async groove() {
    const p = await open([], { width: 1600, height: 900 }, 1.5, slowly, midiPort, pitch)
    await connect(p)
    await p.locator('nav.stages button').nth(1).click()
    await p.waitForTimeout(400)
    await still(p, 'groove-page', 'groove-page')
    await run('groove', p, 7.8)
    await p.close()
  },
  // A song request, answered by the app's own public search.
  async song() {
    const p = await open([], { width: 1600, height: 900 }, 2, midiPort)
    await lessonWriter(p)
    await connect(p)
    const ask = p.getByLabel('Ask Astra', { exact: true })
    const text = 'Teach me the melody from Blinding Lights by The Weeknd'
    const panel = p.getByLabel('Astra music teacher')
    for (let n = 0, i = 0; n < text.length + 3; n += 3, i++) {
      await ask.fill(text.slice(0, n))
      const file = 'song-type-' + String(i).padStart(3, '0') + '.jpg'
      await panel.screenshot({ path: resolve(out, file), type: 'jpeg', quality: 93, caret: 'hide' })
      ;(manifest.song ??= []).push({ file })
    }
    await ask.press('Enter')
    const d = p.locator('dialog.lesson-sheet')
    const sheet = async (name) => {
      await p.waitForTimeout(350)
      await d.screenshot({ path: resolve(out, name + '.jpg'), type: 'jpeg', quality: 93, caret: 'hide' })
    }
    await sheet('song-form')
    await d.getByRole('button', { name: 'Find arrangements', exact: true }).click()
    const first = d.getByRole('button', { name: /Blinding Lights/ }).first()
    await first.waitFor({ timeout: 25000 })
    await sheet('song-found')
    await first.click()
    await d.getByLabel('Instrument part').waitFor({ timeout: 25000 })
    await p.waitForTimeout(900)
    await sheet('song-part')
    await d.getByRole('button', { name: /Create & save/ }).click()
    await d.getByRole('button', { name: 'Start lesson' }).waitFor()
    await sheet('song-lesson')
    await d.getByRole('button', { name: 'Start lesson' }).click()
    await p.waitForTimeout(900)
    await p.screenshot({ path: resolve(out, 'song-listen.jpg'), type: 'jpeg', quality: 93 })
    await p.getByRole('button', { name: 'Find the keys', exact: true }).click()
    await p.waitForTimeout(1200)
    await p.screenshot({ path: resolve(out, 'song-keys.jpg'), type: 'jpeg', quality: 93 })
    await p.close()
  },
  // That lesson, played along with on an instrument connected over MIDI.
  async play() {
    const p = await open([], { width: 1600, height: 1130 }, 1.5, slowly, midiPort, pitch)
    await lessonWriter(p)
    await connect(p)
    const ask = p.getByLabel('Ask Astra', { exact: true })
    await ask.fill('Teach me the melody from Blinding Lights by The Weeknd')
    await ask.press('Enter')
    const d = p.locator('dialog.lesson-sheet')
    await d.getByRole('button', { name: 'Find arrangements', exact: true }).click()
    await d
      .getByRole('button', { name: /Blinding Lights/ })
      .first()
      .click({ timeout: 25000 })
    await d.getByLabel('Instrument part').waitFor({ timeout: 25000 })
    await p.waitForTimeout(3000)
    await d.getByRole('button', { name: /Create & save/ }).click()
    await d
      .getByRole('button', { name: 'Start lesson' })
      .click()
      .catch(async (e) => {
        await p.screenshot({ path: resolve(out, 'failed.png') })
        throw e
      })
    await p.locator('nav.stages button').nth(1).click()
    await p.waitForTimeout(800)
    await still(p, 'play-page', 'play-page')
    await run('play', p, 7.9)
    await p.close()
  },
  async video() {
    const wav = resolve(work, 'riff.wav')
    await print(wav, 0, 8.6)
    const p = await open([], { width: 1600, height: 900 }, 2)
    const ask = p.getByLabel('Ask Astra', { exact: true })
    await ask.fill('Teach me this melody https://youtu.be/4NRXx6U8ABQ?t=20')
    await ask.press('Enter')
    const d = p.locator('dialog.lesson-sheet')
    await p.waitForTimeout(1000)
    const sheet = (name) =>
      d.screenshot({ path: resolve(out, name + '.jpg'), type: 'jpeg', quality: 93, caret: 'hide' })
    await sheet('video-link')
    await d
      .getByLabel('Video or audio file')
      .setInputFiles({ name: 'Tab recording.wav', mimeType: 'audio/wav', buffer: readFileSync(wav) })
    await d.getByText('Possible solo line').waitFor({ timeout: 20000 })
    await p.waitForTimeout(500)
    await sheet('video-clip')
    await d.evaluate((el) => {
      for (const n of [el, ...el.querySelectorAll('*')])
        if (n.scrollHeight > n.clientHeight + 40) n.scrollTop = 4000
    })
    await p.waitForTimeout(400)
    await sheet('video-notes')
    await p.close()
  },
  async how() {
    const p = await open([
      {
        reply:
          'You want attack. It is how long a note takes to arrive.\n\nPress T2 for the envelope, then turn blue to the right and watch the front of the shape lean over. Now hold each key a little longer, so the sound has time to bloom.',
        tone: 'warmly',
        visual: { screen: 'Envelope', turn: 'blue' },
      },
    ])
    await tab(p, 'Jam')
    await p.waitForTimeout(1200)
    await chat('how', p, 'How do I make a sound fade in slowly?')
    await p.close()
  },
  // A camera clip. The feed is the film's own view of the hands.
  async camera() {
    const plates = readdirSync(out)
      .filter((f) => /^plate-/.test(f))
      .sort()
    const p = await open(
      [
        {
          reply:
            'Your hand lifts off the keys before every rest, so the next note comes in late. Let your fingers stay on the keys through the gap.\n\nPlay just the first bar again. Rest, but do not leave.',
          tone: 'encouraging',
        },
      ],
      { width: 1600, height: 900 },
      3,
      () => {
        navigator.mediaDevices.getUserMedia = async () => {
          const el = document.createElement('canvas')
          el.width = 1280
          el.height = 720
          const g = el.getContext('2d')
          let i = 0
          const draw = () => window.plates && g.drawImage(window.plates[i++ % window.plates.length], 0, 0)
          draw()
          setInterval(draw, 80)
          const a = new AudioContext(),
            to = a.createMediaStreamDestination(),
            tone = a.createOscillator(),
            level = a.createGain()
          level.gain.value = 0.15
          tone.connect(level).connect(to)
          tone.start()
          return new MediaStream([...el.captureStream(15).getTracks(), ...to.stream.getTracks()])
        }
      },
    )
    const load = plates.map(
      (f) => 'data:image/jpeg;base64,' + readFileSync(resolve(out, f)).toString('base64'),
    )
    await p.evaluate(async (list) => {
      window.plates = await Promise.all(
        list.map(async (src) => {
          const img = new Image()
          img.src = src
          await img.decode()
          return img
        }),
      )
    }, load)
    await tab(p, 'Jam')
    await p.waitForTimeout(800)
    await chat('camera', p, '', async (snap) => {
      await p.getByRole('button', { name: 'Record a camera clip' }).first().click()
      await p.getByRole('button', { name: 'Preview camera' }).click()
      await p.waitForTimeout(1500)
      const sheet = p.getByRole('dialog')
      await sheet.screenshot({ path: resolve(out, 'camera-frame.jpg'), type: 'jpeg', quality: 93 })
      await p.getByRole('button', { name: 'Start clip' }).click()
      await p.waitForTimeout(6000)
      await p.getByRole('button', { name: 'Stop', exact: true }).first().click()
      await p.waitForTimeout(3500)
      await p.screenshot({ path: resolve(out, 'camera-review.jpg'), type: 'jpeg', quality: 93 })
      if (await sheet.count())
        await sheet.last().screenshot({ path: resolve(out, 'camera-sheet.jpg'), type: 'jpeg', quality: 93 })
      await p.getByRole('button', { name: /^Send/ }).last().click()
      await snap('sent')
    })
    await p.close()
  },
  async hear() {
    const wav = resolve(work, 'take.wav')
    // Five bars of the bare tune, printed from the song's own keys part.
    await print(wav, listen * 4 * (60 / 171), 7.5)
    const p = await open([
      {
        reply:
          'You wait until after beat two to come in. That is what gives it pull. Bar three fills every gap you left.\n\nTry it again and leave out the last note of bar three. Let the silence answer you.',
        tone: 'encouraging',
      },
    ])
    await tab(p, 'Jam')
    await p.waitForTimeout(800)
    await chat('hear', p, '', async (snap) => {
      await p.getByRole('button', { name: 'Attach a take or use camera' }).click()
      await p.waitForTimeout(400)
      await snap('menu')
      const chooser = p.locator('input[type=file][accept*=audio]').first()
      if (!(await chooser.count())) await p.getByText('Import', { exact: false }).first().click()
      await p.locator('input[type=file][accept*=audio]').first().setInputFiles(wav)
      await p.waitForTimeout(2000)
      await p.screenshot({ path: resolve(out, 'review.jpg'), type: 'jpeg', quality: 93 })
      const sheet = p.getByRole('dialog')
      await sheet.screenshot({ path: resolve(out, 'sheet.jpg'), type: 'jpeg', quality: 93 })
      await p.getByText('Send audio to Astra', { exact: true }).click()
    })
    await p.close()
  },
  async pages() {
    const p = await open([], { width: 1600, height: 900 }, 2)
    const still = (name) => p.screenshot({ path: resolve(out, name + '.jpg'), type: 'jpeg', quality: 93 })
    await still('practice')
    for (const name of ['Course', 'Library']) {
      await tab(p, name)
      await p.waitForTimeout(900)
      await still(name.toLowerCase())
      if (name === 'Course')
        await p.screenshot({
          path: resolve(out, 'course-tall.jpg'),
          type: 'jpeg',
          quality: 93,
          fullPage: true,
        })
    }
    await tab(p, 'Jam')
    for (const name of ['Sequencer', 'Sample', 'Tape', 'Arrange', 'Sound', 'Scales']) {
      await p.getByRole('button', { name, exact: true }).first().click()
      await p.waitForTimeout(900)
      await still('jam-' + name.toLowerCase())
    }
    await p.close()
  },
}
await Promise.all(
  Object.entries(jobs)
    .filter(([name]) => !only || only === name)
    .map(([name, job]) => job().catch((e) => console.error(name, e.message.slice(0, 600)))),
)
for (const [name, shots] of Object.entries(manifest))
  writeFileSync(resolve(out, name + '.json'), JSON.stringify(shots))
await browser.close()
