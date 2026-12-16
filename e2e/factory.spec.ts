import { test, expect, btn, tab, tool, noOverflow, instrumentKey } from './academy'

import { pixel, scrub } from './screenPixel'

// Leave user-supplied update files out of traces, reports and screenshots.
test.use({ trace: 'off', screenshot: 'off' })
test('@portable the sound importer rejects the wrong file locally and leaves the instrument playable', async ({
  ready: p,
}) => {
  await tab(p, 'Jam')
  await tool(p, 'Sound')
  await p.locator('.factory-library summary').click()
  const input = p.getByLabel('Original OP-1 update file')
  const posts: string[] = []
  p.on('request', (r) => {
    if (r.method() === 'POST') posts.push(r.url())
  })
  await input.setInputFiles({
    name: 'other.op1',
    mimeType: 'application/octet-stream',
    buffer: Buffer.alloc(13039128),
  })
  await expect(p.locator('.factory-library [role=alert]')).toContainText('original OP-1 OS 246', {
    timeout: 12000,
  })
  await instrumentKey(p, 'x')
  expect(posts).toEqual([])
  await p.setViewportSize({ width: 390, height: 850 })
  await noOverflow(p, 'Import original sounds')
})

if (process.env.OP1_FACTORY_TEST)
  test('@portable load the original library, audition its samples, reload and remove the recordings', async ({
    ready: p,
  }) => {
    test.setTimeout(70000)
    await tab(p, 'Jam')
    await tool(p, 'Sound')
    await p.locator('.factory-library summary').click()
    const posts: string[] = []
    p.on('request', (r) => {
      if (r.method() === 'POST') posts.push(r.url())
    })
    await p.getByLabel('Original OP-1 update file').setInputFiles(process.env.OP1_FACTORY_TEST!)
    const library = p.locator('.factory-library')
    await expect(library).toContainText('169 synth presets and 24 drum kits', { timeout: 25000 })
    const drawings = p.getByRole('checkbox', { name: /Use original screen drawings/ })
    await expect(drawings).toBeChecked()
    const frames = async () => {
      await btn(p, 'Show an OP-1 screen in chat').click()
      const d = p.getByRole('dialog', { name: 'OP-1 screens' })
      await d.getByLabel('Play mode').selectOption('replace')
      await scrub(d, '500')
      await expect(d.getByText('Add the second key · it waits')).toBeVisible()
      const one = await pixel(d)
      await scrub(d, '830')
      await expect(d.getByText('Lift the first · second takes over')).toBeVisible()
      const two = await pixel(d)
      expect(one).not.toBe(two)
      await p.keyboard.press('Escape')
      await expect(d).toBeHidden()
      return [one, two]
    }
    const original = await frames()
    await drawings.uncheck()
    const builtIn = await frames()
    expect(original).not.toEqual(builtIn)
    const picker = p.getByLabel('Choose a preset')
    await expect(picker.locator('optgroup option')).toHaveCount(24)
    await picker.selectOption({ label: 'Drum · allspice' })
    await instrumentKey(p, 'x')
    await expect(p.locator('.slot-bank').first()).toContainText('allspice')
    await btn(p, 'Synth').click()
    await expect(picker.locator('optgroup option')).toHaveCount(169)
    await picker.selectOption({ label: 'Sampler · suitcase' })
    await instrumentKey(p, 'x')
    await expect(p.locator('.slot-bank').first()).toContainText('suitcase')
    await p.reload()
    await tab(p, 'Jam')
    await tool(p, 'Sound')
    await btn(p, 'Synth').click()
    await expect(picker.locator('optgroup option')).toHaveCount(169)
    await p.setViewportSize({ width: 390, height: 850 })
    await noOverflow(p, 'Original library loaded')
    await p.locator('.factory-library summary').click()
    await expect(drawings).toBeVisible()
    await expect(drawings).not.toBeChecked()
    await drawings.check()
    await btn(p, 'Remove imported sounds').click()
    await btn(p, 'Remove library').click()
    await expect(picker.locator('optgroup option')).toHaveCount(0)
    await expect(btn(p, 'Choose op1_246.op1')).toBeVisible()
    await expect(drawings).toHaveCount(0)
    expect(posts).toEqual([])
  })
