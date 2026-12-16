import { mod } from '../lib/music'
import {
  badge,
  black,
  blue,
  box as boxArt,
  dim,
  dot,
  draw,
  green,
  grey,
  plot,
  red,
  tau,
  text,
  violet,
  white,
  type Pen,
  type Vertex,
} from './oled'

function spoke(
  c: Pen,
  x: number,
  y: number,
  r: number,
  v: number,
  color: string,
  marks: string,
  stem = color,
) {
  for (let i = 0; i < 5; i++) {
    const a = Math.PI * (1 + i / 4)
    const pt = (length: number): Vertex => [x + Math.cos(a) * length, y + Math.sin(a) * length]
    plot(c, [pt(r * 0.74), pt(r)], marks, 1.45)
  }
  const n = Math.PI * (1 + v)
  plot(
    c,
    [
      [x, y],
      [x + Math.cos(n) * r * 0.95, y + Math.sin(n) * r * 0.95],
    ],
    stem,
    1.45,
  )
  dot(c, x, y, r * 0.117, color)
}

function indicator(c: Pen, v: number, name: string, x: number, y: number, color: string, ink = grey) {
  text(c, name, x, y, 12.3, color, 'center', 55, 1.45)
  text(c, String(v).padStart(2, '0'), x, y + 30, 37.6, ink, 'center', 48, 1.48)
}

function tiny(c: Pen, title: string, x: number, y: number, color: string) {
  text(c, title, x, y, 8.2, color, 'center', 35, 1.44)
}

/** The sideband meter, signal path, two delay taps and phase dial stay
 * separate so the miniature remains legible while a parameter changes. */
