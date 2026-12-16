// Data shared by the local server and browser. A teacher reply can name an
// instrument example. It cannot supply graphics, executable code or a URL.
export const maxMoveSeconds = 180
export const screenGroups = {
  Sequencers: ['Finger', 'Pattern', 'Endless', 'Sketch', 'Tombola', 'Arpeggio'],
  Recording: ['Tape', 'Loop', 'Lift and drop', 'Break', 'Reverse', 'Chop', 'Album'],
  Mixer: ['Levels', 'Pan', 'Equalizer', 'Drive', 'Signal flow', 'Master effect'],
  Sampling: ['Drum', 'Sampler', 'Mic', 'Line in', 'USB', 'Radio', 'Ear'],
  Synthesis: [
    'FM',
    'Cluster',
    'Dr Wave',
    'Digital',
    'String',
    'Pulse',
    'Phase',
    'D-Synth',
    'Voltage',
    'DNA',
    'D-Box',
    'Envelope',
    'Play mode',
  ],
  Effects: ['Delay', 'Grid', 'Nitro', 'Phone', 'Punch', 'Spring', 'CWO'],
  Modulation: ['Element', 'Random', 'Tremolo', 'Value', 'Crank', 'Bender', 'MIDI'],
  Controls: [
    'Tempo',
    'Help',
    'Clock',
    'COM',
    'MIDI controller',
    'MIDI channel',
    'USB charging',
    'Engine list',
    'Sequencer list',
    'Effects list',
    'LFO list',
    'Sounds',
    'FX off',
    'LFO off',
    'Erase',
  ],
}
export const screenNames = Object.values(screenGroups).flat()
export const encoderColors = ['blue', 'green', 'white', 'orange']
export const playChoices = {
  Tape: ['record', 'overdub', 'crank', 'speed'],
  Loop: ['set points', 'loop a take', 'queue next', 'jump now', 'queue back', 'leave and return'],
  'Lift and drop': ['move', 'repeat drop', 'lift all', 'split', 'join', 'slide'],
  Break: ['free', 'loop'],
  Reverse: ['hold', 'play backwards'],
  Album: ['record', 'listen'],
  Finger: ['join', 'replace', 'fill in'],
  Pattern: ['forward', 'reverse', 'cycle'],
  Endless: ['forward', 'reverse', 'random'],
}

export function screenName(input) {
  if (typeof input !== 'string' || input.length > 48) return
  const slug = input.toLowerCase().replace(/[.\s_-]/g, '')
  return screenNames.find((name) => name.toLowerCase().replace(/[.\s_-]/g, '') === slug)
}

/** @typedef {{screen:string, voice?:'synth'|'drum', mode?:string, shift?:boolean,find?:boolean,
 * bars?:number,
 * trace?:[number,number][],bypass?:boolean, hold?:boolean, enter?:boolean, turn?:string, from?:number, values?:[number,number,number,number],
 * otherRow?:[number,number,number,number], otherPair?:[number,number],engine?:string, cc?:[number,number][], free?:boolean, cycle?:number, shape?:number,
 * bpm?:number, swing?:number, length?:number, track?:number, key?:number,octave?:number,
 * hits?:{step:number,note:number,octave?:number}[], recipe?:string, step?:number,
 * ink?:[number,number,0|1][],grid?:boolean,rate?:number, rhythm?:number, rotation?:number, start?:number, lengths?:number[],
 * silent?:'record'|'tracks'|'master'|'volume', solo?:number, phases?:[number,number,number], effect?:string, second?:{hits:{step:number,note:number,octave?:number}[],length:number,swing:number},
 * trigger?:number,arpType?:number,gate?:number,skip?:boolean,side?:number,clock?:number,channel?:number,relative?:boolean,octaveKeys?:boolean,charging?:boolean}} Visual */
/** @param {any} value
 * @param {readonly string[]} recipes
 * @returns {Visual | undefined} */
