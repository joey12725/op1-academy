import { useState } from 'react'
import { CloudCheck, CloudAlert, Download, LogOut, RefreshCw, Upload, UserRound } from 'lucide-react'
import { useAccount, chooseCopy, exportProgress, signOut, sync } from '../lib/account'
import { hosted } from '../lib/storage'
import { panel } from '../lib/ui'
import { useCapture } from '../audio/record'

export function AccountButton() {
  const { user, issue, state, offerGuest } = useAccount()
  const warning = issue || offerGuest
  const Icon = warning ? CloudAlert : state === 'saving' ? RefreshCw : user ? CloudCheck : UserRound
  const label = issue || (user ? user.email + ' · ' + state : 'Sign in')
  if (!hosted) return null
  return (
    <button
      className={'account-button' + (warning ? ' attention' : '')}
      title={label}
      aria-label={label}
      onClick={() => panel('settings')}
    >
      <Icon />
      <span>{user ? (warning ? 'Account' : 'My account') : 'Sign in'}</span>
    </button>
  )
}
export function AccountSettings() {
  const { user, state, ready, issue, offerGuest } = useAccount()
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const cap = useCapture()
  async function run(work: () => Promise<void>) {
    setError('')
    if (work !== exportProgress && (cap.busy || cap.preview)) {
      setError('Save or discard your take before switching accounts or changing copies.')
      return
    }
    setBusy(true)
    try {
      await work()
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Please try again.')
    } finally {
      setBusy(false)
    }
  }
  return (
    <section className="account-settings stack">
      {hosted && (
        <>
          <div className="between wrap">
            <h3>{user?.email || 'Save your work across devices'}</h3>
            {user && state !== 'expired' && (
              <button className="chip" disabled={busy} onClick={() => void run(signOut)}>
                <LogOut />
                Sign out
              </button>
            )}
          </div>
          <p className="small">
            Progress, Astra chats, personal lessons, video bookmarks and appearance sync to your account.
            Recordings, camera clips, samples, sketches and Tape stay in this browser.{' '}
            <a href="/privacy.html" className="text-link" target="_blank" rel="noreferrer">
              How your data is used
            </a>
          </p>
          {issue && <p role="alert">{issue}</p>}
          {(!user || state === 'expired') && (
            <>
              <button
                className="google-account"
                disabled={busy || !ready}
                onClick={() => void run(async () => location.assign('/api/google'))}
              >
                <img src="/google-sign-in.svg" alt="" width="34" height="34" />
                Create account with Google
              </button>
              {ready ? (
                <p className="micro">
                  Already have an account? Use the same button to sign in. Guest work stays separate until
                  you choose to copy it.
                </p>
              ) : (
                <p className="small">
                  Google sign-in is awaiting setup. You can practise and export your work as a guest.
                </p>
              )}
            </>
          )}
          {user && state !== 'expired' && (
            <>
              {offerGuest && (
                <div className="row wrap">
                  <button className="btn ink" onClick={() => void run(() => chooseCopy('guest'))}>
                    Copy my guest progress and chats
                  </button>
                  <button className="chip" onClick={() => useAccount.setState({ offerGuest: false })}>
                    Keep separate
                  </button>
                </div>
              )}
              {state === 'conflict' ? (
                <div className="row wrap">
                  <button className="chip" onClick={() => void run(() => chooseCopy('cloud'))}>
                    Use saved account copy
                  </button>
                  <button className="chip" onClick={() => void run(() => chooseCopy('device'))}>
                    Keep this device’s copy
                  </button>
                </div>
              ) : (
                <div className="row wrap" role="status">
                  {state === 'saved' ? (
                    <>
                      <CloudCheck />
                      Saved to account
                    </>
                  ) : state === 'saving' ? (
                    'Saving changes…'
                  ) : (
                    <button className="chip" onClick={() => void run(sync)}>
                      Retry sync
                    </button>
                  )}
                </div>
              )}
            </>
          )}
        </>
      )}
      <details>
        <summary>Transfer progress and chats</summary>
        <p className="small">
          This file contains private conversations and lessons. Keep it somewhere safe. It excludes API keys
          and media. Use My takes for recording backups.
        </p>
        <div className="row wrap">
          <button className="chip" disabled={busy} onClick={() => void run(exportProgress)}>
            <Download />
            Export progress and chats
          </button>
          {user && (
            <label className="chip">
              <Upload />
              Import progress and chats
              <input
                type="file"
                accept=".json"
                disabled={busy}
                onChange={(e) => {
                  const file = e.target.files?.[0]
                  e.target.value = ''
                  if (file) void run(() => chooseCopy(file))
                }}
              />
            </label>
          )}
        </div>
      </details>
      {error && <p role="alert">{error}</p>}
    </section>
  )
}
