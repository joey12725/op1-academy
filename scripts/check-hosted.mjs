// Run after VITE_ACADEMY_HOSTED=1 npm run build. No network or provider credentials.
import { chromium, expect } from '@playwright/test'
import { existsSync } from 'node:fs'
import { resolve } from 'node:path'
import { randomBytes } from 'node:crypto'
import { accounts } from '../server/accounts.mjs'
import { hosted } from '../server/cloud.mjs'
import { PublicError } from '../server/local.mjs'

const origin = 'https://academy.example'
const files = new Map()
const storage = {
  read: (path) => files.get(path),
  async save(path, cipher, expected) {
    if ((files.get(path)?.revision ?? null) !== expected) throw new PublicError(409, 'Conflict')
    const revision = crypto.randomUUID()
    files.set(path, { cipher, revision })
    return revision
  },
}
const config = accounts(
  {
    ACADEMY_ORIGIN: origin,
    ACADEMY_SECRET: randomBytes(32).toString('hex'),
    GOOGLE_CLIENT_ID: 'client',
    GOOGLE_CLIENT_SECRET: 'test',
    BLOB_READ_WRITE_TOKEN: 'mock',
  },
  storage,
)
const browser = await chromium.launch({
  executablePath:
    process.env.CHROMIUM_PATH || (existsSync('/usr/bin/chromium') ? '/usr/bin/chromium' : undefined),
  args: ['--enable-unsafe-swiftshader', '--use-angle=swiftshader'],
})
const errors = []
const uid = 'd'.repeat(64)
async function device(signedIn) {
  const p = await browser.newPage()
  p.setDefaultTimeout(6000)
  p.on('pageerror', (e) => errors.push(e.message))
  const api = hosted({
    ...config,
    current: () => (signedIn ? { email: 'learner@example.com', uid } : null),
    logout: () => {
      signedIn = false
      return Response.json({})
    },
  })
  await p.route('**/*', async (route) => {
    const req = route.request()
    const url = new URL(req.url())
    if (url.origin !== origin) return route.abort()
    if (url.pathname === '/api/google') {
      signedIn = true
      return route.fulfill({
        contentType: 'text/html',
        body: '<script>location.replace("/?account=connected")</script>',
      })
    }
    if (url.pathname.startsWith('/api/')) {
      const r = await api(
        new Request(req.url(), {
          method: req.method(),
          headers: await req.allHeaders(),
          body: req.postDataBuffer(),
        }),
      )
      return route.fulfill({
        status: r.status,
        headers: Object.fromEntries(r.headers),
        body: Buffer.from(await r.arrayBuffer()),
      })
    }
    const path = resolve('dist', '.' + (url.pathname === '/' ? '/index.html' : url.pathname))
    return path.startsWith(resolve('dist') + '/') && existsSync(path)
      ? route.fulfill({ path })
      : route.abort()
  })
  await p.goto(origin)
  await p.locator('.account-button').waitFor()
  return p
}
try {
  const one = await device(false)
  await one.getByRole('button', { name: 'Next warm-up' }).click()
  await one.evaluate(() =>
    localStorage.setItem(
      'op1.academy.dialogue',
      JSON.stringify({ jam: [{ role: 'student', text: 'Try my bass line' }] }),
    ),
  )
  await one.locator('.account-button').click()
  await one.locator('dialog').getByRole('button', { name: 'Create account with Google' }).click()
  await one.getByText('Copy my guest progress and chats').waitFor()
  one.on('dialog', (d) => d.accept())
  await Promise.all([one.waitForEvent('load'), one.getByText('Copy my guest progress and chats').click()])
  await one.locator('.account-button').click()
  const key = 'mock-' + randomBytes(20).toString('hex')
  await one.locator('input[name=apiKey]').fill(key)
  await one.getByRole('button', { name: 'Save and use API' }).click()
  await expect(one.getByText('Saved to your account.', { exact: true })).toBeVisible()
  await one.keyboard.press('Escape')
  await one.getByRole('button', { name: 'Notes · Toggle note names' }).click()
  await expect(one.locator('.account-button')).toHaveAttribute('title', /saved/)
  expect(await one.evaluate((secret) => JSON.stringify(localStorage).includes(secret), key)).toBeFalsy()
  const two = await device(true)
  const data = await two.evaluate((id) => {
    const load = (key) => JSON.parse(localStorage.getItem('op1.academy.' + id + '.' + key))
    return [load('notebook.2')?.warm, load('dialogue')?.jam?.[0]?.text, load('view')?.notes]
  }, uid)
  expect(data).toEqual([1, 'Try my bass line', true])
  await two.locator('.account-button').click()
  await expect(two.getByText('API · music listening enabled')).toBeVisible()
  await two.getByText('Transfer progress and chats').click()
  const [download] = await Promise.all([
    two.waitForEvent('download'),
    two.getByText('Export progress and chats').click(),
  ])
  const file = await download.path()
  const backup = await (await import('node:fs/promises')).readFile(file, 'utf8')
  expect(backup).not.toContain(key)
  expect(backup).toContain('Try my bass line')
  // The older tab cannot silently replace a new save or an imported copy.
  two.on('dialog', (d) => d.accept())
  await Promise.all([
    two.waitForEvent('load'),
    two.locator('.account-settings input[type=file]').setInputFiles(file),
  ])
  await one.getByRole('button', { name: 'Notes · Toggle note names' }).click()
  await expect(one.locator('.account-button')).toHaveAttribute('title', /different copy/)
  await one.locator('.account-button').click()
  await Promise.all([one.waitForEvent('load'), one.getByText('Use saved account copy').click()])
  await expect(one.getByRole('button', { name: 'Notes · Toggle note names' })).toHaveAttribute(
    'aria-pressed',
    'true',
  )
  await two.locator('.account-button').click()
  await two.getByRole('button', { name: 'Sign out', exact: true }).click()
  await expect(two.locator('.account-button')).toHaveAttribute('aria-label', 'Sign in')
  await two.locator('.account-button').click()
  await expect(two.locator('[name=apiKey]')).toHaveCount(0)
  expect(errors).toEqual([])
  console.log(
    'Passed guest copy, key save, second-device progress and chat restore, appearance, export/import, conflicts and sign-out.',
  )
} finally {
  await browser.close()
}
