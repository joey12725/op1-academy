import { describe, expect, it } from 'vitest'
import { fmShape, fmPosition, fmLayout, fmRouting, ratioIndex } from '../src/audio/fm'
import { readVisual } from '../src/instrument/displayProtocol.mjs'

describe('FM display and sound share a topology', () => {
  it('keeps each of the 512 frequency combinations distinct across a chat round trip', () => {
    const labels = new Set<string>()
    for (let i = 0; i < 512; i++) {
      const green = fmPosition(i)
      const input = readVisual({
        screen: 'FM',
        turn: 'green',
        from: fmPosition(i ? i - 1 : 1),
        values: [42, green, 20, 0],
      })
      expect(input?.values?.[1]).toBe(green)
      expect(ratioIndex(green)).toBe(i)
      const shape = fmShape([42, green, 20, 0])
      expect(shape.labels[0]).toBe('B')
      labels.add(shape.labels.join(','))
    }
    expect(labels.size).toBe(512)
    expect(fmShape([50, 0, 0, 0]).frequencies).toEqual([1, 1 / 64, 2, 1 / 16])
    expect(fmShape([50, 99, 0, 0]).frequencies).toEqual([1, 2, 1 / 32, 1])
  })
  it('moves from one carrier to four without feedback or silent layouts', () => {
    expect(new Set(Array.from({ length: 100 }, (_, i) => fmLayout(i))).size).toBe(9)
    for (const [i, route] of fmRouting.entries()) {
      const shape = fmShape([99, 37, i * 12, 0])
      expect(shape.layout).toBe(i)
      expect(shape.to).toEqual(route)
      for (const [operator, to] of route.entries()) {
        expect(to).toBeLessThan(operator)
        expect(shape.carrier[operator] > 0).toBe(to === -1)
      }
      expect(fmShape([0, 37, i * 12, 0]).carrier).toEqual([0.94, 0, 0, 0])
    }
    expect(fmRouting[0]).toEqual([-1, 0, 1, 2])
    expect(fmRouting.at(-1)).toEqual([-1, -1, -1, -1])
  })
})
