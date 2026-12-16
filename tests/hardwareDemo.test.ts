import { describe, expect, it } from 'vitest'
import { requestsHands } from '../src/instrument/displayProtocol.mjs'
import { hardwareDemo, type HardwareContent } from '../src/instrument/hardwareDemo'
import { handContent, handRequest, previousShow } from '../src/lib/handShow'
import { handPose } from '../src/instrument/handPose'
import { closeGrip } from '../src/instrument/hands'
import { initialVisuals } from '../src/instrument/preferences'
import { screenScore } from '../src/instrument/screenScore'
import { showScore } from '../src/audio/handPlayer'
import type { ChatMessage } from '../src/lib/teacher'
import type { Phrase } from '../src/lib/music'

const line: Phrase = {
  kind: 'synth',
  beats: 8,
  hits: [62, 62, 65, 67, 69, 65, 62].map((note, i) => ({
    note,
    beat: [0, 1, 1.5, 2.5, 4, 4.5, 6][i],
    length: 0.36,
  })),
}
const beat: Phrase = {
  kind: 'drum',
  beats: 4,
  hits: [53, 61, 55, 61, 53, 61, 55, 61].map((note, i) => ({ note, beat: i * 0.5, length: 0.22 })),
}
const steps: HardwareContent['steps'] = [
  { screen: 'String', turn: 'green', values: [51, 20, 54, 68] },
  { phrase: line },
  {
    screen: 'Endless',
    rate: 4,
    length: 16,
    hits: line.hits.map((h) => ({ step: h.beat * 2 + 1, note: h.note })),
  },
  { screen: 'Tape', track: 3, bars: 2 },
  { screen: 'Loop' },
  // Pattern should switch to Drum even after a Synth demonstration.
  { screen: 'Pattern', length: 16, hits: beat.hits.map((h) => ({ step: h.beat * 4 + 1, note: h.note })) },
  { screen: 'Tape', track: 4, bars: 2 },
]
const demo = hardwareDemo({ steps, bpm: 80 })!
const question = 'you do it I want to watch you do it on the op1'

