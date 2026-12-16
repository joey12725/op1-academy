import { readFile } from 'node:fs/promises'
import { test, expect } from 'vitest'
import {
  soundEntries,
  soundLibrary,
  importUpdate,
  verifyPackage,
  packageBytes,
} from '../src/instrument/factoryArchive'
import { factoryPatch } from '../src/instrument/factoryPatch'
import { samplePath } from '../src/audio/readHead'

const raw = {
  name: 'test bell',
  type: 'sampler',
  octave: 1,
  adsr: [2000, 4000, 25000, 5000, 2048, 500],
  fx_type: 'grid',
  fx_active: false,
  fx_params: [0, 0, 0, 0],
  lfo_type: 'bend',
  lfo_active: false,
  lfo_params: [1024, 2048, 0, 0],
  knobs: [0, 12241, 12301, 16384],
  base_freq: 440,
}
test('a wrong file of the exact same size is refused before decompression', async () => {
  await expect(verifyPackage(new Uint8Array(packageBytes))).rejects.toThrow('original OP-1 OS 246')
  await expect(soundLibrary(new Uint8Array(19))).rejects.toThrow('original OP-1 OS 246')
})
test('only the catalogue and exact sound paths in the update are considered', () => {
  const block = new Uint8Array(4096)
  const enc = new TextEncoder()
  for (const [i, path] of [
    'content/op1_factory.db',
    'content/audio/factory_drum/test bell.raw',
    'content/../../not.raw',
    'content/other.wav',
  ].entries()) {
    block.set(enc.encode(path), 1024 * i)
    block.set(enc.encode('00000000003'), 1024 * i + 124)
    block[1024 * i + 156] = 48
    block.set([1, 2, 3], 1024 * i + 512)
  }
  expect(Array.from(soundEntries(block).keys())).toEqual([
    'content/op1_factory.db',
    'content/audio/factory_drum/test bell.raw',
  ])
})
test('normalizes OS points to the actual PCM, keeping a narrow loop and the original sampled pitch', () => {
  const bytes = new Uint8Array(44100 * 3 * 2)
  bytes.set([0, 128, 0, 64])
  const { patch: p, sample } = factoryPatch(
    raw,
    new Map([['content/audio/factory_synth/test bell.raw', bytes]]),
  )
  expect(sample?.mono.slice(0, 2)).toEqual(new Float32Array([-1, 0.5]))
  expect(p).toMatchObject({ engine: 'Sampler', presetOctave: 1, sampleRoot: 69 })
  expect(samplePath(p, 69).speed).toBe(1)
  expect(samplePath({ ...p, studyOctave: 1 }, 57).speed).toBe(1)
  expect(samplePath(p, 69).loopIn).toBeCloseTo((2 * raw.knobs[1]) / 32768, 7)
  expect(samplePath(p, 69).loopOut).toBeCloseTo((2 * raw.knobs[2]) / 32768, 7)
  p.params[1] = 12
  expect(samplePath(p, 69).loopIn).toBeCloseTo(12 / 99, 7)
})
test('drum maps use twelve seconds of address space even for short PCM', () => {
  const bytes = new Uint8Array(44100 * 6 * 2)
  const row = (n: number) => Array(24).fill(n)
  const { patch } = factoryPatch(
    {
      ...raw,
      type: 'drum',
      dyna_env: [0, 8192, 0, 8192],
      playmode: row(8192),
      volume: row(8192),
      pitch: row(0),
      reverse: row(8192),
      start: row(2147483646 / 8),
      end: row(2147483646 / 4),
    },
    new Map([['content/audio/factory_drum/test bell.raw', bytes]]),
  )
  expect(samplePath(patch, 53)).toMatchObject({ start: 0.25, speed: 1, gain: 1, oneShot: true })
  expect(samplePath(patch, 53).end).toBeCloseTo(0.5, 4)
})
// Optional private test. Never commit a manufacturer's package or sound files.
if (process.env.OP1_FACTORY_TEST)
  test('all original 246 presets and sample windows', async () => {
    const { items, panels } = await importUpdate(
      new Uint8Array(await readFile(process.env.OP1_FACTORY_TEST!)),
      true,
    )
    expect(panels.ok.kids).toHaveLength(16)
    expect(panels.ok.kids![7].kids).toHaveLength(2)
    expect(panels.lander).toBeUndefined()
    expect(panels.opfont.kids?.length).toBeGreaterThan(45)
    expect(items.length).toBe(193)
    for (const kind of ['synth', 'drum'] as const)
      patches[kind].forEach((_, patch) => {
        const sug = suggestedPreset({ ...exercise, kind, patch })
        expect(items.some(({ patch: p }) => p.name === sug.name && p.engine === sug.engine)).toBe(true)
      })
    expect(new Set(items.map((x) => x.patch.name)).size).toBe(193)
    expect(items.filter((x) => x.sample)).toHaveLength(23)
    expect(items.filter((x) => x.patch.box)).toHaveLength(10)
    for (const { patch: p, sample } of items) {
      for (const row of [
        p.params,
        p.alt,
        p.mod,
        p.fx,
        p.adsr,
        ...(p.box ?? []).flatMap((v) => [v.main, v.second]),
      ]) {
        expect(row.every((n) => Number.isFinite(n) && n >= 0 && n <= 99)).toBe(true)
      }
      if (sample) {
        expect(sample.mono.every(Number.isFinite)).toBeTruthy()
        for (let n = 53; n <= 76; n++) {
          const path = samplePath(p, n)
          expect(path.start).toBeGreaterThanOrEqual(0)
          expect(path.end).toBeLessThanOrEqual(1)
          expect(path.start).toBeLessThan(path.end)
          expect(path.speed).toBeGreaterThan(0)
          expect(path.loopIn).toBeLessThanOrEqual(path.loopOut)
        }
      }
    }
  }, 30000)
