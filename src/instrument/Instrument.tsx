import { PlaceControl } from './PlaceControl'
import { backdrop } from './places'
import { useEffect, useRef, useState, useSyncExternalStore, type PointerEvent } from 'react'
import {
  Box,
  Hand,
  Music2,
  ChevronDown,
  Maximize,
  Minimize,
  RotateCcw,
  Scan,
  ZoomIn,
  ZoomOut,
  Keyboard,
  BookOpen,
  EyeOff,
  Check,
  X,
} from 'lucide-react'
import { MoveButton } from '../components/MoveButton'
import { engine } from '../audio/engine'
import { controls, machine as m } from './machine'
import { whites, clamp, keyIndex, colorFor, shortcutKeys, LOW, type Hit, type Phrase } from '../lib/music'
import { currentNames, useNoteNames } from './noteNames'
import { panel, useUI, ui } from '../lib/ui'
import { useVisual, visual } from './preferences'
import { HandStudy, type Freeze } from './HandStudy'
import { HandMenu } from './HandMenu'
import { mod } from '../lib/music'
import { byId, parts, type KeyMark } from './layout'
import { recipes, type Move } from '../course/recipes'
import { demonstrate, liveHands } from './demonstration'
import { gestures, type Gesture } from './fingering'
import type { Model, SceneState } from './model'
import { playableHands } from '../lib/handPlan'
import { flatModel } from './flat'

export type Guidance = {
  palette?: number[]
  blind?: boolean
  rehearsal?: {
    key: string
    title: string
    cue: boolean
    held: boolean
    press: (down: boolean, id: string) => void
    screen: import('./machine').DisplayState
  }
  phrase?: Phrase
  original?: Phrase
  beat?: number
  playing?: boolean
  targets?: Hit[]
  mistake?: boolean
  hide?: boolean
  onlyFirst?: boolean
  move?: Move
  useOwnScreen?: boolean
  began?: number
  still?: boolean
  allLabels?: boolean
  keys?: boolean
}
type Props = {
  guide?: Guidance
  hands?: boolean
  onHands?: (v: boolean) => void
  onHelp?: () => void
  children?: React.ReactNode
  title?: string
  compact?: boolean
}
const baseView = { pitch: 0.36, yaw: 0, zoom: 1 }

