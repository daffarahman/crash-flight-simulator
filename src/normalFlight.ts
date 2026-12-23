import type { Vector3 } from 'three'
import type { Flight } from './flight.ts'
import type { Route } from './routes.ts'
import { clamp, rad } from './world.ts'

export class NormalFlight {
  captured = 0
  result?: 'complete' | 'failed'
  transition?: 'loading' | 'rendering' | 'ready'
  private touchdown?: number

  constructor(readonly route: Route) {}

  get next(): Route['gates'][number] | undefined {
    return this.route.gates[this.captured]
  }

  get visibleGates() {
    if (this.result) return []
    const gates = this.route.gates.slice(this.captured)
    // Beyond END the route uses the destination map's coordinate system.
    const exit = gates.findIndex((gate) => gate.entry)
    if (exit >= 0) gates.length = exit + 1
    return gates
  }

  remaining(p: Vector3) {
    if (this.result === 'complete') return 0
    if (this.next) return p.distanceTo(this.next.position) + this.next.remaining
    const { destination, threshold, landing } = this.route
    const d = destination.along(p.x, p.z)
    const end = destination.along(threshold.x, threshold.z)
    if (landing.course === destination.course ? d < end : d > end) return p.distanceTo(threshold)
    return Math.hypot(d - clamp(d, 0, destination.length), destination.across(p.x, p.z))
  }

  // Both ends of the transfer have the same track and altitude. Translate the
  // aircraft without resetting its attitude, velocity, controls or flight time.
  enterMap(f: Flight) {
    const exit = this.next
    if (this.transition !== 'loading' || !exit?.entry) return
    const shift = exit.entry.clone().sub(exit.position)
    f.p.add(shift)
    if (f.frame.active) for (const part of f.frame.rig.parts) part.p.add(shift)
    f.read()
    this.captured++
    this.transition = 'rendering'
  }

  update(f: Flight) {
    if (this.result || this.transition) return
    if (f.crashed || f.wheels.some((w) => w.busted)) {
      this.result = 'failed'
      return
    }
    if (this.next) {
      const { position, radius, entry } = this.next
      if (
        !f.grounded &&
        Math.abs(f.p.y - position.y) <= radius &&
        (f.p.x - position.x) ** 2 + (f.p.z - position.z) ** 2 <= radius ** 2
      ) {
        if (entry) this.transition = 'loading'
        else this.captured++
      }
      return
    }
    // Check direction at main-wheel contact, before braking or turning off.
    // Give the gear time to settle even after a short bounce.
    const { destination: field, landing, runway } = this.route
    const d = field.along(f.p.x, f.p.z)
    const onRunway = d >= 0 && d <= field.length && Math.abs(field.across(f.p.x, f.p.z)) <= field.width / 2
    if (!onRunway || f.airTime > 0.7) this.touchdown = undefined
    else if (f.lastTouch === f.elapsed) {
      const course = landing.course * rad
      const forward = f.v.x * Math.sin(course) - f.v.z * Math.cos(course)
      if (forward > 0 && Math.cos(f.hdg * rad - course) > 0.7) this.touchdown = f.elapsed
      else f.message('Wrong direction · Land on ' + runway, 6)
    }
    if (this.touchdown !== undefined && f.grounded && f.elapsed - this.touchdown >= 1) {
      this.result = 'complete'
      f.message('Flight complete · ' + field.id + ' ' + runway, 8)
    }
  }
}
