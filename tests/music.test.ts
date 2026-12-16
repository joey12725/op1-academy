import { describe, it, expect } from 'vitest'
import { corePath, course, projects, stages, warmup } from '../src/course/course'
import { genres, gridPhrase, makeGrid, notes, drums } from '../src/course/patterns'
import { recipes } from '../src/course/recipes'
import { clips } from '../src/course/videos'
import chapters from '../src/course/manual.json'
import { inRange, LOW, HIGH, shortcutKeys, scales, scalePhrase, type Phrase } from '../src/lib/music'
import { assess, feedback } from '../src/lib/scoring'
import { prompts, firstInBar, forNextPass } from '../src/lib/practice'
import { mapMidi, hardwareNote, MidiBridge } from '../src/lib/midi'
import { parseYoutube, readPlaylist, parseTime } from '../src/lib/video'
import { byId, parts } from '../src/instrument/layout'
import { gestures } from '../src/instrument/fingering'

function playable(p: Phrase, title: string) {
  expect(p.hits.length, title).toBeGreaterThan(0)
  let prev = -1
  for (const h of p.hits) {
    expect(h.beat, title).toBeGreaterThanOrEqual(prev)
    expect(h.beat, title).toBeLessThan(p.beats)
    expect(h.beat, title).toBeGreaterThanOrEqual(0)
    expect(h.length, title).toBeGreaterThan(0)
    expect(inRange(h.note), title + ' note ' + h.note).toBe(true)
    if (h.finger) expect(h.finger, title).toBeOneOf([1, 2, 3, 4, 5])
    prev = h.beat
  }
}
describe('Course integrity', () => {
  it('makes time to create music in every 20 minute session', () => {
    expect(stages.reduce((n, s) => n + s.minutes, 0)).toBe(20)
    expect(stages[2].minutes).toBeGreaterThanOrEqual(10)
    expect(new Set(course.map((l) => l.id)).size).toBe(course.length)
    expect(course.length).toBeGreaterThanOrEqual(54)
    for (const [i] of projects.entries()) expect(corePath.filter((l) => l.project === i)).toHaveLength(3)
  })
  it.each(course.map((l) => [l.id, l] as const))(
    '%s has playable music, two warmups and resources',
    (_, l) => {
      playable(l.phrase, l.title)
      playable(warmup(l, 0), l.title)
      playable(warmup(l, 1), l.title)
      expect(recipes[l.recipe]).toBeDefined()
      expect(clips[l.clip]).toBeDefined()
      expect(genres[l.genre]).toBeDefined()
      expect(l.takeA).not.toBe(l.takeB)
    },
  )
  it('maps each walkthrough to a real control and chapter', () => {
    const issues: string[] = []
    for (const r of Object.values(recipes)) {
      if (!chapters.some((c) => c.slug === r.manual)) issues.push(r.title + ' · ' + r.manual)
      for (const step of r.moves)
        for (const id of step.keys) if (!byId.has(id) || !step.text) issues.push(r.title + ' · ' + id)
    }
    expect(issues).toEqual([])
    expect(chapters.length).toBe(19)
  })
  it('provides nine workshop entries for the OP-1 series and working launch links', () => {
    expect(Object.values(clips).filter((v) => v.tag === 'OP-1 series')).toHaveLength(9)
    for (const v of Object.values(clips)) {
      expect(v.id).toMatch(/^[-\w]{11}$/)
      if (v.end) expect(v.end - (v.start ?? 0)).toBeGreaterThan(0)
      expect(v.question).toBeTruthy()
      expect(v.challenge).toBeTruthy()
    }
    for (let i = 0; i < genres.length; i++) playable(gridPhrase(makeGrid(i)), genres[i].name)
  })
})
describe('Keyboard and hands', () => {
  it('covers exactly two octaves from F to E', () => {
    expect(parts.filter((p) => p.type === 'white')).toHaveLength(14)
    expect(parts.filter((p) => p.type === 'black')).toHaveLength(10)
    expect(new Set(shortcutKeys).size).toBe(24)
    expect(byId.size).toBe(parts.length)
    expect(shortcutKeys[60 - LOW]).toBe('A')
    expect(shortcutKeys[HIGH - LOW]).toBe(';')
  })
  it('offers a playable ascent and descent with both hands in all keys', () => {
    for (const name in scales)
      for (const side of ['R', 'L'] as const)
        for (let i = LOW; i < LOW + 12; i++) {
          const p = scalePhrase(i, name, side)
          expect(
            p.hits.every(
              (h) => inRange(h.note) && h.finger && h.finger >= 1 && h.finger <= 5 && h.hand === side,
            ),
            name + ' ' + i + ' ' + side,
          ).toBe(true)
          const pitch = p.hits.map((h) => h.note)
          expect(pitch).toEqual(pitch.slice().reverse())
          expect(pitch[0]).toBe(i)
        }
    expect(
      scalePhrase(60, 'Major', 'R')
        .hits.slice(0, 8)
        .map((h) => h.finger),
    ).toEqual([1, 2, 3, 1, 2, 3, 4, 5])
  })
  it('shows a finger exchange with overlapping contact on one physical key', () => {
    const h = notes('E:31 - - -').hits
    for (let i = 0; i < 95; i++) {
      const gs = gestures({ hits: h, beat: (i * h[0].length) / 100, bpm: 72, mistake: false })
      expect(gs.every((g) => g.key === 'n11')).toBe(true)
      expect(Math.max(...gs.map((g) => g.touch))).toBeGreaterThan(0.95)
    }
    const both = gestures({ hits: h, beat: h[0].length * 0.51, bpm: 72, mistake: false })
    expect(both.filter((g) => g.touch > 0.9).map((g) => g.finger)).toEqual([3, 1])
  })
  it('maps learned MIDI keys in both directions without sending commands by default', () => {
    const bridge = new MidiBridge()
    expect(bridge.prefs.demos || bridge.prefs.backing).toBe(false)
    const p = { ...bridge.prefs, transpose: 12, drumMap: [36, 37, 38], pianoMap: [41] }
    expect(mapMidi(38, p, 'drum')).toBe(55)
    expect(hardwareNote(55, p, 'drum')).toBe(38)
    expect(hardwareNote(60, p, 'synth')).toBe(48)
    expect(mapMidi(41, p, 'synth')).toBe(53)
  })
})
describe('Practice evidence', () => {
  const phrase = notes('C D E F G A B C5')
  const play = (d: number[]) =>
    d.map((offset, i) => ({ note: phrase.hits[i].note, velocity: 0.7, at: i * 600 + offset }))
  it('separates systematic offset from spread and drift', () => {
    const ahead = assess(phrase, play(Array(8).fill(-116)), 100)
    expect(ahead).toMatchObject({ matched: 8, steady: 0, spread: 0, median: -116, drift: 0 })
    expect(feedback(ahead, phrase).text).toContain('calibration')
    const drift = assess(phrase, play([-50, -35, -20, 0, 60, 70, 96, 110]), 100)
    expect(drift.drift).toBeGreaterThan(90)
    expect(feedback(drift, phrase).action).toBe('slower')
  })
  it('credits a chord played out of key order, with one mark per expected note', () => {
    const triad = notes('C+E+G')
    const got = assess(
      triad,
      [67, 64, 60, 60].map((note, at) => ({ note, at, velocity: 1 })),
      80,
    )
    expect(got).toMatchObject({ steady: 3, matched: 3, extra: 1, wrong: 0, misses: 0 })
  })
  it('does not grade the rest of a phrase early or conflate no signal with wrong notes', () => {
    expect(assess(phrase, [], 100, 100).misses).toBe(0)
    expect(feedback(assess(phrase, [], 100), phrase).text).toMatch(/MIDI/)
    const fail = assess(phrase, [{ note: 61, at: 0, velocity: 0.8 }], 100)
    expect(fail.wrong).toBe(1)
    expect(feedback(fail, phrase).action).toBe('find')
    expect(feedback(fail, phrase, 2).action).toBe('role')
  })
  it('keeps early attacks with their intended loop, respecting a nearer pickup', () => {
    expect(forNextPass(phrase, 60, 4760, 100)).toBe(true)
    expect(forNextPass(phrase, 60, 4300, 100)).toBe(false)
    const ending = notes('C . . . . . . . . . . . . . . C', 0.25)
    expect(forNextPass(ending, 60, 2260, 100)).toBe(false)
  })
  it('fades both visual surfaces together and keeps simultaneous hits', () => {
    expect([0, 1, 2, 3, 4].map((i) => prompts(false, false, true, i))).toEqual([
      'full',
      'full',
      'one',
      'ear',
      'ear',
    ])
    expect(prompts(false, false, false, 10)).toBe('full')
    expect(firstInBar(drums('KH S K S KH S K S', 1)).hits).toHaveLength(4)
  })
})
describe('Private video collection', () => {
  it('keeps only video IDs and start times from supported links', () => {
    expect(parseYoutube('https://youtu.be/JE3QM_9sljI?t=1m13s&tracking=discard')).toEqual({
      id: 'JE3QM_9sljI',
      start: 73,
    })
    expect(parseYoutube('https://www.youtube.com.evil.example/watch?v=JE3QM_9sljI')).toBeUndefined()
    expect(
      readPlaylist(
        'Video ID,Time Added\nJE3QM_9sljI,2026\nhttps://www.youtube.com/watch?v=JE3QM_9sljI\nhttps://youtu.be/LC_Wwd7zPtc',
      ),
    ).toHaveLength(2)
    expect(parseTime('12:09')).toBe(729)
    expect(parseTime('12:90')).toBeUndefined()
    expect(parseTime('1.2')).toBeUndefined()
  })
})
