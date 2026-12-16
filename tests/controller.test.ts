import { describe, it, expect } from 'vitest'
import { MidiBridge } from '../src/lib/midi'
import {
  newController,
  knobMessages,
  PanelReceiver,
  setController,
  type RemoteAction,
  panelCC,
  ccButton,
} from '../src/lib/controller'
import { movieActor } from '../src/instrument/movieActor'
import { screenMovie, validVisual } from '../src/instrument/movie'
import { screenDials } from '../src/instrument/machine'

function port() {
  const sent: number[][] = []
  const b = new MidiBridge()
  b.output = {
    state: 'connected',
    send: (bytes: number[]) => sent.push(bytes),
    clear: () => {},
  } as unknown as MIDIOutput
  const send = (data: number[]) =>
    b.receive({ data, timeStamp: performance.now() } as unknown as MIDIMessageEvent)
  const cc = (cc: number, v: number) => send([176, cc, v])
  const actions: RemoteAction[] = []
  b.onRemote = (a) => actions.push(a)
  return { b, send, sent, cc, actions }
}
describe('original OP-1 controller', () => {
  it('matches knob clicks, relative ticks and ABS baselines with edge-triggered holds', () => {
    const rx = new PanelReceiver()
    for (const [id, cc] of Object.entries(panelCC)) expect(ccButton(cc)).toBe(id)
    expect(rx.read('off', 1, 1)).toBeUndefined()
    expect(rx.read('absolute', 1, 50)).toBeUndefined()
    expect(rx.read('absolute', 1, 55)).toEqual({ index: 0, delta: 5 })
    expect(rx.read('relative', 4, 1)).toEqual({ index: 3, delta: 1 })
    expect(rx.read('relative', 4, 127)).toEqual({ index: 3, delta: -1 })
    expect(rx.read('relative', 43, 127)).toEqual({ id: 'shift', down: true })
    expect(rx.read('relative', 43, 127)).toBeUndefined()
    expect(rx.read('relative', 65, 127)).toEqual({ id: 'k1', down: true })
    expect(rx.reset()).toEqual(['k1', 'shift'])
    expect(rx.reset()).toEqual([])
  })
  it('uses CC64 as sustain for ordinary MIDI and a button only in explicit CTRL input', () => {
    const { b, send, cc, actions } = port()
    const notes: boolean[] = []
    b.onNote = (_n, _v, _id, down) => notes.push(down)
    cc(64, 127)
    send([144, 60, 100])
    send([128, 60, 0])
    expect(notes).toEqual([true])
    expect(actions).toEqual([])
    b.setRemote('relative')
    expect(notes).toEqual([true, false])
    cc(64, 127)
    send([144, 60, 100])
    send([128, 60, 0])
    expect(notes).toEqual([true, false, true, false])
    expect(actions).toEqual([{ id: 'k0', down: true }])
    cc(43, 127)
    b.disconnect()
    expect(actions.slice(-2)).toEqual([
      { id: 'shift', down: false },
      { id: 'k0', down: false },
    ])
    expect(b.remote).toBe('off')
  })
  it('stays silent by default, sends one note off for a shared key and releases controls on channel change', () => {
    const { b, sent } = port()
    b.liveKey('a', 60, 1, 'synth')
    b.sendControl(1, 23)
    expect(sent).toEqual([])
    b.setLive(true)
    b.liveKey('a', 60, 1, 'synth')
    b.liveKey('b', 60, 0.5, 'synth')
    b.releaseLiveKey('a')
    expect(sent).toEqual([[144, 60, 127]])
    b.releaseLiveKey('b')
    expect(sent.at(-1)).toEqual([128, 60, 0])
    b.sendControl(41, 127, true)
    b.liveKey('c', 62, 1, 'synth')
    b.configure({ channel: 5 })
    expect(sent.slice(-2)).toEqual([
      [128, 62, 0],
      [176, 41, 0],
    ])
    b.liveKey('d', 64, 1, 'synth')
    expect(sent.at(-1)).toEqual([148, 64, 127])
    b.setRemote('relative')
    expect(sent.at(-1)).toEqual([132, 64, 0])
    expect(b.live).toBe(false)
    b.setLive(true)
    expect(b.remote).toBe('off')
    b.disconnect()
    expect(b.live).toBe(false)
  })
  it('sends the ABS reading or a signed series of single REL ticks, never a menu message', () => {
    const s = newController()
    expect(knobMessages(s, 0, 3)).toEqual([67])
    setController(s, 0, 1)
    setController(s, 1, 70)
    setController(s, 2, 1)
    expect(s).toMatchObject({ channel: 16, relative: true, octaveKeys: false })
    expect(knobMessages(s, 3, -3)).toEqual([127, 127, 127])
    expect(knobMessages(s, 2, 2)).toEqual([1, 1])
    expect(knobMessages(s, 4, 1)).toEqual([])
  })
  it('shows controller options without touching a connected port or sharing its name', () => {
    expect(validVisual({ screen: 'MIDI controller', channel: 17 })).toBeUndefined()
    const clip = screenMovie({
      screen: 'MIDI controller',
      turn: 'green',
      relative: true,
      channel: 9,
      octaveKeys: false,
    })
    const frame = clip.sample(4)
    expect(screenDials(frame.state).values.slice(0, 3)).toEqual(['REL', 9, 'CC'])
    const pose = movieActor(clip, 2, true, true)
    expect(pose.dial?.id).toBe('k1')
    expect(pose.pressed.has('shift')).toBe(true)
    const power = screenMovie({ screen: 'USB charging', charging: false })
    expect(power.sample(0).state.controller?.charging).toBe(true)
    expect(power.sample(4).state.controller?.charging).toBe(false)
  })
})
