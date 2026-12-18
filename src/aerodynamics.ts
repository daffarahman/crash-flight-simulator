import { Quaternion, Vector3 as V } from 'three'
import type { Flight } from './flight.ts'
import { clamp, rad, smooth } from './world.ts'

function liftCoefficient(alpha: number, flap: number, stall: number, airbus: boolean) {
  // The A320's leading-edge slats deploy along with its trailing-edge flaps.
  const cl = airbus
    ? clamp(0.23 + 0.09 * alpha + 1.02 * flap, -1.15, 1.62 + 0.98 * flap)
    : clamp(0.18 + 0.084 * alpha + 0.43 * flap, -1.05, 1.75)
  return cl * (1 - 0.64 * stall)
}

const relative = new Quaternion(),
  local = new V()

// Read the deformed structure in the cabin's axes. Banking the whole
// aircraft must never count as folding a wing. Parents precede children.
function updateSurfaces(f: Flight, inverse: Quaternion) {
  for (const seam of f.frame.rig.seams) {
    const s = seam.b
    const transmission = seam.a.control * (1 - smooth(0.08, 0.65, seam.strain))
    const angle = s.q.angleTo(seam.a.q)
    s.control = s.attached ? transmission * (1 - s.damage) * (1 - smooth(5 * rad, 50 * rad, angle)) : 0
    if (s.kind === 'tail' && s.control) {
      relative.multiplyQuaternions(inverse, s.q)
      const alignment =
        s === f.frame.rig.fin
          ? local.set(1, 0, 0).applyQuaternion(relative).x
          : local.set(0, 1, 0).applyQuaternion(relative).y
      s.control *= clamp(alignment) ** 2
    }
  }
}

function loadWing(f: Flight, side: number, moment: number, cut: boolean, dt: number) {
  const { mass, loadLimits, tipFlex } = f.spec
  const { wings, wingGeometry } = f.frame.rig
  // Equivalent wing loading comes from the same lift moment that rolls
  // the aircraft. The stick itself adds no independent pressure load.
  const load = moment / (0.5 * mass * 9.81 * wingGeometry.liftArm)
  f.wingLoad[side] = load
  // Ease out elastic tip travel after a break so the skin doesn't snap straight.
  const elastic = cut || f.crashed ? 0 : clamp(load, -loadLimits.negative, loadLimits.positive)
  f.wingFlex[side] += (elastic * tipFlex - f.wingFlex[side]) * (1 - Math.exp(-dt * 12))
  if (f.crashed) return
  const ratio = Math.abs(load) / (load > 0 ? loadLimits.positive : loadLimits.negative)
  if (ratio <= 1) {
    f.fatigue[side] = Math.max(0, f.fatigue[side] - dt * 0.4)
    return
  }
  f.overstressed = true
  // Brief excursions are elastic. Sustained excess consumes the root
  // spars' remaining strength, without applying lift a second time.
  const exposure = dt * (ratio - 1) ** 2
  f.fatigue[side] = clamp(f.fatigue[side] + 4 * exposure)
  if (f.fatigue[side] < 1) return
  f.frame.engage(f)
  for (const link of wings[side][0].parent!.links) link.wear = clamp(link.wear + 5 * exposure)
}

type Flow = { speed: number; forward: number; slip: number; authority: number; qS: number }

