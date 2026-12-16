import { test, expect, noOverflow, btn, tab } from './academy'

test('@portable the same scene follows Jam, practice and full screen, with or without webGL', async ({
  ready: p,
}) => {
  test.slow()
  await tab(p, 'Jam')
  const board = p.locator('.instrument').first()
  const button = board.getByRole('button', { name: 'Choose environment' })
  await expect(board).toHaveAttribute('data-place', 'void')
  await button.click()
  const gallery = board.getByRole('group', { name: 'Environment' })
  await expect(gallery.getByRole('button')).toHaveCount(16)
  await gallery.getByRole('button', { name: 'Lakeside picnic' }).click()
  await expect(board).toHaveAttribute('data-place', 'picnic')
  await expect(board).toHaveCSS('background-image', /picnic\.webp/)
  const canvas = board.locator('canvas.device')
  const tip = board.locator('.scene-info')
  const hoverBlue = async () => {
    await canvas.hover({
      position: await canvas.evaluate((el) => ({ x: el.clientWidth * 0.5, y: el.clientHeight * 0.46 })),
    })
    await expect(tip).toContainText('Drag up or down')
  }
  await hoverBlue()
  await canvas.hover({
    position: await canvas.evaluate((el) => ({ x: el.clientWidth * 0.5, y: el.clientHeight * 0.745 })),
  })
  await expect(tip).not.toContainText('Drag up or down')
  await p.reload()
  await expect(board).toHaveAttribute('data-place', 'picnic')
  await btn(p, 'Settings').click()
  const settings = p.getByRole('dialog', { name: 'Settings' })
  await settings.getByRole('button', { name: 'Practice', exact: true }).click()
  await settings.getByRole('button', { name: 'Coffee shop' }).click()
  await expect(board).toHaveAttribute('data-place', 'cafe')
  await p.keyboard.press('Escape')
  await p.setViewportSize({ width: 370, height: 800 })
  await noOverflow(p, 'small scene toolbar')
  await btn(p, 'Full screen').click()
  await button.click()
  await expect(gallery).toBeInViewport()
  await p.keyboard.press('Escape')
  await expect(gallery).toBeHidden()
  await expect(board).toHaveClass(/fullscreen/)
  await button.click()
  await btn(p, 'Poolside').click()
  await expect(board).toHaveAttribute('data-place', 'pool')
  await btn(p, 'Exit full screen').click()
  await btn(p, 'Hand and key appearance').click()
  const reset = btn(p, 'Reset appearance')
  await reset.click()
  await expect(board).toHaveAttribute('data-place', 'pool')
  await button.click()
  await btn(p, 'Void').click()
  await expect(board).toHaveAttribute('data-place', 'void')
  await expect(board).toHaveCSS('background-image', /gradient/)
})