export function sceneState(g: Guidance, hands: boolean, t: number, camera: typeof baseView): SceneState {
  const { noteName, shortLabel } = currentNames()
  const marks = new Map<number, KeyMark>()
  const pressed = new Set<string>(m.held)
  const demo = g.move ? demonstrate(g.move, Math.max(0, t - (g.began ?? 0)) * 0.001, g.still) : undefined
  const lit = demo?.lit ?? []
  const voice = m.kind,
    style = useVisual.getState()
  const cues: Gesture[] = []
  if (m.shift) pressed.add('shift')
  if (!g.blind && (g.keys || g.allLabels)) {
    for (let i = 0; i < 24; i++)
      marks.set(i, {
        label: g.keys ? shortcutKeys[i] : shortLabel(i + LOW, voice),
        color: [0, 2, 4, 6, 7, 9, 11, 12, 14, 16, 18, 19, 21, 23].includes(i) ? '#f7f7f5' : '#24252a',
      })
  }
  if (!g.hide && !g.move && g.palette) {
    for (const note of g.palette) {
      const i = keyIndex(note)
      marks.set(i, {
        label: g.keys ? shortcutKeys[i] : shortLabel(note, voice),
        color: colorFor(note, voice),
      })
    }
  }
  if (!g.hide && g.phrase && !g.move) {
    const fingered = hands ? playableHands(g.phrase).hits : g.phrase.hits
    const hits = fingered.length ? fingered : g.phrase.hits
    const targets = g.targets?.map((t) => hits.find((h) => t.beat === h.beat && t.note === h.note) ?? t)
    const beat = g.beat ?? 0
    const active = g.playing
      ? hits.filter((h) => h.beat <= beat && h.beat + h.length > beat)
      : (targets ?? hits.filter((h) => h.beat === hits[0]?.beat))
    const next = g.playing ? hits.find((h) => h.beat > beat) : undefined
    if (!g.onlyFirst) {
      for (const h of hits) {
        const i = keyIndex(h.note)
        if (!marks.has(i))
          marks.set(i, { label: shortLabel(h.note, voice), color: colorFor(h.note, voice) })
      }
    }
    const show = active.length ? active : next ? [next] : []
    for (const h of show) {
      const i = keyIndex(h.note)
      marks.set(i, {
        label: g.keys ? shortcutKeys[i] : shortLabel(h.note, voice),
        color: g.mistake ? '#e24825' : colorFor(h.note, voice),
        active: true,
        finger: hands ? h.finger : undefined,
      })
      if (g.playing && active.length) pressed.add('n' + i)
    }
    if (hands && fingered.length) {
      const demo = g.playing ? hits : g.targets?.length ? show.map((h) => ({ ...h, beat: 0 })) : hits
      const handBeat = g.playing ? beat : g.targets?.length ? 0 : (hits[0]?.beat ?? 0)
      cues.push(...gestures({ hits: demo, beat: handBeat, bpm: m.tempo, mistake: !!g.mistake }))
      if (!cues.length && next)
        cues.push({
          hand: next.hand ?? 'R',
          finger: next.finger ?? 2,
          key: 'n' + keyIndex(next.note),
          weight: 0.75,
          touch: 0,
        })
    }
  }
  if (demo) {
    if (hands) cues.push(...demo.cues)
    for (const key of demo.pressed) pressed.add(key)
  }
  const live: number[] = []
  for (const [id, n] of m.keys) {
    const i = m.playingKeyIndex(id, n)
    pressed.add('n' + i)
    live.push(i)
    marks.set(i, { color: colorFor(n, m.kind), label: shortLabel(n, m.kind), active: true })
  }
  for (const [n, end] of m.pulses) {
    if (t > end) {
      m.pulses.delete(n)
      continue
    }
    pressed.add('n' + keyIndex(n))
  }
  if (hands && !g.hide && !demo && !g.phrase) {
    const a = m.lastAction
    const dial =
      a?.amount && t - a.time < 245 && (a.id === 'volume' || /^k[0-3]$/.test(a.id))
        ? { id: a.id, angle: clamp(a.amount * 0.118, -0.6, 0.6) }
        : undefined
    const keys = [...m.held]
    if (m.shift && !m.held.has('shift')) keys.push('shift')
    cues.push(...liveHands(live, keys, dial))
  }
  if (m.seq.on && m.seq.name === 'Finger' && !g.keys && !style.notes) {
    for (const [bank, i] of whites.entries()) {
      const existing = marks.get(i)
      marks.set(i, { color: '#f7f7f5', ...existing, label: String(bank + 1) })
    }
  }
  if (style.notes && !g.blind) {
    for (let i = 0; i < 24; i++) {
      const note = LOW + i + m.octave * 12
      const name = noteName(note, style.octaves)
      const col = [0, 2, 4, 6, 7, 9, 11, 12, 14, 16, 18, 19, 21, 23].includes(i) ? '#f7f7f5' : '#24252a'
      marks.set(i, { color: col, ...marks.get(i), label: g.keys ? shortcutKeys[i] : name })
    }
  }
  if ((hands && !style.tips) || !style.numbers) for (const mark of marks.values()) mark.finger = undefined
  if (g.rehearsal) {
    const { key, cue, held, screen } = g.rehearsal
    const show = held || cue
    return {
      ...camera,
      marks: style.notes ? marks : new Map(),
      pressed: new Set(held ? [key] : []),
      gestures: hands && show ? [{ key, hand: 'R', finger: 2, weight: 1, touch: held ? 1 : 0 }] : [],
      lit: show ? [key] : [],
      preview: screen,
    }
  }
  const example =
    g.move && demo && !g.useOwnScreen
      ? { move: g.move, gesture: demo, seconds: g.still ? 1 : Math.max(0, t - (g.began ?? 0)) * 0.001 }
      : undefined
  return { ...camera, example, marks, pressed, lit, dial: demo?.dial, gestures: cues }
}