import { useLibrary } from '../src/instrument/factory'
import { schoolPatch } from '../src/lessons/passage'
import { selectSound } from '../src/lessons/edit'
import { passage } from '../src/lessons/types'
import { suggestedPreset, swapKeys } from '../src/lessons/stock'
import { patchFor, patches } from '../src/instrument/patches'

const exercise = passage.parse({
  kind: 'synth',
  hits: [
    { beat: 0, length: 1, note: 53 },
    { beat: 0, length: 1, note: 60 },
  ],
  beats: 4,
  octave: -1,
  patch: 0,
  alternate: 1,
  bpm: 85,
})
test('every sound offered for a song has an original-engine suggestion', () => {
  for (const kind of ['synth', 'drum'] as const)
    patches[kind].forEach((p, patch) => {
      const r = suggestedPreset({ ...exercise, kind, patch })
      expect(r.name).toMatch(/^[a-z0-9 -]{1,13}$/)
      expect(r.engine).toEqual(p.engine)
    })
})
test('choosing a local sound preserves the register, chord and alternate after reloading with or without its library', () => {
  const s = patchFor('synth', 1)
  s.name = 'test tone'
  s.play = 'Unison'
  s.presetOctave = 2
  const t = selectSound(exercise, 0, { engine: s.engine, name: s.name })
  const saved = passage.parse(JSON.parse(JSON.stringify(t)))
  try {
    useLibrary.setState({ synth: [s] })
    const p = schoolPatch(saved)
    expect([p.name, p.studyOctave, p.play]).toEqual(['test tone', -1, 'Poly'])
    expect(schoolPatch(saved, saved.alternate).name).toBe(patches.synth[1].name)
    expect(s.play).toBe('Unison')
    expect(selectSound(saved, 1).factory).toBeUndefined()
  } finally {
    useLibrary.setState({ synth: [] })
  }
  expect(schoolPatch(saved).name).toBe(patches.synth[0].name)
  expect(saved.hits).toEqual(exercise.hits)
})
test('role swaps keep all 24 sample or D-Box voices, without touching the original kit', () => {
  for (const index of [0, 1]) {
    const p = patchFor('drum', index)
    p.name = 'test kit'
    p.slices[0].gain = 0.34
    p.slices[2].gain = 0.95
    const t = passage.parse({
      ...exercise,
      kind: 'drum',
      octave: 0,
      factory: { engine: p.engine, name: p.name },
    })
    const keys = swapKeys(t, 0, 2)
    const remapped = passage.parse({ ...t, factory: { ...t.factory, keys } })
    expect(passage.safeParse({ ...t, factory: { ...t.factory, keys: Array(24).fill(2) } }).success).toBe(
      false,
    )
    try {
      useLibrary.setState({ drum: [p] })
      const out = schoolPatch(remapped)
      expect(out.slices[0].gain).toBe(0.95)
      expect(out.slices[2].gain).toBe(0.34)
      if (p.box) expect(out.box![0]).toEqual(p.box[2])
      expect(p.slices[0].gain).toBe(0.34)
      expect(new Set(keys).size).toBe(24)
    } finally {
      useLibrary.setState({ drum: [] })
    }
  }
})
import { panelLibrary, panelSheet } from '../src/instrument/panelVectors'
import { patternOffset, patternLine } from '../src/instrument/sequenceScreen'

