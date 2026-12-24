import { MathUtils } from 'three'
import { Airframe } from './crash.ts'
import { Flight, type Effect } from './flight.ts'
import { NormalFlight } from './normalFlight.ts'
import type { Shell } from './shell.ts'
import { Section } from './structure.ts'
import { clamp } from './world.ts'

const duration = 30
export const sampleTime = 1 / 30
const { lerp } = MathUtils

// Share each revision of the damaged skin across samples while the section tumbles.
function skin(shell: Shell) {
  const panels = new Float32Array(shell.panels.length * 5)
  for (const p of shell.panels) {
    const i = p.index * 5
    p.shift.toArray(panels, i)
    panels[i + 3] = p.strain
    panels[i + 4] = p.loose?.index ?? -1
  }
  return { revision: shell.revision, panels }
}

const skins = new WeakMap<Shell, ReturnType<typeof skin>>()
function section(s: Section) {
  const shell = s.shell
  let surface
  if (shell?.revision) {
    surface = skins.get(shell)
    if (surface?.revision !== shell.revision) {
      surface = skin(shell)
      skins.set(shell, surface)
    }
  }
  return {
    p: s.p.clone(),
    q: s.q.clone(),
    attached: s.attached,
    control: s.control,
    damage: s.damage,
    scorched: s.scorched,
    strain: s.parent?.strain ?? 0,
    broken: !!s.parent?.broken,
    wear: s.parent?.strain ? s.parent.links.map((l) => l.wear) : undefined,
    dents: s.dents.map((d) =>
      d.depth ? { at: d.at.clone(), axis: d.axis.clone(), depth: d.depth } : undefined,
    ),
    surface,
  }
}

function structure(f: Flight) {
  return {
    step: f.frame.stepNo,
    parts: f.frame.rig.parts.map(section),
    scraps: f.debris
      .filter((s) => s.kind === 'skin')
      .map((s) => ({
        index: s.index,
        id: s.id,
        center: s.center,
        p: s.p.clone(),
        q: s.q.clone(),
      })),
  }
}

function snapshot(f: Flight, previous?: ReturnType<typeof structure>) {
  const { frame } = f
  // A wreck at rest can keep emitting smoke for many seconds.
  const shape = !frame.active ? undefined : previous?.step === frame.stepNo ? previous : structure(f)
  return {
    model: f.model,
    elapsed: f.elapsed,
    scenario: f.scenario,
    p: f.p.clone(),
    q: f.q.clone(),
    v: f.v.clone(),
    w: f.w.clone(),
    wheels: f.wheels.map((wheel) => ({ ...wheel })),
    health: f.health.slice(),
    wingFlex: f.wingFlex.slice(),
    throttle: f.throttle,
    power: f.power,
    propAngle: f.propAngle,
    fanAngles: f.fanAngles.slice(),
    gear: f.gear,
    flaps: f.flaps,
    steer: f.steer,
    yawInput: f.yawInput,
    rollInput: f.fbw?.aileron ?? f.rollInput,
    pitchInput: f.fbw?.elevator ?? f.pitchInput,
    grounded: f.grounded,
    brake: f.brake,
    spoiler: f.spoiler,
    spoilerTravel: f.spoilerTravel,
    stall: f.stall,
    parked: f.parked,
    crashed: f.crashed,
    impact: f.impact,
    crashTime: frame.crashTime,
    headingAtImpact: frame.headingAtImpact,
    shape,
  }
}
type Pose = ReturnType<typeof snapshot>
type Frame = {
  player: Pose
  traffic: Map<number, Pose>
  minutes: number
  captured?: number
  result?: NormalFlight['result']
}
type Batch = { time: number; events: Effect[] }

type Transform = Pick<Flight, 'p' | 'q'>
function place(target: Transform, a: Transform, b: Transform, t: number) {
  target.p.lerpVectors(a.p, b.p, t)
  target.q.copy(a.q)
  if (t) target.q.slerp(b.q, t)
}

// Only these stand-ins are ever moved by the playhead. The live solver, its
// debris, contact history and controls stay exactly where the pilot paused.
class DisplayPlane extends Flight {
  private scraps: Section[] = []