import { ensembleFile } from '../tests/music-example'

if (process.env.OP1_FACTORY_TEST)
  test('@portable keep original sounds and kit choices in a song lesson without copying recordings', async ({
    ready: p,
  }) => {
    test.setTimeout(90000)
    const posts: string[] = []
    p.on('request', (r) => {
      if (r.method() === 'POST') posts.push(r.url())
    })
    await tab(p, 'Jam')
    await tool(p, 'Sound')
    await p.locator('.factory-library summary').click()
    await p.getByLabel('Original OP-1 update file').setInputFiles(process.env.OP1_FACTORY_TEST!)
    await expect(p.locator('.factory-library')).toContainText('169 synth presets and 24 drum kits', {
      timeout: 25000,
    })
    const d = p.locator('dialog.lesson-sheet')
    const click = (name: string) => d.getByRole('button', { name, exact: true }).click()
    for (const drums of [false, true]) {
      await tab(p, 'Practice')
      const input = p.getByLabel('Ask Astra', { exact: true })
      await input.fill('Teach me Turn by Our Band')
      await input.press('Enter')
      await d
        .getByLabel('MIDI or score file')
        .setInputFiles({ name: 'Turn.mid', mimeType: 'audio/midi', buffer: Buffer.from(ensembleFile()) })
      if (drums) await click('Drums')
      await click('Save locally without AI')
      const name = drums ? 'allspice' : 'suitcase'
      await d.getByLabel('Practice sound', { exact: true }).selectOption('os:' + name)
      await expect(d.locator('.preset-guide')).toContainText(name)
      await p.evaluate(() => {
        const target = AudioBufferSourceNode.prototype
        const original = target.start
        let pcm = 0
        target.start = function (...args) {
          if (
            this.buffer?.sampleRate === 44100 &&
            this.buffer.duration > 0.25 &&
            this.buffer.getChannelData(0).some((n) => Math.abs(n) > 0.01)
          ) {
            document.body.dataset.originalVoice = String(++pcm)
          }
          original.apply(this, args)
        }
      })
      if (drums) {
        await d.locator('.preset-guide summary').click()
        await d.getByLabel('Original key for Kick').selectOption('2')
        await click('Hear kick')
      } else await click('Hear OP-1 study')
      await expect(p.locator('body')).toHaveAttribute('data-original-voice', /^\d+$/)
      await click('Save & practice')
      await p.locator('nav.stages button').nth(1).click()
      await expect(p.locator('.personal-study')).toContainText(name)
      await p.reload()
      await expect(p.locator('.personal-study')).toContainText(name)
      await btn(p, 'Listen & edit').click()
      await expect(d.getByLabel('Practice sound', { exact: true })).toHaveValue('os:' + name)
      if (drums) {
        await d.locator('.preset-guide summary').click()
        await expect(d.getByLabel('Original key for Kick')).toHaveValue('2')
        await p.setViewportSize({ width: 390, height: 850 })
        await noOverflow(p, 'Original drum keys')
        await p.setViewportSize({ width: 1280, height: 960 })
      }
      await click('Start lesson')
      await p.locator('nav.stages button').nth(1).click()
    }
    await tab(p, 'Jam')
    await tool(p, 'Sound')
    await p.locator('.factory-library summary').click()
    await btn(p, 'Remove imported sounds').click()
    await btn(p, 'Remove library').click()
    await expect(btn(p, 'Choose op1_246.op1')).toBeVisible()
    await tab(p, 'Practice')
    await expect(p.locator('.personal-study')).toContainText('in place of allspice')
    await btn(p, 'Listen & edit').click()
    await expect(d.locator('.preset-guide')).toContainText('as a substitute')
    expect(posts).toEqual([])
  })