test('local display data is only geometry, with bounded inherited strokes and no DOM content', () => {
  const content = `<svg><g id="one_x5F_two" fill="none" stroke="#ffaa00" stroke-width="1.5" transform="matrix(1 0 0 1 3 9)">
    <rect width="8" height="4" onload="anything()"/>
    <path fill="url(#other)" d="url(https://example.com)"/>
    <line x2="6" y2="9" stroke-linecap="round" opacity="2"/>
    <defs><path d="M5 5"/></defs><script>anything()</script>
    <foreignObject><g><rect width="99" height="45"/></g></foreignObject>
    <image href="https://example.com/panel.svg"/><use href="#other"/>
    </g></svg>`
  const bytes = new TextEncoder().encode(content)
  const panels = panelLibrary(
    new Map([
      ['content/display/pattern.svg', bytes],
      ['content/display/other.svg', bytes],
    ]),
  )
  expect(Object.keys(panels)).toEqual(['pattern'])
  const block = panels.pattern.kids![0]
  expect(block).toMatchObject({ name: 'one_two', matrix: [1, 0, 0, 1, 3, 9] })
  expect(block.kids).toHaveLength(3)
  expect(block.kids![0]).toMatchObject({ fill: '', stroke: '#ffaa00', weight: 1.5, path: 'M0 0h8v4h-8Z' })
  expect(block.kids![1].path).toBeUndefined()
  expect(block.kids![2]).toMatchObject({ alpha: 1, cap: 'round', path: 'M0 0L6 9' })
  expect(JSON.stringify(panels)).not.toMatch(/anything|example.com|url|99|#other/)
  expect(() => panelSheet('<svg>' + '<g>'.repeat(65))).toThrow('Unexpected screen drawing')
})

test('the 24 Pattern pitches keep a fixed mapping to the fourteen white key lines', () => {
  const rows = Array.from({ length: 24 }, (_, i) => patternLine(i))
  expect(rows).toEqual([
    0, 0.5, 1, 1.5, 2, 2.5, 3, 4, 4.5, 5, 5.5, 6, 7, 7.5, 8, 8.5, 9, 9.5, 10, 11, 11.5, 12, 12.5, 13,
  ])
  expect(patternOffset([53, 60], 60)).toBe(0)
  expect(patternOffset([53, 60, 76], 76)).toBe(0)
  expect(patternOffset([65, 88], 76)).toBe(12)
  expect(patternOffset([41, 64], 45)).toBe(-12)
})
