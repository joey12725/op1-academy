import { useEffect, useRef, useState } from 'react'
import {
  ArrowRight,
  Boxes,
  FileMusic,
  Headphones,
  ListMusic,
  LoaderCircle,
  MessageSquareText,
  Video,
} from 'lucide-react'
import { ask, useTutor, tutor, threadKey, postLesson } from '../lib/teacher'
import { panel } from '../lib/ui'
import { MovementReplay } from './MovementReplay'
import type { CloseLook } from './movement'
import { FocusChoice } from './FocusChoice'
import { ClipPicker } from './ClipPicker'
import { SongPicker } from './SongPicker'
import { saveStudy, previewReference } from './shelf'
import { partRoles } from './midi'
import { openWorkshop, myLessons } from './launch'
import { useListen, playable } from './listen'
import { prepareExample } from './fromChat'
import {
  removeLinks,
  roleFrom,
  scoreFromVideo,
  lessonRequest,
  youtubeLink,
  type RequestSeed,
} from './request'
import { VideoMoment } from './VideoMoment'
import { makeLocal } from './local'
import { type Prepared, type Focus, author, explore } from './author'

export function CreateLesson({ seed, fromChat }: { seed: RequestSeed; fromChat?: boolean }) {
  const [tab, select] = useState(seed.tab),
    [role, choose] = useState(seed.role)
  const [description, write] = useState(seed.question)
  const [fixed, lockRole] = useState(!!seed.take || !!seed.source || !!seed.chat)
  const [origin, setOrigin] = useState(seed)
  const pasted = tab === 'describe' ? youtubeLink(description) : undefined
  const song = tab === 'describe' && description ? lessonRequest(description) : undefined
  const switchTo = (next: RequestSeed) => {
    prepare(undefined)
    report('')
    show([])
    setOrigin(next)
    select(next.tab)
    write(next.question)
    if (!fixed) choose(next.role)
  }
  const [selection, prepare] = useState<Prepared>()
  const [reference, attach] = useState<Prepared>()
  const [allowPaired, allow] = useState(false)
  const listener = useListen()
  const pair = () => {
    if (!selection?.preview) return
    window.dispatchEvent(new Event('stop-players'))
    const s = selection.source
    const hint = s.title === 'My excerpt' ? '' : s.title
    const next = scoreFromVideo(hint, description, role, s.video, s.start ?? 0)
    // Keep only the exact reviewed media, with the chosen exclusions. A
    // pitch estimate or notes from the clip can't replace the score.
    allow(!!selection.watch)
    attach({ ...selection, target: undefined, observations: undefined })
    switchTo(next)
  }
  const [busy, status] = useState(''),
    [error, report] = useState('')
  const [angles, show] = useState<Focus[]>([])
  const [checking, setChecking] = useState(false)
  const [focusLooks, showLooks] = useState<CloseLook[]>([])
  const focusSource = useRef<Prepared>(undefined)
  const active = useRef<AbortController>(undefined)
  const context = useRef(threadKey())
  const config = useTutor((s) => s.config)
  const question = removeLinks(description)
  const mark = origin.bookmark ?? origin.source?.bookmark
  const chat = tab === 'describe' ? origin.chat : undefined
  const selected: Prepared | undefined = chat
    ? prepareExample(chat, role)
    : tab === 'describe'
      ? question
        ? { source: { kind: 'request', title: question.slice(0, 140), changes: [] } }
        : undefined
      : tab === 'song' && mark && selection
        ? { ...selection, source: { ...selection.source, bookmark: mark } }
        : selection
  const prepared: Prepared | undefined =
    tab === 'song' && reference && selected?.target
      ? {
          ...selected,
          source: {
            ...selected.source,
            changes: [
              ...selected.source.changes,
              'Notes from the score. The separate excerpt is a sound reference.',
            ],
          },
          preview: reference.preview,
          audio: reference.audio,
          frames: reference.frames,
          watch: allowPaired ? reference.watch : undefined,
          keep: reference.keep,
          keepPictures: reference.keepPictures,
        }
      : selected
  useEffect(() => () => active.current?.abort(), [])
  const clear = () => {
    active.current?.abort()
    status('')
    report('')
  }
  const generate = async (mode: 'listen' | 'create' | 'local') => {
    if (!prepared || busy) return
    clear()
    const c = new AbortController()
    active.current = c
    let looks: CloseLook[] | undefined
    const request = {
      question,
      role,
      prepared,
      status: (at: number, i: number) =>
        status('Astra is checking movement ' + i + ' at ' + at.toFixed(2) + ' s…'),
      viewed: (value: CloseLook[]) => {
        looks = value
      },
    }
    window.dispatchEvent(new Event('stop-players'))
    try {
      if (mode === 'listen') {
        status(prepared.audio ? 'Listening for parts you could try…' : 'Looking for one visible move…')
        const result = await explore(request, c.signal)
        if (!c.signal.aborted) {
          focusSource.current = prepared
          showLooks(looks ?? [])
          show(result.focuses)
        }
        return
      }
      status(mode === 'create' ? 'Astra is building your lesson…' : 'Putting the part on the OP-1…')
      const work = mode === 'local' ? makeLocal(request) : await author(request, c.signal)
      c.signal.throwIfAborted()
      status('Saving your lesson…')
      const study = await saveStudy(
        work,
        undefined,
        prepared.keep ? prepared.preview : undefined,
        false,
        prepared.keepPictures ? prepared.frames : undefined,
      )
      if (c.signal.aborted) return
      if (!study.audioRef) previewReference(study.family, prepared.preview)
      if (fromChat) {
        postLesson(context.current, study, question)
        if (useTutor.getState().draft.trim() === seed.question || !chat) tutor({ draft: '' })
      }
      openWorkshop({ page: 'review', id: study.id, clip: prepared.preview, fresh: true, looks })
    } catch (e) {
      if (!c.signal.aborted)
        report(e instanceof Error ? e.message : 'Could not create that lesson. Try a different part.')
    } finally {
      if (!c.signal.aborted) status('')
    }
  }
  const hearing = prepared?.audio || prepared?.frames?.length
  const onlyText = !prepared?.target && !hearing
  const sendable = !checking && !pasted && !!prepared && (!onlyText || !!question || tab === 'song')
  const media = prepared?.target
  const text =
    tab === 'describe'
      ? 'What would you like to learn?'
      : tab === 'video'
        ? 'What should Astra focus on?'
        : 'What do you want to do with this part?'
  return (
    <div className="my-stack">
      <fieldset disabled={!!busy} className="my-stack">
        <div className="my-nav">
          {(
            [
              ['describe', 'Describe', MessageSquareText],
              ['song', 'Song or MIDI', FileMusic],
              ['video', 'Video or audio', Video],
            ] as const
          ).map(([k, name, Icon]) => (
            <button
              type="button"
              key={k}
              aria-pressed={tab === k}
              onClick={() => {
                if (tab === k) return
                listener.stop()
                attach(undefined)
                if (k === 'video' && pasted) {
                  switchTo({ ...origin, role, tab: 'video', link: pasted.address, question })
                  return
                }
                if (k === 'song' && song?.tab === 'song') {
                  switchTo(song)
                  return
                }
                prepare(undefined)
                report('')
                show([])
                select(k)
              }}
            >
              <Icon />
              {name}
            </button>
          ))}
        </div>
        <label>
          {text}
          <textarea
            value={description}
            rows={tab === 'describe' ? 3 : 2}
            maxLength={2200}
            onChange={(e) => {
              write(e.target.value)
              if (!fixed && tab === 'describe') choose(roleFrom(e.target.value))
            }}
            placeholder={
              tab === 'describe'
                ? 'I want to turn a kettle click into a house beat, then play a bass drop after a pause.'
                : tab === 'video'
                  ? 'Show me how to play the rising line just before the beat comes back.'
                  : 'Help me find the hook slowly, then change its ending.'
            }
          />
        </label>
        {pasted ? (
          <button
            type="button"
            className="chip"
            onClick={() => switchTo({ ...origin, role, tab: 'video', link: pasted.address, question })}
          >
            Use this video and choose an excerpt
          </button>
        ) : (
          song?.tab === 'song' && (
            <button className="chip" type="button" onClick={() => switchTo(song)}>
              Find an arrangement of {song.title}
            </button>
          )
        )}
        <div className="my-focus">
          <span>Focus</span>
          {partRoles.map((r) => (
            <button
              type="button"
              aria-pressed={role === r}
              key={r}
              onClick={() => {
                if (chat) listener.stop()
                lockRole(true)
                choose(r)
              }}
            >
              {r}
            </button>
          ))}
        </div>
        {chat && (
          <section aria-label="From this conversation" className="my-moment chat-example">
            <div className="between wrap">
              <strong>{chat.title}</strong>
              <button
                type="button"
                className="mini-link"
                onClick={() => {
                  listener.stop()
                  report('')
                  lockRole(false)
                  setOrigin({ ...origin, chat: undefined })
                }}
              >
                Remove chat example
              </button>
            </div>
            {chat.words.question && (
              <p>
                <b>You</b> {chat.words.question}
              </p>
            )}
            <p>
              <b>Astra</b> {chat.words.answer}
            </p>
            {media && (
              <div className="row wrap">
                <button
                  className="chip"
                  type="button"
                  onClick={() => listener.play('chat', playable(media))}
                >
                  <Headphones /> {listener.playing === 'chat' ? 'Stop example' : 'Hear example'}
                </button>
                <span>
                  {media.hits.length} {media.kind === 'drum' ? 'hits' : 'notes'} · {media.bpm} BPM
                </span>
              </div>
            )}
            {listener.problem && <p role="alert">{listener.problem}</p>}
            {chat.target && !media ? (
              <p className="my-caution">
                That example uses {chat.target.kind === 'drum' ? 'drums' : 'synth'}. For this focus Astra
                will write a new part using only the conversation.
              </p>
            ) : (
              <p className="small">
                {prepared?.source.changes[0]}{' '}
                {prepared?.screens?.length
                  ? 'Screens to keep · ' + prepared.screens.map((s) => s.recipe || s.screen).join(' → ')
                  : ''}
              </p>
            )}
            <span className="small">Recordings and pictures stay out of this request.</span>
          </section>
        )}
        {tab === 'song' && reference?.preview && (
          <section className="my-moment">
            <div className="between wrap">
              <b>Sound reference · {((reference.preview.size - 44) / 48000).toFixed(1)} s</b>
              <button
                type="button"
                className="chip"
                onClick={() => listener.play('reference', reference.preview!)}
              >
                <Headphones />
                {listener.playing === 'reference' ? 'Stop reference' : 'Hear excerpt'}
              </button>
              <button
                className="mini-link"
                type="button"
                onClick={() => {
                  listener.stop()
                  attach(undefined)
                }}
              >
                Remove excerpt
              </button>
            </div>
            <p className="small">
              Choose the same passage in the score. Its notes will guide your keys.{' '}
              {reference.audio ? 'Astra can listen for a similar OP-1 sound.' : 'The audio stays here.'}{' '}
              {reference.frames?.length ? reference.frames.length + ' selected stills.' : ''}
            </p>
            {reference.watch && (
              <label className="my-check">
                <input type="checkbox" checked={allowPaired} onChange={(e) => allow(e.target.checked)} />
                Let Astra look closer at movements in this reference
              </label>
            )}
            {reference.watch && allowPaired && (
              <span className="small">
                Up to two extra requests can repeat this excerpt and include up to 18 more frames each,
                inside the same crop.
              </span>
            )}
            {listener.problem && <small role="alert">{listener.problem}</small>}
          </section>
        )}
        {tab === 'song' && mark && (
          <VideoMoment
            mark={mark}
            remove={() =>
              setOrigin({
                ...origin,
                bookmark: undefined,
                source: origin.source ? { ...origin.source, bookmark: undefined } : undefined,
              })
            }
          />
        )}
        {tab === 'song' && (
          <SongPicker
            excerpt={reference?.preview}
            seed={origin}
            role={role}
            setRole={(r) => {
              lockRole(true)
              choose(r)
            }}
            onChange={prepare}
          />
        )}
        {tab === 'video' && (
          <ClipPicker
            seed={origin}
            role={role}
            onChange={prepare}
            request={description}
            searchSong={switchTo}
          />
        )}
        {tab === 'video' && selection?.preview && (
          <button className="chip" type="button" disabled={checking} onClick={pair}>
            <FileMusic /> Keep excerpt & use MIDI for notes
          </button>
        )}
        {tab === 'video' && !!hearing && config?.teacher && (
          <div className="my-explore my-stack">
            <button
              className="mini-link"
              disabled={checking}
              type="button"
              onClick={() => generate('listen')}
            >
              <Headphones />
              Send excerpt to Astra for focus ideas
            </button>
            {!!angles.length && prepared && focusSource.current === prepared && (
              <MovementReplay looks={focusLooks} clip={prepared.preview} player={listener} />
            )}
            {!!angles.length && prepared && focusSource.current === prepared && (
              <FocusChoice
                input={prepared}
                choices={angles}
                open={setChecking}
                choose={(f) => {
                  choose(f.role)
                  lockRole(true)
                  show([])
                }}
              />
            )}
          </div>
        )}
        {tab === 'describe' && !chat && (
          <div className="my-examples">
            <span>Try an idea</span>
            {(
              [
                ['Bass', 'Leave a beat of silence before a deep bass drop.'],
                ['Drums', 'Turn one spoken word into a whole drum kit.'],
                ['Arrangement', 'Turn a 15-second loop into three different sections.'],
              ] as const
            ).map(([r, q]) => (
              <button
                type="button"
                key={r}
                onClick={() => {
                  choose(r)
                  write(q)
                }}
              >
                {q}
              </button>
            ))}
          </div>
        )}
      </fieldset>
      {!!prepared && config?.teacher && (
        <div className="my-summary">
          <span>To Astra</span>
          <span>
            {[
              question ? 'Your request' : 'Your focus',
              ...(chat ? ['displayed chat text'] : []),
              ...(media ? [media.hits.length + ' selected notes'] : []),
              ...(prepared.audio ? ['selected audio'] : []),
              ...(prepared.frames?.length ? [prepared.frames.length + ' stills'] : []),
              ...(prepared.watch ? ['up to 2 closer looks'] : []),
            ].join(' · ')}
          </span>
        </div>
      )}
      {!config?.teacher && (
        <p className="my-caution">
          {chat && media
            ? 'You can practice this example locally or set up Astra for custom coaching.'
            : 'Set up Astra for custom coaching. A MIDI part or a clear solo line also works locally.'}{' '}
          <button
            type="button"
            className="mini-link"
            onClick={() => {
              openWorkshop()
              panel('settings')
            }}
          >
            Teacher settings
          </button>
        </p>
      )}
      {error && <p role="alert">{error}</p>}
      {busy ? (
        <div className="between">
          <span className="row" role="status">
            <LoaderCircle className="spin" />
            {busy}
          </span>
          <button className="chip" type="button" onClick={clear} disabled={busy.startsWith('Saving')}>
            Cancel
          </button>
        </div>
      ) : (
        <div className="between wrap my-actions">
          <div className="row wrap">
            {config?.teacher && (
              <button
                type="button"
                className="btn primary"
                disabled={!sendable}
                onClick={() => generate('create')}
              >
                Create &amp; save with Astra <ArrowRight />
              </button>
            )}
            {fromChat && config?.teacher && question && !selection?.preview && !chat && (
              <button
                className="chip"
                type="button"
                onClick={() => {
                  openWorkshop()
                  void ask(question)
                }}
              >
                Just answer in chat
              </button>
            )}
            {media && (
              <button
                type="button"
                className={config?.teacher ? 'chip' : 'btn primary'}
                disabled={checking}
                onClick={() => generate('local')}
              >
                <Boxes />
                Save locally without AI
              </button>
            )}
          </div>
          <button className="mini-link" type="button" onClick={myLessons}>
            <ListMusic />
            My lessons
          </button>
        </div>
      )}
      <p className="small">
        Saved on this device as a 20-minute lesson. You can edit the notes and compare sounds before
        practicing.
      </p>
    </div>
  )
}
