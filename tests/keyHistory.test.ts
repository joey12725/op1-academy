import { test, expect } from 'vitest'
import { KeyHistory } from '../src/lib/keyHistory'
test('recent keys contain only relative performance events within the last four bars', () => {
  const history = new KeyHistory()
  const e = {
    note: 60,
    id: 'midi:1-60',
    origin: 'midi' as const,
    kind: 'synth' as const,
    down: true,
    velocity: 1,
    at: 500,
  }
  history.push(e)
  history.push({ ...e, down: false, at: 720 })
  history.push({ ...e, note: 64, at: 1000 })
  const one = history.snapshot(1500, 80)!
  expect(one.notes.map((n) => [n.time, n.label, n.length])).toEqual([
    [0, 'C4', 0.22],
    [0.5, 'E4', 0.5],
  ])
  expect(JSON.stringify(one)).not.toContain('midi:1')
  history.push({ ...e, origin: 'seq', at: 13000, duration: 0.11 })
  expect(history.snapshot(13200, 80)?.notes.map((n) => n.length)).toEqual([0.11])
  expect(history.snapshot(73100, 80)).toBeUndefined()
  history.push(e)
  history.clear()
  expect(history.snapshot(2000, 80)).toBeUndefined()
})
