import { test as base, expect, type Page } from '@playwright/test'

export const test = base.extend<{ ready: Page }>({
  ready: async ({ page, baseURL }, use) => {
    const errors: string[] = []
    page.on('pageerror', (e) => errors.push(e.message))
    page.on('console', (msg) => {
      if (msg.type() === 'error' && !/404 \(Not Found\)|Failed to load resource.*404/.test(msg.text()))
        errors.push(msg.text())
    })
    await page.route('**/*', (route) => {
      const url = route.request().url()
      return url.startsWith(baseURL + '/') || url.startsWith('blob:') ? route.continue() : route.abort()
    })
    await page.goto('/')
    await expect(page.getByRole('heading', { name: 'Your first groove' })).toBeVisible()
    await expect(page.locator('.loading-device')).toHaveCount(0)
    await use(page)
    expect(errors, 'browser console or page errors').toEqual([])
  },
})
export { expect }
export const btn = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
export const tab = (page: Page, name: string) =>
  page.locator('nav[aria-label="Main"]').getByRole('button', { name, exact: true }).click()
export const tool = (page: Page, name: string) =>
  page.locator('.lab-switch').getByRole('button', { name, exact: true }).click()
export async function noOverflow(page: Page, where: string) {
  const width = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)
  expect(width, where + ' page width').toBeLessThanOrEqual(1)
  const overlaps = await page.evaluate(() =>
    [...document.querySelectorAll('button,select')]
      .filter((el) => {
        const r = el.getBoundingClientRect()
        return (
          r.width > 0 &&
          r.height > 0 &&
          el.scrollWidth - el.clientWidth > 6 &&
          !el.closest('.assist-keys,.stages') &&
          getComputedStyle(el).overflow !== 'hidden'
        )
      })
      .map((e) => e.textContent?.trim()),
  )
  expect(overlaps, where + ' clipped controls').toEqual([])
}
export const instrumentKey = async (page: Page, key: string) => {
  await page.keyboard.down(key)
  await page.waitForTimeout(110)
  await page.keyboard.up(key)
}
