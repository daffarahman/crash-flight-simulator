import { Airframe, type Motion } from './crash.ts'
import { aircraft, type Model } from './aircraft.ts'
import { wingForces } from './aerodynamics.ts'
import { JetControls } from './flyByWire.ts'
import { landingThreshold, quickStarts, type FlightStart } from './starts.ts'
export { obstacles } from './structure.ts'
import { Quaternion, Vector3 as V, Euler } from 'three'
import {
  B,
  J,
  S,
  type Field,
  runwaySurface,
  clamp,
  rad,
  heading,
  height,
  groundNormal,
  surfaceAt,
  boundary,
  smooth,
  waterAt,
} from './world.ts'

const gravity = 9.81
type ReverseInput = 'keyboard' | 'throttle'
export const stepTime = 1 / 120
type ParticleKind = 'burst' | 'smoke' | 'sparks' | 'rubber' | 'dust' | 'spray'
export type Effect = {
  p: V
  v: V
  power: number
  scale: number
} & ({ kind: ParticleKind } | { kind: 'touchdown'; nose: boolean; slip: number })
const axis = new V()
const rotate = (q: Quaternion, w: V, t: number) => {
  const speed = w.length()
  if (speed > 1e-8)
    q.multiply(new Quaternion().setFromAxisAngle(axis.copy(w).normalize(), speed * t)).normalize()
}

function wheelState() {
  return { bogie: 0, airborne: 0, spin: 0, angle: 0, stroke: 0, busted: false, fold: 0, skew: 0 }
}

export class Flight {
  frame: Airframe
  health: number[]
  fanAngles: number[]
  fbw: JetControls | undefined
  constructor(public model: Model = '330') {
    this.fbw =
      model === '330' || model === '380' || model === '320' || model === '777' || model === '787'
        ? new JetControls()
        : undefined
    this.wheels = this.spec.wheels.map(wheelState)
    this.frame = new Airframe(model)
    this.health = this.spec.engines.map(() => 1)
    this.fanAngles = this.spec.engines.map(() => 0)
    if (this.spec.fixedGear) this.gear = this.gearTarget = 1
  }
  get spec() {
    return aircraft[this.model]
  }
  get isJet() {
    return this.model !== '172'
  }
  get wheelHeightFt() {
    return Math.max(0, this.agl - this.spec.clearance) * 3.28084
  }
  get groundSpeedKt() {
    return Math.round(Math.hypot(this.v.x, this.v.z) * 1.94384)
  }
  get verticalSpeedFpm() {
    return Math.round(this.v.y * 19.685) * 10
  }
  p = new V()
  v = new V()
  q = new Quaternion()
  w = new V()
  keys = new Set<string>()
  touch = { roll: 0, pitch: 0, yaw: 0, braking: false, cameraRoll: 0 }
  gear = 0
  gearTarget = 0
  flaps = 0
  flapTarget = 0
  throttle = 0.46
  power = 0.46
  propAngle = 0
  trim = 0
  brake = false
  spoiler = false
  spoilerTravel = 0
  private spoilerFrom = 0
  private spoilerTarget = 0
  private spoilerTime = 0
  private reverseHolds = new Set<ReverseInput>()
  rollInput = 0
  pitchInput = 0
  yawInput = 0
  wheels: ReturnType<typeof wheelState>[]
  get debris() {
    return this.frame.separated
  }
  integrity = 1
  crashed = false

  effects: Effect[] = []
  impact = 0
  grounded = false
  parked = false
  stall = false
  load = 1
  aoa = 0
  steer = 0
  elapsed = 0
  bank = 0
  pitch = 0
  hdg = 0
  agl = 0
  ias = 0
  scenario: FlightStart = quickStarts[0]
  fatigue = [0, 0]
  wingLoad = [1, 1]
  wingFlex = [0, 0]
  overstressed = false