export function readVisual(value, recipes = []) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return
  if (typeof value.recipe === 'string' && recipes.includes(value.recipe)) {
    return { screen: 'Guide', recipe: value.recipe, step: integer(value.step, 1, 40) ? value.step : 1 }
  }
  const screen = screenName(value.screen)
  if (!screen) return
  /** @type {Visual} */
  const v = { screen }
  if (['MIDI controller', 'MIDI channel'].includes(screen) && value.channel !== undefined) {
    if (!integer(value.channel, 1, 16)) return
    v.channel = value.channel
  }
  if (screen === 'MIDI controller') {
    if (typeof value.relative === 'boolean') v.relative = value.relative
    if (typeof value.octaveKeys === 'boolean') v.octaveKeys = value.octaveKeys
  }
  if (screen === 'USB charging' && typeof value.charging === 'boolean') v.charging = value.charging
  if (['drum', 'synth'].includes(value.voice)) v.voice = value.voice
  if (value.octave !== undefined) {
    if (!integer(value.octave, -4, 4)) return
    if (v.voice !== 'drum') v.octave = value.octave
  }
  if (value.mode !== undefined && Object.hasOwn(playChoices, screen)) {
    const mode =
      typeof value.mode === 'string'
        ? value.mode
            .trim()
            .toLowerCase()
            .replace(/[_-]+/g, ' ')
            .replace(/^fill ?in$/, 'fill in')
        : ''
    if (!playChoices[screen].includes(mode)) return
    v.mode = mode
  }
  if (screen === 'Master effect' && typeof value.bypass === 'boolean') v.bypass = value.bypass
  if (screenGroups.Effects.includes(value.effect)) v.effect = value.effect
  if (screenGroups.Modulation.includes(screen)) {
    if ([...screenGroups.Synthesis.slice(0, 11), 'Drum', 'Sampler'].includes(value.engine))
      v.engine = value.engine
    if (typeof value.free === 'boolean') v.free = value.free
    if ([0, 0.25, 0.5, 1, 2, 4, 8, 16].includes(value.cycle)) v.cycle = value.cycle
    if (integer(value.shape, 0, 4)) v.shape = value.shape
    if (screen === 'MIDI' && value.cc !== undefined) {
      if (
        !Array.isArray(value.cc) ||
        !value.cc.length ||
        value.cc.length > 4 ||
        !value.cc.every(
          (r) => Array.isArray(r) && r.length === 2 && integer(r[0], 0, 127) && integer(r[1], 0, 99),
        )
      )
        return
      v.cc = value.cc.map(([a, b]) => [a, b])
    }
  }
  if (screen === 'Signal flow' && value.silent !== undefined) {
    if (!['record', 'tracks', 'master', 'volume'].includes(value.silent)) return
    v.silent = value.silent
  }
  if (encoderColors.includes(value.turn)) v.turn = value.turn
  if (['Pattern', 'Endless', 'Finger'].includes(screen) && typeof value.enter === 'boolean')
    v.enter = value.enter
  for (const k of ['hold', 'shift', 'skip', 'grid', 'find'])
    if (typeof value[k] === 'boolean') v[k] = value[k]
  // Drum's in/out points cover the full 0..100 percent of up to 12s.
  // Keep fractional marker positions and the other layer's blue/orange.
  const sampler = screen === 'Drum' || screen === 'Sampler'
  const ceiling = screen === 'Drum' || screen === 'Tombola' ? 100 : 99
  const position = (n, i = encoderColors.indexOf(v.turn)) =>
    sampler || (screen === 'FM' && i === 1)
      ? Number.isFinite(n) && n >= 0 && n <= ceiling
      : integer(n, 0, ceiling)
  if ((screen === 'D-Box' || screen === 'D-Synth') && value.otherRow !== undefined) {
    const row = value.otherRow
    if (!Array.isArray(row) || row.length !== 4 || !row.every(position)) return
    v.otherRow = [row[0], row[1], row[2], row[3]]
  }
  if (sampler && value.otherPair !== undefined) {
    const other = value.otherPair
    if (!Array.isArray(other) || other.length !== 2 || !other.every(position)) return
    v.otherPair = [other[0], other[1]]
  }
  if (value.values !== undefined) {
    if (!Array.isArray(value.values) || value.values.length !== 4 || !value.values.every(position)) return
    v.values = [value.values[0], value.values[1], value.values[2], value.values[3]]
  }
  for (const [key, min, max] of [
    ['bpm', 35, 260],
    ['swing', 50, 75],
    ['from', 0, screen === 'Tombola' ? 100 : 99],
    ['track', 1, 4],
    ['bars', 1, 32],
    ['key', 53, 76],
    ['length', 1, screen === 'Endless' ? 128 : 32],
    ['start', 1, 16],
    ['rate', 0, screen === 'Sketch' ? 6 : 9],
    ['rhythm', 0, 9],
    ['rotation', 0, 7],
    ['trigger', 0, 4],
    ['arpType', 0, 3],
    ['gate', 1, 64],
    ['side', 0, 1],
    ['clock', 0, 6],
  ]) {
    if (value[key] === undefined) continue
    if (key === 'from' ? !position(value[key]) : !integer(value[key], min, max)) return
    v[key] = value[key]
  }
  const maxSteps = screen === 'Pattern' ? 16 : screen === 'Endless' ? 128 : 32
  if ((v.start ?? 1) - 1 + (v.length ?? 1) > maxSteps) return
  if (value.trace !== undefined) {
    const rows = value.trace
    if (
      !v.turn ||
      !v.values ||
      !Array.isArray(rows) ||
      rows.length < 2 ||
      rows.length > 64 ||
      !rows.every(
        (p, i) =>
          Array.isArray(p) &&
          p.length === 2 &&
          integer(p[0], 0, 6000) &&
          position(p[1]) &&
          (i === 0 ? p[0] === 0 : p[0] > rows[i - 1][0]),
      ) ||
      rows[0][1] !== v.from ||
      rows.at(-1)[1] !== v.values[encoderColors.indexOf(v.turn)]
    )
      return
    v.trace = rows.map((p) => [p[0], p[1]])
  }
  if (value.ink !== undefined) {
    if (
      screen !== 'Sketch' ||
      !Array.isArray(value.ink) ||
      value.ink.length > 768 ||
      !value.ink.every(
        (p) =>
          Array.isArray(p) &&
          p.length === 3 &&
          integer(p[0], 0, 63) &&
          Number.isFinite(p[1]) &&
          p[1] >= 53 &&
          p[1] <= 76 &&
          integer(p[2], 0, 1),
      )
    )
      return
    v.ink = value.ink.map((p) => [p[0], p[1], p[2]])
  }
  if (value.lengths !== undefined) {
    if (
      screen !== 'Endless' ||
      !Array.isArray(value.lengths) ||
      !v.length ||
      value.lengths.length !== v.length ||
      !value.lengths.every((n) => integer(n, 1, 64))
    )
      return
    v.lengths = [...value.lengths]
  }
  if (screen === 'Finger') {
    if (value.solo !== undefined) {
      if (!integer(value.solo, 1, 2)) return
      v.solo = value.solo
    }
    if (value.phases !== undefined) {
      const p = value.phases
      if (!Array.isArray(p) || p.length !== 3 || !p.every((n) => integer(n, 1, 64))) return
      v.phases = [p[0], p[1], p[2]]
    }
  }
  if (value.second !== undefined) {
    if (screen !== 'Finger' || !value.second || !Array.isArray(value.second.hits)) return
    const second = readVisual({
      screen: 'Finger',
      voice: v.voice,
      hits: value.second.hits,
      length: value.second.length ?? 16,
      swing: value.second.swing ?? 50,
    })
    if (!second?.hits) return
    v.second = { hits: second.hits, length: second.length ?? 16, swing: second.swing ?? 50 }
  }
  if (value.hits !== undefined) {
    if (
      !['Pattern', 'Finger', 'Endless', 'Arpeggio', 'Tombola'].includes(screen) ||
      !Array.isArray(value.hits) ||
      value.hits.length > (screen === 'Endless' ? 384 : 96) ||
      !value.hits.every(
        (h) =>
          h &&
          integer(h.step, 1, (v.length ?? maxSteps) + (v.start ?? 1) - 1) &&
          integer(h.note, 53, 76) &&
          (h.octave === undefined ||
            (['Pattern', 'Endless', 'Finger'].includes(screen) && integer(h.octave, -4, 4))),
      )
    )
      return
    v.hits = value.hits.map(({ step, note, octave }) => ({
      step,
      note,
      ...(octave !== undefined && v.voice !== 'drum' ? { octave } : {}),
    }))
    if (!v.length && v.hits.some((h) => h.step > 16)) v.length = Math.max(...v.hits.map((h) => h.step))
  }
  return v
}
function integer(x, min, max) {
  return Number.isInteger(x) && x >= min && x <= max
}
/** Up to four more bounded examples. Drop the chain on a malformed step
 * rather than teaching a procedure with a missing action in the middle.
 * @param {unknown} value
 * @param {readonly string[]} recipes
 * @returns {Visual[]|undefined}
 */