function GuideStrip() {
  const id = useUI((s) => s.recipe),
    step = useUI((s) => s.step)
  const recipe = id && recipes[id],
    move = recipe?.moves[step]
  if (!move || !recipe) return null
  const last = step + 1 === recipe.moves.length
  return (
    <section className="guide-strip" aria-label="Hardware step">
      <div className="between">
        <strong>{recipe.title}</strong>
        <button className="text-link" onClick={() => ui({ recipe: undefined, step: 0 })}>
          Close steps
        </button>
      </div>
      <p aria-live="polite">{move.text}</p>
      <div className="between">
        <button className="chip" disabled={step === 0} onClick={() => ui({ step: step - 1 })}>
          Previous step
        </button>
        <span className="micro">
          {step + 1} / {recipe.moves.length}
        </span>
        <button
          className="btn small ink"
          onClick={() => ui(last ? { recipe: undefined, step: 0 } : { step: step + 1 })}
        >
          {last ? 'Finish guide' : 'Next step'}
        </button>
      </div>
    </section>
  )
}
export function Instrument({
  guide = {},
  hands = false,
  onHands,
  onHelp,
  children,
  title,
  compact,
}: Props) {
  const { label } = useNoteNames()
  const style = useVisual()
  const rehearsal = guide.rehearsal
  const [appearance, setAppearance] = useState(false)
  const [frozen, freeze] = useState<Freeze>()
  const [trying, tryStep] = useState<Move>()
  const example = !!guide.move && trying !== guide.move
  useEffect(() => {
    tryStep(undefined)
    if (!guide.move) return
    if (matchMedia('(max-width:980px)').matches) parent.current?.scrollIntoView({ block: 'nearest' })
    return m.actions((a) => {
      if (a.id !== 'display') tryStep(guide.move)
    })
  }, [guide.move])
  // Soft keys change meaning as pages change. Subscribe only to the label
  // inputs, so transport ticks don't remount the instrument or its toolbar.
  useSyncExternalStore(m.subscribe, () =>
    [
      m.page,
      m.tab,
      m.shift,
      m.browser?.type,
      m.browser?.button,
      m.browser?.index,
      m.kind,
      m.patch.engine,
      m.patch.effect,
      m.patch.lfo,
      m.seq.name,
      m.octave,
      m.settings.mix.effect,
      m.ctrl && m.controller.octaveKeys,
      m.lineIn,
    ].join('|'),
  )
  const parent = useRef<HTMLDivElement>(null),
    ref = useRef<HTMLCanvasElement>(null)
  const renderer = useRef<Model | undefined>(undefined)
  const latest = useRef({ guide, hands })
  latest.current = { guide, hands }
  const view = useRef({ ...baseView })
  // A tab may sleep (or a slow renderer may miss several frames) while
  // a room is loading. Always paint the first frame after invalidation.
  const needsPaint = useRef(true)
  const dirty = useRef(0)
  const [tip, setTip] = useState(''),
    [flat, setFlat] = useState(false),
    [loading, setLoading] = useState(true)
  const [top, setTop] = useState(false),
    [full, setFull] = useState(false),
    [shortcuts, setShortcuts] = useState(false)
  const pointers = useRef(
    new Map<number, { id: string; x: number; y: number; moving: boolean; shift: boolean }>(),
  )
  const [localHands, setLocalHands] = useState(false)
  const [focusKey, setFocusKey] = useState(0)
  const enabled = onHands ? hands : localHands
  const review = enabled && !guide.hide && !guide.move && (guide.original ?? guide.phrase)
  const useFreeze = frozen && review && !guide.playing && !guide.targets
  const pose = useFreeze ? { ...guide, ...frozen, playing: true, still: true } : guide
  latest.current = {
    guide: { ...pose, useOwnScreen: !example, keys: shortcuts || guide.keys },
    hands: enabled,
  }
  useEffect(() => {
    if (!review || guide.playing || guide.targets) freeze(undefined)
  }, [!!review, guide.playing, !!guide.targets])
  const refresh = () => {
    needsPaint.current = true
  }
  useEffect(() => {
    refresh()
  }, [
    hands,
    guide.phrase,
    guide.playing,
    guide.mistake,
    guide.hide,
    guide.onlyFirst,
    guide.keys,
    guide.allLabels,
    guide.move,
    guide.rehearsal,
    guide.targets,
    localHands,
    shortcuts,
    style,
    frozen,
    example,
  ])
  useEffect(() => {
    if (full) document.body.classList.add('immersive')
    const escape = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !document.querySelector('.place-popover:popover-open')) {
        setAppearance(false)
        setFull(false)
      }
    }
    window.addEventListener('keydown', escape)
    return () => {
      window.removeEventListener('keydown', escape)
      document.body.classList.remove('immersive')
    }
  }, [full])
  useEffect(() => {
    const surface = ref.current!
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)')
    let lastMove: Move | undefined,
      began = 0
    let ended = false,
      frame = 0,
      model: Model | undefined,
      last = 0,
      rev = -1,
      lastLevels = engine.outputLevels
    const gl = surface.getContext('webgl2', {
      alpha: true,
      antialias: true,
      premultipliedAlpha: true,
      powerPreference: 'low-power',
    })
    const resize = () => {
      const rect = surface.getBoundingClientRect()
      if (rect.width > 0 && rect.height > 0) model?.resize(rect.width, rect.height)
      refresh()
    }
    const observer = new ResizeObserver(resize)
    observer.observe(surface)
    let visible = true,
      covered = false
    const visibility = new IntersectionObserver((entries) => {
      visible = !!entries.at(-1)?.isIntersecting
      if (visible) refresh()
    })
    visibility.observe(surface)
    const coverage = () => {
      const dialog = document.querySelector('dialog[open]')
      const next = !!dialog && !dialog.contains(surface)
      if (covered && !next) refresh()
      covered = next
    }
    const dialogs = new MutationObserver((records) => {
      if (
        records.some(
          (r) =>
            r.target instanceof HTMLDialogElement ||
            [...r.addedNodes, ...r.removedNodes].some((n) => n instanceof HTMLDialogElement),
        )
      )
        coverage()
    })
    dialogs.observe(document.body, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ['open'],
    })
    coverage()
    const loop = (t: number) => {
      if (ended || !model) return
      frame = requestAnimationFrame(loop)
      if (!visible || document.hidden || covered) return
      const { guide, hands } = latest.current
      const changed =
        m.revision !== rev || (m.page === 'mixer' && m.tab === 3 && lastLevels !== engine.outputLevels)
      if (needsPaint.current) dirty.current = t + 350
      else if (changed) dirty.current = t + 260
      if (guide.move !== lastMove) {
        lastMove = guide.move
        began = t
      }
      const active =
        (guide.playing && !guide.still) ||
        m.running ||
        m.tape.playing ||
        m.albumRecording ||
        m.albumPlaying ||
        m.keys.size ||
        m.pulses.size ||
        (guide.move && !reduce.matches)
      if (
        !changed &&
        t > dirty.current &&
        !active &&
        (reduce.matches || !model.ambientFrame?.(t)) &&
        (m.page !== 'tools' || t - last < 1000)
      )
        return
      if (t - last < (active ? 13 : 28)) return
      const s = sceneState(
        guide.move ? { ...guide, began, still: reduce.matches } : guide,
        hands,
        t,
        view.current,
      )
      needsPaint.current = false
      model.update(s, t, clamp((t - last) / 1000, 0.001, 0.1), !!active)
      rev = m.revision
      lastLevels = engine.outputLevels
      last = t
    }
    async function init() {
      if (gl) {
        const { createModel } = await import('./model')
        if (ended) return
        model = createModel(surface, gl, refresh)
      } else {
        setFlat(true)
        model = flatModel(surface)
      }
      renderer.current = model
      resize()
      loop(performance.now())
      setLoading(false)
    }
    void init()
    return () => {
      ended = true
      cancelAnimationFrame(frame)
      observer.disconnect()
      visibility.disconnect()
      dialogs.disconnect()
      model?.destroy()
      renderer.current = undefined
      m.releaseAll()
    }
  }, [])
  function pick(x: number, y: number) {
    const r = ref.current!.getBoundingClientRect()
    return renderer.current?.pick((x - r.left) / r.width, (y - r.top) / r.height) ?? ''
  }
  function press(id: string, pointerId: number, down: boolean, latch = true) {
    if (id === 'line') {
      if (down && !example && !rehearsal) m.press('line')
      return
    }
    const part = byId.get(id)
    if (!part) return
    if (rehearsal) {
      if (id === rehearsal.key) rehearsal.press(down, 'model:' + pointerId)
      return
    }
    if (id === 'display' && example) {
      if (down) panel('example')
      return
    }
    if (part.key !== undefined) m.key(LOW + part.key, 'ptr:' + pointerId, down)
    else if (down) m.press(id)
    else m.release(id, latch)
    refresh()
  }
  // The Shift keydown can belong to a text field or a different window.
  // Borrow the pointer's modifier for this gesture only. A real held or
  // latched Shift on the OP-1 keeps its own release behaviour.
  function pointerShift(shiftKey: boolean) {
    if (!shiftKey || m.shift || m.ctrl) return false
    m.press('shift')
    return true
  }
  function start(e: PointerEvent<HTMLCanvasElement>) {
    if (e.button !== 0) return
    const id = pick(e.clientX, e.clientY)
    e.preventDefault()
    e.currentTarget.focus({ preventScroll: true })
    e.currentTarget.setPointerCapture(e.pointerId)
    const shift = !!id && id !== 'shift' && !rehearsal && !example && pointerShift(e.shiftKey)
    pointers.current.set(e.pointerId, { id, x: e.clientX, y: e.clientY, moving: false, shift })
    press(id, e.pointerId, true)
  }
  const knob = (id: string) => id === 'volume' || /^k[0-3]$/.test(id)
  function move(e: PointerEvent<HTMLCanvasElement>) {
    const p = pointers.current.get(e.pointerId)
    const id = pick(e.clientX, e.clientY)
    if (rehearsal && !p) {
      e.currentTarget.style.cursor = id === rehearsal.key ? 'pointer' : id ? 'default' : 'grab'
      return
    }
    if (!p) {
      if (!id) {
        setTip('')
        e.currentTarget.style.cursor = flat ? 'default' : 'grab'
        return
      }
      const n = byId.get(id)?.key
      const description =
        n === undefined
          ? m.describe(id)
          : label(n + LOW + m.octave * 12, m.kind, true) + '  ·  ' + shortcutKeys[n]
      setTip(knob(id) ? description + '  ·  Drag up or down' : description)
      e.currentTarget.style.cursor = knob(id) ? 'ns-resize' : 'pointer'
    } else {
      const dx = e.clientX - p.x,
        dy = e.clientY - p.y
      if (knob(p.id) && !rehearsal) {
        const index = p.id === 'volume' ? 4 : +p.id[1],
          step = m.browser && index < 4 ? 12 : 4,
          distance = dx - dy,
          // Pointer coordinates can land a fraction of a pixel shy of a
          // detent at non-integer display scales. Avoid losing the final tick.
          n = Math.trunc((distance + Math.sign(distance) * 0.001) / step)
        if (n || Math.hypot(dx, dy) >= 4) p.moving = true
        if (n) {
          m.turn(index, n)
          // Retain the fractional motion across events. A slow drag and
          // one fast drag through the same distance must land on the same row.
          p.x = e.clientX - (distance - n * step)
          p.y = e.clientY
          setTip(
            index === 4
              ? 'Volume ' + m.settings.mix.volume
              : m.dials.labels[index] + '  ' + m.dials.values[index],
          )
        }
      } else if (!p.id && !flat) {
        const v = view.current
        v.yaw = clamp(v.yaw + dx * 0.005, -0.84, 0.84)
        v.pitch = clamp(v.pitch + dy * 0.009, 0, 1.18)
        setTop(false)
        p.x = e.clientX
        p.y = e.clientY
        p.moving = true
        refresh()
      } else if (p.id.startsWith('n') && id.startsWith('n') && id !== p.id) {
        press(p.id, e.pointerId, false)
        p.id = id
        press(p.id, e.pointerId, true)
      }
    }
  }
  function stop(e: PointerEvent<HTMLCanvasElement>) {
    const p = pointers.current.get(e.pointerId)
    if (p) {
      if (!rehearsal && knob(p.id) && !p.moving && e.type === 'pointerup')
        m.clickKnob(p.id === 'volume' ? 4 : +p.id[1])
      press(p.id, e.pointerId, false, e.type === 'pointerup')
      if (p.shift) m.release('shift')
      pointers.current.delete(e.pointerId)
      setTip('')
    }
  }
  const viewMode = () => {
    view.current = top ? { ...baseView } : { pitch: 0.0001, yaw: 0, zoom: 1 }
    setTop(!top)
    refresh()
  }
  const zoom = (d: number) => {
    view.current.zoom = clamp(view.current.zoom + d, 0.7, 1.5)
    refresh()
  }
  useEffect(() => {
    const c = ref.current!
    const wheel = (e: WheelEvent) => {
      const id = pick(e.clientX, e.clientY)
      if (knob(id) && !latest.current.guide.rehearsal) {
        e.preventDefault()
        const shift = !example && pointerShift(e.shiftKey)
        m.turn(id === 'volume' ? 4 : +id[1], -Math.sign(e.deltaY))
        if (shift) m.release('shift')
        refresh()
      } else if (e.ctrlKey) {
        e.preventDefault()
        zoom(e.deltaY > 0 ? -0.05 : 0.05)
      }
    }
    c.addEventListener('wheel', wheel, { passive: false })
    return () => c.removeEventListener('wheel', wheel)
  }, [])
  return (
    <div
      className={
        'instrument ' +
        (full ? 'fullscreen ' : '') +
        (compact ? 'compact ' : '') +
        (latest.current.hands && !style.tips && !flat ? 'with-hands' : '')
      }
      ref={parent}
      data-place={style.place}
      style={backdrop(style.place)}
    >
      <div className="instrument-tools">
        <div className="tools-left">
          {title && <span className="scene-label">{title}</span>}
          {!flat && (
            <button className="frost" onClick={viewMode} title="Switch perspective">
              {top ? <Scan /> : <Box />}
              {top ? 'Top view' : '3D view'}
            </button>
          )}
          <button
            className={'frost notes-btn ' + (style.notes && !shortcuts ? 'selected' : '')}
            aria-label="Notes · Toggle note names"
            aria-pressed={style.notes && !shortcuts}
            title="Show note names on all keys"
            onClick={() => {
              visual({ notes: shortcuts || !style.notes })
              setShortcuts(false)
            }}
          >
            <Music2 />
            Notes
          </button>
          <div className="hand-control">
            <button
              className={'frost ' + (latest.current.hands ? 'selected' : '')}
              aria-pressed={latest.current.hands}
              onClick={() => {
                ;(onHands ?? setLocalHands)(!latest.current.hands)
              }}
            >
              <Hand />
              Hands
            </button>
            <button
              className={'frost hand-options ' + (latest.current.hands ? 'selected' : '')}
              aria-expanded={appearance}
              aria-label="Hand and key appearance"
              title="Hand size, transparency and note labels"
              onClick={() => {
                setAppearance(!appearance)
                if (!appearance) (onHands ?? setLocalHands)(true)
              }}
            >
              <ChevronDown />
            </button>
          </div>
        </div>
        <div className="tools-right">
          <PlaceControl />
          {!guide.move && !rehearsal && <MoveButton />}
          {full && (
            <>
              <button className="frost icon" aria-label="Zoom out" onClick={() => zoom(-0.08)}>
                <ZoomOut />
              </button>
              <button className="frost icon" aria-label="Zoom in" onClick={() => zoom(0.08)}>
                <ZoomIn />
              </button>
            </>
          )}
          <button
            className={'frost icon ' + (shortcuts ? 'selected' : '')}
            hidden={!!rehearsal}
            title="Computer key labels"
            aria-label="Computer key labels"
            aria-pressed={shortcuts}
            onClick={() => {
              setShortcuts(!shortcuts)
              if (!shortcuts && style.notes) visual({ notes: false })
            }}
          >
            <Keyboard />
          </button>
          <button
            className="frost icon"
            aria-label="Reset view"
            title="Reset view"
            onClick={() => {
              view.current = { ...baseView }
              setTop(false)
              refresh()
            }}
          >
            <RotateCcw />
          </button>
          <button
            className="frost icon"
            aria-label={full ? 'Exit full screen' : 'Full screen'}
            hidden={!!rehearsal}
            title="Full screen"
            onClick={() => setFull(!full)}
          >
            {full ? <Minimize /> : <Maximize />}
          </button>
        </div>
      </div>
      {appearance && <HandMenu close={() => setAppearance(false)} />}
      <div className="scene-stage">
        <div className="device-wrap">
          {loading && <div className="loading-device">Preparing your OP-1…</div>}
          <canvas
            className="device"
            ref={ref}
            tabIndex={0}
            aria-label={
              rehearsal
                ? 'OP-1 rehearsal. Hold ' + rehearsal.title + ' on the instrument or use the button below.'
                : 'Playable original OP-1. Use A S D F G for C D E F G. Drag the background to rotate. Drag encoders up or down.'
            }
            onPointerDown={start}
            onPointerMove={move}
            onLostPointerCapture={stop}
            onPointerUp={stop}
            onPointerCancel={stop}
            onPointerLeave={() => setTip('')}
            onContextMenu={(e) => e.preventDefault()}
          />
          <div
            className="assist-keys"
            hidden={!!rehearsal}
            role="toolbar"
            aria-label="Instrument controls. Use arrow keys to move, Enter to play."
          >
            {!rehearsal &&
              parts.map((p, i) => {
                const name =
                  p.key === undefined ? m.describe(p.id) : label(p.key + LOW + m.octave * 12, m.kind, true)
                return (
                  <button
                    key={p.id}
                    aria-label={'Instrument ' + name}
                    tabIndex={focusKey === i ? 0 : -1}
                    onClick={() => {
                      if (knob(p.id) && !rehearsal) {
                        m.clickKnob(p.id === 'volume' ? 4 : +p.id[1])
                        return
                      }
                      press(p.id, 99, true)
                      press(p.id, 99, false)
                    }}
                    onKeyDown={(e) => {
                      if (
                        e.key === 'ArrowLeft' ||
                        e.key === 'ArrowRight' ||
                        e.key === 'Home' ||
                        e.key === 'End'
                      ) {
                        e.preventDefault()
                        const index =
                          e.key === 'Home'
                            ? 0
                            : e.key === 'End'
                              ? parts.length - 1
                              : mod(i + (e.key === 'ArrowLeft' ? -1 : 1), parts.length)
                        setFocusKey(index)
                        e.currentTarget.parentElement?.querySelectorAll('button')[index]?.focus()
                      } else if (knob(p.id) && (e.key === 'ArrowUp' || e.key === 'ArrowDown')) {
                        e.preventDefault()
                        m.turn(p.id === 'volume' ? 4 : +p.id[1], e.key === 'ArrowUp' ? 1 : -1)
                      }
                    }}
                  >
                    {name}
                  </button>
                )
              })}
          </div>
        </div>
        <div className="scene-info">
          {onHelp && !m.browser && (
            <button className="mini-link" onClick={onHelp}>
              <BookOpen />
              Controls
            </button>
          )}
          {!m.ctrl && !m.browser && !guide.move && !rehearsal && m.page === 'input' && (
            <button
              className="mini-link"
              title="Plug in the line loop from Settings → Sampler, or unplug to select the microphone."
              aria-pressed={m.lineIn}
              onClick={() => m.toggleJack()}
            >
              {m.lineIn ? 'Unplug line cable' : 'Plug in line cable'}
            </button>
          )}
          {m.browser && !rehearsal && !example ? (
            <div className="device-chooser">
              <span className="browse-controls">
                <b>{m.browser.type === 'preset' ? 'Engine' : 'Choose'}</b>
                {m.browser.type === 'preset' && <b>Sound</b>}
              </span>
              {m.browser.type !== 'sequence' && <span className="audition-hint">Play keys to listen</span>}
              <button
                className="apply-choice"
                onClick={() => m.confirmMenu()}
                title={'Press ' + controls[m.browser.button] + ' again to select'}
              >
                <Check />
                <strong aria-live="polite">{m.browser.items[m.browser.index]}</strong>
                <kbd>{controls[m.browser.button]}</kbd>
              </button>
              <button aria-label="Cancel selection" onClick={() => m.cancelMenu()}>
                <X />
              </button>
            </div>
          ) : m.ctrl ? (
            <button className="mini-link" onClick={() => m.leaveController()}>
              CTRL · Shift + COM to leave
            </button>
          ) : guide.move ? (
            <div className="screen-mode">
              <button
                className="mini-link"
                onClick={() => tryStep(example ? guide.move : undefined)}
                aria-pressed={example}
                aria-label="Show example screen"
              >
                {example ? 'Example screen' : 'My screen'}
                <RotateCcw />
              </button>
              {example && (
                <button
                  className="mini-link"
                  aria-label="Enlarge example screen"
                  onClick={() => panel('example')}
                >
                  <Scan />
                </button>
              )}
            </div>
          ) : (
            <span>
              {rehearsal?.title ||
                tip ||
                m.message ||
                (m.page === 'input' && m.inputStatus) ||
                (guide.hide ? 'Playing by ear' : flat ? 'Top view' : 'Drag background to rotate')}
            </span>
          )}
          {flat && !guide.move && !m.browser && (
            <span className="mini-link">
              <EyeOff />
              WebGL off
            </span>
          )}
        </div>
      </div>
      {guide.move && <GuideStrip />}
      {review && <HandStudy phrase={playableHands(review)} freeze={frozen} setFreeze={freeze} />}
      {children}
    </div>
  )
}
