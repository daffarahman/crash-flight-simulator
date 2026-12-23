import { models, type Model } from './aircraft'
import { stepTime, type Flight } from './flight'
import { api, request } from './gameApi'

export type FlightTotals = {
  flightMs: number
  crashes: number
  planesHit: number
  flights: Record<Model, number>
}

function empty(): FlightTotals {
  return {
    flightMs: 0,
    crashes: 0,
    planesHit: 0,
    flights: { '172': 0, '330': 0, '380': 0, '747': 0, '757': 0 },
  }
}

function valid(stats: FlightTotals) {
  const count = (n: number) => Number.isSafeInteger(n) && n >= 0
  return (
    stats &&
    count(stats.flightMs) &&
    count(stats.crashes) &&
    count(stats.planesHit) &&
    models.every((model) => count(stats.flights?.[model]))
  )
}

export function favoritePlane({ flights }: FlightTotals) {
  let favorite: Model | undefined
  for (const model of models) if (flights[model] > (favorite ? flights[favorite] : 0)) favorite = model
  return favorite
}

export function flightDuration(ms: number) {
  const seconds = Math.floor(ms / 1000)
  return [Math.floor(seconds / 3600), Math.floor(seconds / 60) % 60, seconds % 60]
    .map((n) => String(n).padStart(2, '0'))
    .join(':')
}

// Each browser only uploads its own counters. Account totals are for display
// only, so retrying a checkpoint never uploads another device's flights.
export class PlayerStats {
  local = empty()
  private deviceId = ''
  private key: string
  private pending = empty()
  private started = false
  private crashed = false
  private hits = 0
  private checkpoint = 0
  private syncing?: Promise<FlightTotals>
  persistent = true

  constructor(private playerId?: string) {
    this.key = 'flight-stats-v1:' + (playerId ?? 'guest')
    this.read()
  }

  get onlineAccount() {
    return !!api && !!this.playerId
  }

  private read() {
    if (!this.persistent || typeof window === 'undefined') return
    try {
      const saved = JSON.parse(localStorage.getItem(this.key) ?? 'null')
      // Saves from before the Ambaing 757 retain their counters and device ID.
      if (saved?.stats?.flights && saved.stats.flights['757'] === undefined) saved.stats.flights['757'] = 0
      if (saved && typeof saved.deviceId === 'string' && valid(saved.stats)) {
        this.deviceId = saved.deviceId
        this.local = saved.stats
      }
    } catch {
      // A missing or damaged record starts fresh.
    }
  }

  begin() {
    this.save()
    this.started = this.crashed = false
    this.hits = this.checkpoint = 0
  }

  // Only the live physics loop calls this. Count a start on its first tick,
  // after loading and any control prompt, and keep counting across map transfers.
  step(f: Flight) {
    const first = !this.started
    if (first) {
      this.pending.flights[f.model]++
      this.started = true
    }
    if (!f.crashed && !f.grounded && f.frame.ditchTime < 0 && f.wheelHeightFt > 0)
      this.pending.flightMs += stepTime * 1000
    const crash = f.crashed && !this.crashed
    if (crash) {
      this.pending.crashes++
      this.crashed = true
    }
    const hits = f.frame.planesHit.size - this.hits
    this.pending.planesHit += hits
    this.hits += hits
    if (first || crash || hits || f.elapsed - this.checkpoint >= 30) {
      this.checkpoint = f.elapsed
      this.save()
    }
  }

  save() {
    const delta = this.pending
    if (!delta.flightMs && !delta.crashes && !delta.planesHit && !favoritePlane(delta)) return
    // Merge with any checkpoints another tab has written since this one started.
    this.read()
    this.local.flightMs += Math.round(delta.flightMs)
    this.local.crashes += delta.crashes
    this.local.planesHit += delta.planesHit
    for (const model of models) this.local.flights[model] += delta.flights[model]
    this.pending = empty()
    if (this.onlineAccount) this.deviceId ||= crypto.randomUUID()
    if (typeof window !== 'undefined') {
      try {
        localStorage.setItem(this.key, JSON.stringify({ deviceId: this.deviceId, stats: this.local }))
      } catch {
        this.persistent = false
      }
    }
    this.syncing = undefined
    this.retry()
  }

  retry() {
    if (this.onlineAccount && favoritePlane(this.local)) void this.sync().catch(() => {})
  }

  sync() {
    if (this.syncing) return this.syncing
    this.read()
    if (!this.onlineAccount) return Promise.resolve(this.local)
    const { playerId, local: stats } = this
    const deviceId = (this.deviceId ||= crypto.randomUUID())
    const task = request('flight/stats', 'POST', undefined, { playerId, deviceId, stats })
      .then(async (response) => {
        const data = await response.json()
        if (data.playerId !== playerId || !valid(data.stats)) throw new Error('Invalid player stats')
        return data.stats as FlightTotals
      })
      .finally(() => {
        if (this.syncing === task) this.syncing = undefined
      })
    return (this.syncing = task)
  }
}

const pilots = new Map<string | undefined, PlayerStats>()
export function statsFor(id?: string) {
  if (!pilots.has(id)) pilots.set(id, new PlayerStats(id))
  return pilots.get(id)!
}
