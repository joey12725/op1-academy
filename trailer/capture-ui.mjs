// Film the real chat and course pages. Astra's lines are scripted here, and the
// browser answers /api/teacher itself, so no account or provider is contacted.
import { chromium } from '@playwright/test'
import { existsSync, mkdirSync, writeFileSync } from 'node:fs'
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
async function open(replies, size = { width: 1600, height: 900 }, scale = 3) {
  const page = await browser.newPage({ viewport: size, deviceScaleFactor: scale })
  page.on('pageerror', (e) => console.error(e.message))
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
const jobs = {
  async ask() {
    const p = await open([
      {
        reply:
          'Start with the road, not the scenery. Four even kicks, then a snare on two and four. Leave the space between them alone for now.\n\nWatch my hands once, then change one hit. Which one makes you want to keep driving?',
        tone: 'warmly',
        visual: {
          screen: 'Pattern',
          voice: 'drum',
          bpm: 128,
          length: 16,
          hits: [1, 5, 9, 13]
            .map((step) => ({ step, note: 53 }))
            .concat([5, 13].map((step) => ({ step, note: 55 }))),
        },
      },
    ])
    await tab(p, 'Jam')
    await p.waitForTimeout(1200)
    await chat('ask', p, 'I want something that feels like driving home at 2 a.m. Where do I start?')
    await p.close()
  },
  async hear() {
    const wav = resolve(work, 'take.wav')
    // Eight bars of the bare tune, printed from the song's own keys part.
    execFileSync('ffmpeg', [
      '-y',
      '-loglevel',
      'error',
      '-f',
      'f32le',
      '-ar',
      '48000',
      '-ac',
      '2',
      '-ss',
      String(28 * 1.875),
      '-t',
      '7.5',
      '-i',
      resolve(work, 'keys.f32'),
      '-ac',
      '1',
      wav,
    ])
    const p = await open([
      {
        reply:
          'I heard it lift at the end of bar two, when you reach for the high E. That is your hook. Bar four hurries to fill the gap.\n\nTry it again and leave the last beat empty. Let the road noise answer you.',
        tone: 'encouraging',
        action: {
          type: 'demo',
          label: 'Hear the last bar with space',
          bpm: 128,
          phrase: {
            kind: 'synth',
            beats: 4,
            hits: [
              { note: 69, beat: 0, length: 1.4 },
              { note: 67, beat: 1.5, length: 0.45 },
              { note: 65, beat: 2, length: 1 },
            ],
          },
        },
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
    const p = await open([], { width: 1600, height: 900 }, 1.5)
    const still = (name) => p.screenshot({ path: resolve(out, name + '.jpg'), type: 'jpeg', quality: 93 })
    await still('practice')
    for (const name of ['Course', 'Library']) {
      await tab(p, name)
      await p.waitForTimeout(900)
      await still(name.toLowerCase())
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
