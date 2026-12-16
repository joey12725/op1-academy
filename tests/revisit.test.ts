import { beforeEach, it, expect } from 'vitest'
import { course } from '../src/course/course'
import { recallsPhrase, revisit } from '../src/course/revisit'
import { recallLesson, getBook, setBook, logAttempt } from '../src/lib/progress'
import { assess } from '../src/lib/scoring'

const day = 86400000,
  old = Date.now() - day * 3,
  id = 'p1-1'
const phrase = course[0].phrase
const clean = assess(
  phrase,
  phrase.hits.map((h) => ({ note: h.note, at: h.beat * 750, length: 500, velocity: 0.8 })),
  80,
)
const empty = assess(phrase, [], 80)
beforeEach(() => {
  setBook({ history: { [id]: { guided: old, last: old } } })
})
it('has a distinct transfer prompt for each lesson', () => {
  const all = course.map(revisit)
  expect(all.every((v) => v?.length > 40)).toBeTruthy()
  expect(new Set(all).size).toBe(course.length)
  for (const id of ['p1-3', 'p2-1', 'p5-9', 'p6-2', 'p6-9'])
    expect(
      recallsPhrase(
        course.find((l) => l.id === id)!,
        { guided: old },
      ),
    ).toBe(false)
  expect(recallsPhrase(course[0], { guided: old })).toBe(true)
  expect(recallsPhrase(course[0], {})).toBe(false)
})
it('reserves the memory label for a complete, cold, successful phrase', () => {
  expect(logAttempt(id, empty, true, true, true)).toBe(false)
  expect(getBook().history[id].recall).toBeUndefined()
  expect(logAttempt(id, clean, true, false, true)).toBe(false)
  expect(logAttempt(id, clean, true, true, true)).toBe(true)
  expect(getBook().history[id].recall).toBeDefined()
})
it('does not give recall credit to an immediate retry, demo or faded loop', () => {
  expect(logAttempt(id, clean, false, true, true)).toBe(false)
  expect(logAttempt(id, clean, true, true, true)).toBe(false)
  expect(logAttempt(id, clean, true)).toBe(false)
  expect(getBook().history[id].ear).toBeDefined()
  expect(getBook().history[id].recall).toBeUndefined()
})
it('schedules only by elapsed time since practice, never by streak', () => {
  expect(recallLesson(getBook(), old + day)).toBeUndefined()
  expect(recallLesson(getBook(), old + day * 3)?.id).toBe(id)
  logAttempt(id, clean, true, true, true)
  expect(recallLesson(getBook(), Date.now() + day * 4)).toBeUndefined()
  expect(recallLesson(getBook(), Date.now() + day * 8)?.id).toBe(id)
})
