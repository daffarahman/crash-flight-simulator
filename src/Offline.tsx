import { useState } from 'react'
import {
  Check,
  CloudOff,
  Download,
  HardDriveDownload,
  LoaderCircle,
  MonitorDown,
  MountainSnow,
  Plane,
  RefreshCw,
  Trash2,
  TriangleAlert,
} from 'lucide-react'
import {
  download,
  engadin,
  france,
  hasStorage,
  mb,
  offlinePacks,
  packs,
  removePack,
  starter,
  useDownloads,
  type Pack,
} from './downloads'
import { applyUpdate, checkForUpdates, installGame, usePwa } from './pwa'
import { localPilot } from './Account'
import { sim } from './sim'
import type { Field } from './world'
import './offline.css'

export function InstallButton() {
  const { installed, prompt } = usePwa()
  if (installed) return null
  return (
    <button title="Install game" onClick={() => (prompt ? void installGame() : sim.open('install'))}>
      <MonitorDown />
      <span>Install game</span>
    </button>
  )
}

export function UpdateButton() {
  const { online, shell, check, update, applying } = usePwa()
  const checking = check === 'checking'
  let status = ''
  if (update) status = applying ? 'Updating…' : 'Reload to apply'
  else if (!online) status = 'Reconnect to check'
  else if (shell === 'pending') status = 'Preparing game…'
  else if (shell === 'unavailable')
    status = import.meta.env.DEV ? 'Use the production preview' : 'Updates unavailable here'
  else if (checking) status = 'Checking…'
  else if (check === 'current') status = 'Game is up to date'
  else if (check === 'failed') status = 'Check failed. Try again.'

  const label = update ? 'Update game' : 'Check for updates'
  return (
    <button
      className={update ? 'update-ready' : undefined}
      aria-label={label}
      aria-describedby="update-status"
      aria-disabled={(!update && checking) || undefined}
      disabled={update ? applying : !online || shell !== 'ready'}
      onClick={update ? applyUpdate : checkForUpdates}
    >
      <RefreshCw />
      <span>
        {label}
        <small id="update-status" role="status">
          {status}
        </small>
      </span>
    </button>
  )
}

export function InstallHelp() {
  const { installed, prompt } = usePwa()
  return installed ? (
    <p>Crash Flight Sim is installed.</p>
  ) : (
    <>
      <p>Open Crash Flight Sim from your home screen or desktop in its own window.</p>
      {prompt ? (
        <button className="option active" onClick={installGame}>
          <Download />
          Install game
        </button>
      ) : (
        <>
          <p>
            <b>iPhone or iPad</b>
            <br />
            Open this page in Safari, tap Share and choose Add to Home Screen.
          </p>
          <p>
            <b>Android or desktop</b>
            <br />
            Open the browser menu and choose Install app or Add to Home screen if available.
          </p>
        </>
      )}
      <p>For offline flights, save the Swiss Alps and Cessna 172 in Downloads.</p>
    </>
  )
}

export function MenuStatus({ missing: p, field }: { missing?: Pack; field?: Field }) {
  const { online, update, applying } = usePwa()
  if (p) {
    if (!online && !p.busy && p.saved < p.total)
      return (
        <button className="pack-status" onClick={() => sim.open('downloads')}>
          <CloudOff />
          <span>
            {p.label}
            <small>Reconnect to download</small>
          </span>
        </button>
      )
    if (p.busy) {
      const preparing = p.bytes >= p.total
      const title = (preparing ? 'Preparing ' : 'Loading ') + (field?.name ?? p.label)
      const progress = Math.floor((100 * p.bytes) / p.total)
      return (
        <button
          className="pack-status loading-pack"
          title="Open downloads"
          onClick={() => sim.open('downloads')}
        >
          <LoaderCircle className="menu-spinner" />
          <span>
            <b role="status">{title}</b>
            <small>
              {field ? p.label + ' · ' : ''}
              {mb(p.bytes)} / {mb(p.total)}
            </small>
          </span>
          {!preparing && <b aria-hidden="true">{progress}%</b>}
          <progress aria-label={p.label} value={preparing ? undefined : p.bytes} max={p.total} />
        </button>
      )
    }
    const error = p.error
    const message = error || 'Download ' + mb(p.total)
    return (
      <button className="pack-status" title={p.label + ' · ' + message} onClick={() => void download(p)}>
        {error ? <TriangleAlert /> : <HardDriveDownload />}
        <span>
          {error ? (p.model ? 'Retry aircraft' : 'Retry scenery') : p.label}
          <small>{message}</small>
        </span>
      </button>
    )
  }
  if (!sim.ready || sim.loadingValley)
    return (
      <div className="pack-status loading-pack" role="status">
        <LoaderCircle className="menu-spinner" />
        Preparing preview
      </div>
    )
  if (update && sim.menu === 'mode')
    return (
      <button className="pack-status update-ready" disabled={applying} onClick={applyUpdate}>
        <RefreshCw />
        {applying ? 'Updating…' : 'Update game'}
      </button>
    )
  if (!online)
    return (
      <button className="pack-status" onClick={() => sim.open('downloads')}>
        <CloudOff />
        Offline
      </button>
    )
  return null
}

