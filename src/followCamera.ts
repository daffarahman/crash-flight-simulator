import { MathUtils, type PerspectiveCamera, type Vector3 } from 'three'
import type { Flight } from './flight'
import { clamp, rad, smooth } from './world'

type Aim = { angle: number; elevation: number; zoom: number }
const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a))

// Keep the orbit relative to the aircraft. Filtering the world position would
// stretch the camera arm at speed and send it across the map on a transfer.
export class FollowCamera {
  private flight?: Flight
  private time = 0
  private heading = 0
  private pitch = 0
  private bank = 0
  private angle = 0
  private elevation = 0
  private zoom = 1
  private returning?: { angle: number; elevation: number; elapsed: number; duration: number }
  moving = false
  roll = 0
  lookUp = 0

  reset() {
    this.flight = undefined
    this.returning = undefined
    this.moving = false
  }

  recenter() {
    const angle = wrap(this.angle)
    this.returning = {
      angle,
      elevation: this.elevation,
      elapsed: 0,
      duration: clamp(0.52 + Math.abs(angle) * 0.29, 0.52, 1.25),
    }
  }

  // A new drag can catch the camera partway through its return.
  interrupt(aim: Aim) {
    if (!this.returning) return
    aim.angle = this.angle
    aim.elevation = this.elevation
    this.returning = undefined
  }

  private aim(aim: Aim, dt: number, cut: boolean) {
    if (cut) {
      this.angle = aim.angle
      this.elevation = aim.elevation
      this.zoom = aim.zoom
      this.returning = undefined
      this.moving = false
      return
    }
    const home = this.returning
    if (home) {
      home.elapsed += dt
      const t = smooth(0, home.duration, home.elapsed)
      this.angle = home.angle * (1 - t)
      this.elevation = MathUtils.lerp(home.elevation, aim.elevation, t)
      if (t === 1) this.returning = undefined
    } else {
      this.angle += wrap(aim.angle - this.angle) * (1 - Math.exp(-18 * dt))
      this.elevation = MathUtils.damp(this.elevation, aim.elevation, 18, dt)
    }
    this.zoom = MathUtils.damp(this.zoom, aim.zoom, 12, dt)
    // A paused replay renders on demand. Stop requesting frames once settled.
    this.moving =
      !!this.returning ||
      Math.abs(wrap(aim.angle - this.angle)) > 0.0001 ||
      Math.abs(aim.elevation - this.elevation) > 0.0001 ||
      Math.abs(aim.zoom - this.zoom) > 0.0001
  }

  place(
    camera: PerspectiveCamera,
    target: Vector3,
    f: Flight,
    aim: Aim,
    dt: number,
    reduced: boolean,
    screenHeight: number,
  ) {
    // The aircraft follows simulation time, while mouse and touch still work
    // in a paused replay. Cut directly to a new flight or a scrubbed pose.
    const elapsed = f.elapsed - this.time
    const cut = this.flight !== f || elapsed < 0 || elapsed > 0.33
    this.flight = f
    this.time = f.elapsed
    this.aim(aim, dt, cut || reduced)
    const heading = (f.frame.headingAtImpact ?? f.hdg) * rad
    const pitch = f.crashed ? 0 : clamp(f.pitch * rad, -0.45, 0.45)
    const bank = f.crashed || reduced ? 0 : Math.sin(f.bank * rad)
    const snap = cut || reduced
    this.heading = snap ? heading : this.heading + wrap(heading - this.heading) * (1 - Math.exp(-4 * elapsed))
    this.pitch = snap ? pitch : MathUtils.damp(this.pitch, pitch, 4.5, elapsed)
    this.bank = snap ? bank : MathUtils.damp(this.bank, bank, 3.6, elapsed)

    const scale = f.spec.scale
    const wreckTime = f.crashed ? Math.max(0, f.elapsed - f.frame.crashTime) : 0
    const spread = Math.min(1, wreckTime * 0.73) * Math.min(1, f.frame.damage * 1.8 + f.debris.length * 0.05)
    // Clear the hangars behind the stands and keep taxi turns in view.
    const taxi = f.scenario.kind === 'Taxiway' || f.scenario.kind === 'Parking'
    const lift = taxi ? (1 - smooth(8, 28, f.ias)) * (1 - smooth(6, 16, f.agl)) : 0
    const side = Math.sin(this.angle)
    const aft = Math.cos(this.angle)
    const yaw = this.angle - this.heading
    // Project a small part of the aircraft's attitude onto the orbit. From
    // abeam, pitch tilts the horizon and bank moves the camera up or down.
    const horizon = 1 - smooth(0.26, 1.36, Math.abs(this.elevation))
    const lean = 0.24 * this.bank
    this.roll = reduced ? 0 : horizon * (lean * aft - 0.38 * this.pitch * side)
    const high = clamp(
      this.elevation + 0.21 * spread + 0.17 * lift + horizon * (0.17 - 0.75 * this.pitch * aft - lean * side),
      -1.48,
      1.48,
    )
    // Keep the runway visible over the tail. Give the swept wings of the
    // jets more room, and ease back toward centre on close or overhead views.
    camera.fov = 56
    const fit = Math.max(1, 1.68 / camera.aspect)
    const overhead = smooth(0.18, 0.88, Math.abs(this.elevation))
    const room = (1 - overhead) * (1 - 0.65 * spread) * (1 - 0.45 * lift) * smooth(0.55, 1, this.zoom)
    // Reserve space for the bottom controls on short screens.
    const lead = clamp(0.23 - 64 / screenHeight, 0.03, f.isJet ? 0.1 : 0.15)
    this.lookUp = room * lead * (1 - 0.42 * side * side - 0.5 * Math.abs(this.bank))
    const distance =
      (f.isJet ? 65 : 61) * scale * this.zoom * fit *
      (1 + 0.38 * spread + 0.12 * lift + 0.12 * side * side + 0.09 * overhead)
    target.copy(f.p)
    target.y += scale * (1.05 + 1.25 * spread)
    const offset = scale * 3.5 * side
    target.x -= Math.cos(yaw) * offset
    target.z += Math.sin(yaw) * offset
    camera.position
      .set(Math.sin(yaw) * Math.cos(high), Math.sin(high), Math.cos(yaw) * Math.cos(high))
      .multiplyScalar(distance)
      .add(target)
  }
}
