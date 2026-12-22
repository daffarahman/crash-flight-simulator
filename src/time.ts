export const defaultTime = 14 * 60 + 30

// Count actual play time. The physics step caps long frames to keep the
// solver stable, but slow rendering must never slow down the sun.
export class FlightClock {
  private elapsed = 0
  private since?: number

  reset() {
    this.since = undefined
    this.elapsed = 0
  }

  setRunning(running: boolean, now = performance.now()) {
    if (running) this.since ??= now
    else if (this.since !== undefined) {
      this.elapsed += now - this.since
      this.since = undefined
    }
  }

  minutes(start: number, now = performance.now()) {
    const ms = this.elapsed + (this.since === undefined ? 0 : now - this.since)
    return (start + ms / 60000) % 1440
  }
}

export function clockText(minutes: number, withSeconds = false) {
  const seconds = Math.floor(minutes * 60 + 1e-8) % 86400
  const digits = (n: number) => String(Math.floor(n)).padStart(2, '0')
  const hhmm = digits(seconds / 3600) + ':' + digits((seconds / 60) % 60)
  return withSeconds ? hhmm + ':' + digits(seconds % 60) : hhmm
}