function PackageRow({ pack: p }: { pack: Pack }) {
  const [confirm, setConfirm] = useState(false)
  const { online } = usePwa()
  const saved = p.saved === p.total
  const Icon = p.model ? Plane : MountainSnow
  const access = localPilot ? 'Local pilot' : 'Sign-in required'
  const description =
    p === engadin
      ? 'Samedan · Required offline'
      : p === france
        ? 'Chambéry and Courchevel · ' + access
        : p === starter
          ? 'Guest flights · Required offline'
          : 'Optional · ' + access
  const status = p.busy
    ? mb(p.bytes) + ' / ' + mb(p.total)
    : saved
      ? 'Saved · ' + mb(p.total)
      : p.saved
        ? mb(p.saved) + ' of ' + mb(p.total) + ' saved'
        : mb(p.total)
  return (
    <section className="pack">
      <div className="pack-row">
        <Icon />
        <div>
          <strong>{p.label}</strong>
          <small>{description}</small>
          <small className={saved ? 'green' : ''}>{status}</small>
        </div>
        {!p.busy && !confirm && (
          <div className="pack-buttons">
            {!saved && (!p.model || sim.canUse(p.model)) && (
              <button
                className="active"
                disabled={!online}
                aria-label={'Download ' + p.label}
                onClick={() => download(p, p === starter && !p.loaded)}
              >
                <Download />
                {p.saved ? 'Resume' : 'Save'}
              </button>
            )}
            {!!p.saved && (
              <button
                className={sim.panels[0] === 'pause' ? undefined : 'circle-button'}
                aria-label={'Remove ' + p.label}
                onClick={() => setConfirm(true)}
              >
                <Trash2 />
              </button>
            )}
          </div>
        )}
      </div>
      {p.busy && <progress aria-label={p.label} value={p.bytes} max={p.total} />}
      {p.error && <p role="alert">{p.error}</p>}
      {confirm && (
        <>
          <p>
            Remove {p.label} from this device?
            {offlinePacks.includes(p) && ' Save it again before your next offline flight.'}
          </p>
          <div className="pack-buttons">
            <button onClick={() => setConfirm(false)}>Cancel</button>
            <button
              className="active"
              onClick={() => {
                setConfirm(false)
                void removePack(p)
              }}
            >
              Remove
            </button>
          </div>
        </>
      )}
    </section>
  )
}

export function Downloads() {
  useDownloads()
  const { online, shell } = usePwa()
  const ready = shell === 'ready' && hasStorage() && offlinePacks.every((p) => p.saved === p.total)
  const savedBytes = packs.reduce((total, p) => total + p.saved, 0)
  return (
    <>
      <div className="offline-summary" role="status">
        {ready ? <Check /> : <HardDriveDownload />}
        <div>
          <strong>{ready ? 'Ready for offline flight' : 'Offline setup'}</strong>
          <small>{mb(savedBytes)} of maps and aircraft saved</small>
        </div>
      </div>
      {!hasStorage() ? (
        <p>
          Offline storage is unavailable. Use the production game over HTTPS or localhost and allow site
          storage.
        </p>
      ) : (
        <>
          {shell === 'pending' && <p>Saving the game for offline use…</p>}
          {shell === 'unavailable' && (
            <p>
              {import.meta.env.DEV
                ? 'Use the production preview to launch offline.'
                : 'Downloads still work, but offline launch is unavailable. Reconnect and reopen the game.'}
            </p>
          )}
          {packs.map((p) =>
            !p.model || sim.canUse(p.model) || p.saved ? <PackageRow key={p.label} pack={p} /> : null,
          )}
          <p>
            {!online ? 'Offline. Reconnect to download missing files. ' : ''}
            Save the Swiss Alps and Cessna 172 to fly offline at Samedan.{' '}
            {localPilot
              ? 'Use the local pilot profile for French airports and the Ambus 330.'
              : 'French airports and the Ambus 330 require an online sign-in.'}{' '}
            Sizes are shown before compression.
          </p>
        </>
      )}
    </>
  )
}
