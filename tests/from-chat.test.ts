import { test, expect } from 'vitest'
import { makeGrid } from '../src/course/patterns'
import { proposeBeat } from '../src/lib/proposals'
import type { ChatMessage } from '../src/lib/teacher'
import { chatRequest, fromReply, prepareExample, keepScreens } from '../src/lessons/fromChat'
import { makeLocal } from '../src/lessons/local'
import { practiceLesson } from '../src/lessons/shelf'
import type { PersonalStudy } from '../src/lessons/types'
const history: ChatMessage[] = [
  { role: 'student', text: 'Do not reuse this older message.' },
  { role: 'coach', text: 'Older message.' },
  {
    role: 'student',
    text: 'Can you play me a bass phrase? https://example.com/private',
    source: 'Audio · some file',
  },
  {
    role: 'coach',
    text: 'Hear the space before the last note.',
    action: {
      type: 'demo',
      label: 'A short question',
      phrase: {
        kind: 'synth',
        beats: 4,
        hits: [
          { beat: 0, note: 57, length: 0.45, hand: 'R', finger: 2 },
          { beat: 1.5, note: 60, length: 1 },
        ],
      },
    },
    visual: { screen: 'Envelope', turn: 'blue', from: 2 },
    nextScreens: [{ screen: 'Tape' }],
    movement: { take: 'older clip', start: 2, end: 4 },
  },
]
test('a requested chat example contains just one visible exchange and its playable part', () => {
  for (const line of [
    'Make this a lesson',
    'Turn that into a lesson',
    'Create a lesson from your last example',
    'Can you make a lesson based on that?',
    'Save it as a lesson',
  ]) {
    const result = chatRequest(line, history, 88)!
    expect(result, line).toMatchObject({ tab: 'describe', role: 'Bass', question: line })
    const prepared = prepareExample(result.chat!, 'Bass')
    expect(prepared.example).toEqual({
      question: 'Can you play me a bass phrase?',
      answer: history[3].text,
    })
    expect(JSON.stringify(prepared)).not.toMatch(/older|private|file|https|finger/)
    const work = makeLocal({ question: line, prepared, role: result.role })
    expect(work.target).toMatchObject({
      kind: 'synth',
      bpm: 88,
      hits: [
        { beat: 0, note: 57 },
        { beat: 1.5, note: 60 },
      ],
    })
    expect(work.screens).toEqual([history[3].visual, history[3].nextScreens![0]])
    expect(practiceLesson(work as PersonalStudy).phrase.hits.map((h) => h.note)).toEqual([57, 60])
    expect(keepScreens(work.screens, [{ screen: 'Tape' }, { screen: 'FM' }]).map((s) => s.screen)).toEqual([
      'Envelope',
      'Tape',
      'FM',
    ])
    expect(prepareExample(result.chat!, 'Drums').target).toBeUndefined()
  }
})
test('new subjects, unrelated questions and links never attach an earlier reply', () => {
  for (const line of [
    'Teach me the chords in Glass Train by Surprise',
    'Make a lesson about a new bass sound',
    'Please explain that again',
    'Make a lesson from https://youtu.be/01234567890',
    'Teach me ',
  ])
    expect(chatRequest(line, history, 93)?.chat, line).toBeUndefined()
  expect(chatRequest('Make it a lesson', history.slice(0, 3), 93)?.chat).toBeUndefined()
  expect(
    chatRequest('Make it a lesson', [{ role: 'coach', text: 'Already saved', studyId: 'example' }], 93)
      ?.chat,
  ).toBeUndefined()
})
test('a swung drum offer keeps its attack times and choice of keys after the beat changes', () => {
  const before = makeGrid(0)
  const offer = proposeBeat({ genre: 'My beat', swing: 66, rows: { hat: '...............x' } }, 'Odd hat', {
    tempo: 105,
    genre: 0,
    grid: before,
    drop: 'off',
  })
  const chat = fromReply(
    [
      {
        role: 'coach',
        text: 'Only one hat.',
        action: { type: 'groove', genre: 'My beat', offer, label: 'The gap' },
      },
    ],
    0,
    80,
  )!
  const work = makeLocal({
    question: chat.question,
    role: chat.role,
    prepared: prepareExample(chat.chat!, chat.role),
  })
  offer.grid.rows[0].fill(false)
  expect(work.target.bpm).toBe(105)
  expect(work.target.hits[0].note).toBe(53)
  expect(work.target.hits.at(-1)?.beat).toBeCloseTo(3.83)
  expect(work.target.hits.at(-1)?.length).toBeCloseTo(0.17)
})
