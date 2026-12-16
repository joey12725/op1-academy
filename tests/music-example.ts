/** Original exercise, with a tempo change, separate roles, empty space and running status. */
export function scoreFile() {
  const chunk = (type: string, n: number[]) => [
    ...type.split('').map((c) => c.charCodeAt(0)),
    0,
    0,
    n.length >> 8,
    n.length & 255,
    ...n,
  ]
  const track = (...m: number[]) => chunk('MTrk', [...m, 0, 255, 47, 0])
  return new Uint8Array([
    ...chunk('MThd', [0, 1, 0, 3, 0, 96]),
    ...track(0, 255, 81, 3, 7, 161, 32, 0, 255, 88, 4, 4, 2, 24, 8, 131, 0, 255, 81, 3, 15, 66, 64),
    ...track(
      0,
      255,
      3,
      4,
      76,
      101,
      97,
      100,
      0,
      192,
      80,
      0,
      144,
      81,
      92,
      48,
      81,
      0,
      48,
      84,
      96,
      24,
      84,
      0,
      80,
      88,
      90,
      84,
      88,
      0,
      100,
      86,
      78,
      48,
      86,
      0,
    ),
    ...track(
      0,
      153,
      36,
      110,
      12,
      36,
      0,
      84,
      38,
      90,
      12,
      38,
      0,
      36,
      42,
      40,
      24,
      42,
      0,
      24,
      36,
      96,
      12,
      36,
      0,
      84,
      38,
      96,
      12,
      38,
      0,
    ),
  ])
}
export const invented = {
  outline: {
    title: 'Answer with a gap',
    skill: 'An ending',
    idea: 'Turn the last note into a question.',
    listen: 'Tap through the silence.',
    tryIt: 'Hum the last notes and play just that pair.',
    takeA: 'Play all four.',
    takeB: 'Rest on the last one.',
    identity: 'One gap and a high note.',
    patchWhy: 'Pick a bell for the quick attack.',
    transfer: 'Try the ending on bass.',
    adaptation: 'One short part.',
    recipe: 'endless',
    genre: 2,
  },
  screens: [
    { screen: 'FM', find: true },
    { screen: 'Envelope', turn: 'blue' },
  ],
  patch: 0,
  alternate: 1,
  phrase: {
    bpm: 95,
    beats: 4,
    hits: [
      { note: 60, beat: 0, length: 0.5 },
      { note: 64, beat: 1, length: 0.5 },
      { note: 67, beat: 2, length: 0.5 },
      { note: 69, beat: 3, length: 0.5 },
    ],
  },
}
export function soloLine(keys = [60, 64, 67, 72, 67, 64, 62, 60]) {
  return Float32Array.from({ length: keys.length * 12000 }, (_, i) => {
    const t = i % 12000
    const hz = 440 * 2 ** ((keys[Math.floor(i / 12000)] - 69) / 12)
    return (
      Math.sin((2 * Math.PI * t * hz) / 24000) * 0.5 * Math.max(0, Math.min(1, t / 180, (9800 - t) / 660))
    )
  })
}
// Two bars at 150 BPM. Its 23-semitone melody can only fit with a
// non-octave move, and the fifth track deliberately doubles that line.
export function ensembleFile(full = false, more = false) {
  const chunk = (name: string, bytes: number[]) => [
    ...Array.from(name, (c) => c.charCodeAt(0)),
    0,
    0,
    bytes.length >> 8,
    bytes.length & 255,
    ...bytes,
  ]
  function voice(name: string, channel: number, program: number, notes: number[]) {
    const bytes = [
      0,
      255,
      3,
      name.length,
      ...Array.from(name, (c) => c.charCodeAt(0)),
      0,
      192 + channel,
      program,
    ]
    const extra = name === 'Lead' ? [64, 60, 57, 57, 62, 64, 67, 62] : notes.slice().reverse()
    const line = full
      ? [...notes, ...extra, ...extra, ...notes, ...(more ? [...extra, ...notes] : [])]
      : notes
    for (const [i, n] of line.entries())
      bytes.push(i ? 24 : 0, 144 + channel, n, 96, 72, 128 + channel, n, 0)
    bytes.push(24, 255, 47, 0)
    return chunk('MTrk', bytes)
  }
  const lead = [50, 57, 62, 73, 69, 64, 57, 62]
  return new Uint8Array([
    ...chunk('MThd', [0, 1, 0, 6, 0, 96]),
    ...chunk('MTrk', [0, 255, 81, 3, 6, 26, 128, 0, 255, 47, 0]),
    ...voice('Lead', 0, 80, lead),
    ...voice('Pocket', 9, 0, [36, 38, 36, 38, 42, 36, 38, 36]),
    ...voice('Bounce', 1, 34, [38, 38, 45, 38, 43, 43, 45, 38]),
    ...voice('Chords', 2, 89, [62, 65, 65, 57, 55, 55, 53, 50]),
    ...voice(
      'Double',
      3,
      81,
      lead.map((n) => n - 12),
    ),
  ])
}
