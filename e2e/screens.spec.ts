import { test, expect, btn, instrumentKey, noOverflow, tab, tool } from './academy'
import type { Locator } from '@playwright/test'

const pixel = (node: Locator) =>
  node.locator('.oled-bezel canvas').evaluate((canvas: HTMLCanvasElement) => {
    // Repeated getImageData on the original can switch Chromium from GPU
    // to software rasterisation mid-test, changing antialiasing on rewind.
    const ref = document.createElement('canvas')
    ref.width = canvas.width
    ref.height = canvas.height
    const ctx = ref.getContext('2d', { willReadFrequently: true })!
    ctx.drawImage(canvas, 0, 0)
    const data = ctx.getImageData(0, 0, ref.width, ref.height).data
    let code = 0
    for (let i = 0; i < data.length; i += 4)
      code = (Math.imul(code, 31) + (data[i] << 16) + (data[i + 1] << 8) + data[i + 2]) | 0
    return code
  })
const scrub = (node: Locator, v: string) => node.getByLabel('Scrub screen loop').fill(v)
test('@portable the inline Finger clip pauses, rewinds, mirrors two players and works offline', async ({
  ready: p,
}) => {
  let requests = 0
  p.on('request', (r) => {
    if (r.method() === 'POST') requests++
  })
  const initial = await p.locator('.assist-keys button').allTextContents()
  await btn(p, 'Show an OP-1 screen in chat').click()
  const d = p.getByRole('dialog', { name: 'OP-1 screens' })
  await d.getByLabel('Play mode').selectOption('replace')
  await scrub(d, '500')
  await expect(d.getByText('Add the second key · it waits')).toBeVisible()
  const a = await pixel(d)
  await scrub(d, '830')
  await expect(d.getByText('Lift the first · second takes over')).toBeVisible()
  const b = await pixel(d)
  expect(b).not.toBe(a)
  await d.getByRole('button', { name: 'Show on instrument' }).click()
  await expect(d.getByRole('img', { name: /controls on a virtual OP-1/ })).toBeVisible()
  await d.getByRole('button', { name: 'Notes', exact: true }).click()
  await expect(d.getByLabel('Scrub screen loop')).toHaveValue('830')
  expect(await pixel(d)).toBe(b)
  await scrub(d, '500')
  expect(await pixel(d)).toBe(a)
  await d.getByRole('button', { name: 'Hear screen example' }).click()
  await expect(d.getByRole('button', { name: 'Mute screen example' })).toBeVisible()
  await d.getByRole('button', { name: 'Animation speed 1×' }).click()
  await expect(d.getByRole('button', { name: 'Animation speed 0.5×' })).toBeVisible()
  await d.getByRole('button', { name: 'Pause screen loop' }).click()
  await expect(d.getByRole('button', { name: 'Hear screen example' })).toBeVisible()
  await d.getByRole('button', { name: 'Add to chat' }).click()
  const clip = p.getByRole('group', { name: 'Finger · Replace animation' })
  await expect(clip).toBeVisible()
  await clip.getByRole('button', { name: /Enlarge Finger/ }).click()
  const inspect = p.getByRole('dialog', { name: 'Inspect screen' })
  await inspect.getByRole('button', { name: 'Synth', exact: true }).click()
  await inspect.getByLabel('Play mode').selectOption('fill in')
  await scrub(inspect, '810')
  await expect(inspect.getByText('Lift the second · first returns')).toBeVisible()
  await inspect.getByRole('button', { name: 'Add to chat' }).click()
  expect(await p.locator('.assist-keys button').allTextContents()).toEqual(initial)
  expect(requests).toBe(0)
  await p.reload()
  const added = p.getByRole('group', { name: 'Finger · Fill in animation' })
  await expect(added).toBeVisible()
  await scrub(added, '500')
  await expect(added.getByText('Add the second key · fill plays')).toBeVisible()
  await added.getByRole('button', { name: /Enlarge Finger/ }).click()
  await p.setViewportSize({ width: 375, height: 782 })
  await noOverflow(p, 'narrow screen picker')
  expect(await inspect.evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1)
  await inspect.getByRole('button', { name: 'Related guide' }).click()
  await expect(p.getByRole('button', { name: 'Close guide' })).toBeVisible()
  await expect(p.locator('.coach-body')).toHaveJSProperty('scrollTop', 0)
  await expect(p.locator('.coach-body .inline-screen')).toHaveCount(3)
})