  show(a: Pose, b: Pose, t: number) {
    this.scenario = a.scenario
    place(this, a, b, t)
    this.v.lerpVectors(a.v, b.v, t)
    this.w.lerpVectors(a.w, b.w, t)
    this.elapsed = lerp(a.elapsed, b.elapsed, t)
    this.read()
    this.parked = a.parked
    this.crashed = a.crashed
    this.grounded = a.grounded
    this.brake = a.brake
    this.spoiler = a.spoiler
    this.stall = a.stall
    for (const key of [
      'impact',
      'throttle',
      'power',
      'flaps',
      'spoilerTravel',
      'gear',
      'steer',
      'rollInput',
      'pitchInput',
      'yawInput',
    ] as const)
      this[key] = lerp(a[key], b[key], t)
    if (this.fbw) {
      this.fbw.aileron = this.rollInput
      this.fbw.elevator = this.pitchInput
    }
    // A prop can turn more than one full revolution between samples.
    const turn = 2 * Math.PI
    const rate = this.isJet ? 12 + a.power * 36 : (58 + a.power * 194) * a.health[0]
    const diff = b.propAngle - a.propAngle
    const turns = Math.round(((b.elapsed - a.elapsed) * rate - diff) / turn)
    this.propAngle = a.propAngle + t * (diff + turns * turn)
    this.fanAngles.forEach((_, i) => (this.fanAngles[i] = lerp(a.fanAngles[i], b.fanAngles[i], t)))
    this.health.forEach((_, i) => (this.health[i] = a.health[i]))
    this.wingFlex.forEach((_, i) => (this.wingFlex[i] = lerp(a.wingFlex[i], b.wingFlex[i], t)))
    this.wheels.forEach((wheel, i) => {
      Object.assign(wheel, a.wheels[i])
      for (const key of ['angle', 'bogie', 'stroke', 'fold'] as const)
        wheel[key] = lerp(a.wheels[i][key], b.wheels[i][key], t)
    })
    if (!a.shape) {
      if (this.frame.active) this.frame = new Airframe(this.model)
      return
    }
    const frame = this.frame
    frame.active = true
    frame.crashTime = a.crashTime
    frame.headingAtImpact = a.headingAtImpact
    frame.separated.length = 0
    a.shape.scraps.forEach((piece, i) => {
      const s = (this.scraps[piece.index] ??= new Section(piece.id, 'skin', piece.center, 1, 1))
      place(s, piece, b.shape?.scraps[i] ?? piece, t)
      frame.separated.push(s)
    })
    a.shape.parts.forEach((part, i) => {
      const s = frame.rig.parts[i]
      place(s, part, b.shape?.parts[i] ?? part, t)
      s.attached = part.attached
      s.control = part.control
      s.damage = part.damage
      s.scorched = part.scorched
      if (!s.attached) frame.separated.push(s)
      if (s.parent) {
        s.parent.broken = part.broken
        s.parent.strain = part.strain
        s.parent.links.forEach((l, j) => (l.wear = part.wear?.[j] ?? 0))
      }
      s.dents.forEach((d, j) => {
        const dent = part.dents[j]
        d.depth = dent?.depth ?? 0
        if (dent) {
          d.at.copy(dent.at)
          d.axis.copy(dent.axis)
        }
      })
      const shell = s.shell
      if (!shell || shell.revision === (part.surface?.revision ?? 0)) return
      shell.revision = part.surface?.revision ?? 0
      const data = part.surface?.panels
      for (const p of shell.panels) {
        const j = p.index * 5
        if (data) p.shift.fromArray(data, j)
        else p.shift.setScalar(0)
        p.strain = data?.[j + 3] ?? 0
        p.loose = data ? this.scraps[data[j + 4]] : undefined
      }
    })
  }
}

function capture(
  f: Flight,
  traffic: readonly Flight[],
  minutes: number,
  route?: NormalFlight,
  last?: Frame,
): Frame {
  const moving = new Map<number, Pose>()
  traffic.forEach((other, i) => {
    if (other.frame.active) moving.set(i, snapshot(other, last?.traffic.get(i)?.shape))
  })
  return {
    player: snapshot(f, last?.player.shape),
    traffic: moving,
    minutes,
    captured: route?.captured,
    result: route?.result,
  }
}

