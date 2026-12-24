import { strict as assert } from 'node:assert'
import { Euler } from 'three'
import { Flight, stepTime } from '../src/flight.ts'
import { FlightRecorder, sampleTime } from '../src/replay.ts'
import { B, rad } from '../src/world.ts'

type Jet = Exclude<Flight['model'], '172'>
function setupJet(model: Jet) {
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
  return { f, level, run }
}

function testFlyByWire({ f, level, run }: ReturnType<typeof setupJet>) {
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
}

function testManualControls({ f, level, run }: ReturnType<typeof setupJet>) {
  level()
  assert.equal(f.fbw, undefined)
  const initial = f.trim
  f.keys.add('BracketRight')
  run(0.5)
  assert(f.trim > initial && f.propAngle !== 0)
  f.keys.clear()
  const selected = f.trim
  f.touch.pitch = 1
  run(1)
  assert(f.pitch > 7 && f.trim === selected)
  f.keys.add('BracketLeft')
  run(0.5)
  assert(Math.abs(f.trim - initial) < 1e-6)

  for (const sign of [-1, 1]) {
    level()
    f.touch.roll = sign
    run(5)
    assert(f.bank * sign > 67)
    f.touch.roll = 0
    run(2)
    assert(f.bank * sign > 67 && f.v.y < 0)
    assert.equal(f.trim, initial)
  }

  // A fast pull-up can exceed the structural limit without a load limiter.
  level()
  f.v.multiplyScalar(1.55)
  f.touch.pitch = 1
  run(1.5)
  assert(f.load > f.spec.loadLimits.positive && f.overstressed)
}

function testSpeedBrakes({ f, level, run }: ReturnType<typeof setupJet>) {
  level()
  f.spoiler = true
  assert.equal(f.spoilerTravel, 0)
  run(0.3)
  const partial = f.spoilerTravel
  assert(partial > 0 && partial < 0.33)
  f.spoiler = false
  run(stepTime)
  assert(f.spoilerTravel < partial && f.spoilerTravel > partial - 0.002)
  run(0.7)
  assert.equal(f.spoilerTravel, 0)
  f.spoiler = true
  run(0.8)
  assert.equal(f.spoilerTravel, 0.33)

  f.reset(1)
  assert.equal(f.spoilerTravel, 0)
  f.spoiler = true
  const recorder = new FlightRecorder()
  run(0.5)
  const mid = f.spoilerTravel
  assert(mid > 0 && mid < 1)
  recorder.record(f, [], 720)
  run(sampleTime)
  const replay = recorder.playback(f, 720)!
  replay.seek(sampleTime / 2)
  assert(Math.abs(replay.flight.spoilerTravel - (mid + f.spoilerTravel) / 2) < 1e-6)
  run(0.8)
  assert.equal(f.spoilerTravel, 1)
  f.spoiler = false
  run(0.6)
  assert(Math.abs(f.spoilerTravel - 0.5) < 0.01)
  run(0.7)
  assert.equal(f.spoilerTravel, 0)
}

export function testJet(model: Jet) {
  const jet = setupJet(model)
  testSpeedBrakes(jet)
  const automatic = ['330', '380', '320', '777', '787'].includes(model)
  if (automatic) testFlyByWire(jet)
  else testManualControls(jet)
  const { f, run } = jet
  f.reset(1)
  assert.equal(f.fbw?.phase, automatic ? 'GROUND' : undefined)
  assert.equal(f.flaps, ['330', '380', '320', '175', '10'].includes(model) ? 15 : 10)
  const detents = {
    '330': [0, 10, 15, 20, 35],
    '380': [0, 10, 15, 20, 35],
    '320': [0, 10, 15, 20, 35],
    '757': [0, 1, 5, 10, 15, 20, 25, 30],
    '747': [0, 1, 5, 10, 20, 25, 30],
    '175': [0, 7, 15, 20, 25, 35, 45],
    '10': [0, 5, 15, 22, 35, 50],
    '777': [0, 1, 5, 10, 15, 20, 25, 30],
    '787': [0, 1, 5, 10, 15, 17, 18, 20, 25, 30],
  }[model]
  const last = detents.at(-1)!
  for (const expected of [...detents.slice(detents.indexOf(f.flaps) + 1), last]) {
    f.lever(1)
    assert.equal(f.flapTarget, expected)
  }
  for (const expected of [...detents.slice(0, -1).reverse(), 0]) {
    f.lever(-1)
    assert.equal(f.flapTarget, expected)
  }
  f.reset(1)
  f.keys.add('KeyW')
  // Keep long tails clear of the ground until the mains lift off.
  const rotationPitch = model === '787' ? 8 : ['330', '380', '747'].includes(model) ? 14 : 9
  run(model === '330' ? 36 : 43, () => {
    if (f.ias >= f.spec.rotate && f.pitch < rotationPitch && f.agl < 8) f.keys.add('ArrowDown')
    else f.keys.delete('ArrowDown')
    if (f.agl > 5 && !f.grounded && f.gearTarget) f.toggleGear()
  })
  assert(f.agl > 25 && f.v.y > 4 && f.integrity === 1 && f.gear < 0.2)
  assert.equal(f.fbw?.phase, automatic ? 'FLIGHT' : undefined)

  f.reset(2)
  const flareHeight = model === '757' ? 11 : 13
  let flare = false
  const leveling = new Set<number>()
  let touchdown: number | undefined
  run(66, () => {
    if (model === '380') {
      f.wheels.forEach((wheel, i) => {
        if (wheel.stroke === 0 && wheel.bogie > f.spec.hangingAngles[i] + 0.01 && wheel.bogie < -0.01)
          leveling.add(i)
      })
    }
    if (f.fbw?.phase === 'FLARE') flare = true
    if (f.agl < flareHeight) {
      f.setThrottle(0)
      f.touch.pitch = f.grounded ? 0 : 0.46
    }
    if (f.grounded) {
      touchdown ??= B.along(f.p.x, f.p.z)
      f.spoiler = true
      f.brake = true
    }
  })
  const stop = B.along(f.p.x, f.p.z)
  if (model === '380') {
    assert.deepEqual(leveling, new Set([1, 2, 3, 4]), 'All four trucks level from front axle contact')
    assert(f.wheels.every((wheel) => Math.abs(wheel.bogie) < 0.01))
  }
  assert.equal(flare, automatic)
  assert(touchdown !== undefined && touchdown > 0 && touchdown < stop && stop < B.length)
  assert(f.lastTouch > 0 && f.grounded && f.ias < 1)
  assert.equal(f.spoilerTravel, 1)
  assert.equal(f.integrity, 1)
  assert.equal(f.fbw?.phase, automatic ? 'GROUND' : undefined)
  const controls = automatic ? 'fly-by-wire' : 'manual controls'
  console.log(f.spec.name, controls + ', takeoff and landing passed')
  f.reset(0, '747')
  assert.equal(f.fbw, undefined)
  f.reset(0, '172')
  assert.equal(f.fbw, undefined)
}