test('@portable the teacher answers with an editable screen and can refer to the exact revision', async ({
  ready: p,
}) => {
  const requests: { context: { previousScreens?: unknown[] } }[] = []
  await p.route('**/api/status', (r) =>
    r.fulfill({ json: { teacher: true, audio: true, mode: 'api', model: 'test' } }),
  )
  await p.route('**/api/teacher', (r) => {
    requests.push(r.request().postDataJSON())
    return r.fulfill({
      json:
        requests.length === 1
          ? {
              reply: 'Watch the attack change.',
              visual: { screen: 'Envelope', values: [21, 35, 65, 28], from: 0, turn: 'blue' },
            }
          : { reply: 'Now try that slower fade.' },
    })
  })
  await p.reload()
  await expect(p.locator('.teacher-name .online')).toBeVisible()
  const ask = async (q: string) => {
    const box = p.getByLabel('Ask Astra', { exact: true })
    await box.fill(q)
    await box.press('Enter')
  }
  await ask('Show me how to use blue on T2')
  const clip = p.getByRole('group', { name: 'Envelope animation' }).first()
  await clip.getByRole('button', { name: /Enlarge Envelope/ }).click()
  const d = p.getByRole('dialog', { name: 'Inspect screen' })
  await d.getByText('Adjust the example').click()
  await d.getByLabel('blue · Attack').fill('72')
  await expect(d.getByText('Blue · Attack · 72')).toBeVisible()
  await d.getByRole('button', { name: 'Add to chat' }).click()
  await expect(p.getByRole('group', { name: 'Envelope animation' })).toHaveCount(2)
  expect(requests.length).toBe(1)
  await ask('What will my edit sound like?')
  await expect(p.getByText('Now try that slower fade.')).toBeVisible()
  expect(requests[1].context.previousScreens).toEqual([
    { screen: 'Envelope', values: [21, 35, 65, 28], from: 0, turn: 'blue' },
    { screen: 'Envelope', values: [72, 35, 65, 28], turn: 'blue' },
  ])
})
test('Album soft keys record the master, stop, play the unsaved side and switch sides', async ({
  ready: p,
}) => {
  const button = (name: string) =>
    btn(p, 'Instrument ' + name).evaluate((el: HTMLButtonElement) => el.click())
  await instrumentKey(p, 'a')
  await button('Album / COM')
  await button('Record album')
  await expect(p.getByText(/Recording · 0/).first()).toBeVisible()
  await instrumentKey(p, 'a')
  await p.waitForTimeout(1000)
  await button('Stop album')
  const dialog = p.getByRole('dialog', { name: 'Album' })
  await expect(dialog.getByLabel('Name this take')).toHaveValue('Side A · 1')
  await dialog.getByRole('button', { name: 'Close' }).click()
  await p.evaluate(() => {
    const plays: string[] = []
    Object.assign(window, { albumPlays: plays })
    const play = HTMLMediaElement.prototype.play
    HTMLMediaElement.prototype.play = function () {
      plays.push(this.src)
      return play.call(this)
    }
  })
  await button('Play album')
  await expect
    .poll(() => p.evaluate(() => (window as Window & { albumPlays?: string[] }).albumPlays?.[0]))
    .toMatch(/^blob:/)
  await button('Stop album')
  await button('Switch album side')
  await button('Play album')
  await expect(p.getByText(/Side B is empty/)).toBeVisible()
})
test('Sketch remembers crossing strokes in chat after the player undoes one on the instrument', async ({
  ready: p,
}) => {
  await tab(p, 'Jam')
  await tool(p, 'Sequencer')
  await btn(p, 'Sketch').click()
  const pad = p.locator('.sketch-pad canvas')
  await pad.scrollIntoViewIfNeeded()
  const rect = (await pad.boundingBox())!
  const draw = async (y: number, z: number) => {
    await p.mouse.move(rect.x + 0.07 * rect.width, rect.y + y * rect.height)
    await p.mouse.down()
    await p.mouse.move(rect.x + 0.39 * rect.width, rect.y + z * rect.height, { steps: 6 })
    await p.mouse.up()
  }
  await draw(0.5, 0.14)
  await draw(0.14, 0.5)
  await expect(pad).toHaveAttribute('aria-label', /2 strokes/)
  await btn(p, 'Show an OP-1 screen in chat').click()
  const d = p.getByRole('dialog', { name: 'OP-1 screens' })
  await d.getByRole('button', { name: 'Use virtual settings' }).click()
  await expect(d.getByLabel('Choose an OP-1 screen')).toHaveValue('Sketch')
  await d.getByRole('button', { name: 'Synth', exact: true }).click()
  await scrub(d, '550')
  await expect(d.getByText(/play the line/)).toBeVisible()
  const old = await pixel(d)
  await d.getByRole('button', { name: 'Add to chat' }).click()
  await btn(p, 'Last stroke').click()
  await expect(pad).toHaveAttribute('aria-label', /1 strokes?/)
  await p.getByRole('button', { name: 'Enlarge Sketch animation' }).click()
  const inspector = p.getByRole('dialog', { name: 'Inspect screen' })
  await scrub(inspector, '550')
  expect(await pixel(inspector)).toBe(old)
})
test('tempo links are visible locally and external audio routing requires an explicit switch', async ({
  ready: p,
}) => {
  await btn(p, 'Instrument Tempo').evaluate((el: HTMLElement) => el.click())
  await btn(p, 'Instrument Enlarge display').evaluate((el: HTMLElement) => el.click())
  const d = p.getByRole('dialog', { name: 'Display' })
  const clock = d.getByLabel('Tempo link')
  await clock.selectOption({ label: 'PO · master' })
  const arm = d.getByRole('button', { name: 'Enable split output for this session' })
  await expect(arm).toBeVisible()
  await arm.click()
  await expect(d.getByRole('button', { name: 'Restore stereo output' })).toBeVisible()
  await clock.selectOption({ label: 'Sync' })
  await expect(p.getByRole('button', { name: 'Restore stereo output' })).toHaveCount(0)
  await clock.selectOption({ label: '1/16 · follow' })
  await expect(arm).toBeVisible()
  await expect(d.getByText(/4 pulses per beat/)).toBeVisible()
  await arm.click()
  await d.getByRole('button', { name: 'Close', exact: true }).click()
  await btn(p, 'Restore stereo output').click()
  await expect(p.getByText('PO sync output · clock left, music right')).toHaveCount(0)
})
test('@portable program an Endless loop, move back one operation and hear the result', async ({
  ready: p,
}) => {
  await btn(p, 'Show an OP-1 screen in chat').click()
  const d = p.getByRole('dialog', { name: 'OP-1 screens' })
  const button = (name: string) => d.getByRole('button', { name, exact: true })
  await d.getByLabel('Choose an OP-1 screen').selectOption('Endless')
  await button('Enter the notes').click()
  await scrub(d, '0')
  await expect(d.locator('.screen-status')).toContainText('Step 1')
  await button('Next move').click()
  const second = await pixel(d)
  await expect(d.locator('.screen-status')).toContainText('Step 2')
  await button('Next move').click()
  await button('Next move').click()
  await expect(d.locator('.screen-status')).toContainText('rest')
  expect(await pixel(d)).not.toBe(second)
  await button('Previous move').click()
  await button('Previous move').click()
  expect(await pixel(d)).toBe(second)
  await button('Hear screen example').click()
  await button('Play result').click()
  await expect(d.locator('.screen-status')).toContainText('Step 0')
  await expect(button('Mute screen example')).toBeVisible()
  await button('Watch it play').click()
  await expect(button('Next move')).toHaveCount(0)
  await noOverflow(p, 'Endless entry')
})
test('@portable the two drummers can be edited and soloed independently, without posting', async ({
  ready: p,
}) => {
  const posts: string[] = []
  p.on('request', (r) => {
    if (r.method() === 'POST') posts.push(r.url())
  })
  await btn(p, 'Show an OP-1 screen in chat').click()
  const d = p.locator('dialog.display-sheet')
  await d.getByLabel('Play mode').selectOption('fill in')
  await d.getByText('Timing and keys', { exact: true }).click()
  await btn(p, 'One beat on bar 2').click()
  await scrub(d, '550')
  await expect(d.getByText('Add the second key · fill plays')).toBeVisible()
  await scrub(d, '650')
  await expect(d.getByText('Lift the second · first returns')).toBeVisible()
  await btn(p, 'Edit steps').click()
  await btn(p, 'White key 2').click()
  await btn(p, 'Solo this key').click()
  await d.getByRole('button', { name: 'Clap', exact: true }).click()
  await expect(d.getByText('Step 1 · Kick + Clap', { exact: true })).toBeVisible()
  await btn(p, 'Hear screen example').click()
  await expect(btn(p, 'Mute screen example')).toBeVisible()
  await d.getByLabel('Steps', { exact: true }).selectOption('32')
  await btn(p, 'Next 16 steps').click()
  await d.getByRole('button', { name: /Step 32 · Rest/ }).click()
  await d.getByRole('button', { name: 'Snare', exact: true }).click()
  await expect(d.getByText('Step 32 · Snare', { exact: true })).toBeVisible()
  await p.setViewportSize({ width: 375, height: 812 })
  expect(await d.evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1)
  await btn(p, 'Use these steps').click()
  await d.getByRole('button', { name: 'Add to chat' }).click()
  const loop = p.getByRole('group', { name: 'Finger · Fill in animation' })
  await loop.getByRole('button', { name: /Enlarge/ }).click()
  await d.getByRole('button', { name: 'Edit steps' }).click()
  await btn(p, 'White key 2').click()
  await expect(d.getByText('Step 1 · Kick + Clap', { exact: true })).toBeVisible()
  await expect(d.getByLabel('Steps', { exact: true })).toHaveValue('32')
  await btn(p, 'White key 1').click()
  await expect(d.getByText('Step 1 · Kick', { exact: true })).toBeVisible()
  await expect(d.getByLabel('Steps', { exact: true })).toHaveValue('16')
  expect(posts).toEqual([])
})
test('@portable an edited chord, tie and rest can be rehearsed with keys and touch, then heard locally', async ({
  ready: p,
}) => {
  const posts: string[] = []
  p.on('request', (r) => {
    if (r.method() === 'POST') posts.push(r.url())
  })
  const d = p.locator('dialog.display-sheet')
  const press = (name: string) => d.getByRole('button', { name, exact: true }).click()
  await btn(p, 'Show an OP-1 screen in chat').click()
  await d.getByLabel('Choose an OP-1 screen').selectOption('Endless')
  await press('Edit steps')
  await d.getByLabel('Steps', { exact: true }).selectOption('3')
  await press('E4')
  await d.getByLabel('Hold for', { exact: true }).selectOption('2')
  await press('Step 2 · E4')
  await press('Rest')
  await press('Use these steps')
  await press('Try these moves')
  const guide = d.locator('.rehearsal-prompt')
  await expect(guide).toContainText('C4 + E4')
  await p.keyboard.down('Shift')
  await p.keyboard.press('KeyD')
  await expect(guide).toContainText('chord')
  await p.keyboard.down('KeyD')
  await p.keyboard.down('KeyA')
  await expect(guide).toContainText('Press → once')
  await p.keyboard.press('ArrowRight')
  await p.keyboard.up('KeyD')
  await p.keyboard.up('KeyA')
  await expect(guide).toContainText('rest')
  await p.keyboard.press('ArrowRight')
  await p.keyboard.press('KeyG')
  await p.keyboard.up('Shift')
  await expect(d.getByText('That’s your sequence.')).toBeVisible()
  await press('Hear screen example')
  await expect(d.getByRole('button', { name: 'Mute screen example' })).toBeVisible()
  await press('Try from memory')
  await expect(guide).toContainText('from memory')
  await expect(d.getByRole('button', { name: 'Hands' })).toBeDisabled()
  await p.setViewportSize({ width: 375, height: 812 })
  await d.getByText('Key buttons and shortcuts').click()
  expect(await d.evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1)
  await press('Shift')
  await press('C4')
  await press('E4')
  await press('Right arrow')
  await press('Right arrow')
  await press('F4 – E5')
  await press('G4')
  await press('Shift · held')
  await expect(d.getByText('That’s your sequence.')).toBeVisible()
  await press('Back to example')
  await press('Close screen viewer')
  expect(posts).toEqual([])
})
test('@portable watch Value turn an effect knob, compare pitch and keep the paired screen in chat', async ({
  ready: p,
}) => {
  await btn(p, 'Show an OP-1 screen in chat').click()
  const d = p.getByRole('dialog', { name: 'OP-1 screens' })
  await d.getByLabel('Choose an OP-1 screen').selectOption('Value')
  await d.getByRole('button', { name: 'See what it moves' }).click()
  const second = d.getByRole('img', { name: 'Animated LFO destination' })
  await expect(second).toBeVisible()
  await d.getByText('Adjust the example').click()
  await d.getByLabel('Example destination').selectOption('2')
  await d.getByLabel('Practice effect').selectOption('Nitro')
  await d.getByLabel('Example parameter').selectOption('0')
  await expect(d.locator('.follow-label')).toHaveText('T3 · Nitro · Blue · Frequency')
  await d.getByLabel('Example cycle').selectOption('2')
  await d.getByLabel('Example destination').selectOption('1')
  await expect(d.locator('.follow-label')).toContainText('pitch or volume')
  await expect(d.locator('.screen-follow canvas')).toBeHidden()
  await d.getByLabel('Example destination').selectOption('0')
  await d.getByLabel('Practice sound').selectOption('D-Synth')
  await d.getByLabel('Example parameter').selectOption('99')
  await expect(d.locator('.follow-label')).toContainText('T1 · D-Synth · Shift + Orange · Cutoff')
  await d.getByRole('button', { name: 'Hear screen example' }).click()
  await expect(d.getByRole('button', { name: 'Mute screen example' })).toBeVisible()
  await scrub(d, '780')
  await d.getByRole('button', { name: 'Add to chat' }).click()
  const inline = p.locator('.inline-screen').last()
  await inline.getByRole('button', { name: 'See what it moves' }).click()
  await scrub(inline, '780')
  await expect(inline.locator('.follow-label')).toContainText('Shift + Orange · Cutoff')
  await expect(inline.locator('.screen-follow canvas')).toBeVisible()
  await noOverflow(p, 'Two OLEDs in the chat')
})
test('@portable compare the physical display locally and share only two approved JPEGs', async ({
  ready: p,
}) => {
  const sent: {
    history: unknown[]
    context: Record<string, unknown>
    displayCheck: { visual: { screen: string }; target: string; crop: string }
  }[] = []
  await p.route('**/api/status', (r) =>
    r.fulfill({ json: { teacher: true, mode: 'chatgpt', audio: false, model: 'test' } }),
  )
  await p.route('**/api/teacher', (r) => {
    sent.push(r.request().postDataJSON())
    return r.fulfill({
      json: {
        reply: 'Your display shows a different curve.',
        grounding: 'Screen crop + example',
        visual: { screen: 'Spring', turn: 'orange' },
      },
    })
  })
  await p.reload()
  await expect(p.locator('.teacher-name .online')).toBeVisible()
  const box = p.getByLabel('Ask Astra', { exact: true })
  await box.fill('private unsent draft')
  const before = await p.evaluate(() => {
    const c = document.createElement('canvas')
    c.width = 640
    c.height = 330
    const g = c.getContext('2d')!
    g.fillStyle = 'white'
    g.fillRect(0, 0, 640, 330)
    g.fillStyle = '#f06'
    g.fillText('private detail', 5, 12)
    g.fillStyle = '#07070a'
    g.fillRect(110, 50, 344, 172)
    g.fillStyle = '#0ad798'
    g.font = '18px sans-serif'
    g.fillText('TURNS', 235, 85)
    return c.toDataURL('image/png')
  })
  await btn(p, 'Show an OP-1 screen in chat').click()
  const d = p.locator('dialog.display-sheet')
  await d.getByLabel('Choose an OP-1 screen').selectOption('Spring')
  await scrub(d, '613')
  await d.getByRole('button', { name: 'Compare my screen' }).click()
  await expect(d.getByLabel('Example moment')).toHaveValue('613')
  await d.locator('input[type=file]').setInputFiles({
    name: 'private-name.png',
    mimeType: 'image/png',
    buffer: Buffer.from(before.split(',')[1], 'base64'),
  })
  await expect(d.getByText(/Check the suggested crop/)).toBeVisible()
  await d.getByRole('button', { name: 'Move top left corner' }).press('ArrowRight')
  await d.getByRole('button', { name: 'Preview crop' }).click()
  const crop = await d.getByAltText('Photo crop to compare').getAttribute('src')
  const example = await d.getByAltText('Selected example frame').getAttribute('src')
  expect(crop).toMatch(/^data:image\/jpeg;base64,/)
  expect(example).toMatch(/^data:image\/jpeg;base64,/)
  await d.getByRole('button', { name: 'Slide to compare' }).click()
  await d.getByLabel('Reveal example').fill('34')
  await p.setViewportSize({ width: 390, height: 850 })
  await noOverflow(p, 'Compare by sliding')
  expect(sent).toHaveLength(0)
  await d.getByRole('button', { name: 'Send both screens' }).click()
  await expect(d).toHaveCount(0)
  expect(sent).toHaveLength(1)
  expect(sent[0]).toMatchObject({
    history: [],
    context: {},
    displayCheck: { visual: { screen: 'Spring' }, crop, target: example },
  })
  expect(Object.keys(sent[0]).sort()).toEqual(['context', 'displayCheck', 'history', 'question'])
  expect(JSON.stringify(sent[0])).not.toContain('private')
  expect(JSON.stringify(sent[0])).not.toContain(before)
  expect(await p.evaluate(() => JSON.stringify(localStorage).includes('data:image/jpeg'))).toBe(false)
  await expect(box).toHaveValue('private unsent draft')
})

