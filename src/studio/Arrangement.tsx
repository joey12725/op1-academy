import { HookTape } from './HookTape'
import { encoderColors } from '../instrument/displayProtocol.mjs'
import { SendToTape, TapeSections } from './TapeSections'
import { pieceTakeTarget } from '../lib/pieceSession'
import { addAnswer, withoutLayer, withLiveEnding, endingStart } from './workshop'
import { useEffect, useRef, useState, useSyncExternalStore } from 'react'
import {
  ArrowLeft,
  ArrowRight,
  AudioLines,
  BookOpen,
  Check,
  ChevronDown,
  Copy,
  Disc3,
  Download,
  Eye,
  EyeOff,
  FileAudio,
  FolderOpen,
  Headphones,
  Lightbulb,
  Mic,
  Music2,
  Play,
  Plus,
  Repeat2,
  Save,
  Shuffle,
  Square,
  Trash2,
  Volume2,
  X,
} from 'lucide-react'
import {
  arrange,
  barCount,
  curvePoints,
  demoSource,
  durationOf,
  inferBars,
  makeSection,
  matchLevel,
  moves,
  renderRate,
  sourceLength,
  tempoOf,
  type LoopSource,
  type Plan,
  type Section,
  type Stem,
} from '../audio/arrange'
import { missions } from '../course/arrangement'
import { extractTrack, tapeRange } from '../audio/tape'
import { wave, decode } from '../audio/files'
import { engine } from '../audio/engine'
import { useCapture, getTake, captureError, capture, type Take } from '../audio/record'
import { machine } from '../instrument/machine'
import { read, write, download, mediaStore } from '../lib/storage'
import { getBook, useBook, setBook, progress, type TakeMeta } from '../lib/progress'
import { clamp, timeText } from '../lib/music'
import { transport, useTransport } from '../lib/transport'
import { stopSpeech, tutor } from '../lib/teacher'
import { navigate, notify, ui, useUI, panel, showRecipe, rehearseReturn } from '../lib/ui'
import { Waveform } from '../components/Waveform'
import { DiskButton } from '../components/Op1Disk'
import { fileTypes } from '../components/Attach'
import { Timer } from '../components/Controls'
import { TakePreview, useSavedTake, MediaPlayer } from '../components/Takes'
import {
  changeMission,
  blank,
  tappedBars,
  alignCues,
  plannedCue,
  cueActions,
  applyBorrowedMove,
  setBars,
  sourceKey,
  type Sketch,
} from './workshop'
import { loadWorking, saveWorking, protectWorking } from './resume'
import { lessonById } from '../course/course'
type Entry = { id: string; name: string; date: number }

