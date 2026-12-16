import { drawCom } from './comScreen'
import { samplePosition } from '../audio/readHead'
import { exampleRate, exampleSignal } from '../audio/crate'
import { drawSynth, drawEnvelope, drawSample } from './synthesisScreen'
import type { OutputLevels } from '../audio/dynamics'
import { drawTape, drawTempo, drawMixer, drawAlbum, drawSignal, drawInput } from './deckScreen'
import { drawFingerScreen } from './fingerScreen'
import { drawModule } from './screens'
import { drawSequence } from './sequenceScreen'
import { transport } from '../lib/transport'
import { clamp, keyIndex } from '../lib/music'
import { engine } from '../audio/engine'
import { machine, type DisplayState } from './machine'
import { presetGroups } from './patches'
import { panelBank } from './factory'
import {
  badge,
  black,
  blue,
  box,
  dot,
  draw,
  green,
  grey,
  line,
  plot,
  red,
  tau,
  teal,
  text,
  white,
  type Pen,
} from './oled'

function chooser(c: Pen, m: DisplayState) {
  const v = m.browser!
  const col = (items: readonly string[], selected: number, x: number, width: number, color: string) => {
    const start = clamp(selected, 0, Math.max(0, items.length - 6))
    const step = 137 / Math.max(6, items.length)
    const cursor = color === green ? teal : blue
    for (let j = 0; j < 6; j++) {
      const pos = start + j,
        item = items[pos]
      if (!item) continue
      const y = 22 + j * 23,
        active = pos === selected
      if (active) box(c, x - 3, y - 9, width, 18, cursor, 1, cursor)
      text(c, item, x + 2, y, 13, active && color === blue ? black : color, 'left', width - 8, 1.4)
    }
    plot(
      c,
      [
        [x + width + 3, 13],
        [x + width + 3, 148],
      ],
      line,
    )
    plot(
      c,
      [
        [x + width + 3, 13 + start * step],
        [x + width + 3, 13 + (start + 6) * step],
      ],
      color,
    )
  }
  const title =
    v.type === 'sequence' ? 'SEQ' : v.type === 'lfo' ? 'LFO' : v.type === 'fx' ? 'FX' : undefined
  if (title) text(c, title, 45, 33, 17, blue, 'center')
  else if (m.kind === 'synth') draw(c, 'M18 30q0 8 5 8t5-9t5-10t5 10t5 9t5-10t5-9t5 10t5 9t5-10', blue, 1.6)
  else dot(c, 42, 29, 14, black, blue)
  if (v.type === 'preset') {
    text(c, v.button.slice(1), 42, 68, 32, white, 'center')
    const bank = panelBank(m.kind, v.factory)
    const groups = presetGroups(m.kind, bank)
    const selected = Math.max(
      0,
      groups.findIndex((g) => g.indices.includes(v.index)),
    )
    const group = groups[selected]
    col(
      groups.map((g) => g.engine),
      selected,
      76,
      105,
      blue,
    )
    col(
      group.indices.map((i) => bank[i].name),
      group.indices.indexOf(v.index),
      197,
      110,
      green,
    )
  } else {
    col(v.items, v.index, 97, 182, blue)
  }
}
function clock(c: Pen, t: Date) {
  const date = [
    t.getFullYear(),
    String(t.getMonth() + 1).padStart(2, '0'),
    String(t.getDate()).padStart(2, '0'),
  ].join('-')
  text(c, date, 160, 49, 39, grey, 'center', 255, 1.55)
  dot(c, 68, 105, 20, black, grey)
  for (const a of [t.getHours() / 12 + t.getMinutes() / 720, t.getMinutes() / 60]) {
    const th = a * tau - Math.PI / 2
    plot(
      c,
      [
        [68, 105],
        [68 + Math.cos(th) * 14, 105 + Math.sin(th) * 14],
      ],
      grey,
    )
  }
  text(c, t.toTimeString().slice(0, 5), 176, 105, 37, grey, 'center', 156, 1.55)
}
export function drawDisplay(c: Pen, now: number, m: DisplayState = machine, levels?: OutputLevels) {
  const example = m !== machine
  const level = example ? (m.keys.size || m.tape.playing ? 0.26 : 0.055) : engine.level
  c.save()
  c.setTransform(c.canvas.width / 320, 0, 0, c.canvas.height / 160, 0, 0)
  c.fillStyle = black
  c.fillRect(0, 0, 320, 160)
  c.lineJoin = c.lineCap = 'round'
  c.lineWidth = 1.5
  if (!example && m.page === m.kind && m.tab < 3 && !m.browser && m.patch.modOn) {
    const patch = engine.playingPatch
    if (patch !== m.patch && m.patch === engine.patch) {
      const idx = keyIndex(m.current)
      m = Object.create(m, {
        patch: { value: patch },
        dbox: { value: patch.box?.[idx] ?? m.dbox },
        slice: { value: patch.slices[idx] },
      })
    }
  }
  const p = m.patch
  if (m.browser) chooser(c, m)
  else if (m.page === 'help') {
    draw(
      c,
      'M35 27H285Q302 27 302 45V99Q302 118 282 118H224L196 139V118H35Q18 118 18 99V45Q18 27 35 27Z',
      white,
      1.75,
    )
    text(c, m.kind, 160, 51, 13, blue, 'center')
    text(c, m.tip, 160, 85, 23, white, 'center', 252)
  } else if (m.page === 'erase') {
    text(c, 'ERASE TAPE?', 160, 36, 23, red, 'center')
    text(c, 'STOP TO CANCEL', 160, 79, 12, grey, 'center')
    for (let i = 0; i < 4; i++)
      badge(c, 'T' + (i + 1), 43 + i * 78, 121, 54, 27, m.confirmed?.includes(i) ? red : white)
  } else if (m.page === 'tape') drawTape(c, m)
  else if (m.page === 'tempo') drawTempo(c, m)
  else if (m.page === 'mixer' && m.tab !== 2) drawMixer(c, m, level, example ? levels : engine.outputLevels)
  else if (m.page === 'album') drawAlbum(c, m)
  else if (m.page === 'tools') clock(c, m.time)
  else if (m.page === 'signal') drawSignal(c, m, now)
  else if (m.page === 'com') drawCom(c, m)
  else if (m.page === 'input')
    drawInput(c, m, example ? 0.38 + 0.24 * Math.sin(now / 141) : engine.modulation.input || level)
  else if (m.page === 'seq') {
    if (m.seq.name === 'Finger') {
      const triggers = !example && transport.mode === 'watch' ? transport.options?.triggers : undefined
      drawFingerScreen(c, m, now, triggers ? { triggers, beat: transport.beat } : undefined)
    } else drawSequence(c, m)
  } else if (m.tab === 1) drawEnvelope(c, m, now)
  else if (m.tab === 2 || m.tab === 3) drawModule(c, m, now, level)
  else if (p.engine === 'Drum' || p.engine === 'Sampler') {
    const buffer = example ? m.sampleAudio : engine.sample
    const read = m.sampleRead
    const cursor = example
      ? read && (read.path.oneShot || read.elapsed < read.gate)
        ? samplePosition(read.path, read.elapsed, buffer?.duration ?? exampleSignal().length / exampleRate)
        : undefined
      : engine.samplePosition(m.current)
    drawSample(c, m, cursor, buffer?.getChannelData(0) ?? (example ? exampleSignal() : undefined))
  } else drawSynth(c, m, now / 1000, level)
  if (m.message && m.message.length < 31) {
    const width = clamp(m.message.length * 11 + 25, 70, 314)
    box(c, 160 - width / 2, 57, width, 46, white, 1.75, black)
    text(c, m.message.replaceAll('·', '-').replaceAll('•', '-'), 160, 80, 15, white, 'center', width - 18)
  }
  c.restore()
}