export class FlightRecorder {
  private frames: Frame[] = []
  private batches: Batch[] = []
  private traffic: readonly Flight[] = []

  clear() {
    this.frames = []
    this.batches = []
    this.traffic = []
  }

  record(f: Flight, traffic: readonly Flight[], minutes: number, route?: NormalFlight) {
    this.traffic = traffic
    const last = this.frames.at(-1)
    if (last && last.player.crashed === f.crashed && f.elapsed - last.player.elapsed < sampleTime - 1e-7)
      return
    this.frames.push(capture(f, traffic, minutes, route, last))
    // Keep the sample just before the cutoff for interpolation.
    const cutoff = f.elapsed - duration
    while (this.frames.length > 1 && this.frames[1].player.elapsed <= cutoff) this.frames.shift()
    while (this.batches.length && this.batches[0].time < cutoff) this.batches.shift()
  }

  recordEffects(f: Flight) {
    if (f.effects.length) this.batches.push({ time: f.elapsed, events: f.effects.slice() })
  }

  playback(f: Flight, minutes: number, route?: NormalFlight) {
    if (!this.frames.length || f.elapsed <= this.frames[0].player.elapsed) return
    const frames = this.frames.slice()
    // Pause can fall between samples. Include the precise final pose.
    if (frames.at(-1)!.player.elapsed === f.elapsed) frames.pop()
    frames.push(capture(f, this.traffic, minutes, route))
    return new Replay(frames, this.batches, route)
  }
}

export class Replay {
  readonly flight: DisplayPlane
  readonly traffic = new Map<number, DisplayPlane>()
  readonly route?: NormalFlight
  readonly duration: number
  readonly impact?: number
  private readonly start: number
  private index = 0
  minutes = 0
  position = 0
  playing = true
  speed = 1

  constructor(
    private frames: Frame[],
    private batches: Batch[],
    route?: NormalFlight,
  ) {
    const end = frames.at(-1)!.player
    this.flight = new DisplayPlane(end.model)
    if (route) this.route = new NormalFlight(route.route)
    this.duration = Math.min(duration, end.elapsed - frames[0].player.elapsed)
    this.start = end.elapsed - this.duration
    if (end.crashed && end.crashTime >= this.start) this.impact = end.crashTime - this.start
    this.show(0)
  }

  effectsSince(time: number) {
    let i = this.batches.length
    while (i && this.batches[i - 1].time > this.flight.elapsed) i--
    let first = i
    while (first && this.batches[first - 1].time > time) first--
    return this.batches.slice(first, i)
  }

  seek(seconds: number) {
    this.playing = false
    this.show(clamp(seconds, 0, this.duration))
  }

  toggle() {
    if (this.position >= this.duration) this.show(0)
    this.playing = !this.playing
  }

  advance(dt: number) {
    if (!this.playing) return
    const next = this.position + dt * this.speed
    if (next >= this.duration) this.seek(this.duration)
    else this.show(next)
  }

  private show(position: number) {
    this.position = position
    const frames = this.frames
    const time = position === this.duration ? frames.at(-1)!.player.elapsed : this.start + position
    while (this.index && frames[this.index].player.elapsed > time) this.index--
    while (this.index + 1 < frames.length && frames[this.index + 1].player.elapsed <= time) this.index++
    const a = frames[this.index]
    const b = frames[this.index + 1] ?? a
    // Cut at the transfer gate so we never interpolate across the gap between maps.
    const transfer = a.captured !== b.captured && this.route?.route.gates[a.captured!]?.entry
    const t = a === b || transfer ? 0 : (time - a.player.elapsed) / (b.player.elapsed - a.player.elapsed)
    this.flight.show(a.player, b.player, t)
    this.minutes = a.minutes
    if (this.route) {
      this.route.captured = a.captured!
      this.route.result = a.result
    }
    for (const [i, f] of this.traffic) if (!a.traffic.has(i)) f.frame.active = false
    for (const [i, pose] of a.traffic) {
      let plane = this.traffic.get(i)
      if (!plane) this.traffic.set(i, (plane = new DisplayPlane(pose.model)))
      plane.show(pose, b.traffic.get(i) ?? pose, t)
    }
  }
}
