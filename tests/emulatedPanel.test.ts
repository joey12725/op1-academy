import { describe, expect, it } from 'vitest'
import { EmulatedPanel, panelPins, type PanelMessage } from '../src/instrument/emulatedPanel'
import { parts } from '../src/instrument/layout'
import { panelShortcut } from '../src/instrument/panelKeys'
import { shortcutKeys } from '../src/lib/music'
const fixture = () => {
  const messages: PanelMessage[] = []
  return { keys: new EmulatedPanel((m) => messages.push(m)), messages }
}
describe('Independent OS panel', () => {
  it('has unique pins for every physical key and encoder push', () => {
    expect([...panelPins.keys()].sort()).toEqual(
      parts
        .filter((p) => p.id !== 'volume' && p.id !== 'display')
        .map((p) => p.id)
        .sort(),
    )
    expect(new Set([...panelPins.values()].map((v) => v.join('.'))).size).toBe(panelPins.size)
    expect(panelPins.get('n7')).toEqual([4, 12])
    expect(panelPins.get('album')).toEqual([5, 12])
    expect(panelPins.get('n23')).toEqual([6, 5])
    expect(
      shortcutKeys.map((k) =>
        panelShortcut(k === ';' ? 'Semicolon' : (/^\d/.test(k) ? 'Digit' : 'Key') + k),
      ),
    ).toEqual(Array.from({ length: 24 }, (_, i) => 'n' + i))
  })
  it('keeps Shift and a chord pressed across multiple independent sources, then releases them all', () => {
    const { keys, messages } = fixture()
    keys.hold('shift', true, 'left')
    keys.hold('shift', true, 'right')
    keys.hold('shift', false, 'left')
    keys.input({ key: 'n0', down: true, source: 'midi1' })
    keys.input({ key: 'n4', down: true, source: 'midi2' })
    keys.hold('n48', true, 'other')
    expect(keys.pressed).toEqual(new Set(['shift', 'n0', 'n4']))
    expect(messages).toHaveLength(3)
    keys.input({ reset: true })
    expect(keys.pressed.size).toBe(0)
    expect(messages.slice(3)).toEqual(messages.slice(0, 3).map((m) => ({ ...m, down: false })))
  })
  it('walks the encoder pins forward, reverses to neutral and bounds the level', () => {
    const { keys, messages } = fixture()
    keys.turn(2, 2)
    keys.turn(2, -2)
    expect(messages.map((m) => m.type === 'key' && [m.pin, m.down, m.delay])).toEqual([
      [4, true, 0],
      [5, false, 0],
      [4, true, 3],
      [5, true, 3],
      [4, true, 0],
      [5, false, 0],
      [4, false, 3],
      [5, false, 3],
    ])
    keys.turn(4, -70)
    keys.turn(4, 100)
    expect(messages.slice(-2)).toEqual([
      { type: 'volume', value: 0 },
      { type: 'volume', value: 255 },
    ])
    keys.tilt(0)
    expect(messages.at(-1)).toEqual({ type: 'tilt', x: 0, y: 0, z: 512 })
  })
})
