import { it, expect } from 'vitest'
import { displayCards, searchDisplays } from '../src/instrument/displayIndex'
import { screenNames } from '../src/instrument/displayProtocol.mjs'
import { validVisual } from '../src/instrument/movie'

it('every screen has a picture, a musical purpose and a valid demo', () => {
  expect(new Set(displayCards.map((c) => c.spec.screen))).toEqual(new Set(screenNames))
  for (const card of displayCards) {
    expect(validVisual(card.spec)).toEqual(card.spec)
    expect(card.tip.length).toBeGreaterThan(10)
    expect(searchDisplays(card.spec.screen)).toContain(card)
  }
})
it('accepts objects you recognize before learning the effect name', () => {
  for (const [words, name] of [
    ['cow', 'CWO'],
    ['gear stick', 'Nitro'],
    ['boxing gloves', 'Punch'],
    ['two drumming monkeys', 'Finger'],
    ['piano players', 'Finger · Synth'],
    ['ADSR', 'Envelope'],
    ['drum envelope', 'Drum · Envelope'],
    ['CWO', 'CWO'],
    ['hexagon', 'Tombola'],
  ]) {
    expect(searchDisplays(words)[0]?.label).toBe(name)
  }
  expect(searchDisplays('cow', 'Sequencers')).toEqual([])
})
