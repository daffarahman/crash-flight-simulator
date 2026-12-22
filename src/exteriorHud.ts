import { Vector3, type PerspectiveCamera } from 'three'
import type { Flight } from './flight'
import { boundary, clamp, height, rad } from './world'

const center = new Vector3()
const up = new Vector3()
const path = new Vector3()

// Project the fuselage and its up axis, leaving the instrument faces parallel
// to the screen even when orbiting through a side view.
export function aircraftFrame(f: Flight, camera: PerspectiveCamera, width: number, height: number) {
  center.copy(f.p).applyMatrix4(camera.matrixWorldInverse)
  const depth = -center.z
  const focal = (height * camera.projectionMatrix.elements[5]) / 2
  up.set(0, 1, 0).applyQuaternion(f.q).transformDirection(camera.matrixWorldInverse)
  // The wing camera looks away from the fuselage. Keep the frame in view.
  const visible = depth > camera.near && Math.abs(center.x * focal) < width * depth * 0.5
  return {
    x: visible ? (center.x * focal) / depth : 0,
    y: visible ? (-center.y * focal) / depth : 0,
    reach: visible ? (26.8 * f.spec.scale * focal) / depth : height * 0.53,
    roll: f.crashed ? 0 : Math.atan2(up.x, Math.max(0.2, Math.abs(up.y))),
  }
}

// Keep the readouts on screen during steep banks and close zooms. The tape
// spacing follows apparent wingspan until it reaches the available margins.
export function fitFrame(
  pose: ReturnType<typeof aircraftFrame>,
  width: number,
  height: number,
  tapeWidth: number,
  tapeHeight: number,
  readoutHeight: number,
  touch: boolean,
) {
  const pan = touch ? 8 : width * 0.09
  const x = clamp(pose.x, -pan, pan)
  const y = clamp(pose.y, -height * 0.06, height * 0.06)
  const halfWidth = width / 2 - Math.abs(x) - 8
  const halfHeight = height / 2 - Math.abs(y) - 6
  const end = (tapeHeight + readoutHeight) / 2
  // Keep the same space for touch controls even while they are hidden.
  const reach = touch
    ? halfWidth - tapeWidth - 4
    : Math.min(halfWidth - tapeWidth, Math.max(pose.reach, height * 0.33))
  const limit = Math.min(24 * rad, Math.max(0, halfHeight - end) / (reach + tapeWidth))
  const roll = clamp(pose.roll, -limit, limit)
  const room = (halfWidth - Math.abs(Math.sin(roll)) * end) / Math.cos(roll) - tapeWidth
  return { x, y, roll, reach: Math.min(reach, room) }
}

// Trace the current track from wheel height to the first surface it meets.
// Use the same runway grades and terrain as the flight model. No camera
// inputs here: orbit and zoom only change the projection of this point.
export function flightPathTarget(f: Flight, target: Vector3) {
  const speed = f.v.length()
  if (f.crashed || f.grounded || speed < 5) return false
  const y = f.p.y - f.spec.clearance
  const dx = f.v.x / speed, dy = f.v.y / speed, dz = f.v.z / speed
  const gap = (d: number) => y + d * dy - height(f.p.x + d * dx, f.p.z + d * dz)
  let lo = 0
  let clearance = gap(0)
  if (clearance <= 0) return false
  // Use finer samples near the ground, then bracket contact to within centimetres.
  const horizon = 16000
  while (lo < horizon) {
    let hi = lo + clamp(clearance * 0.5, 5, 24)
    if (boundary(f.p.x + hi * dx, f.p.z + hi * dz) <= 0) break
    clearance = gap(hi)
    if (clearance <= 0) {
      while (hi - lo > 0.02) {
        const mid = (lo + hi) / 2
        if (gap(mid) > 0) lo = mid
        else hi = mid
      }
      target.set(f.p.x + hi * dx, y + hi * dy, f.p.z + hi * dz)
      return true
    }
    lo = hi
  }
  // With clear sky ahead, the birdie still shows the direction of travel.
  target.copy(f.p).addScaledVector(f.v, horizon / speed)
  return true
}

export function flightPath(f: Flight, camera: PerspectiveCamera) {
  if (!flightPathTarget(f, path)) return
  path.project(camera)
  if (Math.abs(path.z) > 1 || Math.abs(path.x) > 1 || Math.abs(path.y) > 1) return
  return path
}