// Integrate lift and its moments over the six strips of each half-wing.
// Forces are in newtons, arms in metres, positive body Z rolls left.
export function wingForces(
  f: Flight,
  inverse: Quaternion,
  { speed, forward, slip, authority, qS }: Flow,
  dt: number,
) {
  const { wings, parts, wingGeometry, rollInertia } = f.frame.rig
  const { strips, flapShare, aileronArm, meanSquare } = wingGeometry
  const { mass, inertia } = f.spec
  const active = f.frame.active
  const flap = f.flaps / f.spec.maxFlaps
  const airbus = !!f.fbw
  const liftSlope = airbus ? 0.09 : 0.084
  const baseStall = smooth(14 + (airbus ? 1 : -1) * flap, 24, Math.abs(f.aoa))
  const cl = liftCoefficient(f.aoa, flap, baseStall, airbus)
  let remaining = mass,
    cg = 0,
    iz = rollInertia
  if (active) {
    updateSurfaces(f, inverse)
    // First and second moments of the attached mass about the roll axis.
    remaining = iz = 0
    for (const s of parts) {
      if (!s.attached) continue
      const x = local.subVectors(s.p, f.p).applyQuaternion(inverse).x
      remaining += s.mass
      cg += x * s.mass
      iz += 1 / s.invI + s.mass * x ** 2
    }
    cg /= remaining
    iz -= remaining * cg ** 2
  }

  // Roll changes incidence by roughly -roll rate * arm / airspeed.
  // Bound the ailerons by their own area, even at full stick.
  const damping = Math.max(
    1.55 * authority * inertia.z,
    (qS * (liftSlope / rad) * meanSquare) / Math.max(1, speed),
  )
  const limit = Math.min((0.74 / 1.55) * damping, 0.45 * qS * aileronArm) * forward
  const command = f.crashed ? 0 : f.fbw ? f.fbw.rollMoment(f, damping, limit) : f.rollInput * limit
  // Keep the trimmed roll rate in a sideslip independent of damping.
  const rollRate = f.w.z - (f.crashed ? 0 : slip * (0.32 / 1.55))
  const pressureScale = f.crashed ? 0.1 : 1
  let lift = 0,
    stall = 0,
    roll = 0,
    drag = 0,
    yaw = 0
  f.overstressed = false
  for (let side = 0; side < 2; side++) {
    const sign = side ? 1 : -1
    let moment = 0
    for (let i = 0; i < strips.length; i++) {
      const s = wings[side][i]
      if (!s.attached) continue
      const { weight, x, aileron } = strips[i]
      const spoiler = f.spoilerTravel * s.control
      let arm = sign * x,
        effective = 1,
        sectionCl = cl,
        sectionStall = baseStall,
        alpha = f.aoa
      if (active) {
        relative.multiplyQuaternions(inverse, s.q)
        const up = local.set(0, 1, 0).applyQuaternion(relative).y
        const across = local.set(1, 0, 0).applyQuaternion(relative).x
        const twist = Math.asin(clamp(local.set(0, 0, -1).applyQuaternion(relative).y, -1, 1))
        arm = local.subVectors(s.p, f.p).applyQuaternion(inverse).x
        // A folded panel loses projected area and vertical force. Twist
        // changes its angle of attack and can stall just that panel.
        effective = clamp(up) ** 2 * clamp(across) * (1 - s.damage)
        alpha += twist / rad
        const setting = flap * s.control
        sectionStall = smooth(14 + (airbus ? 1 : -1) * setting, 24, Math.abs(alpha))
        sectionCl = liftCoefficient(alpha, setting, sectionStall, airbus)
        const resistance = 0.5 * qS * weight * (0.32 * (1 - effective) + 0.08 * s.parent!.strain)
        drag += resistance
        yaw -= (arm - cg) * resistance
      }
      const share = 0.5 * weight * effective
      stall += share * sectionStall
      const flow = (1 - 0.73 * spoiler) * forward
      let cd = 0.049 * (sectionCl * flow) ** 2 + 0.095 * spoiler
      // Allocate the flap increment to the inboard panels only, preserving
      // the original whole-aircraft coefficient on the intact wing.
      if (flap) {
        const deployed = (1 - aileron) / flapShare
        const clean = liftCoefficient(alpha, 0, smooth(14, 24, Math.abs(alpha)), airbus)
        sectionCl = clean + deployed * (sectionCl - clean)
        cd += 0.035 * (flap * s.control) ** 2 * deployed
      }
      drag += qS * share * cd
      const control = (-sign * command * aileron * s.control) / aileronArm
      const rate = clamp((-damping * rollRate * arm) / meanSquare, -qS, qS)
      const force = share * (qS * sectionCl * flow * pressureScale + control + rate)
      lift += force
      roll += force * (arm - cg)
      moment += force * sign * arm
    }
    // Torn ends add drag at the remaining stump, never on lost panels.
    const cut = wings[side].findIndex((s) => !s.attached)
    if (cut >= 0) {
      const end = Math.abs(wings[side][cut].parent!.center.x)
      const resistance = qS * 0.025 * (1 - end / wingGeometry.tip)
      drag += resistance
      yaw -= (sign * end - cg) * resistance
    }
    loadWing(f, side, moment, cut >= 0, dt)
  }
  return { lift, roll, drag, yaw, stall, remaining, cg, rollScale: iz / rollInertia }
}
