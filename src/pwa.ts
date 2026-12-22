import { useEffect, useSyncExternalStore } from 'react'

interface InstallPrompt extends Event {
  prompt(): Promise<{ outcome: 'accepted' | 'dismissed' }>
}

const standalone = matchMedia('(display-mode: standalone)')
export const touchPortrait = matchMedia('(pointer: coarse) and (orientation: portrait)')

function lockLandscape() {
  if (!matchMedia('(pointer: coarse)').matches) return
  // Some browsers require fullscreen. The rotate prompt covers unsupported or denied locks.
  screen.orientation?.lock?.('landscape').catch(() => {})
}

export async function toggleFullscreen() {
  try {
    if (document.fullscreenElement) await document.exitFullscreen()
    else {
      await document.documentElement.requestFullscreen()
      lockLandscape()
    }
  } catch {
    // The browser may deny fullscreen even when the API is available.
  }
}

const listeners = new Set<() => void>()
let state = {
  installed: standalone.matches || !!(navigator as Navigator & { standalone?: boolean }).standalone,
  prompt: undefined as InstallPrompt | undefined,
  online: navigator.onLine,
  shell: 'pending' as 'pending' | 'ready' | 'unavailable',
  check: 'idle' as 'idle' | 'checking' | 'current' | 'failed',
  update: undefined as ServiceWorker | undefined,
  applying: false,
}

function change(patch: Partial<typeof state>) {
  state = { ...state, ...patch }
  listeners.forEach((fn) => fn())
}
function subscribe(fn: () => void) {
  listeners.add(fn)
  return () => {
    listeners.delete(fn)
  }
}
export function usePwa() {
  return useSyncExternalStore(subscribe, () => state)
}

export async function installGame() {
  const prompt = state.prompt
  if (!prompt) return
  change({ prompt: undefined })
  try {
    if ((await prompt.prompt()).outcome === 'accepted') change({ installed: true })
  } catch {
    // A browser may revoke the install prompt. The manual instructions remain available.
  }
}

export async function checkForUpdates() {
  if (!state.online || state.shell !== 'ready' || state.check === 'checking' || state.update) return
  change({ check: 'checking' })
  try {
    const registration = await navigator.serviceWorker.ready
    await registration.update()
    // update() can resolve before the new worker finishes caching the game.
    // The statechange listener below reports the result of that installation.
    if (registration.waiting) change({ update: registration.waiting, check: 'idle' })
    else if (!registration.installing) change({ check: 'current' })
  } catch {
    change({ check: 'failed' })
  }
}

export function applyUpdate() {
  if (!state.update || state.applying) return
  change({ applying: true })
  state.update.postMessage('apply-update')
  window.setTimeout(() => change({ applying: false }), 10000)
}

export function startPwa() {
  lockLandscape()
  window.addEventListener('online', () => change({ online: true }))
  window.addEventListener('offline', () => change({ online: false, check: 'idle' }))
  window.addEventListener('beforeinstallprompt', (event) => {
    event.preventDefault()
    change({ prompt: event as InstallPrompt })
  })
  window.addEventListener('appinstalled', () => change({ installed: true, prompt: undefined }))
  if (!import.meta.env.PROD || !('serviceWorker' in navigator) || !window.isSecureContext) {
    change({ shell: 'unavailable' })
    return
  }
  const sw = navigator.serviceWorker
  sw.addEventListener('controllerchange', () => {
    if (state.applying) location.reload()
    else change({ update: undefined, check: 'idle' })
  })
  sw.register('/sw.js', { updateViaCache: 'none' })
    .then((registration) => {
      function watch() {
        const worker = registration.installing
        if (!worker) return
        if (registration.active) change({ check: 'checking' })
        worker.addEventListener('statechange', () => {
          if (worker.state === 'installed' && registration.active) change({ update: worker, check: 'idle' })
          if (worker.state === 'redundant') {
            if (!registration.active) change({ shell: 'unavailable' })
            else if (!registration.waiting && !registration.installing) change({ check: 'failed' })
          }
        })
      }
      if (registration.waiting) change({ update: registration.waiting })
      registration.addEventListener('updatefound', watch)
      watch()
      void sw.ready.then(() => change({ shell: 'ready' }))
      window.addEventListener('online', () => {
        void registration.update().catch(() => {})
      })
    })
    .catch(() => change({ shell: 'unavailable' }))
}

export function useFlightWakeLock(flying: boolean) {
  useEffect(() => {
    if (!flying || !navigator.wakeLock || document.hidden) return
    let cancelled = false
    let lock: WakeLockSentinel | undefined
    navigator.wakeLock
      .request('screen')
      .then((sentinel) => {
        if (cancelled) void sentinel.release()
        else lock = sentinel
      })
      .catch(() => {}) // Unsupported or denied by the device's power policy.
    return () => {
      cancelled = true
      void lock?.release()
    }
  }, [flying])
}