test('freeze a local camera photo with no audio and release video when done', async ({ ready: p }) => {
  await p.evaluate(() => {
    const original = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices)
    navigator.mediaDevices.getUserMedia = async (constraints) => {
      if (constraints?.audio !== false) throw Error('No sound permitted')
      const stream = await original(constraints)
      const state = document.documentElement.dataset
      state.camera = 'live'
      for (const track of stream.getTracks()) {
        const stop = track.stop.bind(track)
        track.stop = () => {
          stop()
          state.camera = track.readyState
        }
      }
      return stream
    }
  })
  await btn(p, 'Show an OP-1 screen in chat').click()
  const d = p.locator('dialog.display-sheet')
  await d.getByRole('button', { name: 'Compare my screen' }).click()
  const track = () => p.evaluate(() => document.documentElement.dataset.camera)
  expect(await track()).toBeUndefined()
  await d.getByRole('button', { name: 'Use camera' }).click()
  const freeze = d.getByRole('button', { name: 'Freeze photo' })
  await expect(freeze).toBeVisible()
  expect(await track()).toBe('live')
  await freeze.click()
  await expect.poll(track).toBe('ended')
  await d.getByRole('button', { name: 'New photo' }).click()
  await d.getByRole('button', { name: 'Use camera' }).click()
  await expect(freeze).toBeVisible()
  await p.keyboard.press('Escape')
  await expect.poll(track).toBe('ended')
  await expect(d.getByRole('button', { name: 'Compare my screen' })).toBeVisible()
})
test('@portable move a dial by ear, compare on one clock and keep a private setting', async ({
  ready: p,
}) => {
  const posts: string[] = []
  p.on('request', (r) => {
    if (r.method() === 'POST') posts.push(r.url())
  })
  await btn(p, 'Show an OP-1 screen in chat').click()
  const d = p.locator('dialog.display-sheet')
  await d.getByLabel('Choose an OP-1 screen').selectOption('Spring')
  await btn(p, 'Try these moves').click()
  await btn(p, 'Try by ear').click()
  await expect(d.getByRole('img', { name: 'Example display' })).toHaveCount(0)
  await btn(p, 'Hear example').click()
  await expect(btn(p, 'Hear example')).toHaveAttribute('aria-pressed', 'true')
  await d.getByLabel('Practice Send').fill('70')
  await expect(btn(p, 'Hear mine')).toHaveAttribute('aria-pressed', 'true')
  await btn(p, 'Reveal setting').click()
  await expect(d.getByRole('status').filter({ hasText: 'You found it' })).toBeVisible()
  await btn(p, 'Stop comparison').click()
  await p.setViewportSize({ width: 390, height: 840 })
  await noOverflow(p, 'Practice a dial')
  expect(await d.evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThan(2)
  await d.getByLabel('Practice Send').fill('54')
  await btn(p, 'Use my setting in the example').click()
  await d.locator('.display-sliders summary').click()
  await expect(d.getByLabel('orange · Send')).toHaveValue('54')
  await d.getByLabel('Choose an OP-1 screen').selectOption('Pan')
  await btn(p, 'Try these moves').click()
  await btn(p, 'Turn down').click()
  await expect(d.locator('.dial-hint')).toContainText('Shift')
  await btn(p, 'Hold Shift').click()
  await d.getByLabel('Practice Pan 2').fill('78')
  await expect(d.locator('.dial-hint')).toContainText('You found it')
  await btn(p, 'Back to loop').click()
  expect(posts).toEqual([])
})
test('@portable take a returning dial gesture from the actual simulator into a question', async ({
  ready: p,
}) => {
  const requests: {
    context: { previousScreens: { trace: [number, number][]; turn: string; values: number[] }[] }
  }[] = []
  await p.route('**/api/status', (r) => r.fulfill({ json: { teacher: true, mode: 'api', model: 'test' } }))
  await p.route('**/api/teacher', (r) => {
    requests.push(r.request().postDataJSON())
    return r.fulfill({ json: { reply: 'You came back to the first value.' } })
  })
  await p.reload()
  await expect(p.locator('.teacher-name .online')).toBeVisible()
  await btn(p, 'Instrument Enlarge display').evaluate((el: HTMLElement) => el.click())
  const panel = p.locator('#app-dialog')
  await panel
    .locator('.encoder-value')
    .first()
    .evaluate((el) => {
      const [down, up] = [...el.querySelectorAll('button')]
      up.click()
      up.click()
      down.click()
      down.click()
    })
  await panel.getByRole('button', { name: 'Replay last turn' }).click()
  const d = p.locator('dialog.display-sheet')
  await expect(d.getByText(/Your blue dial on Drum/)).toBeVisible()
  await d.getByRole('button', { name: 'Add to chat' }).click()
  await expect(p.getByRole('group', { name: 'Drum animation' })).toBeVisible()
  expect(requests).toHaveLength(0)
  await expect(p.locator('dialog[open]')).toHaveCount(0)
  const box = p.getByLabel('Ask Astra', { exact: true })
  await box.fill('Which way did I turn?')
  await box.press('Enter')
  await expect(p.getByText('You came back to the first value.')).toBeVisible()
  const move = requests[0].context.previousScreens[0]
  expect(move.turn).toBe('blue')
  // The Drum screen normalizes ±24 semitones to a 0–100 knob.
  // Verify the sounding pitches of the gesture, including its return.
  expect(move.trace.map(([, value]) => Math.round((value - 50) * 0.48 * 1000) / 1000)).toEqual([
    0, 1, 2, 1, 0,
  ])
  expect(move.values[0]).toBe(50)
  expect(requests[0]).not.toHaveProperty('audio')
})
test('@portable one chat walkthrough keeps the selected step in 3D and in the next question', async ({
  ready: p,
}) => {
  const sent: {
    context: { previousScreens: unknown[]; screenWalkthrough: { step: number; settings: unknown[] } }
  }[] = []
  await p.route('**/api/status', (r) =>
    r.fulfill({ json: { teacher: true, audio: true, mode: 'api', model: 'test' } }),
  )
  await p.route('**/api/teacher', (r) => {
    sent.push(r.request().postDataJSON())
    return r.fulfill({
      json: {
        reply: 'Try joining now.',
        visual: { screen: 'Finger', mode: 'join' },
        nextScreens: [{ screen: 'Finger', mode: 'replace' }],
      },
    })
  })
  await p.reload()
  await expect(p.locator('.teacher-name .online')).toBeVisible()
  await btn(p, 'Show an OP-1 screen in chat').click()
  const d = p.locator('dialog.display-sheet')
  await btn(p, 'Save step 1').click()
  await d.getByLabel('Play mode').selectOption('replace')
  await btn(p, 'Save step 2').click()
  await d.getByLabel('Play mode').selectOption('fill in')
  await btn(p, 'Add to chat').click()
  await btn(p, 'Next screen').click()
  await btn(p, 'Enlarge Finger · Replace animation').click()
  await btn(p, 'Show on instrument').click()
  await btn(p, 'Next screen').click()
  await expect(d.getByText('Finger · Fill in', { exact: true })).toBeVisible()
  await expect(btn(p, 'Screen only')).toBeVisible()
  await btn(p, 'Previous screen').click()
  await btn(p, 'Close screen viewer').click()
  await expect(p.locator('.walk-buttons button').nth(1)).toHaveAttribute('aria-current', 'step')
  expect(sent.length).toBe(0)
  const box = p.getByLabel('Ask Astra', { exact: true })
  await box.fill('What happens in this step?')
  await box.press('Enter')
  await expect(p.getByText('Try joining now.')).toBeVisible()
  expect(sent[0].context.previousScreens).toEqual([{ screen: 'Finger', mode: 'replace' }])
  expect(sent[0].context.screenWalkthrough.step).toBe(2)
  expect(sent[0].context.screenWalkthrough.settings).toHaveLength(3)
  const last = p.locator('.inline-screen').last()
  await expect(last.locator('.walk-nav')).toContainText('Step 1 of 2')
  await last.getByRole('button', { name: 'Play steps' }).click()
  await expect(last.locator('.walk-nav')).toContainText('Step 2 of 2', { timeout: 12000 })
  await last.getByRole('button', { name: 'Pause screen loop' }).click()
  await expect(last.getByRole('button', { name: 'Play steps' })).toBeVisible()
  expect(sent.length).toBe(1)
})
test('@portable Tombola opens after the last key and rewinds without losing the impacts', async ({
  ready: p,
}) => {
  await btn(p, 'Show an OP-1 screen in chat').click()
  const d = p.getByRole('dialog', { name: 'OP-1 screens' })
  await d.getByLabel('Choose an OP-1 screen').selectOption('Tombola')
  await d.getByText('Timing and keys').click()
  await d.getByRole('button', { name: 'Open the tumbler' }).click()
  await expect(d.getByLabel('After the notes')).toHaveValue('3')
  await scrub(d, '496')
  await expect(d.getByText(/White · opening \d+ → 100/)).toBeVisible()
  const middle = await pixel(d)
  await scrub(d, '970')
  await expect(d.getByText('The notes have escaped')).toBeVisible()
  expect(await pixel(d)).not.toBe(middle)
  await scrub(d, '496')
  await expect.poll(() => pixel(d)).toBe(middle)
  await d.getByRole('button', { name: 'Show on instrument' }).click()
  await expect(d.getByRole('img', { name: /controls on a virtual OP-1/ })).toBeVisible()
  await d.getByLabel('Starting setting').fill('76')
  await scrub(d, '496')
  await expect(d.getByText(/White · opening 8\d → 100/)).toBeVisible()
  await noOverflow(p, 'Tombola opening')
})
test('@portable find Finger from chat, overshoot, correct, try from memory and view the result', async ({
  ready: p,
}) => {
  const initial = await p.locator('.assist-keys button').allTextContents()
  const posts: string[] = []
  p.on('request', (req) => {
    if (req.method() === 'POST') posts.push(req.url())
  })
  await btn(p, 'Show an OP-1 screen in chat').click()
  const picker = p.getByRole('dialog', { name: 'OP-1 screens' })
  await picker.getByLabel('Play mode').selectOption('fill in')
  await picker.getByRole('button', { name: 'Add to chat' }).click()
  const clip = p.getByRole('group', { name: 'Finger · Fill in animation' })
  await clip.getByRole('button', { name: 'Find this screen' }).click()
  const path = p.getByRole('group', { name: 'Find Finger animation' })
  await path.getByRole('button', { name: 'Blue → Finger' }).click()
  const menu = await pixel(path)
  await path.getByRole('button', { name: 'Shift + orange' }).click()
  expect(await pixel(path)).not.toBe(menu)
  await path.getByRole('button', { name: 'Blue → Finger' }).click()
  expect(await pixel(path)).toBe(menu)
  await path.getByRole('button', { name: /Enlarge Find Finger/ }).click()
  const inspect = p.getByRole('dialog', { name: 'Inspect screen' })
  await expect(inspect.getByRole('img', { name: /controls on a virtual OP-1/ })).toBeVisible()
  await inspect.getByRole('button', { name: 'Find it yourself' }).click()
  const d = p.getByRole('dialog', { name: 'Find it yourself' })
  const tap = async (name: string) => d.getByRole('button', { name, exact: true }).click()
  await tap('Drum')
  await tap('Sequencer')
  await expect(d.getByText(/Hold Shift first/)).toBeVisible()
  await tap('Shift')
  await tap('Sequencer')
  for (let i = 0; i < 4; i++) await tap('Turn blue up')
  await tap('Sequencer')
  await expect(d.getByText(/Stay on this screen/)).toBeVisible()
  await tap('Turn blue down')
  await tap('Sequencer')
  await tap('Shift')
  await tap('Turn orange up')
  await tap('Turn orange up')
  await expect(d.getByText(/You found it/)).toBeVisible()
  await tap('Try from memory')
  await expect(d.getByRole('button', { name: 'Hints' })).toHaveAttribute('aria-pressed', 'false')
  await expect(d.locator('[data-next=true]')).toHaveCount(0)
  await noOverflow(p, 'Uncued route')
  await tap('Watch again')
  await inspect.getByRole('button', { name: 'View example' }).click()
  await expect(inspect.getByLabel('Play mode')).toHaveValue('fill in')
  await expect(inspect.getByRole('button', { name: 'Hear screen example' })).toBeVisible()
  expect(initial).toEqual(await p.locator('.assist-keys button').allTextContents())
  expect(posts).toEqual([])
})
test('@portable browse moving pictures and post two steps from the instrument display', async ({
  ready: p,
}) => {
  const posts: string[] = []
  p.on('request', (req) => {
    if (req.method() === 'POST') posts.push(req.url())
  })
  await btn(p, 'Instrument Enlarge display').evaluate((el: HTMLElement) => el.click())
  await p.locator('#app-dialog').getByRole('button', { name: 'Browse by picture' }).click()
  const pictures = p.getByRole('dialog', { name: 'Browse by picture' })
  const search = pictures.getByLabel('Search OP-1 screens')
  await search.fill('monkeys playing drums')
  await expect(pictures.locator('.gallery-grid button')).toHaveCount(1)
  const drums = pictures.getByRole('button', { name: 'Open Finger', exact: true })
  await expect(drums).toBeVisible()
  const pixels = async () =>
    drums.locator('canvas').evaluate((c: HTMLCanvasElement) => c.toDataURL().length)
  await expect.poll(pixels).toBeGreaterThan(2000)
  await drums.focus()
  const snap = await pixels()
  await expect.poll(pixels).not.toBe(snap)
  await drums.click()
  const d = p.getByRole('dialog', { name: 'OP-1 screens' })
  await d.getByRole('button', { name: 'Save step 1' }).click()
  await d.getByRole('button', { name: 'Browse by picture' }).click()
  await pictures.getByRole('button', { name: 'Effects', exact: true }).click()
  await search.fill('cow')
  await expect(pictures.getByRole('button', { name: 'Open CWO' })).toBeVisible()
  await search.fill('no such thing')
  await pictures.getByRole('button', { name: 'Clear filters' }).click()
  await search.fill('piano players')
  await pictures.getByRole('button', { name: 'Open Finger · Synth' }).click()
  await expect(d.getByRole('button', { name: 'Synth', exact: true })).toHaveAttribute(
    'aria-pressed',
    'true',
  )
  await d.getByRole('button', { name: 'Add to chat' }).click()
  const clip = p.getByRole('group', { name: 'Finger · Join animation' }).last()
  await expect(clip.getByText('Step 1 of 2')).toBeVisible()
  await clip.getByRole('button', { name: 'Next screen' }).click()
  await expect(clip.getByText('Step 2 of 2')).toBeVisible()
  expect(posts).toEqual([])
  await noOverflow(p, 'Display gallery and walkthrough')
})
test('@portable a private display recording sends only the pairs I mark and keeps my question', async ({
  ready: p,
}) => {
  const sent: {
    displayCheck?: { pairs: { seconds: number; at: number; target: string; crop: string }[] }
    history: unknown[]
    context: object
  }[] = []
  await p.route('**/api/status', (r) =>
    r.fulfill({ json: { teacher: true, mode: 'chatgpt', audio: false, model: 'test' } }),
  )
  await p.route('**/api/teacher', (r) => {
    sent.push(r.request().postDataJSON())
    return r.fulfill({
      json: { reply: 'Notice when the second player moves.', grounding: '2 display comparisons' },
    })
  })
  await p.reload()
  await expect(p.locator('.teacher-name .online')).toBeVisible()
  await p.evaluate(() => {
    const data = document.documentElement.dataset
    // WebKit may retire the JS wrapper for navigator.mediaDevices while
    // the user is in the picker. Keep the synthetic media object reachable.
    const mock = navigator.mediaDevices
    Object.defineProperty(navigator, 'mediaDevices', { value: mock, configurable: true })
    mock.getUserMedia = async (opts) => {
      if (!opts?.video || opts.audio !== false) throw Error('This should only ask for video.')
      const canvas = document.createElement('canvas')
      canvas.width = 560
      canvas.height = 330
      const cx = canvas.getContext('2d')!
      let n = 0
      const paint = () => {
        cx.fillStyle = '#f7f7f7'
        cx.fillRect(0, 0, 560, 330)
        cx.fillStyle = '#060608'
        cx.fillRect(80, 65, 400, 200)
        cx.fillStyle = '#22edac'
        cx.fillRect(100 + (n++ % 50) * 4, 165, 120, 3)
      }
      paint()
      const stream = canvas.captureStream(25)
      const interval = window.setInterval(paint, 40)
      const track = stream.getVideoTracks()[0]
      const stop = track.stop.bind(track)
      track.stop = () => {
        clearInterval(interval)
        stop()
        data.motion = track.readyState
      }
      data.motion = 'live'
      return stream
    }
  })
  await btn(p, 'Show an OP-1 screen in chat').click()
  const dialog = p.locator('dialog.display-sheet')
  await btn(p, 'Compare my screen').click()
  await btn(p, 'Compare motion').click()
  expect(await p.evaluate(() => document.documentElement.dataset.motion)).toBeUndefined()
  await btn(p, 'Open camera').click()
  await btn(p, 'Frame the display').click()
  await btn(p, 'Record display').click()
  await expect(btn(p, 'Stop and review')).toBeEnabled()
  await btn(p, 'Stop and review').click()
  await expect(dialog.getByAltText('Recording frame')).toBeVisible()
  expect(await p.evaluate(() => document.documentElement.dataset.motion)).toBe('ended')
  await dialog.getByLabel('Recording moment').fill('0')
  await dialog.getByLabel('Align example').fill('1.25')
  await dialog.getByLabel('Example rate').selectOption('0.75')
  await btn(p, 'Mark pair').click()
  await btn(p, 'Next recorded frame').click()
  await btn(p, 'Mark pair').click()
  await p.setViewportSize({ width: 390, height: 860 })
  await noOverflow(p, 'compare my motion')
  await btn(p, 'Review pairs (2)').click()
  await dialog.getByLabel('Ask about screen motion').fill('When does the move happen?')
  expect(sent).toEqual([])
  await btn(p, 'Send 2 pairs to Astra').click()
  await expect(dialog).toHaveCount(0)
  await p.setViewportSize({ width: 1440, height: 960 })
  await expect(p.getByText('Notice when the second player moves.')).toBeVisible()
  const loop = p.getByRole('group', { name: 'My display recording' })
  await expect(loop).toBeVisible()
  expect(sent).toHaveLength(1)
  expect(Object.keys(sent[0]).sort()).toEqual(['context', 'displayCheck', 'history', 'question'])
  expect(sent[0]).toMatchObject({ history: [], context: {} })
  const pairs = sent[0].displayCheck!.pairs
  expect(pairs).toHaveLength(2)
  expect(pairs[0].at).toBe(0)
  expect(pairs[0].seconds).toBeCloseTo(1.25)
  expect(pairs[1].at).toBeGreaterThan(0)
  expect(pairs[1].seconds).toBeCloseTo(1.25 + pairs[1].at * 0.75)
  for (const pair of pairs) {
    expect(Object.keys(pair).sort()).toEqual(['at', 'crop', 'seconds', 'target'])
    expect(pair.crop).toMatch(/^data:image\/jpeg;base64,/)
    expect(pair.target).toMatch(/^data:image\/jpeg;base64,/)
  }
  const storage = await p.evaluate(() => JSON.stringify(localStorage))
  expect(storage).not.toContain('data:image')
  expect(storage).toContain('When does the move happen?')
  await loop.getByRole('button', { name: 'Compare' }).click()
  await expect(dialog.getByLabel('Example rate')).toHaveValue('0.75')
  await p.keyboard.press('Escape')
  await expect(dialog).toHaveCount(0)
  await btn(p, 'Remove display recording').click()
  await expect(loop).toHaveCount(0)
  await expect(p.getByText('When does the move happen?')).toBeVisible()
  await p.reload()
  await expect(p.getByText('When does the move happen?')).toBeVisible()
  await expect(loop).toHaveCount(0)
  expect(sent).toHaveLength(1)
})
test('@portable plug a line cable into the red input without requesting any real audio', async ({
  ready: p,
}) => {
  await p.evaluate(() => {
    Object.defineProperty(navigator, 'mediaDevices', {
      configurable: true,
      value: {
        getUserMedia: () => {
          document.documentElement.dataset.opened = 'yes'
          return Promise.reject(Error('No media in a rehearsal'))
        },
      },
    })
  })
  await btn(p, 'Show an OP-1 screen in chat').click()
  const d = p.locator('dialog.display-sheet')
  await d.getByLabel('Choose an OP-1 screen').selectOption('Line in')
  await btn(p, 'Find this screen').click()
  await btn(p, 'Find it yourself').click()
  const tap = async (name: string) => d.getByRole('button', { name, exact: true }).click()
  await tap('Shift')
  await tap('Mic / input')
  await tap('Turn blue down')
  await expect(d.getByText(/3.5 mm cable/)).toBeVisible()
  await tap('Plug in line cable')
  await expect(d.getByText(/You found it/)).toBeVisible()
  expect(await p.evaluate(() => document.documentElement.dataset.opened)).toBeUndefined()
})
test('@portable a bass idea keeps C3 on the same physical key during entry and rehearsal', async ({
  ready: p,
}) => {
  await btn(p, 'Show an OP-1 screen in chat').click()
  const d = p.locator('dialog.display-sheet')
  const press = (name: string) => d.getByRole('button', { name, exact: true }).click()
  await d.getByLabel('Choose an OP-1 screen').selectOption('Endless')
  await d.getByLabel('Example octave').selectOption('-1')
  await press('Enter the notes')
  await scrub(d, '0')
  await expect(d.locator('.screen-status')).toContainText('Octave -1')
  await press('Next move')
  await expect(d.locator('.screen-status')).toContainText('C3')
  await press('Edit steps')
  await d.getByLabel('Steps', { exact: true }).selectOption('1')
  await expect(d.getByRole('button', { name: 'C3', exact: true })).toHaveAttribute('aria-pressed', 'true')
  await press('Use these steps')
  await press('Try these moves')
  await press('Left arrow')
  const guide = d.locator('.rehearsal-prompt')
  await expect(guide).toContainText('Shift + C3')
  await p.keyboard.down('Shift')
  await p.keyboard.press('KeyA')
  await p.keyboard.press('ArrowRight')
  await expect(guide).toContainText('Release Shift')
  await p.keyboard.up('Shift')
  await p.keyboard.press('ArrowRight')
  await expect(d.getByText('That’s your sequence.')).toBeVisible()
  await press('Hear screen example')
  await expect(d.locator('.screen-status')).toContainText('C3')
})
test('@portable queue a one-bar breakdown and practice two Shift chords on a safe copy', async ({
  ready: p,
}) => {
  await btn(p, 'Show an OP-1 screen in chat').click()
  const d = p.locator('dialog.display-sheet')
  const press = (name: string) => d.getByRole('button', { name, exact: true }).click()
  await d.getByLabel('Choose an OP-1 screen').selectOption('Loop')
  await d.getByLabel('Tape move').selectOption('leave and return')
  const gestures = d.getByLabel('Tape gestures')
  await gestures.getByRole('button', { name: 'Shift + →' }).click()
  await expect(d.locator('.screen-status')).toContainText('green marks')
  const before = await pixel(d)
  await gestures.getByRole('button', { name: 'Shift + ←' }).click()
  expect(await pixel(d)).not.toBe(before)
  await press('Hear screen example')
  await expect(d.getByRole('button', { name: 'Mute screen example' })).toBeVisible()
  await press('Try these moves')
  await press('Right')
  await expect(d.locator('.path-practice')).toContainText('Hold Shift first')
  for (const key of ['Shift', 'Right', 'Shift', 'Left']) await press(key)
  await expect(d.locator('.path-practice')).toContainText('You have the button order')
  await press('View example')
  await d.getByLabel('Choose an OP-1 screen').selectOption('Lift and drop')
  await d.getByLabel('Tape move').selectOption('slide')
  await press('Try these moves')
  await p.setViewportSize({ width: 375, height: 812 })
  await press('Shift')
  await press('Turn blue up')
  await press('Stop')
  await press('Left')
  await press('Play')
  await expect(d.locator('.path-practice')).toContainText('You have the button order')
  expect(await d.evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1)
})
import { wave as sampleFile } from '../src/audio/files'

test('@portable animated sample and waveform stay private even after posting the settings', async ({
  ready: p,
}) => {
  const posts: string[] = []
  p.on('request', (r) => {
    if (r.method() === 'POST') posts.push(r.url())
  })
  await btn(p, 'Show an OP-1 screen in chat').click()
  const dialog = p.getByRole('dialog', { name: 'OP-1 screens' })
  await dialog.getByLabel('Choose an OP-1 screen').selectOption('Drum')
  await scrub(dialog, '420')
  const preset = await pixel(dialog)
  await dialog.getByText('Try this with my sample').click()
  const rate = 24000
  const mono = Float32Array.from({ length: rate }, (_, i) =>
    i > rate * 0.45 && i < rate * 0.52 ? Math.sin(i * 0.15) * 0.8 : 0,
  )
  const buffer = Buffer.from(await sampleFile([mono], rate).arrayBuffer())
  await dialog
    .getByLabel('Local audio for screen example')
    .setInputFiles({ name: 'private-room.wav', mimeType: 'audio/wav', buffer })
  await expect(dialog.locator('.screen-sound')).toContainText('My sample · 1.00 s')
  await scrub(dialog, '420')
  const custom = await pixel(dialog)
  expect(custom).not.toBe(preset)
  await dialog.getByRole('button', { name: 'Show on instrument' }).click()
  await expect(dialog.getByRole('img', { name: /controls on a virtual OP-1/ })).toBeVisible()
  await expect.poll(() => pixel(dialog)).toBe(custom)
  await dialog.getByRole('button', { name: 'Add to chat' }).click()
  const chat = p.getByRole('group', { name: 'Drum animation' })
  await expect(chat).toContainText('My sample · this tab only')
  await scrub(chat, '420')
  const inline = await pixel(chat)
  const inspect = p.getByRole('dialog', { name: 'Inspect screen' })
  await chat.getByRole('button', { name: /Enlarge Drum/ }).click()
  await scrub(inspect, '420')
  await expect.poll(() => pixel(inspect)).toBe(custom)
  await p.keyboard.press('Escape')
  await chat.getByRole('button', { name: 'Hear screen example' }).click()
  await expect(chat.getByRole('button', { name: 'Mute screen example' })).toBeVisible()
  const stored = await p.evaluate(() =>
    Object.entries(localStorage)
      .filter(([k]) => k.includes('dialogue'))
      .map((x) => x[1])
      .join(''),
  )
  expect(stored).toContain('Drum')
  expect(stored.length).toBeLessThan(800)
  expect(stored).not.toMatch(/private-room|sampleAudio|audio\/wav/i)
  expect(posts).toEqual([])
  await p.reload()
  await expect(chat).toContainText('Practice sound')
  await scrub(chat, '420')
  await expect.poll(() => pixel(chat)).not.toBe(inline)
  await chat.getByRole('button', { name: /Enlarge Drum/ }).click()
  await scrub(inspect, '420')
  await expect.poll(() => pixel(inspect)).toBe(preset)
})
test('@portable send only the marked sound, hear a revision locally and keep my draft', async ({
  ready: p,
}) => {
  const requests: {
    audio: string
    history: unknown[]
    context: { sampler: { scope: string; screen: { screen: string } } }
  }[] = []
  await p.route('**/api/status', (r) =>
    r.fulfill({ json: { teacher: true, audio: true, mode: 'api', model: 'test' } }),
  )
  await p.route('**/api/teacher', (r) => {
    requests.push(r.request().postDataJSON())
    return r.fulfill({
      json: {
        reply: 'Try the hit backward.',
        visual: { screen: 'Drum', shift: true, values: [99, 20, 72, 55], turn: 'blue', from: 0 },
      },
    })
  })
  await p.reload()
  await expect(p.locator('.teacher-name .online')).toBeVisible()
  const draft = p.getByLabel('Ask Astra', { exact: true })
  await draft.fill('another thought for later')
  await btn(p, 'Show an OP-1 screen in chat').click()
  const modal = p.getByRole('dialog', { name: 'OP-1 screens' })
  await modal.getByLabel('Choose an OP-1 screen').selectOption('Drum')
  await modal.getByText('Try this with my sample').click()
  const rate = 24000
  const mono = Float32Array.from(
    { length: rate },
    (_, i) => 0.6 * Math.sin((2 * Math.PI * i * (i / rate >= 0.2 && i / rate < 0.72 ? 330 : 1700)) / rate),
  )
  const buffer = Buffer.from(await sampleFile([mono], rate).arrayBuffer())
  await modal
    .getByLabel('Local audio for screen example')
    .setInputFiles({ name: 'private-syllable.wav', mimeType: 'audio/wav', buffer })
  await modal.getByRole('button', { name: 'Review audio for Astra' }).click()
  const review = p.getByRole('dialog', { name: 'Review sample for Astra' })
  const audio = review.getByLabel('Listen before sending')
  await expect(review).toContainText('0.200 – 0.720 s')
  await expect(audio).toBeVisible()
  const duration = () => audio.evaluate((el: HTMLAudioElement) => el.duration)
  await expect.poll(duration).toBeCloseTo(0.54, 2)
  await btn(p, 'Whole recording').click()
  await expect.poll(duration).toBeCloseTo(1, 2)
  await btn(p, 'Only this key').click()
  await expect.poll(duration).toBeCloseTo(0.54, 2)
  expect(requests).toHaveLength(0)
  await btn(p, 'Send played key').click()
  await expect(p.getByText('Try the hit backward.')).toBeVisible()
  await expect(draft).toHaveValue('another thought for later')
  await expect(p.getByText('My sample · this tab only')).toHaveCount(2)
  expect(requests).toHaveLength(1)
  const request = requests[0]
  expect(request.history).toEqual([])
  expect(Object.keys(request.context)).toEqual(['sampler'])
  expect(request.context.sampler.scope).toBe('played key')
  expect(request.context.sampler.screen.screen).toBe('Drum')
  expect(JSON.stringify(request)).not.toMatch(/private-syllable|another thought|sampleAudio/)
  const wav = Buffer.from(request.audio.split(',')[1], 'base64')
  const frames = (wav.length - 44) / 2
  expect(wav.readUInt32LE(24)).toBe(24000)
  expect(frames / rate).toBeCloseTo(0.54, 2)
  const strength = (hz: number) => {
    let real = 0,
      imag = 0
    for (let i = 0; i < frames; i++) {
      const v = wav.readInt16LE(44 + i * 2) / 32768
      real += v * Math.cos((i * 2 * Math.PI * hz) / rate)
      imag += v * Math.sin((i * 2 * Math.PI * hz) / rate)
    }
    return Math.hypot(real, imag) / frames
  }
  expect(strength(330)).toBeGreaterThan(0.05)
  expect(strength(1700)).toBeLessThan(0.001)
})
test('@portable my OP-1 moves replay Finger keys and send just the moments chosen', async ({
  ready: p,
}) => {
  const sent: Record<string, unknown>[] = []
  await p.route('**/api/status', (r) =>
    r.fulfill({ json: { teacher: true, audio: false, mode: 'plan', model: 'test' } }),
  )
  await p.route('**/api/teacher', (r) => {
    sent.push(r.request().postDataJSON())
    return r.fulfill({
      json: {
        reply: 'Join plays both. Hold Shift and turn orange to Fill in.',
        visual: { screen: 'Finger', voice: 'drum', mode: 'join' },
        nextScreens: [{ screen: 'Finger', voice: 'drum', mode: 'fill in' }],
      },
    })
  })
  await p.reload()
  await tab(p, 'Jam')
  await btn(p, 'Drum').first().click()
  await tool(p, 'Sequencer')
  await btn(p, 'Finger').click()
  const draft = p.getByLabel('Ask Astra', { exact: true })
  await draft.fill('private unsent draft')
  await btn(p, 'Record virtual OP-1 moves').click()
  await p.waitForTimeout(280)
  await p.keyboard.down('z')
  await p.waitForTimeout(450)
  await p.keyboard.down('x')
  await p.waitForTimeout(700)
  await p.keyboard.up('x')
  await p.waitForTimeout(450)
  await p.keyboard.up('z')
  await p.waitForTimeout(280)
  await btn(p, 'Stop and review my moves').click()
  const d = p.getByRole('dialog', { name: 'My OP-1 moves' })
  const both = d.locator('.move-rail button[title*="F3 + G3"]')
  await expect(both).toHaveCount(1)
  await both.click()
  await expect(d.locator('.move-readout')).toContainText('Finger · F3 + G3')
  await expect(d.locator('.screen-instrument canvas')).toBeVisible()
  await noOverflow(p, 'moves preview')
  await d.getByRole('button', { name: 'Add private loop to chat' }).click()
  const chat = p.getByRole('group', { name: 'My display recording' })
  await expect(chat).toContainText('Private loop')
  await chat.getByRole('button', { name: 'Replay moves' }).click()
  await both.click()
  await d.getByRole('button', { name: 'Clear marks' }).click()
  await d.getByRole('button', { name: 'Mark moment' }).click()
  await d.getByRole('button', { name: 'Review moments (1)' }).click()
  const img = d.getByRole('img', { name: /Virtual display/ })
  const url = await img.getAttribute('src')
  const at = +(await d.locator('.marked-moves span').innerText()).split(' ')[0]
  await d.getByLabel('Ask about my moves').fill('Why both?')
  expect(sent).toHaveLength(0)
  await d.getByRole('button', { name: 'Send selected moments to Astra' }).click()
  await expect(p.getByText(/Join plays both\. Hold Shift/)).toBeVisible()
  expect(sent).toHaveLength(1)
  expect(sent[0]).toEqual({
    question: 'Why both?',
    context: {},
    history: [],
    displayCheck: { moves: [{ at: expect.closeTo(at, 2), frame: url, caption: 'Finger · F3 + G3' }] },
  })
  await expect(draft).toHaveValue('private unsent draft')
  await expect(p.getByRole('group', { name: /Finger · Join animation/ })).toBeVisible()
  expect(
    await p.evaluate(() => Object.entries(localStorage).some(([, v]) => v.includes('data:image/jpeg'))),
  ).toBe(false)
  await p.reload()
  await expect(chat).toHaveCount(0)
})