export function readNextScreens(value, recipes = []) {
  if (!Array.isArray(value) || !value.length || value.length > 4) return
  const steps = []
  for (const item of value) {
    const spec = readVisual(item, recipes)
    if (!spec) return
    steps.push(spec)
  }
  return steps
}

/** Dedicated request for a panel demonstration. A question about connecting
 * MIDI or a shoulder in a webcam image should not open the instrument. */
export function screenOnly(question = '') {
  return /\b(no (?:animated )?hands|without (?:the |your |any )?(?:animated )?hands|(?:screen|display|oled|text|audio) only|just (?:the )?(?:screen|oled|display)|do(?:n['’]?t| not) (?:show|play|animate|demonstrate)|no (?:animation|video))\b/i.test(
    question,
  )
}
export function requestsHands(question = '') {
  if (screenOnly(question)) return false
  const q = String(question).toLowerCase()
  if (
    /\b(you do it|(?:show|see) (?:me )?(?:it |that )?all together|watch you (?:do|play|build|make|set)|watch (?:the )?(?:entire|whole) (?:process|sequence|thing|build)|(?:hands?|hardware) (?:view|demo|demonstration|walkthrough))\b/.test(
      q,
    )
  )
    return true
  // Seeing the learner on camera, a fingering question and a demonstration
  // by the teacher are three different requests.
  if (
    /\b(?:my (?:left |right )?(?:hands?|fingers?)|(?:can|do) you see|am i|should i|how (?:can|do|would) i|watch me)\b/.test(
      q,
    ) &&
    !/\b(?:show me|demonstrate|let me (?:see|watch)|watch you|with your hands)\b/.test(q)
  )
    return false
  const direct =
    /\b(?:show|see|watch|play|demonstrate|animate|walk me|perform|illustrate|again|video|live|use (?:the |your |both )?hands?|do (?:it|this|that)|can you (?:set|make|turn|press)|set (?:it |this |that )?up)\b/.test(
      q,
    )
  return (
    direct &&
    /\b(hands?|fingers? (playing|moving|pressing)|on (?:the |my |your )?(?:actual |full |whole |3d |virtual |real |simulated )?(?:hardware|panel|device|instrument|op[ -]?1)|(?:whole|full|3d|virtual|simulated) op[ -]?1|turn(?:ing)? (?:the )?(?:knobs?|encoders?)|press(?:ing)? (?:the )?buttons?)\b/.test(
      q,
    )
  )
}
