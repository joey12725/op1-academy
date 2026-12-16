import { drawDisplay } from './display'
import type { Movie } from './movie'
import { findPanel, rectify, rectangle, centeredPanel, type Corners } from './panelCrop'

function board(w = 800, h = 400) {
  const canvas = document.createElement('canvas')
  canvas.width = w
  canvas.height = h
  const ctx = canvas.getContext('2d', { alpha: false, willReadFrequently: true })
  if (!ctx) throw Error('The browser could not read this frame.')
  return ctx
}
const exportJpeg = (ctx: CanvasRenderingContext2D) => ctx.canvas.toDataURL('image/jpeg', 0.93)
export function renderTarget(movie: Movie, seconds: number) {
  const ctx = board()
  const frame = movie.sample(seconds)
  drawDisplay(ctx, seconds * 1000, frame.state)
  return { url: exportJpeg(ctx), cue: frame.cue }
}
export function cropPanel(frame: ImageData, points: Corners) {
  const ctx = board()
  const pixels = ctx.createImageData(ctx.canvas.width, ctx.canvas.height)
  rectify(frame, points, pixels)
  ctx.putImageData(pixels, 0, 0)
  return exportJpeg(ctx)
}

export function readPanel(src: CanvasImageSource, width: number, height: number) {
  if (!width || !height) throw Error('Wait for the picture to appear before freezing it.')
  const k = Math.min(1, 3000 / Math.max(width, height))
  const w = Math.max(1, Math.round(width * k)),
    h = Math.max(1, Math.round(height * k))
  const ctx = board(w, h)
  ctx.drawImage(src, 0, 0, w, h)
  const pixels = ctx.getImageData(0, 0, w, h)
  const ratio = Math.min(1, 560 / Math.max(w, h))
  const preview = board(Math.max(1, Math.round(w * ratio)), Math.max(1, Math.round(h * ratio)))
  const pw = preview.canvas.width,
    ph = preview.canvas.height
  preview.drawImage(ctx.canvas, 0, 0, pw, ph)
  const found = findPanel(preview.getImageData(0, 0, pw, ph))
  const guess = found ?? (Math.abs(w / h - 2) < 0.08 ? rectangle() : centeredPanel(w, h))
  return { pixels, guess, detected: !!found, preview: ctx.canvas.toDataURL('image/jpeg', 0.86) }
}
export type PanelFrame = ReturnType<typeof readPanel>
export async function photoFile(file: File) {
  if (
    !['image/jpeg', 'image/png', 'image/webp', 'image/avif'].includes(file.type) ||
    file.size > 32 * 1024 * 1024
  )
    throw Error('Use a JPG, PNG, AVIF or WebP photo under 32 MB.')
  const url = URL.createObjectURL(file)
  try {
    const img = new Image()
    img.src = url
    await img.decode()
    return readPanel(img, img.naturalWidth, img.naturalHeight)
  } catch {
    throw Error('This picture could not be opened. Try exporting it as a JPG or PNG.')
  } finally {
    URL.revokeObjectURL(url)
  }
}