describe('Watch the whole sequence', () => {
  it('recognizes natural follow-ups without hijacking requests for a small screen example', () => {
    for (const text of [
      question,
      'show me on the op1',
      'play with your hands',
      'let me see all together the setup of the synth, the playing of that on a sequencer, and then recording it',
      'live on the op1 before you play it with your hands',
    ])
      expect(requestsHands(text)).toBe(true)
    for (const text of [
      'How do I connect MIDI on the OP-1?',
      'Can you see my hands?',
      'Why did you use the right hand?',
      'How do I use one hand on my OP-1?',
      'Watch me play with both hands',
      'Without your hands, show me on the OP-1',
      'show me the display',
      'just the screen, without the hands',
      'where is the green control?',
    ])
      expect(requestsHands(text)).toBe(false)
  })
  it('turns legacy five-clip messages and a separate play button into a single two-track sequence', () => {
    const prior: ChatMessage = {
      role: 'coach',
      text: 'A two bar idea.',
      action: { type: 'demo', label: 'Watch', bpm: 80, phrase: line },
    }
    const last: ChatMessage = {
      role: 'coach',
      text: 'Watch String, the melody go into Endless, the recording onto Tape, the two-bar loop and finally the drums.',
      visual: { screen: 'String', find: true },
      nextScreens: [
        { screen: 'String', turn: 'green', values: [51, 20, 54, 68] },
        { screen: 'Endless' },
        { screen: 'Tape', track: 3 },
        { screen: 'Loop' },
      ],
      action: { type: 'demo', label: 'Hear drums', bpm: 80, phrase: beat },
    }
    const show = handContent(last, 96, [prior])!
    expect(show.steps.map((s) => ('screen' in s ? s.screen : 'notes'))).toEqual([
      'String',
      'Endless',
      'Tape',
      'Loop',
      'Pattern',
      'Tape',
    ])
    expect(show.bpm).toBe(80)
    expect(hardwareDemo(show)?.layers.map((l) => l.notes.map((h) => h.note))).toEqual([
      line.hits.map((h) => h.note),
      [...beat.hits, ...beat.hits].map((h) => h.note),
    ])
    const follow: ChatMessage = { role: 'coach', text: 'Watch the build.' }
    expect(handRequest(question, follow, [prior, last], 96)).toEqual(show)
    expect(previousShow([follow])).toEqual(show)
    expect(follow.showHands).toBe(true)
    expect(last.hardware).toBeUndefined()
  })
  it('keeps the chosen sound throughout entry, playback and the actual recording', () => {
    expect(demo.cues[0].label).toBe('First listen')
    expect(demo.cues.length).toBeGreaterThan(25)
    expect(demo.plan.conflicts).toEqual([])
    expect(demo.layers.map((l) => [l.track, l.seconds])).toEqual([
      [2, 6],
      [3, 6],
    ])
    const [melody, drums] = demo.layers
    expect(melody.notes.map((h) => [h.note, h.at])).toEqual(line.hits.map((h) => [h.note, h.beat * 0.75]))
    expect(drums.notes.map((h) => h.note)).toEqual([...beat.hits, ...beat.hits].map((h) => h.note))
    expect(drums.notes.every((h) => h.patch.engine === 'Drum')).toBe(true)
    const entry = demo.scenes.find((s) => s.movie.entry && s.spec?.screen === 'Endless')!.movie
    const audition = screenScore(entry)
    expect(audition.some((h) => h.at < entry.playAt!)).toBe(true)
    expect(audition.some((h) => h.at >= entry.playAt!)).toBe(true)
    for (const hit of [...audition, ...melody.notes]) {
      expect(hit.patch.engine).toEqual('String')
      expect(hit.patch.params).toEqual([51, 20, 54, 68])
    }
    expect(demo.backing.length).toBeGreaterThan(7)
    expect(demo.backing.every((h) => h.track === 2)).toBe(true)
    const entering = demo.scenes.find((s) => s.spec?.screen === 'Pattern' && s.movie.entry)!
    expect(demo.backing.some((h) => h.at >= entering.from && h.at < entering.until)).toBe(true)
    const tape = entering.movie.sample(2).state.tape
    expect(tape).toMatchObject({ track: 2, loop: true, playing: true, outPoint: 6 })
    expect(tape.regions).toEqual([[], [], [{ start: 0, end: 6 }], []])
    expect(
      showScore(demo)
        .filter((n) => n.at === 0)
        .map((n) => n.track),
    ).toEqual([2, 3])
  })
  it('presses a trigger with the left transport grip and stops at the end of each pass', () => {
    for (const [i, cue] of demo.cues.filter((c) => c.label === 'Record + Play').entries()) {
      const { scene } = cue
      const contacts = demo.plan.placed.filter((c) => c.from >= scene.from - 0.0001 && c.from < scene.until)
      const play = contacts.find((c) => c.key === 'play')!
      const stop = contacts.findLast((c) => c.key === 'stop')!
      expect(stop.from - play.from).toBeCloseTo(6)
      expect(contacts.filter((c) => /^t[1-4]$/.test(c.key)).map((c) => c.key)).toEqual(['t' + (i + 3)])
      expect(contacts.find((c) => c.key === 'n7')).toMatchObject({
        hand: 'R',
        from: play.from,
        until: stop.from,
      })
      const grip = demo.plan.at(play.from + 0.08).filter((g) => g.touch > 0.99)
      expect(grip.map((g) => g.hand + g.finger + g.key).sort()).toEqual(['L2play', 'L3rec', 'R2n7'])
      expect(scene.movie.sample(play.from - scene.from + 0.1).state.tape.recording).toBe(true)
      expect(scene.movie.sample(stop.from - scene.from + 0.01).state.tape.recording).toBe(false)
      expect(new Set(screenScore(scene.movie).map((n) => n.track))).toEqual(new Set(i ? [2, 3] : [2]))
    }
    const loop = demo.cues.find((c) => c.label === 'Shift + 3')!.scene.movie
    expect(loop.contacts?.map((c) => c.key)).toEqual(['k0', 'shift', 's3', 'stop', 'left', 'play'])
    expect(loop.sample(1.7).state.tape.outPoint).toEqual(6)
    expect(loop.sample(2.9).state.tape.position).toBe(0)
  })
  it('records live keys into a fresh take with the real rests and returns to the head for a second track', () => {
    const direct: Phrase = { ...line, hits: line.hits.slice(1) }
    const d = hardwareDemo({
      bpm: 80,
      steps: [
        { screen: 'String', values: [51, 21, 54, 69] },
        { phrase: direct },
        { screen: 'Tape', mode: 'record', track: 1 },
        { phrase: beat },
        { screen: 'Tape', mode: 'record', track: 2 },
      ],
    })!
    const [one, two] = d.layers
    expect(one.name).toBe('String keys')
    expect(one.notes.map((x) => [x.note, x.at])).toEqual(direct.hits.map((x) => [x.note, x.beat * 0.75]))
    expect(two.notes.map((x) => x.note)).toEqual([...beat.hits, ...beat.hits].map((x) => x.note))
    expect(d.plan.conflicts).toEqual([])
    const recording = d.cues.filter((x) => x.label === 'Record + Play')
    expect(recording).toHaveLength(2)
    const { movie } = recording[0].scene
    const play = movie.contacts!.find((c) => c.key === 'play')!.from
    expect(movie.sample(play + 0.15).state.tape.recording).toBe(true)
    expect(movie.sample(play + 0.15).state.keys.size).toBe(0)
    expect(movie.sample(play + 0.85).state.seq.on).toBe(false)
    expect([...movie.sample(play + 0.85).state.keys.values()]).toEqual([direct.hits[0].note])
    expect(movie.contacts!.filter((x) => x.key.startsWith('n')).map((x) => x.from - play)).toEqual(
      direct.hits.map((x) => expect.closeTo(x.beat * 0.75, 8)),
    )
    const next = recording[1].scene.movie
    expect(next.contacts!.map((x) => x.key)).toContain('left')
    expect(next.sample(0.7).state.tape.position).toBe(6)
    expect(next.sample(2).state.tape.position).toBe(0)
    expect(next.performance!.filter((n) => n.track === 0)).toHaveLength(direct.hits.length)
    expect(d.scenes.at(-1)!.movie.sample(8).state.tape.position).toBe(6)
  })
  it('turns the prior sequencer off before playing a live part on that voice', () => {
    const d = hardwareDemo({ bpm: 80, steps: [...steps, { phrase: line }, { screen: 'Tape', track: 1 }] })!
    const off = d.cues.findIndex((x) => x.label === 'Seq off')
    expect(off).toBeGreaterThan(0)
    expect(d.cues[off - 1].label).toBe('Seq')
    expect(d.layers[2].name).toBe('String keys')
    expect(d.layers[2].notes.map((n) => n.note)).toEqual(line.hits.map((n) => n.note))
    const pass = d.cues.filter((x) => x.label === 'Record + Play').at(-1)!.scene.movie
    expect(pass.performance!.find((n) => n.track === 0)!.at).toBeCloseTo(
      pass.contacts!.find((c) => c.key === 'play')!.from,
    )
    expect(d.plan.conflicts).toHaveLength(0)
  })
  it('restores the same panel, playhead and grips after arbitrary seeks', () => {
    const pose = (t: number) => {
      const p = demo.pose(t, true, true)
      return JSON.stringify([
        p.preview?.tape,
        p.preview?.patch.params,
        p.preview?.seqIndex,
        p.gestures,
        [...p.pressed],
      ])
    }
    const frames = demo.cues.map((c) => [(c.from + c.until) / 2, pose((c.from + c.until) / 2)] as const)
    for (const [at, original] of frames.reverse()) expect(pose(at)).toEqual(original)
  })
  it('joins long phrases at the bar line without new count-ins and shows the actual sequence rate', () => {
    const demo = hardwareDemo({
      steps: [
        { phrase: line, repeat: 8 },
        { phrase: line, repeat: 2 },
        { screen: 'Endless', rate: 2, length: 16, enter: true },
      ],
      bpm: 80,
    })!
    const played = demo.scenes.find((s) => s.movie.performance)!.movie.performance!
    expect(played.length).toBe(70)
    expect(played.at(-7)!.at - played[0].at).toBeCloseTo(54)
    expect(demo.cues.some((c) => c.label === 'Blue → 1/16')).toBe(true)
  })
  it('keeps both hands on the panel through rests and moves every digit continuously', () => {
    const entry = demo.scenes.find((s) => s.spec?.screen === 'Endless' && s.movie.entry)!
    const previous = new Map<string, ReturnType<typeof handPose>>()
    const peaks = { wrist: 0, pad: 0, rotation: 0, withdraw: 0 }
    // At 120 Hz a one-frame discontinuity is distinct from a deliberate reach.
    for (let i = 0; i < demo.duration * 120; i++) {
      const at = i / 120
      const cues = demo.plan.at(at),
        spacing = closeGrip(cues)
      for (const side of ['L', 'R'] as const) {
        const frame = handPose(side, cues, initialVisuals, spacing)
        const last = previous.get(side)
        if (at > entry.from + 0.5 && at < entry.from + entry.movie.playAt! - 0.5)
          peaks.withdraw = Math.max(peaks.withdraw, frame?.away ?? 1)
        if (frame && last) {
          peaks.wrist = Math.max(peaks.wrist, frame.center.distanceTo(last.center))
          peaks.rotation = Math.max(peaks.rotation, Math.abs(frame.yaw - last.yaw))
          for (const [k, t] of frame.tips.entries())
            peaks.pad = Math.max(peaks.pad, t.position.distanceTo(last.tips[k].position))
        }
        previous.set(side, frame)
      }
    }
    expect(peaks.withdraw).toBe(0)
    expect(peaks.wrist).toBeLessThan(0.38)
    expect(peaks.rotation).toBeLessThan(0.039)
    expect(peaks.pad).toBeLessThan(0.42)
  }, 15000)
})
