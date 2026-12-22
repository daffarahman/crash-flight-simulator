import { strict as assert } from 'node:assert'
import { Euler, Quaternion, Vector3 } from 'three'
import { models, type Model } from '../src/aircraft.ts'
import { Flight, stepTime } from '../src/flight.ts'
import type { Section } from '../src/structure.ts'
import { rad } from '../src/world.ts'

function level(model: Model) {
  const f = new Flight(model)
  f.reset(0)
  f.q.setFromEuler(new Euler(f.pitch * rad, 0, 0))
  f.v.set(0, 0, -f.v.length())
  return f
}

function fly(f: Flight, seconds: number) {
  for (let i = 0; i < Math.round(seconds / stepTime); i++) f.step()
  assert(Number.isFinite(f.bank + f.load + f.v.length()))
  assert(f.agl > 500 && !f.crashed)
}

function sever(f: Flight, sections: Section[]) {
  f.frame.engage(f)
  for (const s of sections) for (const link of s.parent!.links) link.wear = 1
  f.step() // Let the solver propagate the cut through the connected parts.
  assert(sections.every((s) => !s.attached))
}

// Rotate a subtree about a seam and move its rest anchors with it.
// No impact impulse, missing area or scripted roll can bias the result.
function bend(f: Flight, root: Section, angle: number) {
  f.frame.engage(f)
  const seam = root.parent!
  const pivot = f.at(seam.center)
  const axis = new Vector3(0, 0, 1).applyQuaternion(f.q)
  const rotation = new Quaternion().setFromAxisAngle(axis, angle * rad)
  for (const part of f.frame.rig.parts) {
    let ancestor = part
    while (ancestor !== root && ancestor.parent) ancestor = ancestor.parent.a
    if (ancestor !== root) continue
    part.p.sub(pivot).applyQuaternion(rotation).add(pivot)
    part.q.premultiply(rotation)
  }
  for (const link of seam.links) {
    link.b.copy(seam.a.point(link.a)).sub(root.p).applyQuaternion(root.q.clone().invert())
  }
}

export function testFlightDamage() {
  for (const model of models) {
    const turn = level(model)
    // Keep the Ambus 330 below the high-speed protection's 40° bank limit.
    turn.v.multiplyScalar(turn.fbw ? 1.4 : 1.55)
    turn.keys.add('ArrowRight')
    turn.keys.add('ArrowDown')
    fly(turn, 4)
    assert(!turn.frame.active && turn.integrity === 1 && Math.abs(turn.bank) > 45)
    assert(turn.wingFlex.every((v) => Math.abs(v) <= turn.spec.tipFlex * turn.spec.loadLimits.positive))

    const extreme = level(model)
    extreme.q.setFromEuler(new Euler(11 * rad, 0, 0))
    extreme.v.multiplyScalar(2.5)
    extreme.step()
    assert(extreme.overstressed && !extreme.frame.active)
    extreme.keys.add('ArrowDown')
    fly(extreme, 1.25)
    assert(extreme.frame.rig.wings.every((wing) => !wing[0].attached))
    assert.equal(extreme.load, 0)
    assert.equal(extreme.frame.surfaceWarning, 'Both wings damaged')
    extreme.reset(0)
    assert(!extreme.overstressed && !extreme.frame.active && !extreme.frame.surfaceWarning)
    assert.deepEqual(extreme.fatigue, [0, 0])

    for (const side of [0, 1]) {
      const sign = side ? 1 : -1
      const counter = side ? 'ArrowLeft' : 'ArrowRight'
      const banks = [5, 2, 0].map((cut) => {
        const f = level(model)
        const wing = f.frame.rig.wings[side]
        sever(f, [wing[cut]])
        f.keys.add(counter)
        fly(f, 2)
        assert.equal(wing[5].control, 0)
        assert.equal(f.frame.surfaceWarning, side ? 'Right wing damaged' : 'Left wing damaged')
        if (cut === 0) assert(f.v.y < -8 && f.wingLoad[side] === 0)
        return f.bank * sign
      })
      // A tip loss is recoverable. With most of a wing gone even full
      // opposite stick cannot overcome the moment from the surviving wing.
      assert(banks[0] < -10 && banks[1] > 3 && banks[2] > banks[1] + 20, model + ' banks ' + banks)
    }

    const bent = level(model)
    const wing = bent.frame.rig.wings[1]
    bend(bent, wing[2], 35)
    fly(bent, 0.5)
    assert(!bent.debris.length && bent.bank > 1 && bent.load < 0.98)
    assert(wing[5].control > 0 && wing[5].control < 0.5 && wing[1].control > 0.99)
    assert.equal(bent.frame.surfaceWarning, 'Right wing damaged')

    const clipped = level(model)
    sever(
      clipped,
      clipped.frame.rig.wings.map((wing) => wing[2]),
    )
    clipped.touch.roll = 1
    fly(clipped, 1)
    assert(clipped.rollInput === 1 && Math.abs(clipped.bank) < 4 && clipped.v.y < -2)

    const wingless = (input: boolean) => {
      const f = level(model)
      sever(
        f,
        f.frame.rig.wings.map((wing) => wing[0]),
      )
      if (input) {
        f.flaps = f.flapTarget = f.spec.maxFlaps
        f.spoiler = !f.spec.fixedGear
        f.touch.roll = 1
      }
      fly(f, 0.5)
      return [f.v, f.w, f.load]
    }
    assert.deepEqual(wingless(true), wingless(false))

    const tail = (input: number) => {
      const f = level(model)
      sever(f, [f.frame.rig.fin, ...f.frame.rig.stabilizers])
      f.touch.pitch = f.touch.yaw = input
      fly(f, 0.5)
      assert.equal(f.frame.surfaceWarning, 'Tail damage')
      return f.q
    }
    assert.deepEqual(tail(1), tail(0))
  }
  console.log('Airborne loads, wing bending, mirrored cuts, residual control and tail loss passed')
}
