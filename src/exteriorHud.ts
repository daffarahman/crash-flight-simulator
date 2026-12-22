import { Vector3, type PerspectiveCamera } from 'three'
import type { Flight } from './flight'
import { boundary, clamp, height } from './world'

const path = new Vector3()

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
