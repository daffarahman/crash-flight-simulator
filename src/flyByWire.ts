import type { Flight } from './flight.ts'
import { clamp, rad, smooth } from './world.ts'

// Simplified jet control law shared by both transports. Commands drive aerodynamic moments, never
// overwrite attitude or velocity. Gains and alpha schedules are sim estimates.
export class JetControls {
  phase: 'GROUND' | 'FLIGHT' | 'FLARE' | 'DIRECT' = 'GROUND'
  protection = ''
  elevator = 0
  aileron = 0
  yawRate = 0
  rollRate = 0
  private flarePitch = 0
  private flareTime = 0
  private blend = 0
  private previousFlaps = 0

  airborne(flaps: number) {
    this.previousFlaps = flaps
    this.phase = 'FLIGHT'
    this.blend = 1
  }

  update(f: Flight, speed: number, dt: number) {
    if (f.crashed || f.frame.surfaceWarning) this.phase = 'DIRECT'
    if (this.phase === 'DIRECT') {
      this.protection = ''
      this.aileron = f.rollInput
      this.elevator = f.pitchInput
      this.yawRate = 0
      return
    }
    const ra = (f.agl - f.spec.clearance) * 3.28084
    if (f.grounded) {
      this.phase = 'GROUND'
      this.flareTime = 0
    } else if (this.phase === 'GROUND' || ra > 50) {
      this.phase = 'FLIGHT'
      this.flareTime = 0
    } else if (this.phase === 'FLIGHT' && this.blend === 1 && f.v.y < -0.3) {
      this.phase = 'FLARE'
      this.flarePitch = f.pitch
    }
    if (this.phase === 'FLARE' && (ra < 30 || this.flareTime > 0)) this.flareTime += dt
    this.blend = clamp(this.blend + dt * (f.grounded ? -2 : 0.45))

    const highSpeed = Math.max(f.ias / 350, speed / (0.82 * 340))
    const alphaProt = 10.5 + 0.035 * f.flaps
    this.protection = f.grounded ? '' : f.aoa >= alphaProt ? 'ALPHA PROT' : highSpeed > 1 ? 'HIGH SPEED' : ''
    const limit = this.protection === 'HIGH SPEED' ? 40 : this.protection ? 45 : 67
    const hold = limit === 40 ? 0 : 33
    const restore = clamp(f.bank, -hold, hold) - f.bank
    const rate = f.rollInput * 15 + clamp(restore, -12, 12) * (1 - Math.abs(f.rollInput))
    const request = clamp(rate, (-limit - f.bank) * 1.35, (limit - f.bank) * 1.35)
    // Body Z points aft. Subtract the component of the coordinated
    // heading change about that axis to hold Euler bank in a climb.
    const bank = f.bank * rad
    this.yawRate = (-this.blend * 9.81 * Math.sin(bank)) / Math.max(speed, 40)
    this.rollRate =
      clamp(request, -15, 15) * rad +
      (this.yawRate * Math.tan(f.pitch * rad)) / Math.max(0.35, Math.cos(bank))
    this.aileron = f.rollInput
  }

  rollMoment(f: Flight, damping: number, limit: number) {
    if (this.phase !== 'DIRECT' && limit > 0) {
      const correction = this.rollRate + f.w.z
      const command = damping * (this.rollRate + 0.8 * correction)
      this.aileron += this.blend * (clamp(command / limit, -1, 1) - this.aileron)
    }
    return this.aileron * limit
  }

  pitchAcceleration(f: Flight, speed: number, qS: number, thrust: number, authority: number, dt: number) {
    const stick = f.pitchInput
    const extended = f.flaps > 0
    const weight = f.spec.mass * 9.81
    const gamma = Math.asin(clamp(f.v.y / Math.max(speed, 1), -1, 1))
    const bank = Math.abs(f.bank)
    const neutral = Math.cos(gamma) / Math.cos(Math.min(33, bank) * rad)
    const maxG = extended ? 2 : 2.5,
      minG = extended ? 0 : -1
    let demand = neutral + stick * (stick > 0 ? maxG - neutral : neutral - minG)
    if (this.protection === 'HIGH SPEED')
      demand = Math.max(demand, 1 + 1.4 * smooth(1, 1.05, Math.max(f.ias / 350, speed / (0.82 * 340))))

    // Invert the local lift curve about the measured load. The feed-forward
    // term tracks the turning flight path as well as the changing incidence.
    const actual = f.load + (thrust * Math.sin(f.aoa * rad)) / weight
    const perDegree = Math.max(0.025, ((qS * 0.09) / weight) * (1 - 0.73 * f.spoilerTravel))
    const alphaLimit = 10.5 + 0.035 * f.flaps + 2.8 * Math.max(0, stick)
    const alpha = Math.min(alphaLimit, f.aoa + (clamp(demand, minG, maxG) - actual) / perDegree)
    const pathRate = ((actual - Math.cos(gamma) * Math.cos(bank * rad)) * 9.81) / Math.max(speed, 40)
    // Anticipate the change in lift as slats and flaps travel. For a steady
    // bank, compensate for the lag between rolling in and building lift.
    const flapRate = clamp((f.flaps - this.previousFlaps) / dt, -5, 5)
    this.previousFlaps = f.flaps
    const turnRate = bank < 33 ? (-neutral * Math.tan(f.bank * rad) * f.w.z) / perDegree : 0
    const correction = turnRate - (flapRate * 1.02) / (0.09 * f.spec.maxFlaps)
    let rate = pathRate + ((alpha - f.aoa) * 1.9 + correction) * rad
    if (this.phase === 'FLARE') {
      const reference = this.flarePitch - (this.flarePitch + 2) * clamp(this.flareTime / 8)
      rate = Math.min(
        (reference - f.pitch + stick * 8) * rad * 1.5,
        pathRate + (alphaLimit - f.aoa) * rad * 1.9,
      )
    }
    const ceiling = (f.flaps >= f.spec.maxFlaps ? 25 : 30) - 5 * (1 - smooth(130, 175, f.ias))
    rate = clamp(rate, (-15 - f.pitch) * rad * 1.5, (ceiling - f.pitch) * rad * 1.5)
    const flight = clamp(4.8 * (clamp(rate, -0.19, 0.19) - f.w.x), -0.42, 0.42)
    // Unload the nose strut against the main-gear moment during rotation.
    const ground = 0.29 * stick - 4.3 * f.w.x - 0.013 * f.aoa
    const command = ground + this.blend * (flight - ground)
    this.elevator = clamp(command / 0.34, -1, 1)
    if (this.phase === 'FLIGHT' && bank <= 33 && !this.protection)
      f.trim += (clamp(alpha - 2.25, -6, 9) - f.trim) * (1 - Math.exp(-dt * 0.7))
    return command * Math.min(1, authority)
  }
}
