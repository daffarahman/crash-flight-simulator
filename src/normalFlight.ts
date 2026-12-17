import { Vector3 } from 'three'
import type { Flight } from './flight.ts'
import { startsAt, type GroundStart } from './starts.ts'
import { B, J, clamp, type Field } from './world.ts'

function gate(position: Vector3, radius = 270) {
  return { position, radius }
}

// Shared valley crossing in world metres, eastbound. Climb before the ridge
// west of Courchevel. The turns at each end depend on the runway in use.
const crossing = [
  gate(new Vector3(-53000, 910, -15300)),
  gate(new Vector3(-48700, 1110, -12500)),
  gate(new Vector3(-45000, 1300, -11900)),
  gate(new Vector3(-40000, 1550, -13000)),
  gate(new Vector3(-34000, 1930, -16000)),
  gate(new Vector3(-28000, 2330, -17000)),
  gate(new Vector3(-22000, 2680, -17000)),
  gate(new Vector3(-16000, 2800, -15000)),
  gate(new Vector3(-10000, 2800, -12000)),
  gate(new Vector3(-4000, 2650, -10000)),
]

function route(start: GroundStart, destination: Field, end: 0 | 1, markers: ReturnType<typeof gate>[]) {
  const threshold = destination.at(end * destination.length)
  // Precompute the distance still to fly after each capture, including final.
  let remaining = 0
  const gates = markers.map((marker) => ({ ...marker, remaining: 0 }))
  for (let i = gates.length - 1; i >= 0; i--) {
    remaining += gates[i].position.distanceTo(gates[i + 1]?.position ?? threshold)
    gates[i].remaining = remaining
  }
  const distance = start.field.at(start.d).distanceTo(gates[0].position) + remaining
  return { start, destination, runway: destination.ends[end], threshold, gates, distance }
}

export const routes = [
  route(startsAt(J, 'Runway')[0], B, 1, [
    gate(J.at(-1700, 0, 150), 155),
    gate(new Vector3(1900, 2170, -2700), 145),
    gate(new Vector3(1820, 2270, -4400), 160),
    gate(new Vector3(980, 2390, -6000), 180),
    gate(new Vector3(-1000, 2530, -8000), 230),
    ...crossing.slice().reverse(),
    gate(new Vector3(-56800, 730, -17600), 210),
    gate(new Vector3(-58100, 610, -19400), 160),
    gate(B.at(B.length + 4600, 0, 262), 125),
    gate(B.at(B.length + 2700, 0, 158), 110),
  ]),
  route(startsAt(B, 'Runway')[1], J, 0, [
    gate(B.at(B.length + 1700, 0, 175), 145),
    gate(new Vector3(-57500, 640, -19700), 230),
    gate(new Vector3(-55500, 790, -17100), 220),
    ...crossing,
    gate(new Vector3(-600, 2520, -8600), 220),
    gate(new Vector3(1500, 2400, -7000), 180),
    gate(new Vector3(2580, 2300, -5500), 150),
    gate(new Vector3(2860, 2200, -3750), 130),
    gate(new Vector3(2450, 2140, -2630), 100),
    gate(J.at(-2350, 0, 140), 110),
  ]),
]
export type Route = (typeof routes)[number]

export class NormalFlight {
  captured = 0
  result?: 'complete' | 'failed'
  private touchdown?: number

  constructor(readonly route: Route) {}

  get next(): Route['gates'][number] | undefined {
    return this.route.gates[this.captured]
  }

  remaining(p: Vector3) {
    if (this.result === 'complete') return 0
    if (this.next) return p.distanceTo(this.next.position) + this.next.remaining
    const field = this.route.destination
    const d = field.along(p.x, p.z)
    return Math.hypot(d - clamp(d, 0, field.length), field.across(p.x, p.z))
  }

  update(f: Flight) {
    if (this.result) return
    if (f.crashed || f.wheels.some((w) => w.busted)) {
      this.result = 'failed'
      return
    }
    if (this.next) {
      const { position, radius } = this.next
      if (
        !f.grounded &&
        Math.abs(f.p.y - position.y) <= radius &&
        (f.p.x - position.x) ** 2 + (f.p.z - position.z) ** 2 <= radius ** 2
      )
        this.captured++
      return
    }
    // Require actual main-wheel touchdown on the strip. Give the gear time
    // to settle before awarding the landing, even after a short bounce.
    const field = this.route.destination
    const d = field.along(f.p.x, f.p.z)
    const onRunway = d >= 0 && d <= field.length && Math.abs(field.across(f.p.x, f.p.z)) <= field.width / 2
    if (!onRunway || f.airTime > 0.7) this.touchdown = undefined
    else if (f.lastTouch === f.elapsed) this.touchdown = f.elapsed
    if (this.touchdown !== undefined && f.grounded && f.elapsed - this.touchdown >= 1)
      this.result = 'complete'
  }
}