const fallback = () => blank(demoSource())
const keyFor = (id: string) => 'arrangement:' + id
const readList = () => read<Entry[]>('arrangementIndex', [])
async function takeStem(meta: TakeMeta) {
  const blob = await getTake(meta.id)
  if (!blob) throw new Error('The recording is unavailable in this browser.')
  return { name: meta.name, ...(await decode(engine.start(), blob)) }
}
async function openSource(id: string): Promise<Sketch> {
  if (id === 'demo') return fallback()
  if (id.startsWith('project:')) {
    const existing = await mediaStore<Sketch>(keyFor(id))
    if (!existing) throw new Error('Could not open this local sketch.')
    return existing
  }
  if (id === 'tape') {
    if (machine.tape.recording) throw new Error('Stop recording on Tape first.')
    const reel = await engine.getTape()
    if (!reel) throw new Error('Virtual Tape is not available.')
    const { start, end } = tapeRange(reel)
    const stems = reel.state.regions.flatMap((tr, i) =>
      tr.some((r) => r.start < end && r.end > start)
        ? [
            {
              name: 'Tape ' + (i + 1),
              rate: reel.rate,
              mono: extractTrack(reel, i, start, end),
              gain: reel.state.volumes[i] / 80,
            },
          ]
        : [],
    )
    if (!stems.length || end - start < 0.2)
      throw new Error('Record a few seconds on Tape, then set a loop around your groove.')
    const seconds = end - start
    return blank({
      id,
      name: 'Tape loop',
      bars: inferBars(seconds, machine.tempo),
      seconds,
      start: 0,
      stems,
    })
  }
  const take = getBook().takes.find((t) => t.id === id)
  if (!take || take.performance) throw new Error('Choose a loop or a different recording.')
  if (
    take.band?.home &&
    take.downbeat !== undefined &&
    !take.includesBacking &&
    take.seconds >= take.downbeat + (16 * 60) / take.bpm - 0.12
  ) {
    const blob = await getTake(take.id)
    if (!blob) throw Error('The recording is unavailable in this browser.')
    const { hookLayers } = await import('./hookLayers')
    return changeMission(
      blank(await hookLayers({ meta: take, audio: blob }, take.band.home, engine.start())),
      1,
    )
  }
  const stem = await takeStem(take)
  return blank({ ...fromStems([stem], take.name, take.bpm), id })
}
function fromStems(stems: Stem[], name: string, bpm: number): LoopSource {
  const seconds = sourceLength(stems)
  const bars = inferBars(seconds, bpm)
  const exact = (bars * 240) / bpm
  const close = Math.abs(exact - seconds) < 0.1
  return {
    id: 'file:' + crypto.randomUUID(),
    name: name.slice(0, 72),
    bars,
    seconds: close ? exact : seconds,
    start: 0,
    stems,
  }
}
const names = ['Listen', 'Shape', 'Perform', 'Reflect']
const hue = ['#3388f6', '#fa7447', '#26ad83', '#9774da', '#d7a22f', '#3fa6ae']
const gridShort = (v: number) => v.toFixed(1).replace(/\.0$/, '')
const cloneSections = (v: Section[]) => v.map((s) => ({ ...s, mute: [...s.mute] }))
function Curve({
  sections,
  change,
}: {
  sections: Section[]
  change: (i: number, k: Partial<Section>) => void
}) {
  const [metric, draw] = useState<'energy' | 'tension'>('energy')
  const pointed = curvePoints(sections, metric)
  const path = (m: 'energy' | 'tension') => {
    let gap = true,
      line = ''
    for (const p of curvePoints(sections, m)) {
      if (p.y === undefined) {
        gap = true
        continue
      }
      line += (gap ? 'M' : 'L') + p.x * 800 + ',' + (165 - p.y * 14) + ' '
      gap = false
    }
    return line
  }
  const apply = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!e.currentTarget.hasPointerCapture(e.pointerId)) return
    const r = e.currentTarget.getBoundingClientRect()
    const x = clamp((e.clientX - r.left) / r.width)
    const pos = pointed.reduce((p, c) => (Math.abs(p.x - x) < Math.abs(c.x - x) ? p : c))
    const y = clamp(Math.round((165 - (190 * (e.clientY - r.top)) / r.height) / 14), 0, 10)
    change(pos.i, { [metric]: y })
  }
  return (
    <div className="stack">
      <div className="between wrap">
        <h3>Your energy curve</h3>
        <div className="segmented">
          {(['energy', 'tension'] as const).map((m, i) => (
            <button className={metric === m ? 'selected' : ''} key={m} onClick={() => draw(m)}>
              <i className="key-dot" style={{ background: hue[i] }} />
              {i ? 'Anticipation' : 'Fullness'}
            </button>
          ))}
        </div>
      </div>
      <p className="small">
        {metric === 'energy'
          ? 'How full did each part feel? Listen for busier rhythms, brighter sounds and weight from the low notes.'
          : 'How much were you waiting for the next change? A gap before a return can feel urgent even when it is quiet.'}{' '}
        Draw what you heard or use the sliders.
      </p>
      <div
        className="curve-board"
        onPointerDown={(e) => {
          e.currentTarget.setPointerCapture(e.pointerId)
          apply(e)
        }}
        onPointerMove={apply}
      >
        <svg
          viewBox="0 0 800 190"
          preserveAspectRatio="none"
          aria-label="Listener ratings by section"
          role="img"
        >
          {[25, 60, 95, 130, 165].map((y) => (
            <path d={'M0 ' + y + 'H800'} key={y} stroke="#d9dedf" strokeDasharray="4 5" />
          ))}
          {(['energy', 'tension'] as const).map((m, i) => (
            <g key={m} opacity={m === metric ? 1 : 0.62}>
              <path
                d={path(m)}
                fill="none"
                stroke={hue[i]}
                strokeWidth="4"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </g>
          ))}
        </svg>
        <span className="high">High</span>
        <span className="low">Low</span>
        {(['energy', 'tension'] as const).map((m, i) =>
          curvePoints(sections, m).map((p) => (
            <i
              key={m + p.i}
              style={{
                left: p.x * 100 + '%',
                top: ((165 - (p.y ?? 5) * 14) / 190) * 100 + '%',
                background: p.y === undefined ? '#fff' : hue[i],
                borderColor: hue[i],
                opacity: p.y === undefined && m !== metric ? 0 : p.y === undefined ? 0.42 : 1,
              }}
            />
          )),
        )}
      </div>
      <div className="curve-controls">
        {sections.map((s, i) => (
          <label key={s.id} className="field">
            {s.name} · {s[metric] ?? '—'}
            <input
              aria-label={s.name + ' ' + metric}
              type="range"
              min="0"
              max="10"
              value={s[metric] ?? 5}
              onChange={(e) => change(i, { [metric]: +e.target.value })}
              onClick={(e) => change(i, { [metric]: +e.currentTarget.value })}
            />
          </label>
        ))}
      </div>
      <p className="micro">
        You draw both lines. Neither uses the waveform or measured volume. Try raising the tension while
        removing sounds, with the master level untouched.
      </p>
    </div>
  )
}
function Monitor({
  at,
  sections,
  select,
  selected,
}: {
  at: number
  sections: Section[]
  select?: (i: number) => void
  selected?: number
}) {
  const count = barCount(sections)
  let bar = 1
  return (
    <div className="arrangement-line">
      {sections.map((s, i) => {
        const first = bar
        bar += s.bars
        return (
          <button
            aria-label={s.name + ', bar ' + first + ', ' + s.bars + ' bars'}
            title={s.name + ' · ' + moves[s.move]}
            key={s.id}
            className={selected === i ? 'selected' : ''}
            onClick={() => select?.(i)}
            style={{ flexGrow: s.bars, '--color': hue[i % hue.length] } as React.CSSProperties}
          >
            <span>{s.name || 'Section ' + (i + 1)}</span>
            <small>{s.bars}b</small>
          </button>
        )
      })}
      {at >= 0 && <i style={{ left: clamp(at / count) * 100 + '%' }} />}
    </div>
  )
}
let working: Sketch | undefined
export function Arrangement() {
  const {
    arrangeImport,
    arrangeSource: initialId,
    arrangeMission: initialMission,
    arrangeLesson,
    inspiration,
  } = useUI()
  const [requestId] = useState(initialId)
  const [selectLoop] = useState(initialId === 'choose-loop')
  const [goal] = useState(initialMission)
  const [pendingSource, setPending] = useState(initialMission === 5)
  const carried = useRef(read('arrangementNext', ''))
  const lastSource = useRef<string | undefined>(undefined)
  const previous = useRef<Plan | undefined>(undefined)
  const [more, setMore] = useState(false)
  const [showAll, allCues] = useState(false)
  const [taps, setTaps] = useState<number[]>([])
  const [returnNote, note] = useState('')
  const [loaded, setLoaded] = useState(false)
  const [autoError, showAutoError] = useState('')
  const stageRoot = useRef<HTMLDivElement>(null)
  const [draft, setDraft] = useState<Sketch>(() => working ?? fallback())
  const [stage, setStage] = useState(goal === 5 ? 2 : 0)
  const [chosen, choose] = useState(1)
  const [issue, warn] = useState(''),
    [busy, setBusy] = useState(false)
  const [projects, setProjects] = useState(readList)
  const [mode, setMode] = useState('')
  const [added, setAdded] = useState(false)
  const [deleting, setDeleting] = useState(false)
  const [heard, setHeard] = useState(false)
  const [pos, seek] = useState(-1)
  const [blind, setBlind] = useState<boolean>()
  const [revealed, reveal] = useState(false)
  const [wantPart, setPart] = useState(false)
  const [playingTake, markTake] = useState(false)
  const b = useBook(),
    cap = useCapture(),
    t = useTransport()
  const loadNumber = useRef(0)
  const { source: s, plan: p, version } = draft
  const loopTakes = b.takes.filter((t) => !t.performance)
  const choosing = selectLoop && !loaded
  const tracks = s.stems.length,
    section = p.sections[chosen] ?? p.sections[0],
    total = barCount(p.sections),
    multi = tracks > 1
  const ending = s.hook ? endingStart(p.sections) : undefined
  const location = p.location ?? (s.id === 'tape' ? 'tape' : 'sketch')
  const instrumentBpm = useSyncExternalStore(machine.subscribe, () => machine.tempo)
  useEffect(() => {
    // Reload a saved reel even when this is the first tool used on a new visit.
    if (stage === 2 && location === 'tape') engine.start()
  }, [stage, location])
  const liveBpm = location === 'sketch' ? tempoOf(s) : instrumentBpm
  const hardwareLoop = p.coldSource?.startsWith('hardware:')
  const passInput = useRef<HTMLInputElement>(null)
  const bpm = tempoOf(s),
    secondsPerBar = s.seconds / s.bars
  const mission = missions[p.mission]
  const current = useRef<ReturnType<typeof engine.playBuffer> | undefined>(undefined)
  const frame = useRef(0)
  const active = useRef(true)
  const scoreKey = arrangeLesson ?? useUI.getState().workshop?.id ?? 'arrange-' + p.mission
  const moveTo = (n: number) => {
    setStage(n)
    requestAnimationFrame(() =>
      stageRoot.current?.scrollIntoView({
        behavior: b.preferences.reduceMotion ? 'instant' : 'smooth',
        block: 'nearest',
      }),
    )
  }
  const input = useRef<HTMLInputElement>(null)
  const stop = () => {
    current.current?.stop()
    current.current = undefined
    cancelAnimationFrame(frame.current)
    setMode('')
    seek(-1)
  }
  const update = (patch: Partial<Plan>) => setDraft((d) => ({ ...d, plan: { ...d.plan, ...patch } }))
  const source = (patch: Partial<LoopSource>) => {
    stop()
    setDraft((d) => ({ ...d, source: { ...d.source, ...patch } }))
  }
  const sections = (list: Section[], i = chosen) => {
    stop()
    setHeard(false)
    reveal(false)
    choose(clamp(i, 0, list.length - 1))
    update({ sections: list, cues: alignCues(p, list) })
  }
  const revise = (i: number, patch: Partial<Section>) => {
    const list = p.sections.map((v, k) => (k === i ? { ...v, ...patch } : v))
    if (Object.keys(patch).every((k) => ['name', 'energy', 'tension', 'note'].includes(k)))
      update({ sections: list, cues: alignCues(p, list) })
    else sections(list)
  }
  const modify = (patch: Partial<Section>) => revise(chosen, patch)
  const commit = (next: Sketch, opening = false) => {
    const selected = opening || (selectLoop && !loaded) ? goal : p.mission
    const cold = selected === 5
    const fromSave = next.source.id.startsWith('project:')
    const target =
      selected === undefined || (fromSave && !cold)
        ? next
        : changeMission(next, selected, cold ? '' : inspiration?.prompt || carried.current || p.next)
    if (!cold && (!opening || goal !== undefined)) note(p.next || carried.current)
    if (inspiration && !cold) {
      // Keep the named sketch intact. Borrow onto a working copy.
      if (fromSave) {
        target.source = {
          ...target.source,
          id: 'idea:' + crypto.randomUUID(),
          name: target.source.name + ' · variation',
        }
        target.version = cloneSections(target.plan.sections)
      }
      target.plan = {
        ...target.plan,
        mission: selected ?? target.plan.mission,
        aim: inspiration.prompt.slice(0, 180),
        sections: applyBorrowedMove(target.plan.sections, inspiration.move),
      }
    }
    if (cold) {
      const id = sourceKey(next.source)
      previous.current ??= p
      const used =
        read<string[]>('arrangementSources', []).includes(id) ||
        lastSource.current === id ||
        fromSave ||
        id === 'demo'
      const wait = !!((opening && !requestId) || used)
      target.plan.waiting = wait
      if (!wait) target.plan.coldSource = id
      if (used && !opening) {
        warn('Try a new loop for this pass. You can also play a fresh groove directly on your OP-1.')
        return
      }
      setPending(wait)
    } else setPending(!!target.plan.waiting)
    stop()
    const songLayers =
      ((target.source.hook && target.plan.mission === 1 && !fromSave) ||
        (opening && arrangeLesson && arrangeImport?.id === target.source.id)) &&
      target.source.stems.length > 1
    setStage(target.plan.mission === 5 ? 2 : songLayers ? 1 : 0)
    choose(
      target.plan.mission === 4
        ? target.plan.sections.length - 1
        : Math.min(target.plan.mission === 2 ? 2 : 1, target.plan.sections.length - 1),
    )
    setMore(false)
    setHeard(false)
    setTaps([])
    markTake(false)
    setBlind(undefined)
    setAdded(false)
    setDeleting(false)
    warn('')
    setDraft(target)
    setLoaded(true)
  }
  const selectMission = (mission: number) => {
    if (mission === 5) {
      previous.current = p
      lastSource.current = sourceKey(s)
      setPending(true)
    } else if (p.mission === 5) setPending(false)
    stop()
    setDraft(changeMission(draft, mission))
    setStage(mission === 5 ? 2 : 0)
    setMore(false)
    markTake(false)
    setHeard(false)
    setTaps([])
    choose(mission === 4 ? p.sections.length - 1 : Math.min(mission === 2 ? 2 : 1, p.sections.length - 1))
    allCues(mission === 4)
    ui({ timer: false, showArrangerKeys: false })
    setBook((b) => ({ workTime: { ...b.workTime, ['arrange-' + mission]: 0 } }))
  }
  const load = async (id: string, opening = false) => {
    if (!id) return
    const n = ++loadNumber.current
    setBusy(true)
    warn('')
    try {
      const data = await openSource(id)
      if (
        data.source.hook &&
        !data.source.id.startsWith('project:') &&
        active.current &&
        n === loadNumber.current
      ) {
        await protectWorking()
        if (active.current && n === loadNumber.current) setProjects(readList())
      }
      if (active.current && n === loadNumber.current) commit(data, opening)
    } catch (e) {
      if (n === loadNumber.current) warn(captureError(e))
    } finally {
      if (n === loadNumber.current) setBusy(false)
    }
  }
  useEffect(() => {
    active.current = true
    if (arrangeImport) {
      commit(blank(arrangeImport), true)
      ui({ arrangeImport: undefined })
    } else if (selectLoop) {
      ui({ arrangeSource: undefined })
    } else if (requestId) {
      void load(requestId, true)
      ui({ arrangeSource: undefined })
    } else if (working) commit(working, true)
    else {
      const n = loadNumber.current
      void loadWorking()
        .then((last) => {
          if (!active.current || n !== loadNumber.current) return
          if (last) commit(last, true)
          else if (readList()[0]) void load(readList()[0].id, true)
          else commit(fallback(), true)
        })
        .catch(() => commit(fallback(), true))
    }
    window.addEventListener('stop-players', stop)
    return () => {
      active.current = false
      window.removeEventListener('stop-players', stop)
      stop()
      if (capture.options?.guide === 'New layer' || capture.options?.guide === 'Live arrangement') {
        transport.stop()
        if (capture.recording) void capture.finish()
        else if (capture.mode === 'armed' || capture.mode === 'opening') capture.cancel()
      }
    }
  }, [])
  useEffect(() => {
    if ((loaded || selectLoop) && arrangeImport) {
      ++loadNumber.current
      setBusy(false)
      commit(blank(arrangeImport))
      ui({ arrangeImport: undefined })
    }
  }, [arrangeImport])
  useEffect(() => {
    if (loaded) working = draft
    ui({
      jamContext: {
        mission: mission.title,
        stage: names[stage],
        source: s.name,
        mixed: !multi,
        tracks: s.stems.map((t) => t.name),
        bars: s.bars,
        tempo: stage === 2 ? liveBpm : bpm,
        sections: p.sections,
        aim: p.aim,
        prediction: p.prediction,
        reflection: p.reflection,
        cues: p.cues,
        hidden: p.hidden,
      },
    })
  }, [draft, stage, loaded, liveBpm])
  useEffect(() => {
    if (!loaded) return
    void saveWorking(draft).catch(() => showAutoError('Could not autosave. Download a WAV before leaving.'))
  }, [draft, loaded])
  const save = async (copy = false) => {
    setBusy(true)
    warn('')
    try {
      const id = !copy && s.id.startsWith('project:') ? s.id : 'project:' + crypto.randomUUID()
      const toSave = { ...draft, source: { ...s, id, origin: sourceKey(s) } }
      const index = [{ id, date: Date.now(), name: s.name }, ...readList().filter((v) => v.id !== id)]
      await mediaStore(keyFor(id), toSave)
      if (!write('arrangementIndex', index))
        throw new Error('Storage is full. Download a WAV before leaving.')
      setProjects(index)
      setDraft(toSave)
      notify('Saved sketch and its source audio in this browser.')
    } catch (e) {
      warn(captureError(e))
    } finally {
      setBusy(false)
    }
  }
  const remove = async () => {
    const index = projects.filter((v) => v.id !== s.id)
    await mediaStore(keyFor(s.id), null)
    write('arrangementIndex', index)
    setProjects(index)
    commit(fallback())
  }
  const addPart = (stem: Stem) => {
    if (tracks >= 4) {
      warn('Use up to four layers. Remove a layer first.')
      return
    }
    stop()
    setHeard(false)
    setBlind(undefined)
    reveal(false)
    setDraft((d) => addAnswer(d, stem, chosen))
    setAdded(true)
    setStage(1)
  }
  const importFiles = async (files: File[]) => {
    if (!files.length) return
    setBusy(true)
    warn('')
    try {
      if (files.length > 4 || files.some((f) => f.size > 160e6))
        throw new Error('Choose one to four audio files, each under 160 MB.')
      const c = engine.start()
      const stems: Stem[] = []
      for (const f of files) {
        const data = await decode(c, f)
        if (data.mono.length / data.rate < 0.25 || data.mono.length / data.rate > 361)
          throw new Error('Choose audio between a quarter second and six minutes long.')
        stems.push({ name: f.name.replace(/\.[^.]+$/, '').slice(0, 55), ...data })
      }
      if (!active.current) return
      if (wantPart) addPart(stems[0])
      else
        commit(blank(fromStems(stems, stems.length > 1 ? 'My OP-1 tracks' : stems[0].name, machine.tempo)))
    } catch (e) {
      warn(captureError(e))
    } finally {
      setBusy(false)
    }
  }
  const addTake = async (id: string) => {
    try {
      const meta = b.takes.find((t) => t.id === id)
      if (meta) addPart(await takeStem(meta))
      else if (cap.preview && id === 'latest')
        addPart({ name: cap.preview.meta.name, ...(await decode(engine.start(), cap.preview.audio)) })
    } catch (e) {
      warn(captureError(e))
    }
  }
  const original = () => p.sections.map((v) => ({ ...v, move: 'full' as const, mute: [] }))
  const aVersion = version ?? original()
  const play = (
    label: string,
    list: Section[],
    gain = 1,
    offset = 0,
    end?: number,
    loop = false,
    render?: Float32Array,
  ) => {
    if (mode === label) {
      stop()
      return
    }
    if (cap.busy) return
    stop()
    stopSpeech()
    transport.stop()
    warn('')
    try {
      const data = render ?? arrange(s, list)
      const c = engine.start(),
        buffer = c.createBuffer(1, data.length, renderRate)
      buffer.getChannelData(0).set(data)
      const length = buffer.duration
      const start = c.currentTime
      const until = Math.min(end ?? length, length)
      const out = engine.playBuffer(buffer, { offset, volume: gain, end: until, loop, backing: true })
      current.current = out
      setMode(label)
      if (label === 'Sketch') setHeard(true)
      const step = () => {
        if (current.current !== out) return
        const progress = c.currentTime - start
        seek((offset + (loop ? progress % (until - offset) : progress)) / secondsPerBar)
        frame.current = requestAnimationFrame(step)
      }
      step()
      out.source.addEventListener('ended', () => {
        if (current.current === out) stop()
      })
    } catch (e) {
      warn(captureError(e))
    }
  }
  const compare = (b: boolean) => {
    try {
      const first = arrange(s, aVersion),
        last = arrange(s, p.sections),
        gains = matchLevel(first, last)
      const activeB = blind ? !b : b
      play(
        b ? 'B' : 'A',
        activeB ? p.sections : aVersion,
        gains[activeB ? 1 : 0],
        0,
        undefined,
        false,
        activeB ? last : first,
      )
    } catch (e) {
      warn(captureError(e))
    }
  }
  const startPart = async () => {
    ui({ showArrangerKeys: true })
    if (cap.busy || cap.preview) {
      ui({ modal: 'review', reviewId: undefined })
      return
    }
    if (bpm < 35 || bpm > 260) {
      warn('Adjust the loop’s bar count so the tempo is between 35 and 260 BPM.')
      return
    }
    stop()
    stopSpeech()
    machine.setBpm(bpm)
    if (s.seconds > 120) {
      warn('Choose a shorter loop for the new part, up to two minutes.')
      return
    }
    const bed = arrange(s, [{ ...section, bars: s.bars, move: 'full' }])
    const c = engine.start(),
      buffer = c.createBuffer(1, bed.length, renderRate)
    buffer.getChannelData(0).set(bed)
    if (
      !(await cap.arm({
        lesson: 'jam',
        intent: 'A new reply for ' + s.name,
        guide: 'New layer',
        maxSeconds: 121,
        name: 'Answer to ' + s.name,
        solo: true,
      }))
    )
      return
    if (!active.current) {
      cap.cancel()
      return
    }
    transport.start({
      mode: 'jam',
      phrase: { kind: machine.kind, hits: [], beats: s.bars * 4 },
      bpm,
      count: 4,
      click: false,
      onStart: () => {
        cap.begin()
        const out = engine.playBuffer(buffer, { backing: true })
        current.current = out
        setMode('Overdub')
        out.source.addEventListener('ended', () => {
          if (current.current === out) stop()
        })
      },
      onEnd: async () => {
        stop()
        const part = await cap.finish()
        if (!part || !active.current) return
        try {
          addPart({ name: 'New answer', ...(await decode(engine.start(), part.audio)) })
        } catch (e) {
          warn(captureError(e))
        }
      },
    })
  }
  const isLive = cap.options?.guide === 'Live arrangement'
  const link = p.coldSource ?? (s.hook ? sourceKey(s) + ':' + s.hook.low : sourceKey(s))
  const pendingName = useRef<{ id: string; name: string } | undefined>(undefined)
  const [logging, setLogging] = useState(false)
  const importPass = async (file?: File) => {
    if (!file || busy || cap.busy || cap.preview) return
    stop()
    transport.stop()
    stopSpeech()
    warn('')
    setBusy(true)
    try {
      await cap.importAudio(
        file,
        file.name.replace(/\.[^.]+$/, ''),
        arrangeLesson ?? 'jam',
        arrangeLesson ? lessonById(arrangeLesson).project : undefined,
        { link, hardware: location === 'hardware', intent: p.aim || mission.title },
      )
      if (!active.current || !cap.preview) return
      update({ lastPerformance: capture.preview?.meta.id, peeked: p.peeked || !p.hidden })
      markTake(false)
      moveTo(3)
    } catch (e) {
      warn(captureError(e))
    } finally {
      setBusy(false)
    }
  }
  const wasLive = useRef(false)
  // A queued loop, rewind or speed change moves Tape independently of
  // the count-in clock. Use its actual head, relative to the print.
  const reel = machine.tape
  const tapeStart = reel.form?.parts[0]?.start ?? (reel.loop ? reel.inPoint : 0)
  const liveBeat =
    location === 'tape' && t.beat >= 0 && isLive
      ? Math.max(0, ((reel.position - tapeStart) * (reel.form?.bpm ?? liveBpm)) / 60)
      : t.beat
  const liveBar = Math.max(1, Math.floor(liveBeat / 4) + 1)
  const nextCue = plannedCue(p, liveBar)
  const endLive = () => {
    stop()
    transport.stop()
    if (location === 'tape' && machine.tape.playing) machine.stopTape()
    if (cap.recording) void cap.finish()
    else if (cap.mode === 'armed' || cap.mode === 'opening') cap.cancel()
  }
  const direct = async () => {
    const bpm = liveBpm
    if (cap.busy || cap.preview) {
      panel('review')
      return
    }
    if (bpm < 35 || bpm > 260) {
      warn('Choose a bar count that puts this loop between 35 and 260 BPM.')
      return
    }
    stop()
    stopSpeech()
    transport.stop()
    warn('')
    const sketch = location === 'sketch',
      onTape = location === 'tape'
    if (!sketch && !onTape && !b.preferences.audioId) {
      warn('Choose a USB or line input in Connect so the browser can hear the real OP-1.')
      return
    }
    if (onTape && !machine.tape.regions.some((r) => r.length)) {
      try {
        await engine.tapeLayout()
      } catch (e) {
        warn(captureError(e))
        return
      }
      if (!active.current || cap.busy) return
      if (!machine.tape.regions.some((r) => r.length)) {
        warn('Record on virtual Tape first, or choose the sketch as your backing.')
        return
      }
    }
    const c = engine.start()
    let track: AudioBuffer | undefined
    if (onTape) {
      if (machine.tape.recording) {
        warn('Stop the overdub on virtual Tape before starting a performance.')
        return
      }
      if (machine.tape.playing) machine.stopTape()
      if (!machine.isTape) machine.tap('tape')
    }
    if (sketch) {
      try {
        const mono = arrange(s, p.sections)
        track = c.createBuffer(1, mono.length, renderRate)
        track.getChannelData(0).set(mono)
      } catch (e) {
        warn(captureError(e))
        return
      }
    }
    if (sketch) machine.setBpm(bpm)
    ui({ showArrangerKeys: location !== 'hardware', timer: true })
    const lesson = arrangeLesson ?? 'jam'
    const ok = await cap.arm({
      lesson,
      project: arrangeLesson ? lessonById(arrangeLesson).project : undefined,
      intent: p.aim || mission.title,
      guide: 'Live arrangement',
      arrangement: link,
      maxSeconds: 120,
      source: b.preferences.audioId,
      includeBacking: sketch || onTape,
      mixTape: onTape,
      tempo: bpm,
      name: (hardwareLoop ? 'My OP-1' : s.name) + ' · performance',
    })
    if (!ok) return
    if (!active.current) {
      cap.cancel()
      return
    }
    if (!p.hidden) update({ peeked: true })
    const printed =
      onTape &&
      reel.loop &&
      reel.form &&
      Math.abs(reel.inPoint - tapeStart) < 0.001 &&
      Math.abs(reel.outPoint - reel.form.parts.at(-1)!.end) < 0.001 &&
      reel.speed === 1 &&
      !reel.reverse &&
      !reel.manual
    const beats = Math.min(
      (120 * bpm) / 60,
      sketch ? total * 4 : printed ? ((reel.outPoint - tapeStart) * bpm) / 60 : Infinity,
    )
    transport.start({
      mode: 'jam',
      phrase: { kind: machine.kind, hits: [], beats },
      bpm,
      count: 4,
      click: false,
      onStart: () => {
        cap.begin()
        if (track) {
          current.current = engine.playBuffer(track, { backing: true })
          setMode('Live')
        }
        if (onTape) {
          engine.setTape({ position: machine.tape.loop ? machine.tape.inPoint : 0 })
          machine.playTape()
        }
      },
      onEnd: endLive,
    })
  }
  useEffect(() => {
    if (!isLive && wasLive.current) {
      stop()
      transport.stop()
      if (location === 'tape' && machine.tape.playing) machine.stopTape()
      if (cap.preview?.meta.guide === 'Live arrangement') {
        update({ lastPerformance: cap.preview.meta.id })
        markTake(false)
        moveTo(3)
      }
    }
    if (isLive && !wasLive.current)
      requestAnimationFrame(() =>
        stageRoot.current
          ?.closest('.practice-board')
          ?.scrollIntoView({ block: 'center', behavior: 'instant' }),
      )
    wasLive.current = isLive
  }, [isLive])
  const performances = b.takes.filter(
    (v) => (v.guide === 'Live arrangement' || v.guide === 'OP-1 Album') && v.arrangement === link,
  )
  const audition = performances.find((v) => v.id === p.lastPerformance) ?? performances[0]
  const { take: recent } = useSavedTake(audition)
  const recording =
    cap.preview &&
    ['Live arrangement', 'OP-1 Album'].includes(cap.preview.meta.guide) &&
    cap.preview.meta.arrangement === link
      ? cap.preview
      : recent
  const cold = p.mission === 5
  const changedBar = barCount(p.sections.slice(0, 1)) + 1
  const removed = s.hook
    ? p.sections[1]?.mute.find((i) => !p.sections[0].mute.includes(i) && !p.sections[2]?.mute.includes(i))
    : undefined
  const rehearse = () => {
    stop()
    rehearseReturn(s, arrangeLesson, removed)
  }
  const dropLayer = (i: number) => {
    const absent = p.sections[0].mute.filter((n) => p.sections[1].mute.includes(n))
    const color = encoderColors[i]
    const list = p.sections.map((v, j) =>
      j === 1
        ? { ...v, mute: [...new Set([...absent, i])], move: 'full' as const }
        : j === 2
          ? { ...v, mute: v.mute.filter((n) => n !== i) }
          : v,
    )
    sections(list, 1)
    update({
      cues: p.cues.map((c, j) =>
        j === 1
          ? {
              ...c,
              text: s.hook
                ? 'Mixer T1 · ' + color + ' down · ' + s.stems[i].name
                : 'Leave out ' + s.stems[i].name,
            }
          : j === 2
            ? {
                ...c,
                text: s.hook
                  ? 'Mixer T1 · restore ' + color + ' · ' + s.stems[i].name
                  : 'Return with ' + s.stems[i].name,
              }
            : c,
      ),
    })
  }
  const simpleMove = (move: Section['move'], amount = 1) => {
    const i = Math.min(1, p.sections.length - 1)
    revise(i, { move, amount })
    choose(i)
    if (move === 'gap')
      update({
        cues: p.cues.map((c, j) =>
          j === 1
            ? { ...c, text: 'Count through the last ' + amount + ' ' + (amount === 1 ? 'beat' : 'beats') }
            : j === 2
              ? { ...c, text: 'Play a low note on one' }
              : c,
        ),
      })
  }
  const addBarTap = () => {
    const tapped = [...taps, performance.now()].slice(-9)
    const bars = tappedBars(tapped, s.seconds)
    setTaps(tapped)
    if (bars) setDraft((d) => setBars(d, bars))
  }
  const log = async () => {
    if (logging || cap.busy) return
    let savedNow = false
    if (recording && recording === cap.preview) {
      setLogging(true)
      const target = pieceTakeTarget()
      const saved = await cap.keep(
        pendingName.current?.id === recording.meta.id ? pendingName.current.name : undefined,
      )
      if (saved) target?.(saved.id)
      if (!active.current) return
      setLogging(false)
      if (!saved) {
        warn(cap.error || 'Your recording could not be saved. Save it before logging this attempt.')
        return
      }
      savedNow = true
    }
    const prior = read<string[]>('arrangementSources', [])
    const fresh = !!p.coldSource && !prior.includes(link)
    const attempts = [
      ...p.attempts,
      {
        at: Date.now(),
        source: hardwareLoop ? 'My OP-1' : s.name,
        mission: p.mission,
        hinted: !!p.peeked || !p.hidden,
        note: p.reflection,
        turn: p.turn,
        action: p.action,
        takeId: recording?.meta.id,
      },
    ]
    const plan = { ...p, attempts }
    update({ attempts })
    write('arrangementSources', [...new Set([...prior, link])])
    write('arrangementNext', p.next)
    carried.current = p.next
    if (
      cold &&
      fresh &&
      !p.peeked &&
      p.hidden &&
      p.turn?.trim() &&
      p.action?.trim() &&
      (recording?.meta.source === 'input' ||
        (recording?.meta.source === 'file' && recording.meta.guide === 'OP-1 Album')) &&
      recording.meta.seconds >= 60 &&
      location === 'hardware'
    ) {
      progress('p6-9', { transfer: Date.now() })
      notify('Saved a performance on a new loop without cues.')
    } else
      notify(
        savedNow
          ? 'Performance saved in My takes and linked to your attempt.'
          : 'Reflection logged. You can return to this sketch in Jam.',
      )
    return plan
  }
  const finishLesson = async () => {
    if (!arrangeLesson) return
    const plan = await log()
    if (!plan || !active.current) return
    // Leaving the tool can unmount it before its autosave effect runs.
    try {
      working = { ...draft, plan }
      await saveWorking(working)
    } catch {
      warn('Could not save this sketch. Free some browser storage before leaving.')
      return
    }
    if (!active.current) return
    progress(arrangeLesson, { finished: Date.now(), reflection: p.reflection })
    setBook((b) => ({
      practices: b.practices + 1,
      lastSession: arrangeLesson,
      drafts: { ...b.drafts, [arrangeLesson]: p.next },
    }))
    navigate('course')
  }
  const bounce = async (kind: 'wav' | 'take' | 'coach') => {
    warn('')
    try {
      const data = arrange(s, p.sections)
      const audio = wave([data], renderRate)
      if (kind === 'wav') {
        download(audio, (s.name || 'My arrangement') + '.wav')
        return
      }
      if (cap.preview) {
        warn('Save or discard the current preview before making a new one.')
        return
      }
      await cap.importAudio(audio, s.name + ' · sketch', 'jam')
      if (cap.preview) {
        Object.assign((cap.preview as Take).meta, {
          bpm: Math.round(bpm),
          intent: p.aim || mission.title,
          source: 'arrangement',
          guide: 'Arrangement sketch',
          device: 'Studio sketch',
        })
      }
      if (kind === 'coach') {
        tutor({
          draft:
            'Listen to the changes in this arrangement. ' +
            (p.aim ? 'I wanted ' + p.aim + '. ' : '') +
            'Where do you hear the strongest change, and what could I try on the OP-1?',
        })
        ui({ modal: 'review', reviewId: undefined })
      } else {
        const link = pieceTakeTarget()
        const saved = await cap.keep()
        if (!saved) warn(cap.error || 'Save failed. Your preview is still available.')
        else
          notify(
            link?.(saved.id)
              ? 'Arrangement saved to My takes and linked to your piece.'
              : 'Arrangement saved to My takes.',
          )
      }
    } catch (e) {
      warn(captureError(e))
    }
  }
  const firstBar = barCount(p.sections.slice(0, chosen))
  const go = (n: number) => {
    stop()
    if (n === 2 && ending) {
      allCues(true)
      ui({ showArrangerKeys: location !== 'hardware' })
    }
    if (p.mission === 5 && n < 2) update({ peeked: true })
    moveTo(n)
  }
  const length = durationOf(s, p.sections)
  const whole = s.stems[0].mono.length / s.stems[0].rate
  const oldSource = projects.some((t) => t.id === s.id)
  const originalLoop = () => play('Original loop', [makeSection('Loop', s.bars)], 1, 0, undefined, true)
  const listenButton = (name: string, fn: () => void, title = name) => (
    <button className={'btn small ' + (name === mode ? 'ink' : 'outline')} onClick={fn}>
      {name === mode ? (
        <>
          <Square />
          Stop
        </>
      ) : (
        <>
          <Play />
          {title}
        </>
      )}
    </button>
  )
  const changeOrder = (amount: number) => {
    const to = clamp(chosen + amount, 0, p.sections.length - 1)
    const list = [...p.sections]
    list.splice(to, 0, ...list.splice(chosen, 1))
    sections(list, to)
  }
  const removeLayer = (i: number) => {
    stop()
    setHeard(false)
    setBlind(undefined)
    reveal(false)
    setAdded(false)
    setDraft((d) => withoutLayer(d, i))
  }
  const partControls = (
    <div className="stack">
      <p className="small">
        Put on headphones and play a reply over one pass. Your part starts in this section. You can also add
        a saved part.
      </p>
      <div className="row wrap">
        <button className="btn small ink" disabled={cap.busy || !!cap.preview} onClick={startPart}>
          <Mic />
          Record answer
        </button>
        <button
          className="chip"
          onClick={() => {
            setPart(true)
            input.current!.multiple = false
            input.current?.click()
          }}
        >
          Load part
        </button>
        {(b.takes.length > 0 || cap.preview) && (
          <select aria-label="Add a recorded part" value="" onChange={(e) => addTake(e.target.value)}>
            <option disabled value="">
              Choose a take…
            </option>
            {cap.preview && <option value="latest">Unsaved take</option>}
            {b.takes.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name}
              </option>
            ))}
          </select>
        )}
      </div>
      <p className="micro">
        Four beats count you in. The source is{' '}
        {b.preferences.audioId ? 'your selected audio input' : 'the virtual OP-1'}. Save or discard any open
        preview before recording again.
      </p>
    </div>
  )
  const cueLabels = ['Start', 'Leave', 'Return', 'End']
  const adjust = (i: number, change: Partial<Plan['cues'][number]>) =>
    update({ cues: p.cues.map((cue, j) => (i === j ? { ...cue, ...change } : cue)) })
  const sources = (
    <>
      {' '}
      <div className="between wrap">
        <div>
          <div className="eyebrow">Arrangement workshop</div>
          <h2>Beyond the loop</h2>
        </div>
        <Timer id={scoreKey} />
      </div>
      <div className="row wrap">
        <select
          disabled={busy}
          className="sketch-choose"
          aria-label="Arrangement source"
          value=""
          onChange={(e) => void load(e.target.value)}
        >
          <option value="" disabled>
            Open a loop or sketch…
          </option>
          {projects.length > 0 && (
            <optgroup label="Saved sketches">
              {projects.map((v) => (
                <option value={v.id} key={v.id}>
                  {v.name}
                </option>
              ))}
            </optgroup>
          )}
          <optgroup label="Studio">
            <option value="demo">Pocket study · four parts</option>
            <option value="tape">My virtual Tape</option>
          </optgroup>
          {loopTakes.length > 0 && (
            <optgroup label="My takes">
              {loopTakes.map((v) => (
                <option key={v.id} value={v.id}>
                  {v.name}
                </option>
              ))}
            </optgroup>
          )}
        </select>
        <button
          className="chip"
          disabled={busy}
          onClick={() => {
            setPart(false)
            input.current!.multiple = true
            input.current?.click()
          }}
        >
          <FolderOpen />
          Import loop or stems
        </button>
        <DiskButton disabled={busy} />
        <input
          hidden
          ref={input}
          aria-label="Import arrangement audio"
          type="file"
          multiple
          accept={fileTypes}
          onChange={(e) => {
            void importFiles([...(e.target.files ?? [])])
            e.target.value = ''
          }}
        />
        {!choosing && (
          <button className="chip" disabled={busy} onClick={() => save()}>
            <Save />
            Save sketch
          </button>
        )}
        {!choosing && oldSource && (
          <>
            <button
              className="icon"
              title="Save as a copy"
              aria-label="Save as a copy"
              onClick={() => save(true)}
            >
              <Copy />
            </button>
            <button
              className="icon"
              aria-label="Remove sketch"
              title="Remove sketch"
              onClick={() => setDeleting(!deleting)}
            >
              <Trash2 />
            </button>
          </>
        )}
      </div>
      {deleting && (
        <div className="row wrap small">
          Delete this saved sketch and its own audio copies?
          <button className="btn small danger" onClick={remove}>
            Delete sketch
          </button>
          <button className="chip" onClick={() => setDeleting(false)}>
            Cancel
          </button>
        </div>
      )}
      {busy && (
        <p role="status" className="small">
          Opening audio…
        </p>
      )}
      {(issue || autoError) && (
        <p className="error-message" role="alert">
          {issue || autoError}
        </p>
      )}
    </>
  )
  if (choosing)
    return (
      <div className="stack arrange-lab">
        {sources}
        <div className="tool-inset stack">
          <h3>Choose your own loop</h3>
          <p>
            Open a sketch, your virtual Tape or a recording above. You can also import audio from your OP-1.
          </p>
          <p>{inspiration?.prompt}</p>
        </div>
      </div>
    )
  return (
    <div className={'stack arrange-lab' + (isLive ? ' performing' : '')}>
      {sources}
      {hardwareLoop && stage >= 2 ? (
        <div className="arrange-identity between wrap">
          <strong>My OP-1 performance</strong>
          <span className="mono">{gridShort(liveBpm)} BPM</span>
        </div>
      ) : (
        <div className="arrange-identity between wrap">
          <input
            aria-label="Sketch name"
            value={s.name}
            maxLength={72}
            onChange={(e) => source({ name: e.target.value })}
          />
          <span className="mono">
            {s.bars} bars · {gridShort(bpm)} BPM · {gridShort(s.seconds)} s
          </span>
        </div>
      )}
      <label className="row wrap small">
        20-minute mission
        <select
          value={p.mission}
          aria-label="Arrangement mission"
          onChange={(e) => selectMission(+e.target.value)}
        >
          {missions.map((m, i) => (
            <option key={i} value={i}>
              {i + 1}. {m.title}
            </option>
          ))}
        </select>
      </label>
      <div className="arrange-stages" ref={stageRoot}>
        {names.map((v, i) => (
          <button
            disabled={isLive || pendingSource}
            aria-current={stage === i ? 'step' : undefined}
            className={stage === i ? 'active' : ''}
            key={v}
            onClick={() => go(i)}
          >
            {v}
            <small>{[3, 4, 11, 2][i]} min</small>
          </button>
        ))}
      </div>
      {initialMission !== undefined && arrangeLesson && (
        <p className="micro">
          Part of {lessonById(arrangeLesson).title} · finish the session after listening back.
        </p>
      )}
      {pendingSource && (
        <div className="tool-inset stack">
          <h3>Pick a different loop</h3>
          <p>Choose a new source above. You get one reminder. Start, turn, return, end.</p>
          <button
            className="chip"
            onClick={() => {
              setPending(false)
              update({
                location: 'hardware',
                waiting: false,
                coldSource: 'hardware:' + crypto.randomUUID(),
              })
            }}
          >
            I have a fresh loop on my OP-1
          </button>
        </div>
      )}
      {stage === 0 && (
        <>
          <p>{mission.question}</p>
          {inspiration && (
            <div className="studio-hint">
              <Lightbulb />
              <p>{inspiration.prompt}</p>
            </div>
          )}
          {!inspiration && returnNote && <p className="small">Your previous idea · {returnNote}</p>}
          <div className="row wrap">
            {listenButton('Original loop', originalLoop, 'Loop the original')}
            {!cold && (
              <button className="chip" disabled={busy || !loaded || cap.busy} onClick={rehearse}>
                <Play />
                Play the return
              </button>
            )}
            <span className="micro">
              {multi ? tracks + ' separate layers' : 'One mixed recording · parts cannot be separated'}
            </span>
          </div>
          <label className="field">
            My prediction
            <textarea
              rows={2}
              maxLength={500}
              value={p.prediction}
              onChange={(e) => update({ prediction: e.target.value })}
              placeholder="If I leave the bass out for one bar, I think…"
            />
          </label>
          <details>
            <summary>Find the loop edges and count the bars</summary>
            <div className="stack">
              <p className="small">
                Count “1 2 3 4” with the music. That is one bar. Tap the button each time you reach one
                again.
              </p>
              <div className="row wrap">
                <button className="chip" onClick={addBarTap}>
                  Tap one · {taps.length}
                </button>
                <button className="text-link" onClick={() => setTaps([])}>
                  Reset taps
                </button>
                <span className="micro">
                  {taps.length >= 2
                    ? s.bars + ' bars estimated · ' + gridShort(bpm) + ' BPM'
                    : 'Try three taps before adjusting the count.'}
                </span>
              </div>
              <Waveform
                mono={s.stems[0].mono}
                start={s.start / whole}
                end={Math.min(1, (s.start + s.seconds) / whole)}
                playhead={pos < 0 ? undefined : (s.start + pos * secondsPerBar) / whole}
                onMove={(r) => {
                  if ((r.end - r.start) * whole > 0.2)
                    source({ start: r.start * whole, seconds: (r.end - r.start) * whole })
                }}
              />
              <div className="row wrap">
                <label className="row small">
                  Loop length
                  <select
                    aria-label="Beats grouped into bars"
                    value={s.bars}
                    onChange={(e) => {
                      const bars = +e.target.value
                      stop()
                      setHeard(false)
                      setDraft((d) => setBars(d, bars))
                    }}
                  >
                    {Array.from({ length: 32 }, (_, i) => (
                      <option value={i + 1} key={i}>
                        {i + 1} bars
                      </option>
                    ))}
                  </select>
                </label>
                <button
                  className="chip"
                  onClick={() => source({ seconds: (240 * s.bars) / machine.tempo })}
                >
                  Fit {machine.tempo} BPM
                </button>
                <button
                  className="text-link"
                  onClick={() => source({ start: 0, seconds: sourceLength(s.stems) })}
                >
                  Full file
                </button>
              </div>
              <p className="micro">
                Drag the waveform edges to set a loop. This view shows the first layer. Set how many
                four-beat bars you hear. Fit adjusts the end point and leaves the pitch unchanged. It adds
                silence if needed.
              </p>
            </div>
          </details>
          {multi && (
            <div className="row wrap">
              {s.stems.map((stem, k) => (
                <button
                  className={'chip ' + (mode === 'Solo ' + k ? 'on' : '')}
                  key={k}
                  onClick={() =>
                    play(
                      'Solo ' + k,
                      [
                        {
                          ...makeSection('Solo', s.bars),
                          mute: s.stems.map((_, i) => i).filter((i) => i !== k),
                        },
                      ],
                      1,
                      0,
                      undefined,
                      true,
                    )
                  }
                >
                  <Headphones />
                  {stem.name}
                </button>
              ))}
            </div>
          )}
          <label className="field">
            Where do I want the high point?
            <input
              value={p.aim}
              maxLength={180}
              onChange={(e) => update({ aim: e.target.value })}
              placeholder="When the low notes return after the break"
            />
          </label>
          <button className="btn ink" onClick={() => go(1)}>
            Change one thing
            <ArrowRight />
          </button>
        </>
      )}
      {stage === 1 && (
        <>
          <div className="studio-hint">
            <Lightbulb />
            <p>
              {s.hook && p.mission === 1 && p.sections.length >= 3
                ? 'Hear all the parts once. Take one away at bar ' +
                  changedBar +
                  ' and bring it back at bar ' +
                  (changedBar + p.sections[1].bars) +
                  '. Which sound do you miss most?'
                : multi
                  ? mission.tryIt
                  : mission.mixed}
            </p>
          </div>
          {p.mission === 0 && !multi ? (
            <div className="row wrap">
              {[0.5, 1, 2, 4].map((amount) => (
                <button
                  key={amount}
                  className={
                    'chip ' +
                    (p.sections[1]?.move === 'intro' && p.sections[1].amount === amount ? 'on' : '')
                  }
                  onClick={() => simpleMove('intro', amount)}
                >
                  Loop {amount} {amount === 1 ? 'beat' : 'beats'}
                </button>
              ))}
            </div>
          ) : p.mission < 2 && p.sections.length >= 3 ? (
            <div className="stack">
              {s.hook && (
                <div className="row wrap">
                  {listenButton(
                    'All parts',
                    () => play('All parts', [makeSection('Together', s.bars)]),
                    'Hear all parts',
                  )}
                  <span className="small">Your four bars · {tracks} separate layers</span>
                </div>
              )}
              <b>
                {multi
                  ? 'Which part leaves at bar ' + changedBar + '?'
                  : 'How much space before the return?'}
              </b>
              <div className="row wrap">
                {multi
                  ? s.stems.map((stem, i) => (
                      <button
                        key={i}
                        className={'chip ' + (p.sections[1].mute.includes(i) ? 'on' : '')}
                        onClick={() => dropLayer(i)}
                      >
                        {stem.name}
                      </button>
                    ))
                  : [0.5, 1, 2, 4].map((amount) => (
                      <button
                        key={amount}
                        className={
                          'chip ' +
                          (p.sections[1].move === 'gap' && p.sections[1].amount === amount ? 'on' : '')
                        }
                        onClick={() => simpleMove('gap', amount)}
                      >
                        {amount} {amount === 1 ? 'beat' : 'beats'}
                      </button>
                    ))}
              </div>
              {removed !== undefined && p.mission === 1 && (
                <div className="row wrap">
                  <button className="chip" disabled={busy || !loaded || cap.busy} onClick={rehearse}>
                    <Play />
                    Play the return
                  </button>
                  <span className="small">Rehearse without {s.stems[removed]?.name} in the middle.</span>
                </div>
              )}
              {s.hook &&
                p.mission === 1 &&
                p.sections.length === 3 &&
                p.sections[1].mute.length > 0 &&
                !p.sections.some((v) => v.liveEnding) && (
                  <div className="stack tool-inset">
                    <b>Want to play a different ending?</b>
                    <p className="small">
                      Keep the return. Add {s.bars} more bars with the recorded hook out. Play it once more
                      yourself and change just the last note.
                    </p>
                    <button
                      className="chip"
                      onClick={() => {
                        const next = withLiveEnding(p, s.bars)
                        sections(next.sections, next.sections.length - 1)
                        update({ cues: next.cues })
                        allCues(true)
                      }}
                    >
                      Make room for my ending
                    </button>
                  </div>
                )}
              {ending && (
                <p className="small">
                  From bar {ending}, the recorded hook leaves space for your ending. Play it in Perform.
                </p>
              )}
            </div>
          ) : p.mission === 3 ? (
            <div className="row wrap">
              <button className="chip" onClick={() => simpleMove('thin')}>
                Thin the low end
              </button>
              <button className="chip" onClick={() => simpleMove('repeat', 0.5)}>
                Quicken the last beat
              </button>
              <button className="chip" onClick={() => simpleMove('gap', 2)}>
                Leave two beats
              </button>
            </div>
          ) : p.mission === 2 ? (
            <div className="tool-inset stack answer-layer">
              {added && (
                <p className="small success" role="status">
                  Answer added. Hear the earlier version with A, then the new answer with B.
                </p>
              )}
              {tracks < 4 ? (
                <>
                  <label className="small row wrap">
                    Add the answer to
                    <select
                      value={chosen}
                      aria-label="Answer section"
                      onChange={(e) => choose(+e.target.value)}
                      disabled={cap.busy || busy}
                    >
                      {p.sections.map((v, i) => (
                        <option value={i} key={v.id}>
                          {v.name} · bar {barCount(p.sections.slice(0, i)) + 1}
                        </option>
                      ))}
                    </select>
                  </label>
                  {partControls}
                </>
              ) : (
                !added && (
                  <>
                    <p className="small">
                      All four tracks are in use. Make room by leaving one out of this sketch. The source
                      recordings stay untouched.
                    </p>
                    <div className="row wrap">
                      {s.stems.map((stem, i) => (
                        <button key={i} className="chip" onClick={() => removeLayer(i)}>
                          Leave out {stem.name}
                        </button>
                      ))}
                    </div>
                  </>
                )
              )}
            </div>
          ) : p.mission === 4 ? (
            <div className="row wrap">
              <button className="chip" onClick={() => revise(p.sections.length - 1, { move: 'full' })}>
                Hard stop
              </button>
              <button className="chip" onClick={() => revise(p.sections.length - 1, { move: 'tail' })}>
                Echo tail
              </button>
            </div>
          ) : null}
          <div className="between wrap">
            <h3>
              {total} bars · {timeText(length)}
            </h3>
            <div className="row wrap">
              {listenButton('Sketch', () => play('Sketch', p.sections), 'Play sketch')}
              <button
                className="chip"
                onClick={() =>
                  play(
                    'Join',
                    p.sections,
                    1,
                    Math.max(0, firstBar - 1) * secondsPerBar,
                    (firstBar + 1) * secondsPerBar,
                    true,
                  )
                }
              >
                <Repeat2 />
                {mode === 'Join' ? 'Stop repeat' : chosen ? 'Loop the join' : 'Loop bar one'}
              </button>
            </div>
          </div>
          <Monitor sections={p.sections} selected={chosen} select={choose} at={pos} />
          <div className="row wrap">
            <button
              className="btn small ink"
              onClick={() => {
                if (p.sections.length > 2) choose(2)
                go(2)
              }}
            >
              Rehearse &amp; perform
              <ArrowRight />
            </button>
            <button className="chip" aria-expanded={more} onClick={() => setMore(!more)}>
              {more ? 'Hide edits' : 'More edits'}
              <ChevronDown />
            </button>
          </div>
          {more && (
            <>
              <div className="row wrap section-actions">
                <button
                  className="chip"
                  disabled={p.sections.length >= 12}
                  onClick={() =>
                    sections(
                      [...p.sections, makeSection(String.fromCharCode(65 + p.sections.length), s.bars)],
                      p.sections.length,
                    )
                  }
                >
                  <Plus />
                  Add section
                </button>
                <button
                  className="chip"
                  disabled={p.sections.length >= 12}
                  onClick={() => {
                    const list = cloneSections(p.sections)
                    list.splice(chosen + 1, 0, {
                      ...section,
                      id: crypto.randomUUID(),
                      name: section.name + ' 2',
                    })
                    sections(list, chosen + 1)
                  }}
                >
                  <Copy />
                  Duplicate
                </button>
                <button
                  aria-label="Move section left"
                  title="Move left"
                  className="icon"
                  disabled={!chosen}
                  onClick={() => changeOrder(-1)}
                >
                  <ArrowLeft />
                </button>
                <button
                  aria-label="Move section right"
                  title="Move right"
                  className="icon"
                  disabled={chosen === p.sections.length - 1}
                  onClick={() => changeOrder(1)}
                >
                  <ArrowRight />
                </button>
                <button
                  aria-label="Remove section"
                  title="Remove section"
                  className="icon"
                  disabled={p.sections.length < 2}
                  onClick={() => sections(p.sections.filter((_, i) => i !== chosen))}
                >
                  <Trash2 />
                </button>
              </div>
              <div className="tool-inset stack">
                <div className="between wrap">
                  <h3>From bar {firstBar + 1}</h3>
                  <span className="micro">{gridShort(firstBar * secondsPerBar)} s into the sketch</span>
                </div>
                <div className="field-grid">
                  <label className="field">
                    Section name
                    <input
                      type="text"
                      maxLength={32}
                      value={section.name}
                      onChange={(e) => modify({ name: e.target.value })}
                    />
                  </label>
                  <label className="field">
                    Bars
                    <select value={section.bars} onChange={(e) => modify({ bars: +e.target.value })}>
                      {Array.from({ length: 32 }, (_, i) => (
                        <option key={i} value={i + 1}>
                          {i + 1}
                        </option>
                      ))}
                    </select>
                  </label>
                </div>
                <div className="row wrap">
                  <label className="row wrap small">
                    One move
                    <select
                      aria-label="Section move"
                      value={section.move}
                      onChange={(e) => modify({ move: e.target.value as Section['move'] })}
                    >
                      {Object.entries(moves).map(([id, name]) => (
                        <option key={id} value={id}>
                          {name}
                        </option>
                      ))}
                    </select>
                  </label>
                  {['gap', 'repeat', 'intro'].includes(section.move) && (
                    <select
                      aria-label="Move duration"
                      value={section.amount}
                      onChange={(e) => modify({ amount: +e.target.value })}
                    >
                      {[0.25, 0.5, 1, 2, 4].map((n) => (
                        <option value={n} key={n}>
                          {n} {n === 1 ? 'beat' : 'beats'}
                        </option>
                      ))}
                    </select>
                  )}
                </div>
                {multi ? (
                  <>
                    <div className="row wrap">
                      {s.stems.map((stem, i) => (
                        <button
                          className={'chip ' + (section.mute.includes(i) ? '' : 'on')}
                          key={i}
                          aria-pressed={!section.mute.includes(i)}
                          onClick={() =>
                            modify({
                              mute: section.mute.includes(i)
                                ? section.mute.filter((n) => n !== i)
                                : [...section.mute, i],
                            })
                          }
                        >
                          <Volume2 />
                          {stem.name}
                        </button>
                      ))}
                    </div>
                    <p className="micro">
                      Dark buttons sound in this section. Turn off just one part, then listen again. A move
                      applies to all the layers you left on.
                    </p>
                  </>
                ) : (
                  <p className="micro">
                    One recording. Moves affect the whole mix. For independent parts, record a new answer or
                    import separate tracks.
                  </p>
                )}
                {tracks < 4 && p.mission !== 2 && (
                  <details>
                    <summary>Add a newly played part</summary>
                    {partControls}
                  </details>
                )}
                {multi && (
                  <details>
                    <summary>Edit layers</summary>
                    <div className="stack">
                      {s.stems.map((stem, i) => (
                        <div key={i} className="layer-controls">
                          <input
                            aria-label={'Layer ' + (i + 1) + ' name'}
                            maxLength={42}
                            value={stem.name}
                            onChange={(e) =>
                              source({
                                stems: s.stems.map((v, k) =>
                                  i === k ? { ...v, name: e.target.value } : v,
                                ),
                              })
                            }
                          />
                          <label className="row small">
                            Gain
                            <input
                              type="range"
                              min="0"
                              max="1.25"
                              step=".01"
                              value={stem.gain ?? 1}
                              onChange={(e) =>
                                source({
                                  stems: s.stems.map((v, k) =>
                                    i === k ? { ...v, gain: +e.target.value } : v,
                                  ),
                                })
                              }
                            />
                          </label>
                          <button
                            className="icon"
                            title="Remove from sketch"
                            aria-label={'Remove layer ' + (i + 1)}
                            onClick={() => {
                              removeLayer(i)
                            }}
                          >
                            <X />
                          </button>
                        </div>
                      ))}
                    </div>
                  </details>
                )}
                {added && (
                  <p className="small success">
                    Layer added. It’s on in the selected section. Use its name above to bring it in
                    elsewhere.
                  </p>
                )}
              </div>
            </>
          )}
          <div className="row wrap">
            <button
              className="chip"
              onClick={() => {
                stop()
                setDraft({ ...draft, version: cloneSections(p.sections) })
                setBlind(undefined)
                notify('Saved version A. Change just one thing to make B.')
              }}
            >
              Keep this as A
            </button>
            {listenButton('A', () => compare(false), 'A')}
            {listenButton('B', () => compare(true), 'B')}
            <button
              className="chip"
              onClick={() => {
                stop()
                setBlind(Math.random() > 0.5)
                reveal(false)
              }}
            >
              <Shuffle />
              Blind A/B
            </button>
            {blind !== undefined && (
              <button className="text-link" onClick={() => reveal(true)}>
                Reveal
              </button>
            )}
          </div>
          <p className="micro">
            {blind !== undefined && !revealed
              ? 'Order hidden. Pick the one that makes you lean forward.'
              : (blind ? 'B' : 'A') +
                ' is ' +
                (version ? 'your earlier sketch' : 'the unchanged loop') +
                '. ' +
                (blind ? 'A' : 'B') +
                ' is this edit. Each version uses one overall level adjustment for comparison.'}
          </p>
        </>
      )}
      {stage === 2 && !pendingSource && (
        <>
          <div className="between wrap">
            <h3>One live pass</h3>
            <button
              className="chip"
              aria-pressed={p.hidden}
              onClick={() => update({ hidden: !p.hidden, peeked: p.peeked || p.hidden })}
            >
              {p.hidden ? <Eye /> : <EyeOff />}
              {p.hidden ? 'Show four cues' : 'Hide cues'}
            </button>
          </div>
          <p>
            {!p.hidden && ending
              ? 'Listen for the return. At bar ' +
                ending +
                ', play the hook again and let your last note land or hang.'
              : !p.hidden && s.hook && p.mission === 1
                ? 'Let one part leave, then bring it back on beat one. Listen for the difference at the return.'
                : mission.make}
          </p>
          <label className="row wrap small">
            Where is your loop?
            <select
              aria-label="Backing location"
              disabled={isLive}
              value={location}
              onChange={(e) => {
                const location = e.target.value as Plan['location']
                update({ location })
                ui({ showArrangerKeys: location !== 'hardware' })
              }}
            >
              <option value="sketch">Only in this sketch</option>
              <option value="hardware">On my OP-1 tape</option>
              <option value="tape">On virtual Tape</option>
            </select>
          </label>
          {!isLive && !p.hidden && location !== 'hardware' && p.mission !== 5 && (
            <SendToTape
              source={s}
              sections={p.sections}
              stop={() => {
                stop()
                transport.stop()
              }}
              disabled={busy || cap.busy}
              shape={() => {
                choose(1)
                moveTo(1)
              }}
              ready={() => {
                update({ location: 'tape' })
                ui({ showArrangerKeys: true })
                if (!machine.isTape) machine.tap('tape')
                notify('Sections ready on virtual Tape. Record a live pass, or undo this edit in Tape.')
              }}
            />
          )}
          {!isLive && location === 'hardware' && !p.hidden && s.hook && (
            <HookTape loop={s} sections={p.sections} />
          )}
          {!isLive && location === 'tape' && !p.hidden && <TapeSections inArranger />}
          {isLive ? (
            <div className="live-cue" role="status">
              <span>
                {cap.mode === 'opening'
                  ? 'Connecting'
                  : cap.mode === 'stopping'
                    ? 'Saving'
                    : t.beat < 0
                      ? 'Count in'
                      : p.hidden
                        ? 'Playing'
                        : 'Bar ' + liveBar + ' · beat ' + (Math.floor(liveBeat % 4) + 1)}
              </span>
              <b>
                {cap.mode === 'opening'
                  ? 'Waiting for input…'
                  : cap.mode === 'stopping'
                    ? 'Finishing your take…'
                    : t.beat < 0
                      ? Math.ceil(-t.beat)
                      : p.hidden
                        ? 'Listen and play'
                        : nextCue
                          ? (nextCue.bar === liveBar ? 'Now · ' : 'Bar ' + nextCue.bar + ' · ') +
                            nextCue.text
                          : 'Keep playing'}
              </b>
              {!p.hidden &&
                (location === 'tape' && machine.tape.form ? (
                  <TapeSections live inArranger />
                ) : (
                  <Monitor sections={p.sections} at={Math.max(0, liveBeat / 4)} />
                ))}
            </div>
          ) : location === 'sketch' ? (
            <div className="studio-hint">
              <Music2 />
              <p>
                The sketch plays after four clicks.{' '}
                {ending && !p.hidden
                  ? 'Only the other layers play under your live ending.'
                  : 'Play two notes as the familiar part returns. Try a different answer on the next pass.'}
              </p>
            </div>
          ) : null}
          {!p.hidden && (
            <>
              <p className="small">
                Write up to four physical actions in your own words. Choose a bar for each. Practice the bar
                before a change, then land it and keep playing.
              </p>
              <div className="cue-sheet">
                {p.cues.map((c, i) =>
                  !showAll && (i === 0 || i === 3) ? null : (
                    <div className="cue-wrap" key={i}>
                      <div className="cue-row">
                        <strong>{cueLabels[i]}</strong>
                        <label className="row small">
                          Bar{' '}
                          <input
                            aria-label={cueLabels[i] + ' bar'}
                            type="number"
                            value={c.bar || ''}
                            min="1"
                            max="999"
                            onChange={(e) => adjust(i, { bar: clamp(Math.floor(+e.target.value), 0, 999) })}
                          />
                        </label>
                        <input
                          aria-label={cueLabels[i] + ' action'}
                          placeholder={
                            [
                              'e.g. play the hook alone',
                              'e.g. lower blue in Mixer T1',
                              'e.g. bring the kick back',
                              'e.g. let the last note ring',
                            ][i]
                          }
                          maxLength={120}
                          value={c.text}
                          onChange={(e) => adjust(i, { text: e.target.value })}
                        />
                        <button
                          className="icon"
                          title="Rehearse this join"
                          aria-label={'Rehearse ' + cueLabels[i]}
                          disabled={c.bar < 1 || c.bar > total + 1}
                          onClick={() =>
                            play(
                              'Cue ' + i,
                              p.sections,
                              1,
                              Math.max(0, c.bar - 2) * secondsPerBar,
                              Math.min(total, c.bar) * secondsPerBar,
                              true,
                            )
                          }
                        >
                          {mode === 'Cue ' + i ? <Square /> : <Repeat2 />}
                        </button>
                      </div>
                      {!isLive && !c.text && (
                        <div className="row wrap cue-examples">
                          {cueActions[i].map((action) => (
                            <button
                              key={action}
                              className="mini-link"
                              onClick={() => adjust(i, { text: action })}
                            >
                              {action}
                            </button>
                          ))}
                        </div>
                      )}
                    </div>
                  ),
                )}
              </div>
              <button className="text-link" onClick={() => allCues(!showAll)}>
                {showAll ? 'Focus on leave and return' : 'Add start and end cues'}
              </button>
              <div className="row wrap">
                <button
                  className="chip"
                  onClick={() =>
                    download(
                      new Blob(
                        [
                          s.name +
                            ' · ' +
                            gridShort(liveBpm) +
                            ' BPM\n' +
                            p.cues
                              .map((v, i) => cueLabels[i] + ' · bar ' + v.bar + ' · ' + v.text)
                              .join('\n'),
                        ],
                        { type: 'text/plain' },
                      ),
                      'OP1 cues.txt',
                    )
                  }
                >
                  <Download />
                  Cue sheet
                </button>
                <button className="text-link" onClick={() => showRecipe('album')}>
                  <BookOpen />
                  Record to Album
                </button>
              </div>
              <div className="aside-note">
                <Disc3 />
                <div>
                  <b>On the original OP-1</b>
                  <p>
                    Back up your tape and work on a copy. Keep parts separate when you can. Use Mixer → T1
                    for levels or Tape → 4 for a momentary break. Filters and master effects affect the
                    whole mix. The sketch’s edits are listening examples.
                  </p>
                </div>
              </div>
            </>
          )}
          <div className="row wrap performance-actions">
            <button
              className={'btn small ' + (cap.recording ? 'danger' : 'ink')}
              disabled={(cap.busy && !isLive) || cap.mode === 'stopping'}
              onClick={() => (isLive ? endLive() : direct())}
            >
              {isLive ? (
                <>
                  <Square />
                  Finish pass
                </>
              ) : (
                <>
                  <span className="rec-dot" />
                  Record performance
                </>
              )}
            </button>
            {isLive ? (
              <span className="micro">{cap.recording ? timeText(cap.seconds) : 'Ready to play'}</span>
            ) : (
              <>
                <button className="chip" onClick={() => panel('connect')}>
                  {b.preferences.audioId
                    ? location === 'tape'
                      ? 'Audio input + Tape'
                      : 'Audio input'
                    : location === 'hardware'
                      ? 'Choose audio input'
                      : 'Virtual OP-1'}
                  <ChevronDown />
                </button>
                <input
                  hidden
                  type="file"
                  accept={fileTypes}
                  ref={passInput}
                  aria-label="Import arrangement performance"
                  onChange={(e) => {
                    void importPass(e.target.files?.[0])
                    e.target.value = ''
                  }}
                />
                <button
                  className="chip"
                  disabled={busy || cap.busy || !!cap.preview}
                  onClick={() => passInput.current?.click()}
                >
                  <FileAudio />
                  Import pass
                </button>
              </>
            )}
          </div>
          <p className="micro">
            {location === 'hardware'
              ? 'Count-in at ' +
                gridShort(liveBpm) +
                ' BPM. Match the tempo at the top to your OP-1, then start it yourself on one. Record USB or line audio here, or import a pass you performed on the OP-1 from Album.'
              : location === 'tape'
                ? (b.preferences.audioId
                    ? 'Your selected audio input and virtual Tape will be recorded together. Use headphones to avoid recording the backing twice. '
                    : 'The recording includes virtual Tape and the on-screen keys. ') +
                  'Tape starts after four clicks. A whole sketch plays once, up to two minutes.'
                : 'The recording includes the sketch and your playing, up to two minutes. Use headphones with a mic.'}
          </p>
          <button className="text-link" disabled={cap.busy} onClick={() => go(3)}>
            Listen back
            <ArrowRight />
          </button>
        </>
      )}
      {stage === 3 && (
        <>
          {recording && (
            <div
              className="tool-inset stack performance-preview"
              onPlayCapture={() => {
                markTake(true)
                if (p.rating !== recording.meta.id) update({ rating: recording.meta.id })
              }}
            >
              {recording === cap.preview && <strong>Your performance</strong>}
              {recording === cap.preview ? (
                <TakePreview
                  onName={(name) => {
                    pendingName.current = { id: recording.meta.id, name }
                  }}
                />
              ) : (
                <>
                  <h3>Your performance</h3>
                  <MediaPlayer take={recording} />
                </>
              )}
            </div>
          )}
          <p>{mission.compare}</p>
          {!hardwareLoop && (
            <>
              {' '}
              <div className="row wrap">
                {listenButton('Sketch', () => play('Sketch', p.sections), 'Hear sketch')}
                <button className="chip" onClick={() => bounce('wav')}>
                  <Download />
                  Download WAV
                </button>
                {length <= 360 && (
                  <>
                    <button className="chip" disabled={cap.busy} onClick={() => bounce('take')}>
                      <Save />
                      Save as take
                    </button>
                    <button className="chip" disabled={cap.busy} onClick={() => bounce('coach')}>
                      <AudioLines />
                      Ask Astra
                    </button>
                  </>
                )}
                {(!!b.takes.length || cap.preview) && (
                  <button className="chip" onClick={() => ui({ modal: 'review', reviewId: undefined })}>
                    Review a take
                  </button>
                )}
              </div>
              <p className="micro">
                The sketch is a mono listening draft. Use the OP-1’s Album or virtual Album for a stereo
                master. Save the live take separately to keep your performance.
              </p>
            </>
          )}
          {cold && (
            <>
              <label className="field">
                When did the music turn?
                <input
                  placeholder="About 0:34, just after the empty bar…"
                  maxLength={160}
                  value={p.turn ?? ''}
                  onChange={(e) => update({ turn: e.target.value })}
                />
              </label>
              <label className="field">
                What did you do with your hands?
                <input
                  placeholder="I brought the kick back, then…"
                  maxLength={280}
                  value={p.action ?? ''}
                  onChange={(e) => update({ action: e.target.value })}
                />
              </label>
              {p.turn && p.action && previous.current && (
                <details>
                  <summary>Recall my earlier cue sheet</summary>
                  {previous.current.cues
                    .filter((c) => c.text)
                    .map((v, i) => (
                      <p className="small" key={i}>
                        Bar {v.bar} · {v.text}
                      </p>
                    ))}
                </details>
              )}
            </>
          )}
          {!cold && (
            <details className="curve-wrap" open={p.mission === 1 || p.mission === 3}>
              <summary>Draw an energy curve</summary>
              {playingTake || (!recording && heard) || p.rating === 'hardware' ? (
                <div className="stack">
                  <p className="micro">
                    Rating{' '}
                    {p.rating === 'hardware'
                      ? 'your hardware performance'
                      : playingTake
                        ? 'the take above'
                        : 'the listening sketch'}
                    . The section widths follow the plan.
                  </p>
                  <Curve sections={p.sections} change={revise} />
                </div>
              ) : (
                <div className="stack">
                  <p className="small">
                    {recording
                      ? 'Play back your performance above. Listen for the moment the music gets fuller.'
                      : 'Play your sketch first, then rate the changes you heard.'}
                  </p>
                  <button className="chip" onClick={() => update({ rating: 'hardware' })}>
                    I listened on my OP-1
                  </button>
                </div>
              )}
            </details>
          )}
          <label className="field">
            Where did you lean in, and why?
            <textarea
              value={p.reflection}
              rows={2}
              maxLength={700}
              onChange={(e) => update({ reflection: e.target.value })}
              placeholder="The pause felt longer than I expected. I heard the return on…"
            />
          </label>
          <label className="field">
            One thing to try with a different loop
            <input value={p.next} maxLength={260} onChange={(e) => update({ next: e.target.value })} />
          </label>
          <div className="row wrap">
            {recording && recording === cap.preview && (
              <p className="small">
                Logging this attempt{arrangeLesson ? ' or finishing the session' : ''} also saves your
                performance in My takes.
              </p>
            )}
            <button className="btn ink small" disabled={logging || cap.busy} onClick={log}>
              <Check />
              Log my attempt
            </button>
            {arrangeLesson ? (
              <button className="chip" disabled={logging || cap.busy} onClick={finishLesson}>
                Finish session
                <ArrowRight />
              </button>
            ) : (
              <button className="chip" onClick={() => selectMission((p.mission + 1) % missions.length)}>
                Next mission
                <ArrowRight />
              </button>
            )}
          </div>
          {p.attempts.length > 0 && (
            <details>
              <summary>My attempts · {p.attempts.length}</summary>
              {p.attempts
                .slice()
                .reverse()
                .map((a) => (
                  <p className="small" key={a.at}>
                    {new Date(a.at).toLocaleDateString()} · {a.hinted ? 'With cues' : 'Without cues'} ·{' '}
                    {a.note || a.source}
                  </p>
                ))}
            </details>
          )}
        </>
      )}
      <p className="micro">
        This working draft autosaves on this device. Save sketch keeps a named copy, including its audio,
        when you switch sources.
      </p>
    </div>
  )
}
