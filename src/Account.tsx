import { useEffect, useState } from 'react'
import { CloudOff, LogOut, RefreshCw, UserRound } from 'lucide-react'
import googleSignIn from './google-sign-in.svg'
import { starter } from './downloads'
import { usePwa } from './pwa'
import { sim, type Player } from './sim'

declare const __FLIGHT_DEV_SERVER__: boolean
const api = import.meta.env.VITE_GAME_API_ORIGIN?.replace(/\/$/, '')
// Even a development-mode build or a failed API request must never enable this profile.
export const localPilot =
  __FLIGHT_DEV_SERVER__ && !api && ['localhost', '127.0.0.1', '[::1]'].includes(location.hostname)
    ? { id: 'local-dev', displayName: 'Local pilot' }
    : null
export const accountsEnabled = !!api || !!localPilot
const guestKey = 'flight-dev-guest'
let checking: AbortController | undefined
let unavailable = false
let changing = false

export function startLocalPilot() {
  if (!localPilot) return
  try {
    if (sessionStorage.getItem(guestKey) === '1') return
  } catch {}
  sim.setPlayer(localPilot)
}

function Profile({ access }: { access: string }) {
  const { player } = sim
  return (
    <div className="account-profile">
      <UserRound aria-hidden="true" />
      <div>
        <strong>{player?.displayName ?? 'Guest pilot'}</strong>
        <span>{player ? access : starter.label + ' · Samedan (LSZS)'}</span>
      </div>
    </div>
  )
}

function LocalAccount() {
  const { player } = sim
  function switchProfile() {
    try {
      if (player) sessionStorage.setItem(guestKey, '1')
      else sessionStorage.removeItem(guestKey)
    } catch {}
    sim.setPlayer(player ? null : localPilot)
    sim.close()
  }
  return (
    <>
      <Profile access="All aircraft and airports" />
      <p>Local development only. Switching profiles resets the flight setup and keeps your downloads.</p>
      <button className="option" onClick={switchProfile}>
        <UserRound /> {player ? 'Switch to guest' : 'Switch to local pilot'}
      </button>
    </>
  )
}

export function AccountButton() {
  const { online } = usePwa()
  useEffect(() => {
    if (api && /^#account=(connected|cancelled|failed)$/.test(location.hash)) sim.open('account')
  }, [])
  // Recheck when returning to the menu or switching back from another game.
  useEffect(() => {
    if (!api) return
    const refresh = () => {
      if (!checking && !changing) void checkSession()
    }
    refresh()
    window.addEventListener('focus', refresh)
    return () => {
      window.removeEventListener('focus', refresh)
      checking?.abort()
      checking = undefined
    }
  }, [online])
  if (!accountsEnabled) return null
  const label = localPilot ? (sim.player?.displayName ?? 'Guest') : sim.signedIn ? 'Account' : 'Sign in'
  return (
    <button title="Account" aria-haspopup="dialog" onClick={() => sim.open('account')}>
      <UserRound />
      <span>{label}</span>
    </button>
  )
}

// Only the API host receives the session cookie. Neither tokens nor player
// details are persisted in the game's offline cache.
async function request(path: string, method: 'GET' | 'POST', signal?: AbortSignal) {
  const timeout = AbortSignal.timeout(12000)
  const response = await fetch(api + '/v1/' + path, {
    method,
    signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
    credentials: 'include',
    cache: 'no-store',
    redirect: 'error',
    headers: method === 'POST' ? { 'X-Game-Request': '1' } : {},
  })
  if (!response.ok) throw new Error('Account service unavailable')
  return response
}

// For real accounts only a valid /me response grants access. The redirect hash is for feedback only.
export async function checkSession() {
  if (localPilot) return sim.player === localPilot
  if (changing) return false
  checking?.abort()
  unavailable = false
  if (!api || !navigator.onLine) {
    checking = undefined
    sim.setPlayer(null)
    return false
  }
  const controller = (checking = new AbortController())
  sim.dirty()
  let player: Player | null = null
  try {
    const response = await request('me', 'GET', controller.signal)
    const data = await response.json()
    if (data.player !== null) {
      const { id, displayName } = data.player
      if (typeof id !== 'string' || !id.trim() || typeof displayName !== 'string')
        throw new Error('Invalid profile')
      player = { id, displayName }
    }
  } catch {
    if (!controller.signal.aborted) unavailable = true
  }
  if (controller.signal.aborted) return false
  checking = undefined
  sim.setPlayer(player)
  return !!player
}

export function Account() {
  return localPilot ? <LocalAccount /> : <OnlineAccount />
}

function OnlineAccount() {
  const { online } = usePwa()
  const [result, setResult] = useState(() => location.hash.slice('#account='.length))
  const { player } = sim
  const [error, setError] = useState('')

  useEffect(() => {
    if (location.hash.startsWith('#account='))
      history.replaceState(null, '', location.pathname + location.search)
    if (!checking) void checkSession()
  }, [])

  async function changeSession() {
    if (changing || checking) return
    changing = true
    sim.dirty()
    setError('')
    setResult('')
    try {
      if (player) {
        await request('auth/logout', 'POST')
        sim.setPlayer(null)
      } else {
        const response = await request('auth/google', 'POST')
        const { url } = await response.json()
        if (new URL(url).origin !== 'https://accounts.google.com') throw new Error('Unexpected sign-in URL')
        if (sim.panel === 'account') location.assign(url)
      }
    } catch {
      setError(
        player
          ? 'Could not sign out. Please try again.'
          : 'Could not start Google sign-in. Please try again.',
      )
    } finally {
      changing = false
      sim.dirty()
    }
  }

  if (!online)
    return (
      <>
        <h3>
          <CloudOff size={16} /> Offline
        </h3>
        <p>Save the Swiss Alps and {starter.label} to fly offline at Samedan. Reconnect to sign in.</p>
      </>
    )
  if (checking) return <p role="status">Checking your account…</p>
  if (unavailable)
    return (
      <>
        <p role="alert">Could not reach your account. You can still fly the {starter.label} at Samedan.</p>
        <button className="option" onClick={() => checkSession()}>
          <RefreshCw /> Retry
        </button>
      </>
    )
  return (
    <>
      <Profile access="Signed in with Google" />
      {error && <p role="alert">{error}</p>}
      {result === 'cancelled' && <p role="status">Google sign-in cancelled.</p>}
      {(result === 'failed' || (result === 'connected' && !player)) && (
        <p role="alert">Could not finish sign-in. Please try again.</p>
      )}
      {player ? (
        <>
          <p>Signing out ends your session in all Made by Dap games on this browser.</p>
          <button className="option" disabled={changing} onClick={changeSession}>
            <LogOut /> {changing ? 'Signing out…' : 'Sign out'}
          </button>
        </>
      ) : (
        <>
          <p>
            Fly a local circuit, try Free flight or explore the Engadin valley. Sign in to fly the Ambus 330,
            Ambus 380 or Ambaing 747 and plan routes between airports.
          </p>
          <button className="google-login" disabled={changing} onClick={changeSession}>
            <img width="198" height="44" alt="Sign in with Google" src={googleSignIn} />
          </button>
          <button className="guest-flight" onClick={() => sim.close()}>
            Continue as guest
          </button>
        </>
      )}
      <p className="account-links">
        <a href="/about/" target="_blank" rel="noopener">
          Made by Dap Games
        </a>
        {' · '}
        <a href="/privacy/" target="_blank" rel="noopener">
          Privacy policy
        </a>
      </p>
    </>
  )
}