export function cwo(c: Pen, values: readonly number[], t: number, energy: number) {
  const [a, b, d, e] = values.map((n) => n / 99)
  const umber = '#96634e'
  tiny(c, 'FREQ', 41, 18, blue)
  spoke(c, 41, 42, 15.3, a, blue, umber, grey)
  tiny(c, 'DELAY', 41, 57, violet)
  text(c, String(values[1]).padStart(2, '0'), 41, 80, 25, green, 'center', 31)
  tiny(c, 'FDBACK', 40, 105, umber)
  text(c, String(values[2]).padStart(2, '0'), 41, 127, 24.5, white, 'center', 32)
  badge(c, 'SIDEBAND', 272, 20, 49, 12.5, red)
  for (let i = 0; i < 10; i++) {
    const y = 104 - i * 5
    plot(
      c,
      [
        [269, y],
        [277, y],
      ],
      i / 10 < e ? (i < 5 ? red : violet) : dim,
      1.55,
    )
  }
  draw(
    c,
    'M66 139H293M82 139l1-3M117 139v-4M121 139v-3M148 139v-3M175 139v-4M206 139l1-3M224 139v-4M227 139l-1-3M245 139l2-4',
    green,
    1.35,
  )
  // Far legs, tail and the outline of the cabinet.
  draw(
    c,
    'M133 88Q148 88 144 104L145 126L144 137H137L140 130L138 117L133 108M216 88Q225 103 230 109L232 131L228 138H239L237 114L235 104Q232 91 233 82',
    umber,
    1.4,
    black,
  )
  const sway = Math.sin(t * 2.8) * energy * 4
  draw(
    c,
    'M226 36Q238 37 238 51V85Q' + (240 + sway) + ' 96 ' + (240 + sway) + ' 106Q231 102 234 89V54L232 47',
    umber,
    1.35,
  )
  draw(
    c,
    'M102 49Q109 63 112 70Q114 89 126 97L129 116L128 130L124 138H135L136 129V117L139 95C153 93 161 103 183 101Q188 101 197 107L198 112Q200 115 201 112V108H204V111Q207 113 207 110V107L213 106L214 116L211 128L206 138H217L218 131L222 110Q224 102 228 98Q218 91 225 76Q234 60 232 45Q232 34 219 37C209 35 210 41 198 39L147 39C140 37 139 41 132 39Q119 39 111 32',
    umber,
    1.38,
    black,
  )
  draw(
    c,
    'M122 83L127 95M135 82Q143 89 139 95M209 90Q207 97 213 106M227 76Q229 88 234 93M104 47L110 57',
    umber,
    1.32,
  )
  c.save()
  c.translate(103, 36)
  c.rotate(energy * 0.072 * Math.sin(t * 4.5))
  draw(
    c,
    'M-12-8Q-20-13-22-8Q-21-4-16-4L-17 0L-27 10L-25 15L-25 18L-21 20Q-16 17-13 19Q-8 21 1 16M-16-3L-14-9Q-11-9-8-13Q-7-16-1-15Q4-15 6-9Q13-9 10-4L8 2M-18 3l-4 5M-14 3l3-5M4-5Q10-10 7-1L5 2M-24 10l4 2',
    umber,
    1.4,
    black,
  )
  draw(c, 'M-8 0Q-6-5-2-4M-19-7l3-1', grey, 1.25)
  dot(c, -3, -1, 1.55, blue)
  dot(c, -19, 15, 1, grey)
  c.restore()
  const angle = t * (1.8 + 9 * a)
  draw(c, 'M106 50Q115 50 123 58T141 71M105 46Q117 47 124 54T136 60', dim, 1.45)
  const trace = Array.from({ length: 36 }, (_, i): Vertex => [
    106 + i * 0.84,
    46 + i * 0.56 + Math.sin(angle + i * 0.31) * 1.1,
  ])
  plot(c, trace, blue, 1.2)
  draw(c, 'M134 64l4 1-3 2', blue)
  dot(c, 174, 70, 23, black, '#66667d', 1.4)
  const wires = [blue, green, red, white]
  for (let i = 0; i < 5; i++) {
    const height = [1, 2, 4, 2, 1][i]
    for (let j = 0; j < height; j++) {
      const y = 68 + (j - (height - 1) / 2) * 9 + 2.2 * Math.sin(angle + i + j)
      const x = 161 + i * 6.5
      plot(
        c,
        [
          [x, y - 2.5],
          [x, y + 2.5],
        ],
        wires[(i + j + Math.floor(t * 6)) % 4],
        1.45,
      )
    }
  }
  dot(c, 149.5, 59.5, 9.3, black, blue)
  dot(c, 149.5, 59.5, 6.2, black, white)
  draw(c, 'M149 69v4M160 81h3', white, 1.45)
  dot(c, 149.5, 81, 9.2, black, green)
  for (let i = 0; i < 4; i++) {
    const turn = (tau * i) / 4 + angle * d
    dot(c, 149.5 + Math.cos(turn) * 5, 81 + Math.sin(turn) * 5, 1.12, [blue, red, green, white][i])
  }
  const wave = Array.from({ length: 65 }, (_, j): Vertex => [
    202 + j * 0.48,
    56 + Math.tanh(Math.sin(j * 0.2 + angle) * (2.1 + 3 * d)) * 5.8,
  ])
  plot(c, [[194, 61], [201, 61], ...wave], red, 1.45)
  draw(c, 'M197 75h6', grey)
  dot(c, 209, 77, 9, black, red)
  for (let i = -3; i <= 3; i++) {
    const half = Math.sqrt(54 - 4 * i * i)
    plot(
      c,
      [
        [209 - half, 77 + 2 * i],
        [209 + half, 77 + 2 * i],
      ],
      i ? red : blue,
      1.3,
    )
  }
  for (let i = 0; i < 4; i++) {
    const off = (i - 1.5) * (3.6 + 2.6 * b)
    plot(
      c,
      [
        [82 + off, 76],
        [82 + off * 0.34, 88],
      ],
      green,
      1.46,
    )
    plot(
      c,
      [
        [82 + off * 0.34, 93],
        [82 + off, 105],
      ],
      green,
      1.46,
    )
  }
  draw(c, 'M76 90h12', blue, 1.55)
}
function part(c: Pen, x: number, y: number, color: string, offset: number) {
  c.save()
  c.translate(x, y)
  c.scale(1, 0.61)
  dot(c, 0, 5, 11, black, color, 1.45)
  dot(c, 0, 0, 11, black, color, 1.45)
  for (let j = 0; j < 4; j++) {
    const t = (tau * j) / 4 + offset
    dot(c, 6.6 * Math.cos(t), 6.6 * Math.sin(t), 2.65, black, color, 1.55)
  }
  c.restore()
}

