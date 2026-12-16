import { it, describe, expect, vi } from 'vitest'
import { HeldLine } from '../src/audio/heldLine'
import { patchFor } from '../src/instrument/patches'
import type { Sound } from '../src/audio/sound'

const setup = () => {
  const attacks: Sound[] = []
  const line = new HeldLine((_id, note) => {
    const voice: Sound = {
      at: 0,
      note,
      stop: vi.fn(),
      ends: 99,
      bend: vi.fn(),
      glide: vi.fn(),
      slide: vi.fn(),
      update: vi.fn(),
    }
    attacks.push(voice)
    return voice
  })
  const p = patchFor('synth', 0)
  p.play = 'Legato'
  p.glide = 50
  return { attacks, line, p }
}

describe('Overlapping live pitches', () => {
  it('holds one envelope through C, G and back without treating a silent key as the active one', () => {
    const { attacks, line, p } = setup()
    line.down(p, 'a', 60, 0.8, 0)
    line.down(p, 'g', 67, 0.7, 0.4)
    expect(line.pitch).toBe(67)
    line.up('g', 0.9)
    expect(line.pitch).toBe(60)
    expect(attacks).toHaveLength(1)
    expect(attacks[0].slide).toHaveBeenNthCalledWith(1, 700, 0.4, 0.3)
    expect(attacks[0].slide).toHaveBeenNthCalledWith(2, 0, 0.9, 0.3)
    expect(attacks[0].stop).not.toHaveBeenCalled()
    line.up('a', 1.3)
    expect(attacks[0].stop).toHaveBeenCalledWith(1.3)
    line.down(p, 'a', 60, 0.8, 1.6)
    expect(attacks).toHaveLength(2)
  })
  it('does not cut the top note when the original oscillator owner or an unrelated key is released', () => {
    const { attacks, line, p } = setup()
    line.down(p, 'a', 60, 0.8, 0)
    line.down(p, 's', 62, 0.8, 0.1)
    line.down(p, 'd', 64, 0.8, 0.2)
    expect(line.up('a', 0.3)).toBe(true)
    expect(line.up('outside', 0.3)).toBe(false)
    expect(line.pitch).toBe(64)
    expect(attacks[0].stop).not.toHaveBeenCalled()
    line.up('d', 0.4)
    expect(attacks[0].slide).toHaveBeenLastCalledWith(200, 0.4, 0.3)
    line.clear(0.5)
    expect(line.pitch).toBeUndefined()
    expect(line.up('s', 0.6)).toBe(false)
  })
  it.each(['Mono', 'Unison'] as const)(
    're-articulates %s and clears held notes on patch change',
    (mode) => {
      const { attacks, line, p } = setup()
      p.play = mode
      line.down(p, 'a', 60, 0.8, 0)
      line.down(p, 's', 62, 0.8, 0.1)
      line.down(p, 's', 62, 0.8, 0.2)
      line.up('s', 0.25)
      expect(attacks.map((v) => v.note)).toEqual([60, 62, 60])
      for (const v of attacks) expect(v.slide).not.toHaveBeenCalled()
      p.play = 'Poly'
      line.select(p, 0.4)
      expect(attacks[2].stop).toHaveBeenCalledWith(0.4, true)
      expect(line.current).toBeUndefined()
    },
  )
})
