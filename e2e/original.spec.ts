import { test, expect, btn, noOverflow } from './academy'
import { mkdtemp, open, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

test('Original OS lab keeps temporary files local and freezes only a reviewed frame', async ({
  ready: p,
}) => {
  const dir = await mkdtemp(join(tmpdir(), 'academy-guest-'))
  try {
    for (const [name, bytes] of [
      ['blank', 553648128],
      ['zero', 8192],
    ] as const) {
      const f = await open(join(dir, name), 'w')
      await f.truncate(bytes)
      await f.close()
    }
    const posts: string[] = []
    p.on('request', (r) => {
      if (r.method() === 'POST') posts.push(r.url())
    })
    await p.route('**/api/emulator', (r) => r.fulfill({ json: { ready: true, release: 'test' } }))
    // Deterministic synthetic display. The real processor check below needs no device files either.
    await p.route('**/op1/core.worker.js', (r) =>
      r.fulfill({
        contentType: 'text/javascript',
        body: `
      self.onmessage=({data})=>{
        if(data.type==='test')postMessage({type:'verified'})
        if(data.type==='boot' && data.nand instanceof File && data.otp instanceof File && data.port){
          postMessage({type:'booting'})
          const pixels=new Uint8ClampedArray(400*200*4)
          for(let i=0;i<pixels.length;i+=4){pixels[i+1]=210;pixels[i+3]=255}
          postMessage({type:'frame',pixels})
        }
      }`,
      }),
    )
    await btn(p, 'Show an OP-1 screen in chat').click()
    await btn(p, 'Original OS lab').click()
    await btn(p, 'Test engine').click()
    const lab = p.getByRole('dialog', { name: 'Original OS lab' })
    await expect(lab.getByText('Processor test passed')).toBeVisible()
    await p.setViewportSize({ width: 390, height: 860 })
    await noOverflow(p, 'Optional processor')
    const start = btn(p, 'Start temporary session')
    await lab.getByLabel('NAND image').setInputFiles(join(dir, 'zero'))
    await expect(start).toBeDisabled()
    await lab.getByLabel('NAND image').setInputFiles(join(dir, 'blank'))
    await lab.getByLabel('Matching OTP').setInputFiles(join(dir, 'zero'))
    await p.setViewportSize({ width: 1440, height: 960 })
    await start.click()
    await expect(lab.getByText('Live screen')).toBeVisible()
    await p.keyboard.down('Shift')
    await p.keyboard.press('z')
    await p.keyboard.up('Shift')
    await btn(p, 'Hold Shift').click()
    await lab.getByLabel('Emulated tilt').fill('17')
    await lab.getByLabel('Emulated volume').fill('32')
    await expect(lab.getByRole('img', { name: 'Emulated OP-1 screen' })).toBeVisible()
    await btn(p, 'Freeze screen & stop').click()
    const frozen = p.getByAltText('Emulator still to compare')
    await expect(frozen).toBeVisible()
    expect(
      await frozen.evaluate((img: HTMLImageElement) => {
        const c = document.createElement('canvas')
        const ctx = c.getContext('2d')!
        ctx.drawImage(img, 0, 0)
        return [img.naturalWidth, img.naturalHeight, ctx.getImageData(10, 10, 1, 1).data[1]]
      }),
    ).toEqual([400, 200, expect.closeTo(210, -1)])
    await btn(p, 'Back to loop').click()
    await btn(p, 'Original OS lab').click()
    await expect(btn(p, 'Test engine')).toBeVisible()
    await expect(lab.locator('input[type=file]')).toHaveCount(0)
    await expect
      .poll(() => p.workers().filter((w) => w.url().endsWith('/op1/core.worker.js')).length)
      .toBe(0)
    await btn(p, 'Test engine').click()
    await expect(lab.getByText('Processor test passed')).toBeVisible()
    await lab.getByLabel('NAND image').setInputFiles(join(dir, 'blank'))
    await lab.getByLabel('Matching OTP').setInputFiles(join(dir, 'zero'))
    await start.click()
    await btn(p, 'Record screen loop').click()
    const review = lab.getByRole('button', { name: /Review loop & stop/ })
    await expect(review).toBeEnabled()
    await review.click()
    await expect(p.getByAltText('Recording frame')).toBeVisible()
    await expect
      .poll(() => p.workers().filter((w) => w.url().endsWith('/op1/core.worker.js')).length)
      .toBe(0)
    await btn(p, 'Add private loop to chat').click()
    const privateLoop = p.getByRole('group', { name: 'My display recording' })
    await expect(privateLoop).toBeVisible()
    expect(await p.evaluate(() => JSON.stringify(localStorage))).not.toContain('data:image')
    await p.reload()
    await expect(p.getByRole('heading', { name: 'Your first groove' })).toBeVisible()
    await expect(privateLoop).toHaveCount(0)
    expect(posts).toEqual([])
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})

test('Original OS lab runs the pinned WebAssembly and deferred compiler in production CSP', async ({
  ready: p,
  request,
}) => {
  const status = await request.get('/api/emulator', { headers: { 'X-Academy': '1' } })
  test.skip(
    !(await status.json()).ready,
    'Install with npm run emulator to include the optional processor self-test.',
  )
  const booted: string[] = []
  p.on('request', (r) => {
    if (r.url().includes('/runtime/op1/')) booted.push(r.url().split('/').at(-1)!)
  })
  await btn(p, 'Show an OP-1 screen in chat').click()
  await btn(p, 'Original OS lab').click()
  await btn(p, 'Test engine').click()
  await expect(p.getByText('Processor test passed')).toBeVisible({ timeout: 20000 })
  expect(booted.sort()).toEqual([
    'bootrom.bin',
    'op1emu-web.deferred.wasm',
    'op1emu-web.mjs',
    'op1emu-web.wasm',
  ])
})
