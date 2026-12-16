import type { DisplayState } from './machine'
import { clamp, mod } from '../lib/music'
import { sheet } from './panelLayers'
import { stopPoints } from './signalFlow'
import { radioFrequency } from '../audio/radio'
import { externalClock, pulseCount } from './clock'
import { blue, box, dim, dot, green, grey, line, plot, red, text, white, type Pen } from './oled'

export function tempoPanel(c: Pen, m: DisplayState, rate: string) {
  const a = sheet(c, 'tempo')
  if (!a) return false
  const { clock, tempo, metronome } = m.settings
  c.save()
  c.translate(0, 5)
  a.paint('static')
  a.paint(5)
  a.paint('bpmtext')
  a.paint('metronomeicon', metronome ? red : dim)
  if (metronome > 0) {
    const at = 144 - (metronome * 106) / 99
    plot(
      c,
      [
        [299, 144],
        [299, at],
      ],
      red,
      1.7,
    )
    dot(c, 299, at, 3.2, red)
  }
  a.paint('tapespeedtext')
  a.paint('cmstext')
  a.paint('ipstext')
  text(c, Number(tempo.toFixed(1)), 60, 73, tempo % 1 ? 36 : 43, blue, 'center', 79, 1.5)
  text(c, (tempo / 60).toFixed(1) + ' BPS', 60, 129, 20, white, 'center', 70, 1.5)
  const speed = m.tape.speed
  text(c, rate, 228, 73, rate.includes(':') ? 53 : 41, white, 'center', rate === '1:1' ? 43 : 86, 1.55)
  for (const i of [0, 1])
    text(
      c,
      Number((speed * (i ? 7.5 : 19)).toFixed(1)),
      i ? 248 : 197,
      129,
      20,
      white,
      'center',
      i ? 32 : 27,
    )
  if (clock) {
    const tint = externalClock(clock) ? red : green
    a.paint('link', tint)
    if (clock === 1) {
      box(c, 117.5, 110, 52.5, 37, tint, 1.5)
      a.paint('beatmatch', tint)
    } else if (clock === 2) {
      a.paint('ext', white)
      a.paint(16, tint)
    } else {
      a.paint('po', tint)
      a.paint(pulseCount(clock) === 4 ? 'altsync' : 'posync', tint)
    }
  }
  c.restore()
  return true
}

export function inputPanel(c: Pen, m: DisplayState, level: number) {
  const a = sheet(c, 'micline')
  if (!a) return false
  const [source, station, threshold, gain] = m.settings.input
  const cable = m.lineIn ?? source === 1
  const tint = (id: number) => (id === source ? blue : '#595971')
  c.save()
  c.translate(0, 3)
  a.paint('input')
  a.paint(cable ? 'line' : 'mic_1_', tint(cable ? 1 : 0))
  a.paint('radio', tint(3))
  text(c, radioFrequency(station), 131, 131, 15, source === 3 ? green : tint(3), 'center', 44)
  a.paint('usb', tint(2))
  a.paint('whatuhear', tint(4))
  a.paint('bglevel')
  if (level > 0)
    plot(
      c,
      [
        [296, 113],
        [296, 113 - clamp(level) * 73],
      ],
      red,
      1.85,
    )
  a.shift('triglevel', 0, (-threshold * 73) / 99)
  a.paint(a.items('idle')[9])
  text(c, (gain > 50 ? '+' : '') + Math.round((gain - 50) * 0.9), 294, 21, 19, red, 'center', 41)
  c.restore()
  return true
}

export function flowPanel(c: Pen, m: DisplayState, now: number) {
  const a = sheet(c, 'signalflow')
  if (!a) return false
  const t = m.tape,
    s = m.settings.mix,
    live = m.keys.size > 0
  const trouble = stopPoints(m)
  const moving = t.playing && !trouble.includes('tracks')
  const on = (id: string, enabled: boolean) => a.paint(id + (enabled ? 'on' : 'off'))
  a.paint('static')
  on('instrfx', m.patch.fxOn)
  on('lfo', m.patch.modOn)
  on('seq', m.seq.on)
  on('keys', live)
  on('masterfx', s.fxOn)
  a.paint(m.kind)
  a.paint('keytoseq', m.seq.on ? grey : dim)
  a.paint('seqtoinstr', m.seq.on ? grey : dim)
  a.paint('keytoinstr', m.seq.on ? dim : grey)
  for (const dest of ['lfotofx', 'lfotoinstr']) a.paint(dest, m.patch.modOn ? grey : dim)
  a.paint('instr')
  a.paint('tapeinput')
  a.paint('instrrouting')
  a.paint('drive', s.master[2] ? red : grey)
  a.paint(15, s.eq[3] ? blue : grey)
  a.paint(16)
  if (t.track === 0) a.paint('tapetrack')
  else text(c, t.track + 1, 120, 68, 11, red, 'center', 9)
  for (const [i, x] of [173.6, 196.7, 218.1, 239.3].entries()) {
    const enabled = !t.mute[i] && t.volumes[i] > 0
    const peak = t.playing && enabled ? clamp(t.peaks[i]) : 0
    const n = i + 1
    const ink = enabled ? grey : line
    a.paint('tapein' + n, ink)
    a.paint('tape' + i, ink)
    a.turn('tapevu' + n, x, 62, Math.PI * (peak - 0.5), enabled ? white : red)
    a.paint('tapevubase' + n, enabled ? grey : red)
  }
  // Follow tape position so that the reels also run backwards and pause.
  a.turn('reelright', 146.5, 97.5, t.position * 2.7)
  a.turn('reelleft', 118.5, 97.5, t.position * 2.7)
  a.paint('out_l', s.master[0] > 0 ? grey : dim)
  a.paint('out_r', s.master[1] > 0 ? grey : dim)
  if (trouble.includes('record')) a.paint('reclevelwarn')
  if (trouble.includes('tracks')) a.paint('mixerwarn')
  if (trouble.includes('master')) a.paint('drivewarn')
  if (trouble.includes('volume')) a.shift('drivewarn', 38, -30)
  for (const key of ['midiin', 'midiout', 'midisyncin', 'midisyncout']) a.paint(key, dim)
  if (live && t.level > 0) dot(c, 84 + mod(now / 480, 1) * 17, 68, 1.8, green)
  if (live || moving) {
    const f = mod(now / 1160, 1)
    if (f < 0.3) dot(c, 168 + f * 60, 97.5, 1.75, green)
    else if (f < 0.51) dot(c, 206, 103 + (f - 0.3) * 45, 1.75, green)
    else if (f < 0.65) dot(c, 222 + (f - 0.51) * 66, 121, 1.75, green)
    else if (!trouble.includes('master') && !trouble.includes('volume'))
      dot(c, 268.5, 119 - (f - 0.65) * 103, 1.75, green)
  }
  return true
}
