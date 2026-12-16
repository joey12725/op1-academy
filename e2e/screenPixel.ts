import type { Locator } from '@playwright/test'

export const pixel = (node: Locator) =>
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
export const scrub = (node: Locator, v: string) => node.getByLabel('Scrub screen loop').fill(v)
