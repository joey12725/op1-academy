import { clamp, mod } from '../lib/music'
import { rectify, validCorners, rectangle, type Corners } from './panelCrop'
import type { ScreenSpec } from './movie'

export const clipLength = 8
export const displayHz = 16
export const limitPairs = 6
export type ScreenStill = { at: number; url: string; motion?: import('./moveFilm').Movement }
export type ScreenFilm = {
  origin: 'camera' | 'file' | 'guest' | 'virtual'
  frames: ScreenStill[]
  duration: number
}
export type Pair = { seconds: number; at: number; target: string; crop: string }
export type PanelLoop = {
  film: ScreenFilm
  spec: ScreenSpec
  offset: number
  speed: number
  start: number
  end: number
}
export function filmFrame(clip: ScreenFilm, t: number) {
  const list = clip.frames
  let lo = 0,
    hi = list.length - 1
  while (lo < hi) {
    const m = Math.ceil((lo + hi) / 2)
    if (list[m].at > t + 1e-8) hi = m - 1
    else lo = m
  }
  return list[lo]
}
export function exampleTime(refDuration: number, filmTime: number, offset: number, speed: number) {
  return mod(offset + filmTime * speed, refDuration)
}
export function alignExample(refDuration: number, filmTime: number, desired: number, speed: number) {
  return mod(desired - filmTime * speed, refDuration)
}
export function togglePair(list: Pair[], item: Pair) {
  const removed = list.filter((p) => p.at !== item.at)
  if (removed.length !== list.length) return removed
  return list.length >= limitPairs ? list : [...list, item].sort((a, b) => a.at - b.at)
}
const buffer = (w: number, h: number) => {
  const canvas = document.createElement('canvas')
  canvas.width = w
  canvas.height = h
  const ctx = canvas.getContext('2d', { alpha: false, willReadFrequently: true })
  if (!ctx) throw Error('This browser cannot read the display.')
  return ctx
}

/** Read only a small bounding box and rectify the chosen quadrilateral
 * before compression. No full camera frame is added to the recording. */
export function panelReader(width: number, height: number, corners: Corners = rectangle()) {
  if (!width || !height || !validCorners(corners)) throw Error('Check the four corners of the display.')
  const x = corners.map((p) => p.x * width),
    y = corners.map((p) => p.y * height)
  const left = Math.floor(Math.min(...x)),
    top = Math.floor(Math.min(...y))
  const w = Math.ceil(Math.max(...x)) - left,
    h = Math.ceil(Math.max(...y)) - top
  if (w < 40 || h < 20) throw Error('Move closer to the screen and choose all four corners.')
  const scale = Math.min(1, 1080 / Math.max(w, h))
  const cw = Math.round(scale * w),
    ch = Math.round(scale * h)
  const crop = buffer(cw, ch)
  const dest = buffer(400, 200)
  const out = dest.createImageData(400, 200)
  const points = corners.map((_, i) => ({ x: (x[i] - left) / w, y: (y[i] - top) / h })) as Corners
  return (source: CanvasImageSource) => {
    crop.drawImage(source, left, top, w, h, 0, 0, cw, ch)
    rectify(crop.getImageData(0, 0, cw, ch), points, out)
    dest.putImageData(out, 0, 0)
    return dest.canvas.toDataURL('image/jpeg', 0.93)
  }
}

export class ScreenRecorder {
  readonly frames: ScreenStill[] = []
  private bytes = 0
  constructor(
    readonly origin: ScreenFilm['origin'],
    private read: () => string,
  ) {}
  push(seconds: number) {
    const previous = this.frames.at(-1)
    if (
      !Number.isFinite(seconds) ||
      seconds < 0 ||
      seconds >= clipLength ||
      this.frames.length >= displayHz * clipLength ||
      this.bytes >= 6_000_000
    )
      return false
    if (previous && seconds - previous.at < 1 / displayHz - 0.003) return true
    const url = this.read()
    if (!url.startsWith('data:image/jpeg;')) throw Error('Could not read this frame.')
    this.bytes += url.length
    this.frames.push({ at: seconds, url })
    return true
  }
  finish(seconds: number): ScreenFilm {
    const at = this.frames.at(-1)?.at ?? 0
    if (this.frames.length < 2 || at < 0.12)
      throw Error('Record a little longer so there is a move to replay.')
    return { origin: this.origin, frames: this.frames, duration: clamp(seconds, at + 0.001, clipLength) }
  }
}
