import { Airframe } from './crash.ts'
import { engines } from './structure.ts'
export { obstacles } from './structure.ts'
import { Quaternion, Vector3 as V, Euler } from 'three'
import {
  B,
  J,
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

const gravity = 9.81,
  mass = 85000,
  area = 283,
  inertia = new V(9.4e6, 14e6, 5.1e6)
export const stepTime = 1 / 120
export const scenarios = [
  { title: 'Alpine flight', description: 'Above the Courchevel valley', code: 'LFLJ' },
  { title: 'Runway 36', description: 'Chambéry · Ready for takeoff', code: 'LFLB' },
  { title: 'Final approach', description: 'Chambéry · Runway 18', code: 'LFLB' },
  { title: 'Mountain approach', description: 'Courchevel · Short, steep runway 22', code: 'LFLJ' },
  { title: 'Water landing', description: 'Lac du Bourget · Gear up', code: 'LFLB' },
]
const wheels = [new V(0, -3.768, -15.82), new V(-3.43, -3.768, 1.65), new V(3.43, -3.768, 1.65)]
export type Effect = {
  p: V
  v: V
  kind: 'burst' | 'smoke' | 'sparks' | 'rubber' | 'dust' | 'spray'
  power: number
}
const axis = new V()
const rotate = (q: Quaternion, w: V, t: number) => {
  const speed = w.length()
  if (speed > 1e-8)
    q.multiply(new Quaternion().setFromAxisAngle(axis.copy(w).normalize(), speed * t)).normalize()
}

export class Flight {
  p = new V()
  v = new V()
  q = new Quaternion()
  w = new V()
  keys = new Set<string>()
  gear = 0
  gearTarget = 0
  flaps = 0
  flapTarget = 0
  throttle = 0.46
  power = 0.46
  trim = 0
  brake = false
  spoiler = false
  reverse = false
  rollInput = 0
  pitchInput = 0
  yawInput = 0
  wheels = wheels.map(() => ({ spin: 0, angle: 0, stroke: 0, busted: false, fold: 0, skew: 0 }))
  frame = new Airframe()
  get debris() {
    return this.frame.separated
  }
  health = [1, 1, 1, 1]
  integrity = 1
  crashed = false

  effects: Effect[] = []
  impact = 0
  grounded = false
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
  scenario = 0
  fatigue = [0, 0]

  report = ''
  reportTime = 0
  lastTouch = -100
  limit = false
  airTime = 0
  reset(scenario: number) {
    Object.assign(this, new Flight())
    this.scenario = scenario
    let course = 0,
      pitch = 0,
      speed = 0,
      descent = 0
    if (scenario === 0) {
      this.p.copy(J.at(-5900, 1000, 1350))
      course = 241
      pitch = 3.65
      speed = 118
      this.trim = 1.42
      this.throttle = 0.285
    } else if (scenario === 4) {
      this.p.copy(B.at(-7500))
      this.p.y = height(this.p.x, this.p.z) + 21
      course = B.course
      pitch = 3.2
      speed = 69
      descent = -2
      this.flaps = this.flapTarget = 40
      this.trim = 2.65
      this.throttle = 0.27
    } else {
      this.gear = this.gearTarget = 1
      if (scenario === 1) {
        this.p.copy(B.at(1955, 0, 3.56))
        course = B.course + 180
        this.flaps = this.flapTarget = 20
        this.throttle = 0
        this.brake = true
        this.grounded = true
      } else {
        const f = scenario === 2 ? B : J
        const dist = f === B ? 2700 : 2350
        this.p.copy(f.at(-dist, 0, dist * 0.0524 + 17))
        course = f.course
        this.flaps = this.flapTarget = 40
        pitch = 0.65
        speed = f === B ? 73 : 80
        descent = -speed * 0.0524
        this.trim = 1.52
        this.throttle = f === B ? 0.215 : 0.255
      }
    }
    this.power = this.throttle
    this.q.setFromEuler(new Euler(pitch * rad, -course * rad, scenario === 0 ? -0.12 : 0, 'YXZ'))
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
    if (this.grounded) {
      this.message('Weight on wheels')
      return
    }
    this.gearTarget = 1 - this.gearTarget
  }
  lever(dir: number) {
    this.flapTarget = clamp(this.flapTarget + 10 * dir, 0, 40)
  }
  at(local: V) {
    return local.clone().applyQuaternion(this.q).add(this.p)
  }
  fx(p: V, kind: Effect['kind'], power = 1, v = new V()) {
    if (this.effects.length < 180) this.effects.push({ p: p.clone(), v, kind, power })
  }
  step(dt = stepTime) {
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
        this.reverse = false
      }
      if (down('BracketRight', 'BracketLeft')) this.message('Pitch trim  ' + this.trim.toFixed(1) + '°', 1.3)
      this.throttle = clamp(this.throttle + thrust * dt * 0.32)
      this.trim = clamp(this.trim + (down('BracketRight') - down('BracketLeft')) * dt * 1.6, -6, 9)
      this.rollInput = approach(this.rollInput, down('ArrowRight', 'KeyD') - down('ArrowLeft', 'KeyA'), 3.2)
      this.pitchInput = approach(this.pitchInput, down('ArrowDown') - down('ArrowUp'), 3.5)
      this.yawInput = approach(this.yawInput, down('KeyE') - down('KeyQ'), 3)
    }
    this.power = approach(this.power, this.reverse ? 0.8 : this.throttle, 0.23)
    this.flaps = approach(this.flaps, this.flapTarget, 5)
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
    const flap = this.flaps / 40
    const stall = smooth(14 - flap, 24, Math.abs(alpha))
    this.stall = stall > 0.14 && !this.grounded && this.agl > 6
    const fwd = clamp(-air.z / Math.max(1, speed))
    const cl =
      clamp(0.18 + 0.084 * alpha + 0.43 * flap, -1.05, 1.75) *
      (1 - 0.64 * stall) *
      (this.spoiler ? 0.27 : 1) *
      fwd
    const cd =
      0.022 +
      0.049 * cl * cl +
      0.018 * this.gear +
      0.035 * flap ** 2 +
      0.43 * stall +
      0.24 * slip * slip +
      (this.spoiler ? 0.095 : 0) +
      (this.crashed ? 0.48 : 0)
    const loss = this.frame.losses
    const lift = qS * cl * (1 - 0.5 * (loss[0] + loss[1])) * (this.crashed ? 0.1 : 1)
    this.load = lift / (mass * gravity)
    const overload = [0, 0]
    for (let side = 0; side < 2; side++) {
      const localLoad = this.load + ((side === 0 ? 1 : -1) * this.rollInput * pressure) / 8200
      this.fatigue[side] = clamp(
        this.fatigue[side] + Math.max(localLoad - 3.4, -localLoad - 1.95, -0.12) * dt,
      )
      if (this.fatigue[side] === 1) {
        this.frame.engage(this)
        overload[side] = localLoad
      }
    }
    const force = air
      .clone()
      .normalize()
      .multiplyScalar(-qS * cd)
    force.addScaledVector(new V(0, -air.z, air.y).normalize(), lift)
    force.x -= qS * slip * 0.85
    const torque = new V()
    for (let i = 0; i < 4; i++) {
      const thrust =
        (this.reverse ? -0.44 : 1) *
        this.power *
        81000 *
        this.health[i] *
        (rho / 1.225) *
        clamp(1 - speed * 0.0013, 0.5, 1)
      force.z -= thrust
      torque.y += engines[i].x * thrust
    }
    force.applyQuaternion(this.q)
    force.y -= mass * gravity
    const authority = clamp(pressure / 3600, 0, 1.6),
      running = this.crashed ? 0 : 1
    const target = 2.25 + this.trim + this.pitchInput * 10
    const rollLoss = loss[0] - loss[1]
    torque.x +=
      inertia.x *
      authority *
      (running * clamp((target - alpha) * 0.032 - stall * 0.32, -0.65, 0.65) - this.w.x * 1.9)
    torque.z +=
      inertia.z *
      authority *
      (running * (-this.rollInput * 0.74 + rollLoss * 0.89 + slip * 0.32) - this.w.z * 1.55)
    torque.y +=
      inertia.y *
      authority *
      (running * (this.frame.rig.fin.attached ? 1 : 0.08) * (-slip * 2.85 - this.yawInput * 0.15) -
        this.w.y * 1.5)
    // Semi-implicit spring / damper contact at each truck. Tyre slip is
    // resolved in its own rolling frame and limited by the normal load.
    let contact = false
    const velocityAt = (p: V) => this.w.clone().cross(p).applyQuaternion(this.q).add(this.v)
    const apply = (p: V, f: V) => {
      force.add(f)
      torque.add(p.clone().cross(f.clone().applyQuaternion(inv)))
    }
    this.steer = this.yawInput * clamp(9 / (speed + 6), 0.08, 0.52)
    for (let i = 0; i < 3; i++) {
      const wheel = this.wheels[i],
        wp = wheels[i],
        mount = i ? this.frame.rig.wings[i - 1][0] : this.frame.rig.hull[1],
        offset = wp.clone().sub(mount.center),
        pos = this.frame.active ? mount.point(offset) : this.at(wp)
      wheel.stroke = 0
      wheel.angle += wheel.spin * dt
      wheel.spin *= 1 - 0.055 * dt
      if (wheel.busted) {
        wheel.fold = Math.min(1, wheel.fold + dt * 6)
        continue
      }
      if (this.gear < 0.99 || !mount.attached) continue
      const depth = height(pos.x, pos.z, this.elapsed) - pos.y
      if (depth <= 0) continue
      if (waterAt(pos.x, pos.z)) {
        // A tyre entering water scoops it up. Transfer drag through the strut
        // until it folds, without engaging brakes or weight-on-wheels.
        this.frame.engage(this)
        const arm = pos.clone().sub(mount.p)
        const v = mount.velocity(arm, new V())
        const drag = 500 * (i ? 1.15 : 0.46) * clamp(depth / 0.9) * v.lengthSq()
        mount.impulse(arm, v.normalize().multiplyScalar(-drag * dt))
        if (drag > (i ? 520000 : 190000)) {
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
      const load = clamp(depth * (i ? 2.05e6 : 6e5) + sink * (i ? 265000 : 92000), 0, i ? 2.2e6 : 8e5)
      if (depth > 0.71 || sink > (i ? 6.6 : 5.2) || (speed > 30 && surface === 'woodland')) {
        this.frame.engage(this)
        wheel.busted = true
        wheel.skew = clamp(
          -vel.clone().applyQuaternion(inv).x * 0.035 + (i === 0 ? 0 : i === 1 ? -0.15 : 0.15),
          -0.78,
          0.78,
        )
        const transmitted = normal
          .clone()
          .multiplyScalar(Math.min(load * dt, (i ? 450 : 160) * Math.max(sink, 0)))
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
        radius = i ? 0.565 : 0.405
      const paved = surface === 'pavement'
      const braking = !!(this.brake || down('KeyB', 'Space'))
      const rolling = paved ? 0.015 : 0.083
      const slipSpeed = along - wheel.spin * radius
      const maxGrip = (paved ? 0.69 : 0.37) * load
      // Angular momentum of the twin nose tyres or four main tyres.
      // Limit the slip impulse to avoid changing its sign within one step.
      const inertia = i ? 64 : 11
      const traction = clamp((slipSpeed * inertia) / (radius * radius * dt), -maxGrip, maxGrip)
      if (slipSpeed > 15 && load > 1000 && paved) this.fx(pos, 'rubber', 0.52)
      wheel.spin += (traction * radius * dt) / inertia
      if (braking && i) wheel.spin = approach(wheel.spin, 0, (load * 0.54 * radius) / inertia)
      const grip = normal.clone().multiplyScalar(load)
      const longitudinal = traction + clamp(along * 1.1e6, -load * rolling, load * rolling)
      const lateral = Math.sqrt(Math.max(0, maxGrip ** 2 - traction ** 2))
      grip.addScaledVector(dir, -longitudinal)
      grip.addScaledVector(side, -clamp(cross * (i ? 3.4e5 : 1.6e5), -lateral, lateral))
      if (this.frame.active) mount.impulse(pos.clone().sub(mount.p), grip.multiplyScalar(dt))
      else apply(wp, grip)
      if (i && !this.grounded && this.airTime > 0.7 && this.elapsed - this.lastTouch > 1.5) {
        this.lastTouch = this.elapsed
        this.message('Touchdown  ·  ' + Math.round(Math.max(0, sink) * 196.85) + ' ft/min', 5)
        this.fx(pos, 'rubber')
      }
    }
    this.grounded = contact
    this.airTime = contact ? 0 : this.airTime + dt
    if (this.airTime > 1 || speed < 2) this.reverse = false
    if (this.frame.check(this)) {
      this.frame.advance(this, dt, force, torque, overload)
      return
    }
    this.v.addScaledVector(force, dt / mass)
    this.p.addScaledVector(this.v, dt)
    this.w.addScaledVector(torque.divide(inertia), dt).clampLength(0, 3.5)
    rotate(this.q, this.w, dt)
  }
}
