import { AccountSettings } from './Account'
import { useAccount } from '../lib/account'
import { PlaceChoices } from '../instrument/PlaceControl'
import { useEffect, useState, type FormEvent } from 'react'
import {
  ArrowRight,
  AudioLines,
  Check,
  CircleHelp,
  ExternalLink,
  LogOut,
  Mic,
  RefreshCw,
  Shield,
  Square,
  Trash2,
  Volume2,
} from 'lucide-react'
import { useTutor, tutor, checkProviders, api, say, stopSpeech, type ProviderStatus } from '../lib/teacher'
import { panel } from '../lib/ui'
import { useBook, prefs } from '../lib/progress'
import { read, write, hosted } from '../lib/storage'
import { useCapture } from '../audio/record'
import { DialogBox, Toggle } from './Controls'
import { Astra } from './Icons'

import { SamplerSettings } from './SamplerSettings'
import { RadioSettings } from './RadioSettings'
import { FactoryLibrary } from './FactoryLibrary'
const usage = 'https://chatgpt.com/settings/usage'
// The entry asset is content addressed. Compare it to the HTML served now,
// without interrupting an active recording or assuming a Git checkout.
function InstalledBuild() {
  const [state, setState] = useState('Checking this tab…')
  const current = document
    .querySelector('script[type="module"][src^="/assets/index-"]')
    ?.getAttribute('src')
  useEffect(() => {
    if (!current) return
    const controller = new AbortController()
    const check = async () => {
      try {
        const page = await fetch('/index.html', { cache: 'no-store', signal: controller.signal })
        if (!page.ok) throw new Error()
        const latest = (await page.text()).match(/src="(\/assets\/index-[\w-]+\.js)"/)?.[1]
        if (!latest) throw new Error()
        setState(
          latest === current
            ? 'This tab matches the local install.'
            : 'Update ready. Save your work, then refresh this tab.',
        )
      } catch {
        if (!controller.signal.aborted) setState('Couldn’t check the local install.')
      }
    }
    void check()
    window.addEventListener('focus', check)
    return () => {
      controller.abort()
      window.removeEventListener('focus', check)
    }
  }, [current])
  return current ? (
    <p className="small" role="status">
      Build <code>{current.slice(14, -3)}</code> · {state}
    </p>
  ) : null
}
export function Settings({ section = 0 }: { section?: number }) {
  const user = useAccount((s) => s.user)
  const [tab, setTab] = useState(section)
  const t = useTutor(),
    cfg = t.config
  return (
    <DialogBox title="Settings" sub="OP1 Academy">
      <div className="segmented settings-tabs">
        {['Teacher', 'Voice', 'Practice', 'Radio', 'Sampler'].map((name, i) => (
          <button
            type="button"
            key={name}
            aria-pressed={tab === i}
            className={tab === i ? 'selected' : ''}
            onClick={() => setTab(i)}
          >
            {name}
          </button>
        ))}
      </div>
      {(tab === 0 || (tab === 1 && hosted && !user)) && <AccountSettings />}
      {hosted && !user && tab < 2 ? null : tab === 3 ? (
        <RadioSettings />
      ) : tab === 4 ? (
        <SamplerSettings radio={() => setTab(3)} />
      ) : cfg ? (
        <SettingsBody c={cfg} tab={tab} />
      ) : (
        <>
          <p>
            {hosted ? (
              'The teacher service is unavailable. Please retry.'
            ) : (
              <>
                The local teacher service isn’t responding. Practice still works in the browser. Start
                Academy with <code>npm start</code> after building.
              </>
            )}
          </p>
          <button className="btn outline" onClick={() => checkProviders()}>
            <RefreshCw />
            Retry
          </button>
        </>
      )}
      {!hosted && <InstalledBuild />}
    </DialogBox>
  )
}
function SettingsBody({ c, tab }: { c: ProviderStatus; tab: number }) {
  useEffect(() => {
    setError('')
    setSaved('')
    setConfirm('')
  }, [tab])
  const [busy, setBusy] = useState(false)
  const [editing, setEditing] = useState(!c.hasKey)
  const [error, setError] = useState('')
  const [welcome, setWelcome] = useState(
    c.mode === 'chatgpt' && c.hasAccount && !read('plan-welcome', false),
  )
  const [saved, setSaved] = useState('')
  const [confirm, setConfirm] = useState('')
  const p = useBook((s) => s.preferences)
  const cap = useCapture(),
    speaking = useTutor((s) => s.speaking)
  const plan = c.mode === 'chatgpt'
  async function perform(work: () => Promise<void>) {
    setError('')
    setBusy(true)
    setSaved('')
    try {
      await work()
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setBusy(false)
    }
  }
  const save = (update: Record<string, unknown>, after?: () => void) =>
    perform(async () => {
      const config = await api<ProviderStatus>('settings', update)
      tutor({ config, error: '' })
      after?.()
      setConfirm('')
      setSaved(hosted ? 'Saved to your account.' : 'Saved on this computer.')
    })
  const signIn = (id?: string) =>
    perform(async () => {
      if (cap.busy || cap.preview)
        throw new Error('Save or discard your take before leaving Academy for sign-in.')
      const result = await api<{ path: string }>('sign-in', { id })
      location.assign(result.path)
    })
  const account = (id: string) =>
    perform(async () => {
      const next = await api<ProviderStatus>('account', { id })
      tutor({ config: next, error: '' })
    })
  const logout = (id: string) =>
    perform(async () => {
      const { revoked } = await api<{ revoked: boolean }>('sign-out', { id })
      await checkProviders()
      if (!revoked)
        setError(
          'Signed out locally. Remote revocation was not confirmed. You can also disconnect the app in ChatGPT Settings.',
        )
      else setSaved('Signed out.')
    })
  const changeKey = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    const form = e.currentTarget,
      data = new FormData(form)
    const body = {
      ...Object.fromEntries(data.entries()),
      mode: 'api',
      audioCapable: data.has('audioCapable'),
      sendSpeech: data.has('sendSpeech'),
      cleanupEnabled: data.has('cleanupEnabled'),
    }
    void save(body, () => {
      form.reset()
      setEditing(false)
    })
  }
  if (welcome)
    return (
      <>
        <h3>You’re using your ChatGPT plan</h3>
        <p>
          Eligible text coaching, screen comparisons and key-event analysis use your ChatGPT plan or credit
          balance. Manage access and limits in{' '}
          <a href={usage} target="_blank" rel="noreferrer">
            ChatGPT usage settings
          </a>
          . Music review and transcription require an audio-capable API.
        </p>
        <button
          className="btn ink"
          onClick={() => {
            write('plan-welcome', true)
            setWelcome(false)
          }}
        >
          Got it
        </button>
      </>
    )
  return (
    <>
      {tab === 0 ? (
        <>
          <div className="teacher-id">
            <Astra />
            <div>
              <b>{c.teacher ? c.model : 'Set up Astra'}</b>
              <p className="small">
                {c.teacher
                  ? plan
                    ? 'Using ChatGPT plan'
                    : c.audio
                      ? 'API · music listening enabled'
                      : 'API · text and MIDI'
                  : 'Optional. All activities work without a sign-in.'}
              </p>
            </div>
          </div>
          <div className="stack">
            <div className="between wrap">
              <h3>{hosted ? 'OpenAI API' : 'OpenAI-compatible API'}</h3>
              {c.hasKey && (
                <button className="chip" onClick={() => setEditing(!editing)}>
                  {editing ? 'Cancel' : 'Edit'}
                </button>
              )}
            </div>
            {!editing && c.hasKey ? (
              <>
                <p className="small">
                  The API can receive take audio and optional hand frames when you choose Send. Voice
                  questions go to its transcription endpoint. Provider usage may cost money.
                </p>
                {plan && (
                  <button
                    className="btn outline small"
                    disabled={busy}
                    onClick={() => save({ mode: 'api' })}
                  >
                    <AudioLines />
                    Use API for coaching
                  </button>
                )}
              </>
            ) : (
              <form className="stack" autoComplete="off" onSubmit={changeKey}>
                <label className="field">
                  Base URL
                  <input
                    required
                    name="baseUrl"
                    readOnly={hosted}
                    type="url"
                    defaultValue={c.endpoint}
                    placeholder="https://api.openai.com/v1"
                    maxLength={512}
                  />
                </label>
                <label className="field">
                  API key
                  <input
                    name="apiKey"
                    type="password"
                    required={!c.hasKey}
                    autoComplete="new-password"
                    placeholder={c.hasKey ? 'Leave blank to keep current key' : 'Your key'}
                    maxLength={4096}
                  />
                </label>
                <label className="field">
                  Teacher model
                  <input required name="model" defaultValue={c.apiModel} maxLength={128} />
                </label>
                <p className="micro">
                  {hosted ? (
                    'Your key is encrypted on the server. Provider usage is billed to your OpenAI account. Music feedback requires native audio input.'
                  ) : (
                    <>
                      Use a server you trust that supports the Responses API. Music feedback requires native
                      audio input. Questions include related teaching notes and up to two relevant excerpts
                      when the local guide is installed. Changing the endpoint requires entering a new key.
                    </>
                  )}
                </p>
                <label className="check">
                  <input type="checkbox" name="audioCapable" defaultChecked={c.audioCapable} />
                  Enable native audio review
                </label>
                <label className="check">
                  <input type="checkbox" name="sendSpeech" defaultChecked={c.sendSpeech} />
                  Allow voice dictation with this API
                </label>
                <details>
                  <summary>Transcription models</summary>
                  <div className="stack">
                    <label className="field">
                      Transcription
                      <input name="transcriptionModel" required defaultValue={c.transcriptionModel} />
                    </label>
                    <label className="check">
                      <input type="checkbox" name="cleanupEnabled" defaultChecked={c.cleanup} />
                      Support optional transcript cleanup
                    </label>
                    <label className="field">
                      Cleanup model
                      <input name="cleanupModel" required defaultValue={c.cleanupModel} />
                    </label>
                    <p className="micro">
                      {!hosted && 'The default Luna profile is a custom proxy alias. '}If the model is
                      unavailable, you’ll get the original transcript.
                    </p>
                  </div>
                </details>
                <div className="row wrap">
                  <button type="submit" className="btn primary small" disabled={busy}>
                    Save and use API
                  </button>
                  {c.hasKey && (
                    <button
                      type="button"
                      className="chip"
                      onClick={() => (confirm === 'api' ? save({ clearApi: true }) : setConfirm('api'))}
                    >
                      <Trash2 />
                      {confirm === 'api' ? 'Confirm removal' : 'Remove key'}
                    </button>
                  )}
                </div>
              </form>
            )}
          </div>
          {!hosted && (
            <>
              <hr />
              <div className="stack">
                <h3>Sign in with ChatGPT</h3>
                <p className="small">
                  Use your plan for text coaching, screen comparisons and MIDI feedback. ChatGPT plan
                  sign-in currently excludes music audio, video and dictation. You can switch back to your
                  API here.
                </p>
                {c.accounts.map((a) => (
                  <div className="between wrap" key={a.id}>
                    <span className="small">
                      {a.label}
                      {plan && c.active === a.id && a.connected ? ' · Active' : ''}
                    </span>
                    <div className="row wrap">
                      {a.connected ? (
                        <>
                          {(!plan || a.id !== c.active) && (
                            <button className="chip" onClick={() => account(a.id)}>
                              Use account
                            </button>
                          )}
                          <button className="chip" onClick={() => signIn(a.id)}>
                            Renew
                          </button>
                          <button className="chip" onClick={() => logout(a.id)}>
                            <LogOut />
                            Sign out
                          </button>
                        </>
                      ) : (
                        <button className="chip" onClick={() => signIn(a.id)}>
                          Sign in again
                        </button>
                      )}
                    </div>
                  </div>
                ))}
                <button
                  disabled={busy}
                  className="btn chatgpt"
                  data-oai-siwc-button=""
                  onClick={() => signIn()}
                >
                  <img src="/chatgpt-logo-white.svg" alt="" />
                  Continue with ChatGPT
                </button>
                <a href={usage} target="_blank" rel="noreferrer" className="text-link">
                  Manage usage
                  <ExternalLink />
                </a>
              </div>
            </>
          )}
          <div className="aside-note">
            <Shield />
            <p>
              {hosted ? (
                'Academy encrypts your saved keys and decrypts them on the server to call your providers. Remove each key in Teacher or Voice.'
              ) : (
                <>
                  API keys and sign-in credentials are stored by the local server in your user profile,
                  outside this project. This computer’s browser holds takes, chats and progress.
                </>
              )}
            </p>
          </div>
        </>
      ) : tab === 1 ? (
        <>
          <h3>Spoken replies</h3>
          <p className="small">
            ElevenLabs V4 Turbo reads replies with tone directions. Brian is the default male voice. Only
            the words to speak and the tone go to ElevenLabs.
          </p>
          {c.speech && (
            <>
              <Toggle
                title="Speak Astra’s replies"
                description="Astra stays quiet during a take. Use the speaker button to hear an earlier answer."
                active={p.voice}
                change={(v) => {
                  prefs({ voice: v })
                  if (!v) stopSpeech()
                }}
              />
              <label className="field">
                Voice volume · {Math.round(p.volume * 100)}%
                <input
                  type="range"
                  min={0}
                  max={100}
                  value={p.volume * 100}
                  onChange={(e) => prefs({ volume: +e.target.value / 100 })}
                />
              </label>
              <button
                className="chip"
                onClick={() =>
                  speaking ? stopSpeech() : say('Let’s play two sounds and leave a little space.', 'warmly')
                }
              >
                {speaking ? (
                  <>
                    <Square />
                    Stop
                  </>
                ) : (
                  <>
                    <Volume2 />
                    Try {c.voice}
                  </>
                )}
              </button>
            </>
          )}
          <form
            className="stack"
            autoComplete="off"
            onSubmit={(e) => {
              e.preventDefault()
              const form = e.currentTarget
              void save(Object.fromEntries(new FormData(form)), () => form.reset())
            }}
          >
            <label className="field">
              ElevenLabs API key
              <input
                type="password"
                name="elevenKey"
                required={!c.speech}
                placeholder={c.speech ? 'Leave blank to keep current key' : 'Your ElevenLabs key'}
                autoComplete="new-password"
              />
            </label>
            <label className="field">
              Voice ID
              <input required name="voiceId" defaultValue={c.voiceId} pattern="[a-zA-Z0-9_\-]{10,80}" />
            </label>
            <div className="row wrap">
              <button type="submit" disabled={busy} className="btn ink small">
                Save voice
              </button>
              {c.speech && (
                <button
                  type="button"
                  className="chip"
                  onClick={() =>
                    confirm === 'voice'
                      ? save({ clearEleven: true }, () => prefs({ voice: false }))
                      : setConfirm('voice')
                  }
                >
                  {confirm === 'voice' ? 'Confirm removal' : 'Remove key'}
                </button>
              )}
            </div>
          </form>
          <hr />
          <h3>Spoken questions</h3>
          <p className="small">
            Tap the microphone once to start and again to transcribe. Check the text before sending your
            question. The question mic is separate from music recording.
          </p>
          {c.cleanup && (
            <Toggle
              title="Clean up dictation"
              description={'Use ' + c.cleanupModel + ' on the transcript, when available.'}
              active={p.cleanup}
              change={(cleanup) => prefs({ cleanup })}
            />
          )}
          <button className="chip" onClick={() => panel('connect')}>
            <Mic />
            Choose audio devices
          </button>
        </>
      ) : (
        <>
          <strong>Instrument environment</strong>
          <PlaceChoices />
          <Toggle
            title="Include sound in Record my moves"
            description="Capture the virtual OP-1 mix, including Tape, backing and any input you monitor. Sound stays in this browser."
            active={p.moveSound}
            change={(moveSound) => prefs({ moveSound })}
          />
          <FactoryLibrary />
          <Toggle
            title="Show hand hints by default"
            description="Each new practice activity starts with the hand overlay enabled."
            active={p.handHints}
            change={(handHints) => prefs({ handHints })}
          />
          <Toggle
            title="Fade prompts on repeat"
            description="When looping practice, move from full cues to the first beat, then to listening by ear."
            active={p.autoFade}
            change={(autoFade) => prefs({ autoFade })}
          />
          <Toggle
            title="Reduce decorative motion"
            active={p.reduceMotion}
            change={(reduceMotion) => prefs({ reduceMotion })}
          />
          <button className="chip" onClick={() => panel('timing')}>
            Calibrate timing
            <ArrowRight />
          </button>
          <button className="chip" onClick={() => panel('help')}>
            <CircleHelp />
            Troubleshoot sound
          </button>
          <p className="small">
            This is an independently built learning simulator. Some sounds, screen graphics, sensors and
            edit behavior differ from the original instrument.
          </p>
          {!import.meta.env.DEV && (
            <a className="text-link" href="/third-party.txt" target="_blank" rel="noreferrer">
              Credits and licenses
              <ExternalLink />
            </a>
          )}
        </>
      )}
      {saved && (
        <div className="success row">
          <Check />
          {saved}
        </div>
      )}
      {error && (
        <div className="error-message" role="alert">
          {error}
        </div>
      )}
    </>
  )
}