export function phone(c: Pen, values: readonly number[], time: number, level: number) {
  const [a, b, d, e] = values.map((n) => n / 99)
  text(c, 'TONE', 47, 25, 12.5, blue, 'center')
  spoke(c, 47, 64, 23, a, blue, '#584e68', grey)
  indicator(c, values[1], 'PHONIC', 48, 89, green)
  indicator(c, values[2], 'BAUD', 272, 25, grey)
  badge(c, 'TELEMATIC', 272, 90, 49, 13, red)
  text(c, String(values[3]).padStart(2, '0'), 272, 120, 38, grey, 'center', 47)
  // Interior components fan out from the case, each driven by its dial.
  const gap = (0.5 - e) * 8 + 1.9 * Math.sin(time * 7) * level
  const wire = '#64446a'
  c.save()
  c.translate(0, gap)
  draw(
    c,
    'M111 117L194 69Q198 67 201 70L209 75Q211 80 205 84L138 124Q129 131 121 126L111 121ZM114 116V121M195 71L205 76Q209 78 205 81L135 122Q130 126 125 123L114 117M182 80L195 86M162 91L175 99M150 112L136 103M194 78l6 3M155 96l7 4M157 96V91L162 88L169 93V97',
    grey,
    1.45,
    black,
  )
  draw(
    c,
    'M122 112Q131 108 140 114V122Q130 130 122 124ZM124 118Q130 120 139 117M120 121V114L124 111M136 112L139 109L145 113V117M117 119V112L122 108',
    grey,
    1.25,
    black,
  )
  draw(c, 'M164 112l8 15h9m0-4h7v7h-7ZM129 120v6', grey, 1.28)
  for (const [x, y] of [
    [114, 132],
    [139, 138],
    [205, 104],
  ]) {
    draw(c, 'M' + x + ' ' + y + 'l-1-5q1-1 2 0v5l1 2q-2 2-4 0z', grey, 1.2, black)
  }
  c.restore()
  draw(
    c,
    'M116 57L85 73L115 91M177 93L161 85L174 77M181 86L163 76L186 61L196 63L219 51M208 75l-18-12M102 48l10 7M141 36L109 54',
    wire,
    1.43,
  )
  draw(c, 'M148 87l24-14 8 4-24 14M181 56l17 9-14 10-18-9Z', grey, 1.18, black)
  c.save()
  c.translate(179, 75 - gap * 0.2)
  c.transform(0.871, -0.49, 0.85, 0.5, 0, 0)
  boxArt(c, -17, -9, 34, 18, white, 1.35)
  for (let i = 0; i < 6; i++) boxArt(c, -14 + 5 * i, -13, 2.5, 3.5, white, 1.06)
  boxArt(c, -11, -6, 11, 9, white, 1.3)
  boxArt(c, -9, -4, 7, 6, white, 1.22)
  for (let i = 0; i < 4; i++) dot(c, 5 + (i % 2) * 6, -4 + Math.floor(i / 2) * 8, 2, black, white, 1.45)
  draw(c, 'M-14 6h9M13 -1h5v8h-4M0 7h10', white, 1.12)
  c.restore()
  draw(c, 'M195 77l6-3 7 4-6 4ZM202 82v-3l4-3M202 69l11-5 4 2 7-3m-5 1l4-2 4 2-4 3z', grey, 1.17)
  const wireCoil = Array.from({ length: 64 }, (_, i): Vertex => [
    86 + i * 0.36 + Math.sin(i * 0.565) * 2.7,
    103 - i * 0.225 + Math.cos(i * 0.565) * 2.9,
  ])
  plot(c, wireCoil, grey, 1.35)
  part(c, 131, 101 - gap * 0.45, green, time * (0.1 + b * 0.84))
  const bounce = level * Math.sin(13 * time) * 2.4
  c.save()
  c.translate(0, -gap)
  draw(
    c,
    'M112 73L114 64L132 54Q136 52 143 56L165 42L172 28L189 18Q191 17 194 19L209 27L212 40V44L193 55L187 52L154 72L138 83Q132 86 126 83L113 77ZM114 64L128 72Q132 74 137 72L152 64L169 43L188 53M115 67L128 74L125 82M137 74L139 82M126 82Q132 84 138 82M140 55L151 63L154 72M170 36L189 47L191 54M173 29L189 40L209 28M189 40L189 46L208 33L211 42L191 53M127 62L132 64',
    grey,
    1.48,
    black,
  )
  for (let j = 0; j < 6; j++) draw(c, 'M' + (180 + j * 1.75) + ' ' + (29 + j) + 'l11-7', white, 1.12)
  draw(
    c,
    'M108 26q1-7 6-8l26 14q3 2-2 9Q135 45 131 41ZM115 29q-3-5 5-8M133 40q-2-5 4-8M135 42q0-6 6-8',
    grey,
    1.42,
    black,
  )
  draw(
    c,
    'M84 49l11-6 11 6v5l-11 6-11-6ZM84 49l11 6 11-6M95 55v5M92 49V36q3-3 6 0v13q-2 2-6 0ZM93 36l4 2M99 53l11 6',
    blue,
    1.35,
    black,
  )
  c.restore()
  c.save()
  c.translate(228, 54 + gap + bounce)
  draw(c, 'M-12 3L0-4L11 3L0 10ZM-12-2L0-9L11-2L0 5ZM-5-2q5 4 10 0q-5-5-10 0', red, 1.55, black)
  c.restore()
  for (let j = 0; j < 5; j++) {
    const x = 219 + j * 4
    const y = 24 + mod(j * 5 - time * (3 + 16 * d), 9)
    plot(
      c,
      [
        [x, y],
        [x, y + 4.1],
      ],
      dim,
      1.45,
    )
    plot(
      c,
      [
        [x, y + 8],
        [x, y + 11],
      ],
      dim,
      1.35,
    )
  }
}
/** Turbo filter. The skyline and road share one vanishing point. The
 * shifter pivots on the boot so it never runs off the bottom of the OLED. */
