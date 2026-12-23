import { strict as assert } from 'node:assert'
import { Euler } from 'three'
import { Flight, stepTime } from '../src/flight.ts'
import { B, rad } from '../src/world.ts'

export function testJet(model: '330' | '747') {
  const f = new Flight(model)
  function level() {
    f.reset(0)
    f.q.setFromEuler(new Euler(f.pitch * rad, 0, 0))
    f.v.set(0, 0, -f.v.length())
  }
  function run(seconds: number, control?: () => void) {
    for (let i = 0; i < Math.round(seconds / stepTime); i++) {
      control?.()
      f.step()
      assert(!f.crashed && Number.isFinite(f.load + f.bank + f.pitch))
    }
  }

  for (const sign of [-1, 1]) {
    level()
    run(3)
    assert(Math.abs(f.fbw!.elevator) < 0.02)
    f.touch.pitch = sign
    run(0.25)
    assert(f.fbw!.elevator * sign > 0.05)

    level()
    const altitude = f.p.y
    f.touch.roll = sign
    run(1.4)
    assert(Math.abs(-f.w.z / rad - 15 * sign) < 0.6)
    f.touch.roll = 0
    run(2)
    const held = f.bank
    run(4)
    assert(held * sign > 19 && held * sign < 24 && Math.abs(f.bank - held) < 0.3)
    assert(Math.abs(f.p.y - altitude) < 3)
    f.touch.roll = sign
    run(5)
    assert(Math.abs(f.bank * sign - 67) < 0.5)
    f.touch.roll = 0
    run(6)
    assert(Math.abs(f.bank * sign - 33) < 0.5)
  }

  level()
  f.v.multiplyScalar(1.55)
  f.touch.roll = 1
  f.touch.pitch = -1
  run(3.5)
  assert.equal(f.fbw!.protection, 'HIGH SPEED')
  assert(f.bank > 35 && f.bank < 41 && f.v.y > 0)
  for (const sign of [-1, 1]) {
    for (const flaps of [0, 10]) {
      level()
      f.flapTarget = flaps
      f.touch.pitch = sign
      let peak = 0
      let alpha = false
      run(6, () => {
        peak = Math.max(peak, f.load * sign)
        alpha ||= f.fbw!.protection === 'ALPHA PROT'
        assert(f.pitch < 30.2 && f.pitch > -15.2)
        assert(!f.stall && !f.frame.active)
      })
      if (sign > 0) {
        assert(peak > (flaps ? 1.8 : 2.2) && peak <= (flaps ? 2.05 : 2.55))
        if (!flaps) assert(alpha)
      } else {
        assert(peak <= (flaps ? 0.06 : 1.05))
      }
    }
  }
  f.reset(1)
  assert.equal(f.fbw!.phase, 'GROUND')
  assert.equal(f.flaps, model === '747' ? 10 : 15)
  for (const expected of model === '747' ? [20, 25, 30, 30] : [20, 35, 35]) {
    f.lever(1)
    assert.equal(f.flapTarget, expected)
  }
  for (const expected of model === '747' ? [25, 20, 10, 5, 1, 0, 0] : [20, 15, 10, 0, 0]) {
    f.lever(-1)
    assert.equal(f.flapTarget, expected)
  }
  f.reset(1)
  f.keys.add('KeyW')
  run(model === '747' ? 43 : 36, () => {
    if (f.ias >= f.spec.rotate && f.pitch < 14 && f.agl < 8) f.keys.add('ArrowDown')
    else f.keys.delete('ArrowDown')
    if (f.agl > 5 && !f.grounded && f.gearTarget) f.toggleGear()
  })
  assert(f.agl > 25 && f.v.y > 4 && f.integrity === 1 && f.gear < 0.2)
  assert.equal(f.fbw!.phase, 'FLIGHT')

  f.reset(2)
  let flare = false
  run(66, () => {
    if (f.fbw!.phase === 'FLARE') flare = true
    if (f.agl < 13) {
      f.setThrottle(0)
      f.touch.pitch = f.grounded ? 0 : 0.46
    }
    if (f.grounded) {
      f.spoiler = true
      f.brake = true
    }
  })
  const stop = B.along(f.p.x, f.p.z)
  assert(flare && f.lastTouch > 0 && f.grounded && f.ias < 1 && stop > 0 && stop < B.length)
  assert.equal(f.integrity, 1)
  assert.equal(f.fbw!.phase, 'GROUND')
  console.log(f.spec.name, 'roll rate, bank hold, protections, takeoff, flare and landing passed')
  f.reset(0, '172')
  assert.equal(f.fbw, undefined)
}
