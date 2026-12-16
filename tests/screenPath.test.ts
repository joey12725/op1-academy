import { describe, it, expect } from 'vitest'
import { screenNames } from '../src/instrument/displayProtocol.mjs'
import { screenPath, pathFrame, pathIndex } from '../src/instrument/screenPath'
import { PathPractice } from '../src/instrument/pathPractice'
import { validVisual, type ScreenSpec, screenMovie } from '../src/instrument/movie'
import { movieActor } from '../src/instrument/movieActor'
import { inputAt, inputPosition, turnInput } from '../src/instrument/inputSources'
import { tabLabel } from '../src/instrument/walkthrough'

const cases: ScreenSpec[] = [
  ...screenNames.map((screen) => ({ screen })),
  { screen: 'Engine list', voice: 'drum' },
  { screen: 'Finger', voice: 'synth', mode: 'fill in' },
  { screen: 'Pattern', mode: 'cycle' },
  { screen: 'Endless', mode: 'reverse' },
  { screen: 'Master effect', effect: 'Spring' },
  { screen: 'MIDI', voice: 'drum', engine: 'D-Box', effect: 'Grid', shift: true },
  { screen: 'Random', engine: 'String', effect: 'Phone', shift: true },
  { screen: 'D-Synth', shift: true },
  { screen: 'Drum', shift: true, key: 72 },
  { screen: 'LFO off', voice: 'drum' },
  { screen: 'FX off', voice: 'drum' },
]
describe('finding controls without touching the live instrument', () => {
  it('opens the right menu and confirms it with its own key', () => {
    const m = screenPath({ screen: 'Finger', voice: 'drum', mode: 'replace' })
    const steps = m.path!
    expect(steps.map((s) => s.grip.keys)).toEqual([
      ['drum'],
      ['shift', 'seq'],
      ['k0'],
      ['seq'],
      ['shift', 'k3'],
    ])
    const chosen = steps[2]
    const t = pathFrame(chosen)
    const menu = m.sample(t).state.browser!
    expect(menu.type).toBe('sequence')
    expect(menu.items[menu.index]).toBe('Finger')
    expect(movieActor(m, t, true, false).dial?.id).toBe('k0')
    const end = m.sample(pathFrame(steps.at(-1)!)).state
    expect(end.page).toBe('seq')
    expect(end.seq.direction).toBe(1)
    expect(end.kind).toBe('drum')
    expect(end.shift).toBe(true)
    expect(end.running).toBe(false)
    expect(movieActor(m, pathFrame(steps[1]), true, false).pressed).toEqual(new Set(['shift', 'seq']))
    expect(m.sample(t).state.browser).toEqual(menu)
    expect(screenMovie({ screen: 'Engine list', voice: 'drum' }).sample(0).state.browser!.items).toEqual([
      'Drum',
      'D-Box',
    ])
  })
  it('shows the mixer FX list without switching back to an instrument patch', () => {
    const path = screenPath({ screen: 'Master effect', effect: 'Grid' }).path!
    const last = path.at(-1)!.state(1)
    expect(last.page).toBe('mixer')
    expect(last.settings.mix.effect).toBe('Grid')
    expect(path[1].grip.keys).toEqual(['shift', 't3'])
    expect(path.at(-1)?.grip.keys).toEqual(['t3'])
  })
  it('uses a distinct find tab in a two-step explanation', () => {
    const steps = [validVisual({ screen: 'CWO', find: true })!, { screen: 'CWO' }]
    expect(steps.map((s) => tabLabel(steps, s))).toEqual(['Find', 'Example'])
    expect(validVisual({ screen: 'Tombola', find: 'never' })).toEqual({ screen: 'Tombola' })
  })
  it('uses four blue stops and changes the first source when the red jack is occupied', () => {
    for (const plug of [false, true]) {
      const ids = [Number(plug), 3, 2, 4]
      expect([0, 1, 2, 3].map((i) => inputAt(i, plug))).toEqual(ids)
      expect(ids.map(inputPosition)).toEqual([0, 1, 2, 3])
      expect(turnInput(4, -3, plug)).toBe(ids[0])
      expect(turnInput(2, -1, plug)).toBe(3)
      expect(turnInput(4, 1, plug)).toBe(4)
    }
    const usb = screenMovie({ screen: 'USB', turn: 'blue' })
    const inputAtTime = (fraction: number) => usb.sample(fraction * usb.duration).state.settings.input[0]
    expect([0, 0.34, 0.9].map(inputAtTime)).toEqual([0, 3, 2])
    const p = new PathPractice({ screen: 'Line in' })
    p.tap('shift')
    p.tap('mic')
    p.input({ dial: 0, delta: -1 })
    expect(p.view.settings.input[0]).toBe(0)
    expect(p.done).toBe(false)
    expect(p.pose(true, true).plug).toBe(0)
    p.tap('line')
    expect(p.done).toBe(true)
    expect(p.view.settings.input[0]).toBe(1)
    expect(p.pose(true, true).plug).toBe(1)
    const moment = pathFrame(p.path.at(-1)!)
    const pose = movieActor(p.movie, moment, true, false)
    expect(pose.preview?.lineIn).toBe(true)
    expect(pose.plug).toBeCloseTo(1)
    expect(pose.gestures).toHaveLength(0)
  })
  it('leaves a wrong selection visible and allows correction in either direction', () => {
    const board = new PathPractice({ screen: 'Finger', voice: 'drum' })
    board.tap('drum')
    board.input({ source: 'ShiftLeft', key: 'shift', down: true })
    board.input({ source: 'ShiftLeft', key: 'shift', down: false })
    board.tap('seq')
    expect(board.notice).toContain('Hold Shift')
    board.input({ source: 'a', key: 'shift', down: true })
    board.tap('seq')
    board.input({ dial: 0, delta: 1 })
    expect(board.notice).toContain('Release Shift')
    board.input({ source: 'a', key: 'shift', down: false })
    board.input({ dial: 0, delta: 3 })
    expect(board.part!.grip.keys).toEqual(['seq'])
    board.input({ dial: 0, delta: 1 })
    expect(board.view.browser!.index).toBe(4)
    board.tap('seq')
    expect(board.notice).toContain('Finger')
    board.input({ dial: 0, delta: -1 })
    board.tap('seq')
    expect(board.view.seq.name).toBe('Finger')
    board.tap('shift')
    board.input({ reset: true })
    expect(board.pressed.size).toBe(0)
    board.input({ dial: 3, delta: -1 })
    expect(board.done).toBe(false)
    board.tap('shift')
    board.input({ dial: 3, delta: -1 })
    expect(board.done).toBe(true)
    expect(board.view.seq.direction).toBe(0)
    board.reset()
    board.hints = false
    const pose = board.pose(true, false)
    expect(pose.lit).toHaveLength(0)
    expect(pose.gestures).toHaveLength(0)
    expect(pose.marks.size).toBe(0)
  })
  it('every display has a seekable route that can be completed one-handed', () => {
    for (const spec of cases) {
      const p = new PathPractice({ ...spec, find: true })
      const m = p.movie
      const where = JSON.stringify(spec)
      expect(p.path.length, where).toBeGreaterThan(0)
      expect(p.done, where).toBe(false)
      for (const [i, part] of p.path.entries()) {
        expect(p.index, where).toBe(i)
        const t = pathFrame(part)
        expect(pathIndex(p.path, t), where).toBe(i)
        expect(m.sample(t).cue, where).toContain(part.hint)
        expect(movieActor(m, t, true, true).lit, where).toEqual(part.grip.keys)
        for (const key of part.grip.keys) {
          if (key.startsWith('k')) {
            const delta = part.change!.end - part.change!.start
            for (let j = 0; j < Math.abs(delta); j++)
              p.input({ dial: Number(key[1]), delta: Math.sign(delta) })
          } else p.tap(key)
        }
      }
      expect(p.done, where).toBe(true)
      expect(p.view, where).toEqual(m.sample(m.duration).state)
      expect(p.view.tape.recording, where).toBe(false)
      expect(p.view.albumRecording, where).toBe(false)
      expect(p.view.tapeArmed, where).toBe(false)
    }
  })
})