export function nitro(c: Pen, values: readonly number[], t: number, energy: number) {
  const [a, b, d, e] = values.map((n) => n / 99)
  draw(c, 'M17 15L73 22H243L298 15H303', grey, 1.4)
  text(c, 'FREQ', 46, 38, 12.5, blue, 'center')
  text(c, 'FREQ', 270, 38, 12.5, red, 'center')
  spoke(c, 46, 74, 23, a, blue, green, grey)
  spoke(c, 270, 74, 23, e, red, green, red)
  const phase = t * (1.3 + 4 * b)
  const buildings = [4, 2, 7, 14, 5, 11, 22, 22, 8, 13, 6, 11, 5, 8, 3]
  let last = 109
  const city: Vertex[] = [[110, 51]]
  for (let j = 0; j < buildings.length; j++) {
    const x = 123 + j * 4.65
    const height = buildings[j] * (0.7 + 0.33 * energy) + 2.5 * Math.sin(phase * 4 + j * 1.3) * energy
    city.push([x, 51], [x, 51 - height], [x + 3.8, 51 - height], [x + 3.8, 51])
    last = x + 3.8
  }
  plot(c, [...city, [last + 12, 51]], dim, 1.3)
  const hue = 122 + 66 * a
  c.save()
  c.beginPath()
  c.rect(hue - 10 - 13 * d, 24, 20 + 26 * d, 30)
  c.clip()
  plot(c, city, blue, 1.4)
  c.restore()
  const travel = mod(phase, 1)
  for (let i = 0; i < 17; i++) {
    const distance = (i + travel) / 17
    const y = 56 + distance * 64
    const w = 36 + distance * 96
    const cell = w / 5
    const stagger = (i % 2) * 0.4
    for (let k = -6; k < 5; k++) {
      const x = 158 + (k + stagger) * cell
      const hi = Math.min(158 + w, x + cell - 2.3),
        lo = Math.max(158 - w, x, y > 101 ? 100 + 1.8 * (y - 101) : 0)
      if (hi - lo < 2) continue
      const center = mod((i + k) * 0.47 + t * 0.3, 1)
      plot(
        c,
        [
          [lo, y],
          [hi, y],
        ],
        center > 0.77 ? dim : distance > 0.35 ? green : '#086772',
        1.46,
      )
    }
  }
  draw(
    c,
    'M17 103H104L137 122H302M17 108H102L124 129V135M17 109H98M132 147L134 129H178L181 147M209 147L207 130H294L298 147',
    grey,
    1.45,
  )
  text(c, 'FF', 24, 123, 12.5, green)
  plot(
    c,
    [
      [53, 126],
      [105, 126],
    ],
    grey,
    1.25,
  )
  plot(
    c,
    [
      [53 + b * 52, 119],
      [53 + b * 52, 126],
    ],
    green,
    1.44,
  )
  for (let i = 0; i < 4; i++)
    text(c, i + 4, 58 + i * 14.5, 134, 8, i === Math.round(b * 3) ? white : grey, 'center', 8, 1.35)
  for (let j = 0; j < 9; j++) {
    const x = 24 + j * 9.4
    const color = j < 1 ? green : j === 1 || j === 8 ? red : j >= 3 && j <= 5 ? white : dim
    for (const y of [142, 144.5])
      plot(
        c,
        [
          [x, y],
          [x + 6, y],
        ],
        color,
        1.22,
      )
  }
  for (let j = 0; j < 5; j++) draw(c, 'M186 ' + (130 + j * 4) + 'h10', dim, 1.35)
  dot(c, 247, 140, 5, black, dim, 1.35)
  draw(c, 'M247 138v4', dim)
  draw(
    c,
    'M141 140L148 127H165L171 140Q173 145 167 145H146Q140 145 141 140ZM145 145Q146 149 150 149H164Q168 149 168 145',
    blue,
    1.45,
    black,
  )
  c.save()
  c.translate(157, 136)
  c.rotate((d - 0.5) * 0.4)
  draw(c, 'M-2 0H2L4-18H-4ZM-10-27Q-10-45 0-45Q10-45 10-27L7-18H-7ZM-10-29H10', grey, 1.5, black)
  text(c, 'R', 0, -37, 7.6, white, 'center', 7, 1.45)
  c.restore()
}
export function punch(c: Pen, values: readonly number[], t: number, energy: number) {
  const [a, b, d, e] = values.map((n) => n / 99)
  text(c, 'FREQ', 48, 22, 12, violet, 'center')
  spoke(c, 48, 64, 23, a, blue, green, blue)
  indicator(c, values[1], 'PUNCH', 48, 87, violet, green)
  indicator(c, values[2], 'ROUNDS', 270, 22, green)
  indicator(c, values[3], 'POWER', 270, 87, green, red)
  badge(c, 'FX', 214, 129, 22, 13, violet)
  const jab = Math.max(0, Math.sin(t * (3.5 + 7 * d))) ** 10 * (0.24 + 0.76 * e) * (0.58 + 0.42 * energy)
  for (let j = 0; j < 10; j++) {
    const y = 63 - j * 5.1
    plot(
      c,
      [
        [210, y],
        [219, y],
      ],
      j < 10 * Math.min(1, energy + jab) ? (j > 5 ? violet : green) : dim,
      1.48,
    )
  }
  const lift = -jab * 4 + 1.3 * energy * Math.sin(t * (5 + 2 * b))
  c.save()
  c.translate(0, lift)
  draw(c, 'M79 23H97L140 46M139 27l4 3M152 14l3 8M169 13l-1 8M183 21l-5 5', violet, 1.45)
  dot(c, 140, 46, 2.2, violet)
  // Legs and loose waistband behind the moving arms.
  draw(c, 'M127 115l-4 7 1 5-2 5 1 5M130 118l-2 6 1 6-3 7M163 109l10 8 16 20M149 136l5-5 4 5', grey, 1.39)
  draw(c, 'M132 117l-2 7 1 6-3 7M141 117l-3 6-1 6-3 6v2', blue, 1.35)
  draw(
    c,
    'M151 50Q146 49 136 54L129 60Q122 60 116 70Q109 72 105 83L99 90Q96 98 111 101L127 104L148 105L172 108L174 94Q185 90 185 84Q187 78 185 74Q191 71 191 63Q191 57 186 51L177 48ZM113 73Q118 69 126 74M142 77Q129 80 125 89L115 91M128 89L137 94M139 79Q152 94 166 85Q172 82 172 75M172 84Q180 82 186 80M176 69Q185 69 184 56M135 66L154 70L168 70',
    green,
    1.53,
    black,
  )
  draw(
    c,
    'M150 44L149 34Q150 27 157 27H169Q173 27 176 34L175 43Q179 39 177 47L174 52L173 56L167 64L158 64L153 59L152 53Q145 51 148 44ZM154 44L160 47M166 47L172 44M155 49H160M167 49H171M160 52l3 1 3-1M159 58q4-3 8 0M162 60h3',
    green,
    1.45,
    black,
  )
  draw(
    c,
    'M178 84Q179 77 184 79L191 80Q193 71 201 72L211 74Q219 77 218 92Q217 105 202 106Q194 106 191 99L185 99Q178 97 178 91ZM190 80Q184 89 192 100M193 79Q198 87 207 83L211 80V74M187 84L182 91M182 85L186 90',
    red,
    1.5,
    black,
  )
  draw(c, 'M181 89l4 5M185 89l-4 5', white, 1.25)
  c.save()
  c.translate(151 - 13 * jab, 108 - 10 * jab)
  c.scale(1 + 0.28 * jab, 1 + 0.28 * jab)
  draw(
    c,
    'M-9-10Q-24-23-29-10T-20 6L-13 10Q-3 22 6 17L17 8Q25-2 14-13Q6-19-9-10ZM-10-10Q-22-6-16 8',
    red,
    1.56,
    black,
  )
  draw(c, 'M-13-7Q-19-15-24-10L-27-5L-19 0', grey, 1.46)
  dot(c, 0, 0, 2.45, violet)
  c.restore()
  plot(
    c,
    [
      [79, 127],
      [99, 127],
      [151 - 13 * jab, 108 - 10 * jab],
    ],
    violet,
    1.42,
  )
  c.restore()
}