  report = ''
  reportTime = 0
  lastTouch = -100
  limit = false
  airTime = 0
  static parkedAt(model: Model, position: V, yaw: number, roll = 0) {
    const f = new Flight(model)
    f.p.copy(position)
    f.q.setFromEuler(new Euler(0, yaw, roll, 'YXZ'))
    f.gear = f.gearTarget = 1
    f.throttle = f.power = 0
    f.brake = f.grounded = f.parked = true
    f.frame.align(f)
    f.frame.resting = true
    return f
  }
  static parkedAcross(field: Field, model: Model) {
    const d = field.length / 2
    // Nose to the left of the reference runway. The right wing points along
    // the runway, so its grade becomes roll, even on Courchevel's steep slope.
    const roll = Math.atan(field.grade(d))
    const clearance =
      (field === S || field.island ? 0 : runwaySurface) - aircraft[model].wheels[1].y / Math.cos(roll)
    const f = Flight.parkedAt(model, field.at(d, 0, clearance), (90 - field.course) * rad, roll)
    f.read()
    return f
  }
  reset(start: FlightStart | number, model = this.model) {
    Object.assign(this, new Flight(model))
    const light = !this.isJet
    const scenario = typeof start === 'number' ? quickStarts[start] : start
    this.scenario = scenario
    let course = 0,
      pitch = 0,
      roll = 0,
      speed = 0,
      descent = 0
    if (scenario.kind === 'cruise') {
      const swiss = scenario.field === S
      this.p.copy(swiss ? S.at(3800, 280, 840) : J.at(-5900, 1000, 1350))
      course = swiss ? 211 : 241
      if (scenario.field.island) {
        // Just offshore, looking along the Las Palmas waterfront to Gando.
        this.p.set(41800, 1150, 286800)
        course = 188
      }
      roll = swiss ? -0.035 : -0.12
      pitch = light ? 3.58 : 3.65
      speed = light ? 56 : 122 * Math.exp(this.p.y / 19500)
      this.trim = light ? 1.33 : 1.42
      this.throttle = light ? 0.75 : 0.3
    } else if (scenario.kind === 'water') {
      this.p.copy(B.at(-7500))
      this.p.y = height(this.p.x, this.p.z) + (light ? 21 : 25)
      course = B.course
      pitch = light ? 2.7 : 3.2
      speed = light ? 31 : 71.5 * Math.exp(this.p.y / 19500)
      descent = -2
      this.flaps = this.flapTarget = this.spec.maxFlaps
      this.trim = light ? 4.15 : 2.65
      this.throttle = light ? 0.2 : 0.22
    } else {
      this.gear = this.gearTarget = 1
      if ('d' in scenario) {
        const { field, d, r } = scenario
        course = scenario.course
        // Resolve the grade into pitch and roll for cross-runway taxi starts.
        const turn = (course - field.course) * rad
        pitch = Math.atan(field.grade(d) * Math.cos(turn)) / rad
        roll = -Math.atan(field.grade(d) * Math.sin(turn))
        this.p.copy(field.at(d, r, this.spec.clearance / Math.cos(pitch * rad) / Math.cos(roll)))
        if (scenario.kind === 'Runway') this.flaps = this.flapTarget = this.spec.takeoffFlaps
        if (light) this.trim = 1.35
        if (this.isJet && !this.fbw) this.trim = 2.5
        this.throttle = 0
        this.brake = true
        this.grounded = true
      } else if (scenario.kind === 'approach') {
        const { field: f, runway } = scenario
        course = runway.course
        const reverse = course !== f.course
        // The ridge behind Courchevel 04 blocks a conventional glide path.
        // Start inside it, on a steeper descent to the high threshold.
        const steep = f.alpine && reverse
        const low = f === B || !!f.island
        const dist = steep ? 850 : f === B ? 2700 : 2350
        const slope = steep ? 0.23 : 0.0524
        const threshold = landingThreshold(runway)
        this.p.copy(f.at(threshold + (reverse ? dist : -dist)))
        this.p.y = f.elevation(threshold) + dist * slope + 17
        this.flaps = this.flapTarget = this.spec.maxFlaps
        pitch = (light ? 2.7 : 0.65) - (Math.atan(slope) - Math.atan(0.0524)) / rad
        speed = light ? (low ? 32 : 35) : 71.5 * Math.exp(this.p.y / 19500)
        descent = -speed * slope
        this.trim = light ? 3.45 : 1.52
        if (steep) this.throttle = 0
        else if (light) this.throttle = low ? 0.255 : 0.32
        else if (model === '747') this.throttle = low ? 0.25 : 0.3
        else if (model === '757') this.throttle = low ? 0.22 : 0.26
        else this.throttle = 0.22
      }
    }
    if (this.isJet && !this.grounded) {
      this.fbw?.airborne(this.flaps)
      // Set the initial trim for the selected airspeed and flap configuration.
      const gamma = Math.atan2(descent, speed)
      const qS = 0.6125 * Math.exp(-this.p.y / 9750) * (speed ** 2 + descent ** 2) * this.spec.area
      const cl = (this.spec.mass * gravity * Math.cos(gamma)) / (qS * Math.cos(roll))
      const alpha = (cl - 0.23 - (1.02 * this.flaps) / this.spec.maxFlaps) / 0.09
      pitch = alpha + gamma / rad
      this.trim = alpha - 2.25
    }
    if (!this.grounded && this.gear === 1)
      this.wheels.forEach((wheel, i) => {
        wheel.bogie = this.spec.hangingAngles[i]
      })
    this.power = this.throttle
    this.q.setFromEuler(new Euler(pitch * rad, -course * rad, roll, 'YXZ'))
    this.v.set(speed * Math.sin(course * rad), descent, -speed * Math.cos(course * rad))
    this.read()
  }
  read() {
    const e = new Euler().setFromQuaternion(this.q, 'YXZ')
    this.hdg = heading(-e.y)
    this.pitch = e.x / rad
    this.bank = -e.z / rad
    this.agl = this.p.y - height(this.p.x, this.p.z, this.elapsed)
    this.ias = this.v.length() * Math.exp(-this.p.y / 19500) * 1.94384
    this.limit = boundary(this.p.x, this.p.z) < 1000
  }
  message(msg: string, time = 3) {
    this.report = msg
    this.reportTime = this.elapsed + time
  }
  toggleGear() {
    if (this.spec.fixedGear) return this.message('Fixed landing gear')
    if (this.grounded) {
      this.message('Weight on wheels')
      return
    }
    this.gearTarget = 1 - this.gearTarget
  }
  lever(dir: number) {
    const { flapDetents } = this.spec
    const next = flapDetents.indexOf(this.flapTarget) + Math.sign(dir)
    this.flapTarget = flapDetents[clamp(next, 0, flapDetents.length - 1)]
  }
  private moveSpoilers(dt: number) {
    if (!this.spec.speedBrakes) return
    const target = this.spoiler ? (this.grounded ? 1 : 0.33) : 0
    if (target !== this.spoilerTarget) {
      // Reversing the lever or touching down starts from the current angle.
      this.spoilerFrom = this.spoilerTravel
      this.spoilerTarget = target
      this.spoilerTime = 0
    }
    if (this.spoilerTravel === target) return
    const stroke = target - this.spoilerFrom
    const duration = 0.42 + 0.78 * Math.abs(stroke)
    this.spoilerTime += dt
    this.spoilerTravel =
      this.spoilerTime >= duration
        ? target
        : this.spoilerFrom + stroke * smooth(0, duration, this.spoilerTime)
  }
  get reverse() {
    return this.reverseHolds.size > 0
  }
  holdReverse(input: ReverseInput) {
    if (!this.spec.reverseThrust) return this.message('No reverse thrust')
    if (this.crashed) return
    if (!this.grounded) return this.message('Reverse requires touchdown')
    this.throttle = 0
    this.reverseHolds.add(input)
  }
  releaseReverse(input?: ReverseInput) {
    if (!this.reverse) return
    if (input) this.reverseHolds.delete(input)
    else this.reverseHolds.clear()
    // Stowing the reversers must not turn their remaining power into forward thrust.
    if (!this.reverse) this.power = 0
  }
  clearInputs() {
    this.keys.clear()
    this.releaseReverse()
  }
  setThrottle(value: number) {
    const power = clamp(value)
    if (this.throttle === power) return
    this.throttle = power
    this.brake = false
    this.releaseReverse()
  }
  at(local: V) {
    return local.clone().applyQuaternion(this.q).add(this.p)
  }
  fx(p: V, kind: ParticleKind, power = 1, v = new V()) {
    if (this.effects.length < 180) this.effects.push({ p: p.clone(), v, kind, power, scale: this.spec.scale })
  }
  step(dt = stepTime, traffic: readonly Flight[] = []) {
    const flights = [this, ...traffic]
    const hits = Airframe.strikes(flights, dt / 2)
    const motions: Motion[] = []
    for (const f of flights) {
      if (f.parked && !f.frame.active) continue
      const motion = f.prepare(dt)
      if (motion) motions.push(motion)
    }
    if (motions.length) Airframe.advance(motions, hits, dt)
    for (const f of traffic) {
      if (!f.effects.length) continue
      this.effects.push(...f.effects)
      f.effects.length = 0
    }
  }
  private prepare(dt: number): Motion | undefined {
    const { mass, area, inertia, engines, wheels, scale, controlPressure } = this.spec
    const light = !this.isJet
    const massScale = mass / 85000
    this.elapsed += dt
    this.read()
    if (this.frame.resting) {
      this.impact = 0
      for (const s of this.frame.rig.parts)
        if (s.burn > 0) {
          s.burn = Math.max(0, s.burn - dt * 0.053)
          if (Math.round(this.elapsed / dt) % 6 === 0) this.fx(s.p, 'smoke', s.burn)
        }
      return
    }
    const down = (a: string, b?: string) => +(this.keys.has(a) || (!!b && this.keys.has(b)))
    const approach = (x: number, y: number, rate: number) => x + clamp(y - x, -rate * dt, rate * dt)
    this.impact = Math.max(0, this.impact - 25 * dt)
    if (!this.crashed) {
      const thrust = down('KeyW', 'ShiftLeft') - down('KeyS')
      if (thrust > 0) {
        this.brake = false
        this.releaseReverse()
      }
      const automatic = this.fbw && this.fbw.phase !== 'DIRECT'
      if (down('BracketRight', 'BracketLeft'))
        this.message(automatic ? 'Automatic pitch trim' : 'Pitch trim  ' + this.trim.toFixed(1) + '°', 1.3)
      this.throttle = clamp(this.throttle + thrust * dt * 0.32)
      if (!automatic)
        this.trim = clamp(this.trim + (down('BracketRight') - down('BracketLeft')) * dt * 1.6, -6, 9)
      const roll = down('ArrowRight', 'KeyD') - down('ArrowLeft', 'KeyA')
      const pitch = down('ArrowDown') - down('ArrowUp')
      const yaw = down('KeyE') - down('KeyQ')
      this.rollInput = approach(this.rollInput, roll || this.touch.roll, 3.2)
      this.pitchInput = approach(this.pitchInput, pitch || this.touch.pitch, 3.5)
      this.yawInput = approach(this.yawInput, yaw || this.touch.yaw, 3)
    }
    this.power = approach(this.power, this.reverse ? 0.8 : this.throttle, light ? 0.85 : 0.23)
    if (light && !this.parked)
      this.propAngle = (this.propAngle + (58 + this.power * 194) * this.health[0] * dt) % (Math.PI * 2)
    if (this.isJet && !this.parked) {
      const advance = (12 + this.power * 36) * dt
      this.propAngle = (this.propAngle + advance) % (Math.PI * 2)
      for (let i = 0; i < this.fanAngles.length; i++) this.fanAngles[i] += advance * this.health[i]
    }
    this.flaps = approach(this.flaps, this.flapTarget, 5)
    this.moveSpoilers(dt)
    this.gear = approach(this.gear, this.gearTarget, 0.18)
    const inv = this.q.clone().invert(),
      air = this.v.clone().applyQuaternion(inv)
    const speed = air.length(),
      rho = 1.225 * Math.exp(-this.p.y / 9750)
    const pressure = 0.5 * rho * speed * speed,
      qS = pressure * area
    const alpha = Math.atan2(-air.y, Math.max(1, -air.z)) / rad
    const slip = Math.asin(clamp(air.x / Math.max(speed, 1), -1, 1))
    this.aoa = alpha
    const forward = clamp(-air.z / Math.max(1, speed))
    const authority = clamp(pressure / controlPressure, 0, 1.6)
    this.fbw?.update(this, speed, dt)
    const { lift, roll, drag, yaw, stall, remaining, cg, rollScale } = wingForces(
      this,
      inv,
      { speed, forward, slip, authority, qS },
      dt,
    )
    this.stall = stall > 0.14 && !this.grounded && this.agl > 6
    const cd =
      0.022 +
      (light ? 0.012 : 0.018) * this.gear +
      0.43 * stall +
      0.24 * slip * slip +
      (this.crashed ? 0.48 : 0)
    this.load = lift / (remaining * gravity)
    const force = air
      .clone()
      .normalize()
      .multiplyScalar(-qS * cd - drag)
    force.addScaledVector(new V(0, -air.z, air.y).normalize(), lift)
    force.x -= qS * slip * 0.85
    const torque = new V()
    let totalThrust = 0
    // Fade reverse force near a stop so holding the control cannot back up the aircraft.
    const thrustDirection = this.reverse ? -0.44 * smooth(0, 2, -air.z) : 1
    for (let i = 0; i < engines.length; i++) {
      const thrust =
        thrustDirection *
        this.power *
        (light ? Math.min(this.spec.thrust, 135000 / (speed + 16)) : this.spec.thrust) *
        this.health[i] *
        (rho / 1.225) *
        (light ? 1 : clamp(1 - speed * 0.0013, 0.5, 1))
      force.z -= thrust
      totalThrust += thrust
      torque.y += (engines[i].x - cg) * thrust
    }
    force.applyQuaternion(this.q)
    const running = this.crashed ? 0 : 1
    const { stabilizers, fin } = this.frame.rig
    const elevator = (stabilizers[0].control + stabilizers[1].control) * 0.5
    const target = 2.25 + this.trim + this.pitchInput * 10
    if (this.fbw && this.fbw.phase !== 'DIRECT')
      torque.x +=
        inertia.x * elevator * this.fbw.pitchAcceleration(this, speed, qS, totalThrust, authority, dt)
    else
      torque.x +=
        inertia.x *
        authority *
        (running * elevator * clamp((target - alpha) * 0.032 - stall * 0.32, -0.65, 0.65) -
          this.w.x * (0.3 + 1.6 * elevator))
    // Propwash over the elevator helps unload the nose wheel at rotation.
    if (light && this.grounded)
      torque.x +=
        running *
        elevator *
        this.power *
        smooth(35, 56, this.ias) *
        this.pitchInput *
        1950 *
        (1 - smooth(2, 8, alpha))
    torque.z += roll
    torque.y +=
      yaw +
      inertia.y *
        authority *
        (running * fin.control * (-slip * 2.85 - this.yawInput * 0.15 + 1.5 * (this.fbw?.yawRate ?? 0)) -
          this.w.y * (0.25 + 1.25 * fin.control))
    // Semi-implicit spring / damper contact at each truck. Tyre slip is
    // resolved in its own rolling frame and limited by the normal load.
    let contact = false
    const velocityAt = (p: V) => this.w.clone().cross(p).applyQuaternion(this.q).add(this.v)
    const apply = (p: V, f: V) => {
      force.add(f)
      torque.add(p.clone().cross(f.clone().applyQuaternion(inv)))
    }
    this.steer = this.yawInput * clamp(9 / (speed + 6), 0.08, 0.52)
    // Several struts can load the same section. Sample all contacts
    // at the same velocity before an impulse can roll that section.
    const suspension: { i: number; arm: V; impulse: V }[] = []
    const mains = wheels.length - 1
    for (let i = 0; i < wheels.length; i++) {
      const wheel = this.wheels[i],
        wp = wheels[i],
        mount = this.frame.rig.gear[i],
        offset = wp.clone().sub(mount.center),
        pos = this.frame.active ? mount.point(offset) : this.at(wp)
      const deployed = this.gear >= 0.99 && mount.attached && !wheel.busted
      const depth = deployed ? height(pos.x, pos.z, this.elapsed) - pos.y : 0
      const axles = this.spec.axles[i]
      if (axles.length > 1 && !wheel.busted) {
        // The 380 hangs front axle down. Limit travel using the axle that
        // would touch the runway first at the current pitch and slope.
        const front = -axles[0],
          rear = axles.at(-1)!
        const angle = this.spec.hangingAngles[i]
        const maxTilt = Math.abs(angle)
        const hanging = angle * smooth(0.7, 1, this.gear)
        let tilt = approach(wheel.bogie, hanging, 1.8)
        if (deployed && depth > -Math.max(front, rear) && !waterAt(pos.x, pos.z)) {
          const normal = groundNormal(pos.x, pos.z)
          const clearance = Math.max(0, -depth * normal.y)
          normal.applyQuaternion(inv)
          const tangent = Math.atan2(normal.z, normal.y)
          const arm = (tilt > tangent ? rear : front) * Math.hypot(normal.y, normal.z)
          const travel = Math.asin(clamp(clearance / Math.max(arm, 0.001)))
          tilt = clamp(tilt, tangent - travel, tangent + travel)
        }
        wheel.bogie = clamp(tilt, -maxTilt, maxTilt)
      }
      wheel.stroke = 0
      wheel.angle += wheel.spin * dt
      wheel.spin *= 1 - 0.055 * dt
      if (wheel.busted) {
        wheel.fold = Math.min(1, wheel.fold + dt * 6)
        continue
      }
      if (!deployed || depth <= 0) {
        wheel.airborne += dt
        continue
      }
      // Track the nose and each main separately. A settled tyre or a
      // brief skip over a runway seam must not trigger another landing.
      const touchingDown = wheel.airborne > 0.7
      wheel.airborne = 0
      if (waterAt(pos.x, pos.z)) {
        // A tyre entering water scoops it up. Transfer drag through the strut
        // until it folds, without engaging brakes or weight-on-wheels.
        this.frame.engage(this)
        const arm = pos.clone().sub(mount.p)
        const v = mount.velocity(arm, new V())
        const drag = 500 * (light ? 0.075 : i ? 1.15 : 0.46) * clamp(depth / (0.9 * scale)) * v.lengthSq()
        mount.impulse(arm, v.normalize().multiplyScalar(-drag * dt))
        if (drag > (i ? 520000 : 190000) * massScale) {
          wheel.busted = true
          this.integrity = Math.max(0, this.integrity - 0.08)
          this.fx(pos, 'spray', 1, this.v.clone().multiplyScalar(0.22))
          this.message('Gear collapse')
        }
        continue
      }
      const normal = groundNormal(pos.x, pos.z),
        surface = surfaceAt(pos.x, pos.z, normal.y),
        vel = this.frame.active ? mount.velocity(pos.clone().sub(mount.p), new V()) : velocityAt(wp),
        sink = -normal.dot(vel)
      // Scale the twin-main suspension by supported mass. Each new jet
      // starts with 20 cm of static deflection on a level runway.
      const noseShare = wheels[1].z / (wheels[1].z - wheels[0].z)
      const support = mass * gravity * (i ? (1 - noseShare) / mains : noseShare)
      const load = light
        ? clamp(depth * (i ? 86000 : 24000) + sink * (i ? 6200 : 2400), 0, i ? 29000 : 12000)
        : this.model === '380'
          ? clamp(depth * (i ? 4.68e6 : 2.41e6) + sink * (i ? 660000 : 450000), 0, i ? 5.6e6 : 4.3e6)
          : this.model === '747'
            ? clamp(depth * (i ? 2.92e6 : 1.5e6) + sink * (i ? 410000 : 280000), 0, i ? 3.5e6 : 2.7e6)
            : this.model === '757'
              ? clamp(depth * (i ? 2.1e6 : 4.5e5) + sink * (i ? 290000 : 90000), 0, i ? 2.45e6 : 870000)
              : this.model !== '330'
                ? clamp(support * (depth * 5 + sink * 0.7), 0, support * 6)
                : clamp(depth * (i ? 4.1e6 : 9e5) + sink * (i ? 570000 : 175000), 0, i ? 4.8e6 : 1.7e6)
      if (depth > (light ? 0.23 : 0.71) || sink > (i ? 6.6 : 5.2) || (speed > 30 && surface === 'woodland')) {
        this.frame.engage(this)
        wheel.busted = true
        wheel.skew = clamp(-vel.clone().applyQuaternion(inv).x * 0.035 + Math.sign(wp.x) * 0.15, -0.78, 0.78)
        const transmitted = normal
          .clone()
          .multiplyScalar(Math.min(load * dt, (i ? 450 : 160) * massScale * Math.max(sink, 0)))
        mount.impulse(pos.clone().sub(mount.p), transmitted)
        this.integrity = Math.max(0, this.integrity - 0.11)
        this.fx(pos, surface === 'pavement' ? 'sparks' : 'dust')
        this.message('Gear collapse')
        continue
      }
      if (i) contact = true
      wheel.stroke = depth
      const dir = new V(0, 0, -1)
        .applyAxisAngle(new V(0, 1, 0), i ? 0 : -this.steer)
        .applyQuaternion(this.q)
        .projectOnPlane(normal)
        .normalize()
      const side = dir.clone().cross(normal)
      const along = vel.dot(dir),
        cross = vel.dot(side),
        radius = this.spec.radii[i]
      const paved = surface === 'pavement'
      const braking = !!(this.brake || this.touch.braking || down('KeyB', 'Space'))
      const rolling = paved ? 0.015 : 0.083
      const slipSpeed = along - wheel.spin * radius
      if (touchingDown && !this.crashed && load > 0 && !this.parked) {
        this.effects.push({
          kind: 'touchdown',
          p: pos,
          v: vel,
          power: clamp(sink / 4),
          scale: this.spec.scale,
          nose: i === 0,
          slip: paved ? Math.abs(slipSpeed) : 0,
        })
      }
      const maxGrip = (paved ? 0.69 : 0.37) * load
      // Main wheel inertia scales with the number of twin-wheel axles.
      // Limit the slip impulse to avoid changing its sign within one step.
      const inertia = light ? (i ? 0.115 : 0.075) : i ? 67 * axles.length : 22
      // Share the downhill load between the locked main trucks while the
      // airframe is rigid. After impact each truck has its own moving mass.
      const locked = !this.frame.active && braking && i !== 0 && wheel.spin === 0 && speed < 1
      const limit = locked ? Math.min(maxGrip, load * 0.54) : maxGrip
      const traction = clamp(
        locked
          ? (mass / mains) * ((0.6 * along) / dt - gravity * dir.y)
          : (slipSpeed * inertia) / (radius * radius * dt),
        -limit,
        limit,
      )
      if (slipSpeed > 15 && load > 1000 && paved) this.fx(pos, 'rubber', 0.52)
      wheel.spin += (traction * radius * dt) / inertia
      if (braking && i) wheel.spin = approach(wheel.spin, 0, (load * 0.54 * radius) / inertia)
      const grip = normal.clone().multiplyScalar(load)
      const longitudinal = traction + clamp(along * 1.1e6 * massScale, -load * rolling, load * rolling)
      const lateral = Math.sqrt(Math.max(0, maxGrip ** 2 - traction ** 2))
      grip.addScaledVector(dir, -longitudinal)
      grip.addScaledVector(side, -clamp(cross * (i ? 3.4e5 : 1.6e5) * massScale, -lateral, lateral))
      if (this.frame.active)
        suspension.push({ i, arm: pos.clone().sub(mount.p), impulse: grip.multiplyScalar(dt) })
      else apply(wp, grip)
      if (i && !this.grounded && this.airTime > 0.7 && this.elapsed - this.lastTouch > 1.5) {
        this.lastTouch = this.elapsed
        this.message('Touchdown  ·  ' + Math.round(Math.max(0, sink) * 196.85) + ' ft/min', 5)
        this.fx(pos, 'rubber')
      }
    }
    for (const { i, arm, impulse } of suspension) this.frame.rig.gear[i].impulse(arm, impulse)
    this.grounded = contact
    if (!contact) {
      this.touch.braking = false
      this.releaseReverse()
    }
    this.airTime = contact ? 0 : this.airTime + dt
    // The section solver adds gravity to both attached and detached parts.
    if (this.frame.check(this)) {
      torque.z /= rollScale
      return {
        f: this,
        cg,
        acc: force.divideScalar(remaining),
        angular: torque.divide(inertia).applyQuaternion(this.q),
      }
    }
    force.y -= mass * gravity
    this.v.addScaledVector(force, dt / mass)
    this.p.addScaledVector(this.v, dt)
    this.w.addScaledVector(torque.divide(inertia), dt).clampLength(0, 3.5)
    rotate(this.q, this.w, dt)
  }
}
