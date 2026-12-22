import { MathUtils } from 'three'
import { clamp, rad, smooth } from './world'

export const staleMotion = 500

// Ease out of a quiet zone near level, then follow the full phone angle.
// Damping on render frames fills the gaps between motion events.
export function smoothCameraRoll(current: number, degrees: number, dt: number) {
  const target = degrees * smooth(1, 5, Math.abs(degrees))
  if (!target && Math.abs(current) < 0.01) return 0
  return MathUtils.damp(current, target, 9, dt)
}

// Leave room for small hand movements around neutral, then use the full stick travel.
function axis(degrees: number, travel: number) {
  const deadZone = 2.5
  return Math.sign(degrees) * clamp((Math.abs(degrees) - deadZone) / (travel - deadZone))
}

export class TiltStick {
  private angle?: number
  private polarity = 1
  private centerRoll = 0
  private centerPitch = 0
  private settleUntil = 0
  private filteredPitch = 0
  last = -Infinity
  // Keep the calibrated phone angle for the camera, before the stick dead zone and travel limit.
  rollDegrees = 0
  roll = 0
  pitch = 0

  sample(gravity: DeviceMotionEventAcceleration | null, angle: number, now: number) {
    if (!gravity) return false
    const { x, y, z } = gravity
    if (x === null || y === null || z === null) return false
    const magnitude = Math.hypot(x, y, z)
    // Ignore free fall, sharp jolts and invalid readings.
    if (!(magnitude >= 6 && magnitude <= 14)) return false

    // Motion axes follow the device's natural orientation, even in landscape.
    const cos = Math.cos(angle * rad)
    const sin = Math.sin(angle * rad)
    const right = x * cos - y * sin
    const up = x * sin + y * cos
    const dt = now - this.last
    this.last = now
    if (this.angle !== angle || dt > staleMotion) {
      // Let the grip settle after a screen rotation.
      this.settleUntil = this.angle === undefined ? now : now + 300
      this.angle = angle
    }
    const centering = now <= this.settleUntil
    // Some devices report gravity with the opposite sign. Infer it while
    // the screen faces up or towards the pilot, and keep it fixed in flight.
    if (centering) this.polarity = up + z < 0 ? -1 : 1
    const roll = Math.atan2(-right * this.polarity, Math.hypot(up, z)) / rad
    const pitch = Math.atan2(up * this.polarity, z * this.polarity) / rad
    if (centering) {
      this.centerRoll = roll
      this.centerPitch = pitch
      this.rollDegrees = this.filteredPitch = this.roll = this.pitch = 0
      return true
    }

    // Filter in real time so different sensor rates feel alike.
    const gain = 1 - Math.exp(-dt / 65)
    this.rollDegrees += (roll - this.centerRoll - this.rollDegrees) * gain
    this.filteredPitch += (pitch - this.centerPitch - this.filteredPitch) * gain
    const a = axis(this.rollDegrees, 25)
    const b = axis(this.filteredPitch, 20)
    const radius = Math.max(1, Math.hypot(a, b))
    this.roll = a / radius
    this.pitch = b / radius
    return true
  }
}
