import { readFile } from 'node:fs/promises'
import { unzipSync } from 'fflate'
import { test, expect, tab, btn, noOverflow } from './academy'

test('@portable transfer a sketch with its original layers, return cues and two listener curves without displacing a draft', async ({
  ready: p,
  browser,
  baseURL,
}) => {
  test.setTimeout(65000)
  await btn(p, 'I have a loop').click()
  await p.getByLabel('Sketch name').fill('Tea and rain')
  await p.locator('.arrange-stages button').nth(1).click()
  await btn(p, 'Low notes').click()
  await p.locator('.arrange-stages button').nth(2).click()
  await p.getByLabel('Leave action').fill('White down')
  await p.getByLabel('Return action').fill('Bring the thunder back')
  await p.locator('.arrange-stages button').nth(3).click()
  await expect(p.locator('.curve-wrap')).toHaveAttribute('open', '')
  await btn(p, 'I listened on my OP-1').click()
  await p.getByLabel('Leave energy', { exact: true }).press('Home')
  await btn(p, 'Anticipation').click()
  await p.getByLabel('Leave tension', { exact: true }).press('End')
  await p.getByLabel('Where did you lean in, and why?').fill('Less sound made the wait feel longer.')
  await btn(p, 'Save sketch').click()
  await expect(
    p.getByLabel('Arrangement source').locator('optgroup[label="Saved sketches"] option'),
  ).toHaveCount(1)
  await p.getByLabel('Sketch name').fill('Tea and rain tomorrow')
  await p.getByLabel('Sketch name').blur()
  await tab(p, 'My takes')
  await p.getByText('Back up or restore', { exact: true }).click()
  await expect(p.getByLabel('Editable arrangements')).toHaveValue('none')
  await p.getByLabel('Editable arrangements').selectOption('all')
  await expect(p.locator('.backup-panel')).toContainText('even outside')
  const [download] = await Promise.all([p.waitForEvent('download'), btn(p, 'Download backup').click()])
  const path = await download.path()
  const entries = unzipSync(new Uint8Array(await readFile(path)))
  expect(Object.keys(entries).filter((k) => k.startsWith('layers/'))).toHaveLength(4)
  const snapshot = JSON.parse(new TextDecoder().decode(entries['academy.json']))
  expect(snapshot.sketches).toHaveLength(2)
  // A fresh origin's personal library has a draft worth keeping, too.
  const other = await browser.newContext({ baseURL })
  try {
    const q = await other.newPage()
    const errors: string[] = []
    q.on('pageerror', (e) => errors.push(e.message))
    await q.route('**/*', (route) =>
      route
        .request()
        .url()
        .startsWith(baseURL + '/') || route.request().url().startsWith('blob:')
        ? route.continue()
        : route.abort(),
    )
    await q.goto('/')
    await btn(q, 'I have a loop').click()
    await q.getByLabel('Sketch name').fill('Dry leaves')
    await q.getByLabel('Sketch name').blur()
    await tab(q, 'My takes')
    await q.getByText('Back up or restore', { exact: true }).click()
    const choose = q.getByLabel('Choose an OP1 Academy backup')
    await choose.setInputFiles(path)
    const control = q.locator('.backup-panel')
    await expect(control).toContainText('2 editable sketches')
    await q.setViewportSize({ width: 370, height: 890 })
    await noOverflow(q, 'restore two arrangements')
    await btn(q, 'Add to my library').click()
    await expect(control).toContainText('Added 2 editable sketches')
    await expect
      .poll(() =>
        q.evaluate(
          () => JSON.parse(localStorage.getItem('op1.academy.arrange:active') ?? '{}').source?.name,
        ),
      )
      .toBe('Dry leaves')
    await btn(q, 'Open Tea and rain tomorrow').click()
    await expect(q.getByLabel('Sketch name')).toHaveValue('Tea and rain tomorrow')
    const named = q.getByLabel('Arrangement source').locator('optgroup[label="Saved sketches"] option')
    await expect(named).toHaveCount(3)
    await expect(named.filter({ hasText: 'Dry leaves' })).toHaveCount(1)
    await q.setViewportSize({ width: 1440, height: 960 })
    await q.locator('.arrange-stages button').nth(2).click()
    await expect(q.getByLabel('Leave action')).toHaveValue('White down')
    await expect(q.getByLabel('Return action')).toHaveValue('Bring the thunder back')
    await q.locator('.arrange-stages button').nth(3).click()
    await expect(q.getByLabel('Where did you lean in, and why?')).toHaveValue(
      'Less sound made the wait feel longer.',
    )
    await expect(q.locator('.curve-wrap')).toHaveAttribute('open', '')
    await expect(q.getByLabel('Leave energy', { exact: true })).toHaveValue('0')
    await btn(q, 'Anticipation').click()
    await expect(q.getByLabel('Leave tension', { exact: true })).toHaveValue('10')
    const [wav] = await Promise.all([q.waitForEvent('download'), btn(q, 'Download WAV').click()])
    const output = await readFile(await wav.path())
    expect(output.subarray(0, 4).toString()).toBe('RIFF')
    expect(output.subarray(500, 20000).some((n) => n > 0)).toBe(true)
    await q.getByLabel('Sketch name').fill('My local variation')
    await btn(q, 'Save sketch').click()
    await expect(named.filter({ hasText: 'My local variation' })).toHaveCount(1)
    await tab(q, 'My takes')
    await q.getByText('Back up or restore', { exact: true }).click()
    await choose.setInputFiles(path)
    await btn(q, 'Add to my library').click()
    await expect(control).toContainText('All sketches were already in your library')
    await q.reload()
    await tab(q, 'Jam')
    await q.locator('.lab-switch').getByRole('button', { name: 'Arrange', exact: true }).click()
    await expect(named).toHaveCount(3)
    await expect(named.filter({ hasText: 'My local variation' })).toHaveCount(1)
    expect(errors).toEqual([])
  } finally {
    await other.close()
  }
})
