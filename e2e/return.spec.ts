import { test, expect, btn, noOverflow } from './academy'
import type { Page } from '@playwright/test'
async function returnAfterBreak(p: Page, id: string, session: boolean) {
  await p.evaluate(
    ({ id, session }) => {
      const then = Date.now() - 3 * 86400_000
      const data = {
        lessonId: id,
        lastSession: id,
        activity: 200,
        lastVisit: then,
        stage: 3,
        workTime: { [id]: 1165 },
        history: { [id]: { finished: then, last: then, guided: session ? then : undefined } },
        drafts: { [id]: 'Keep the left side quiet' },
      }
      localStorage.setItem('op1.academy.notebook.2', JSON.stringify(data))
    },
    { id, session },
  )
  await p.reload()
  await expect(p.getByText(/Keep the left side quiet/).first()).toBeVisible()
  await btn(p, 'One-minute return').click()
}
test('a practical skill returns with a new experiment and no scored note test', async ({ ready: p }) => {
  await p.setViewportSize({ width: 390, height: 830 })
  await returnAfterBreak(p, 'p2-1', false)
  await expect(p.getByRole('heading', { name: /Find an object/ })).toBeVisible()
  await expect(btn(p, 'Count me in')).toHaveCount(0)
  await btn(p, 'Give me a hint').click()
  await noOverflow(p, 'practical review')
  await p.getByPlaceholder('The gap made me notice the bass.').fill('A plastic cup had two pitches.')
  await btn(p, 'I tried it').click()
  await expect(p.getByRole('heading', { name: 'Turn a voice into a beat' })).toBeVisible()
  await expect(p.getByText('20:00', { exact: true }).first()).toBeVisible()
  const entry = await p.evaluate(
    () => JSON.parse(localStorage.getItem('op1.academy.notebook.2')!).history['p2-1'],
  )
  expect(entry.revisit).toMatchObject({
    note: 'A plastic cup had two pitches.',
    reminder: true,
    again: false,
  })
  expect(entry.recall).toBeUndefined()
})
test('a familiar groove starts without key hints and the player can request a reminder', async ({
  ready: p,
}) => {
  await returnAfterBreak(p, 'p1-1', true)
  await expect(btn(p, 'Count me in')).toBeVisible()
  await btn(p, 'Hear a reminder').click()
  await btn(p, 'Stop').click()
  await btn(p, 'Use it in a new idea').click()
  await expect(p.getByRole('heading', { name: /Start with two different sounds/ })).toBeVisible()
  await btn(p, 'Revisit this again').click()
  await expect(p.getByRole('heading', { name: 'Make the gaps dance' })).toBeVisible()
})
