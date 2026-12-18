import { useState } from 'react'
import {
  Check,
  CloudOff,
  Download,
  HardDriveDownload,
  MonitorDown,
  MountainSnow,
  Plane,
  RefreshCw,
  Trash2,
  TriangleAlert,
} from 'lucide-react'
import { base, download, engadin, hasStorage, mb, removePack, useDownloads } from './downloads'
import { applyUpdate, installGame, usePwa } from './pwa'
import { sim } from './sim'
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
      <p>For offline flights, check that the game and maps are saved in Downloads.</p>
    </>
  )
}

export function MenuStatus() {
  useDownloads()
  const { online, update, applying } = usePwa()
  const p = !base.loaded
    ? base
    : engadin.busy || (engadin.error && !engadin.loaded && sim.needsSwiss)
      ? engadin
      : null
  if (p) {
    const error = !p.busy && p.error
    const message = error ? p.error : p.busy ? mb(p.bytes) + ' / ' + mb(p.total) : 'Download ' + mb(p.total)
    return (
      <button
        className="pack-status"
        title={p.label + ' · ' + message}
        onClick={() => (p.busy ? sim.open('downloads') : void download(p))}
      >
        {error ? <TriangleAlert /> : <HardDriveDownload />}
        <span>
          {error ? 'Retry scenery' : p.label}
          <small>{message}</small>
        </span>
        {p.busy && <progress aria-label={p.label} value={p.bytes} max={p.total} />}
      </button>
    )
  }
  if (update && sim.menu === 'mode')
    return (
      <button className="pack-status" disabled={applying} onClick={applyUpdate}>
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

export function MenuBrand() {
  return (
    <svg className="menu-brand" viewBox="0 0 68 32" aria-hidden="true">
      <path
        fill="currentColor"
        d="M0 4h25l3 6H6zm9 9h20l2 5H15zm10 8h12l1 5h-7zM68 4H43l-3 6h22zm-9 9H39l-2 5h16zm-10 8H37l-1 5h7z"
      />
      <path fill="#fff" d="M34 0l5 12-5 20-5-20z" />
    </svg>
  )
}

function PackageRow({ pack: p }: { pack: typeof base }) {
  const [confirm, setConfirm] = useState(false)
  const { online } = usePwa()
  const saved = p.saved === p.total
  const Icon = p === base ? Plane : MountainSnow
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
          <small>{p === base ? 'Both aircraft · Required' : 'Samedan · Optional'}</small>
          <small className={saved ? 'green' : ''}>{status}</small>
        </div>
        {!p.busy && !confirm && (
          <div className="pack-buttons">
            {!saved && (
              <button
                className="active"
                disabled={!online}
                aria-label={'Download ' + p.label}
                onClick={() => download(p, p === base && !p.loaded)}
              >
                <Download />
                {p.saved ? 'Resume' : 'Save'}
              </button>
            )}
            {!!p.saved && (
              <button aria-label={'Remove ' + p.label} onClick={() => setConfirm(true)}>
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
            {p === base
              ? 'Remove the base map and aircraft? All flights will need this pack on the next launch.'
              : 'Remove the Swiss map from this device?'}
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
  const ready = shell === 'ready' && base.saved === base.total && hasStorage()
  return (
    <>
      <div className="offline-summary" role="status">
        {ready ? <Check /> : <HardDriveDownload />}
        <div>
          <strong>{ready ? 'Ready for offline flight' : 'Offline setup'}</strong>
          <small>{mb(base.saved + engadin.saved)} of maps and aircraft saved</small>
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
                : 'Maps can be saved, but offline launch is unavailable. Reconnect and reopen the game.'}
            </p>
          )}
          <PackageRow pack={base} />
          <PackageRow pack={engadin} />
          <p>
            {!online ? 'Offline. Reconnect to download missing files. ' : ''}
            {base.saved < base.total ? 'All flights need the French Alps pack. ' : ''}
            Flights to or from Samedan also need the Swiss Alps. Sizes are shown before compression.
          </p>
        </>
      )}
    </>
  )
}
