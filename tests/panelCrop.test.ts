import { expect, it, describe } from 'vitest'
import {
  boundedCorner,
  findPanel,
  centeredPanel,
  projection,
  validCorners,
  rectangle,
  rectify,
  type Corners,
} from '../src/instrument/panelCrop'

function picture(width = 200, height = 130) {
  return { width, height, data: new Uint8ClampedArray(width * height * 4).fill(255) }
}
describe('local display comparison', () => {
  it('identifies a dark panel, ignoring a larger dark table touching the photo edge', () => {
    const src = picture()
    for (let j = 0; j < src.height; j++) {
      for (let i = 0; i < src.width; i++) {
        if (i < 24 || j < 6 || (j >= 30 && j < 70 && i >= 62 && i < 142 && i % 14 !== 0)) {
          const k = 4 * (i + j * src.width)
          src.data.fill(7, k, k + 3)
        }
      }
    }
    for (let x = 62; x < 142; x++) src.data.fill(12, 4 * (x + 30 * 200), 4 * (x + 30 * 200) + 3)
    const match = findPanel(src)!
    expect(match).toBeTruthy()
    expect(match[0].x).toBeCloseTo(62.5 / 200, 3)
    expect(match[0].y).toBeCloseTo(30.5 / 130, 3)
    expect(match[2].x).toBeCloseTo(141.5 / 200, 3)
    expect(match[2].y).toBeCloseTo(69.5 / 130, 3)
  })
  it('projects all four corners of a tilted display exactly, including after dragging a corner', () => {
    const quad: Corners = [
      { x: 0.31, y: 0.17 },
      { x: 0.83, y: 0.25 },
      { x: 0.69, y: 0.83 },
      { x: 0.17, y: 0.69 },
    ]
    for (const points of [quad, boundedCorner(quad, 2, 0.78, 0.77)]) {
      const project = projection(points)
      rectangle().forEach(({ x, y }, i) => {
        const projected = project(x, y)
        expect(projected.x).toBeCloseTo(points[i].x, 7)
        expect(projected.y).toBeCloseTo(points[i].y, 7)
      })
    }
    expect(boundedCorner(quad, 1, 0.09, 0.81)).toBe(quad)
    expect(boundedCorner(quad, 2, 2, 4)[2]).toEqual({ x: 1, y: 1 })
  })
  it('exports only the selected rectangle and nothing beyond its outer pixels', () => {
    const photo = picture(60, 40)
    for (let i = 0; i < 40; i++)
      for (let j = 0; j < 60; j++) {
        const k = 4 * (i * 60 + j)
        photo.data[k + 2] = 0
        if (j >= 10 && j < 50 && i >= 10 && i < 30) photo.data[k] = 0
      }
    const output = picture(40, 20)
    rectify(photo, rectangle(1 / 6, 0.25, 5 / 6, 0.75), output)
    for (let i = 0; i < output.data.length; i += 4)
      expect([...output.data.subarray(i, i + 4)]).toEqual([0, 255, 0, 255])
  })
  it('offers a centered crop on a blank, narrow or wide frame and forbids non-convex crops', () => {
    expect(findPanel(picture())).toBeUndefined()
    for (const [w, h] of [
      [1600, 640],
      [780, 1420],
      [960, 480],
    ]) {
      const q = centeredPanel(w, h)
      expect(validCorners(q)).toBe(true)
      expect(((q[1].x - q[0].x) * w) / ((q[2].y - q[0].y) * h)).toBeCloseTo(2)
    }
    const bad = rectangle(0, 0, 0, 0)
    expect(() => rectify(picture(), bad, picture())).toThrow('corners')
  })
})
