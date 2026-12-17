import { strict as assert } from 'node:assert'
import { readFileSync } from 'node:fs'
import { Flight, stepTime } from '../src/flight.ts'
import { loadLand, loadDEM, B, J, height, rad, surfaceAt, waterAt, waveHeight, lakes } from '../src/world.ts'
import { obstacles } from '../src/structure.ts'
import { Euler, Vector3 } from 'three'

loadDEM(readFileSync('public/alps.bin').buffer)
loadLand(readFileSync('public/land.bin').buffer)
const f = new Flight()
function run(seconds: number, control = () => {}) {
  for (let j = 0; j < Math.round(seconds / stepTime); j++) {
    control()
    f.step()
    assert(Number.isFinite(f.p.length() + f.w.length() + f.v.length()))
    assert(Math.abs(f.q.length() - 1) < 0.000001)
  }
}
for (const field of [B, J])
  for (const d of [0, 65, 156, 410, field.length]) {
    const p = field.at(d)
    assert(Math.abs(height(p.x, p.z) - p.y) < 0.01)
  }
assert(Math.abs(J.elevation(260) - J.elevation(160) - 18.6) < 0.01)
f.reset(0)
const start = f.p.clone()
run(60)
assert(Math.abs(f.p.y - start.y) < 35 && Math.abs(f.ias - 194) < 5 && !f.crashed)
assert(f.hdg > 255 && f.hdg < 290)
console.log('Stable banked cruise over 60 seconds')
f.keys.add('ArrowLeft')
run(1.3)
assert(f.bank < 0)
f.keys.clear()
f.toggleGear()
run(3)
assert(f.gear > 0.4 && f.gear < 0.6)
run(3)
assert.equal(f.gear, 1)
f.reset(1)
run(2)
f.toggleGear()
assert.equal(f.gearTarget, 1)
assert(f.grounded && f.wheels.every((w) => w.stroke > 0))
f.keys.add('KeyW')
run(24)
assert(f.grounded && f.ias > 120 && f.wheels.every((w) => w.spin > 30))
run(9, () => {
  if (f.ias > 138 && f.agl < 9) f.keys.add('ArrowDown')
  else f.keys.delete('ArrowDown')
})
assert(!f.grounded && f.agl > 30 && f.v.y > 0 && f.integrity === 1)
assert(B.along(f.p.x, f.p.z) > 0)
f.toggleGear()
run(6)
assert.equal(f.gear, 0)
console.log('Runway 36 takeoff, wheel spin, suspension, gear interlock and retraction passed')
f.reset(2)
let touch = -1
run(68, () => {
  if (f.agl < 12) {
    f.throttle = 0
    if (!f.grounded && f.pitch < 3.3) f.keys.add('ArrowDown')
    else f.keys.delete('ArrowDown')
  }
  if (f.grounded) {
    if (touch === -1) touch = B.along(f.p.x, f.p.z)
    f.spoiler = true
    f.keys.add('KeyB')
  }
})
assert(touch > 0 && touch < 850)
assert(f.ias < 1 && f.grounded && !f.crashed && f.integrity === 1 && f.wheels.every((w) => !w.busted))
const distance = B.along(f.p.x, f.p.z)
assert(distance < B.length)
console.log(f.report, 'at', Math.round(touch), 'm, stopped at', Math.round(distance), 'm, undamaged')
f.reset(2)
f.p.copy(B.at(400, 0, 4.2))
f.v.y = -7.5
run(0.4)
assert(f.wheels.some((w) => w.busted))
console.log('Hard touchdown overload collapsed the gear')
f.reset(2)
f.p.copy(B.at(0, 0, 25))
f.v.y = -12
f.gear = f.gearTarget = 0
f.q.setFromEuler(new Euler(-0.1, -B.course * rad, 0.28, 'YXZ'))
let burst = false,
  sparks = false,
  smoke = false
run(23, () => {
  for (const e of f.effects) {
    burst ||= e.kind === 'burst'
    smoke ||= e.kind === 'smoke'
    sparks ||= e.kind === 'sparks'
  }
  f.effects.length = 0
})
assert(f.crashed && f.debris.some((d) => d.id.startsWith('engine')))
assert(f.frame.rig.seams.some((s) => s.strain > 0.05))
assert(f.v.length() < 1 && sparks && smoke && burst)
assert(f.frame.rig.wings.flat().every((s) => s.attached))
console.log('Asymmetric impact, permanent strain and slide to rest passed', {
  burst,
  smoke,
  parts: f.debris.map((d) => d.id),
})
f.reset(3)
run(32)
assert(f.crashed && f.wheels.some((w) => w.busted) && f.frame.firstImpact >= 0)
console.log('Uphill impact and gear failure passed')

// Recreate the same approach relative to the terrain. Only the initial
// conditions and map position change. No scripted damage or forces.
function impact({
  pitch = -8,
  bank = 0,
  speed = 80,
  sink = 13,
  field = B,
  along = 200,
  across = 0,
  box = 0,
} = {}) {
  f.reset(2)
  f.gear = f.gearTarget = f.flaps = f.flapTarget = f.throttle = f.power = 0
  f.p.copy(field.at(along, across))
  const clearance = box
    ? 7
    : Math.max(4, Math.abs(Math.sin(pitch * rad)) * 20 + 3, Math.abs(Math.sin(bank * rad)) * 21 + 2)
  f.p.y = height(f.p.x, f.p.z) + clearance
  f.v.set(field.s * speed, -sink, -field.c * speed)
  f.q.setFromEuler(new Euler(pitch * rad, -field.course * rad, -bank * rad, 'YXZ'))
  if (box)
    obstacles.push({
      p: field.at(along + 18, box, 6),
      size: new Vector3(1.4, 5, 1),
      yaw: -field.course * rad,
    })
  const effects = new Set<string>()
  let rebound = 0
  try {
    run(box ? 1.2 : 2, () => {
      for (const e of f.effects) effects.add(e.kind)
      f.effects.length = 0
      if (f.frame.firstImpact >= 0) rebound = Math.max(rebound, f.v.y)
    })
  } finally {
    if (box) obstacles.pop()
  }
  assert(f.frame.firstImpact >= 0)
  const { parts, seams } = f.frame.rig
  return {
    effects,
    rebound,
    speed: f.v.length(),
    surfaces: [...f.frame.surfaces],
    broken: seams.filter((s) => s.broken).map((s) => s.b.id),
    wear: seams.map((s) => s.links.map((l) => l.wear)),
    dents: parts.map((s) => s.dents.map((d) => [d.depth, ...d.at, ...d.axis])),
    poses: parts.map((s) => [s.id, ...s.p, ...s.q, ...s.v, ...s.w]),
  }
}
const slide = impact({ pitch: 0, speed: 71, sink: 2 })
assert(!slide.broken.length && slide.rebound < 2 && slide.wear.flat().some((w) => w > 0.05))
const hard = impact({ pitch: -35, speed: 86, sink: 62 })
assert(hard.broken.includes('hull1') && !hard.broken.includes('wingR0'))
assert(hard.dents.some((pair) => pair.every(([depth]) => depth > 0)))
assert.deepEqual(impact({ pitch: -35, speed: 86, sink: 62 }), hard)
const dive = impact({ pitch: -68, bank: 5, speed: 57, sink: 114 })
assert(
  dive.broken.filter((id) => id.startsWith('hull')).length >= 4 && dive.broken.length > hard.broken.length,
)
console.log('Low rebound slide, nose crush, steep breakup and exact repeatability passed')

const flat = impact(),
  grass = impact({ across: 43 }),
  lake = impact({ along: -1700 })
assert(
  flat.surfaces.includes('pavement') && grass.surfaces.includes('grass') && lake.surfaces.includes('water'),
)
assert(flat.speed > grass.speed && flat.speed > lake.speed)
assert(
  flat.effects.has('sparks') &&
    grass.effects.has('dust') &&
    lake.effects.has('spray') &&
    !lake.effects.has('burst'),
)
assert.notDeepEqual(flat.broken, lake.broken)
const hillside = impact({ pitch: -7, bank: 30, speed: 88, sink: 10, along: -800, across: 600, field: J })
assert(
  hillside.broken.some((id) => id.startsWith('wingR')) &&
    !hillside.broken.some((id) => id.startsWith('wingL')),
)
console.log('Pavement, grass, water and banked hillside strikes passed')
for (const lake of lakes) {
  const i = lake.mask.indexOf(255)
  assert(i >= 0)
  const x = lake.x + (((i % lake.cols) + 0.5) * lake.width) / lake.cols
  const z = lake.z + ((Math.floor(i / lake.cols) + 0.5) * lake.depth) / lake.rows
  assert.equal(waterAt(x, z), lake)
  assert.equal(height(x, z), lake.level)
  assert.equal(surfaceAt(x, z), 'water')
}
assert.equal(waterAt(B.x, B.z), undefined)
f.reset(4)
const level = height(f.p.x, f.p.z)
assert.equal(level, 227)
assert.notEqual(waveHeight(f.p.x, f.p.z, 0), waveHeight(f.p.x, f.p.z, 1))
let sprayed = false
run(14, () => {
  assert(!f.grounded && !f.crashed)
  for (const e of f.effects) {
    assert.equal(e.kind, 'spray')
    sprayed = true
  }
  f.effects.length = 0
})
assert(sprayed && f.frame.ditchTime > 8 && f.frame.ditchTime < 12)
assert(f.integrity > 0.95 && !f.debris.length && f.v.length() < 35 && f.v.length() > 10)
assert(f.health.every((h) => h === 0))
run(12, () => {
  f.effects.length = 0
})
let high = -Infinity,
  low = Infinity
run(5, () => {
  high = Math.max(high, f.p.y)
  low = Math.min(low, f.p.y)
  assert(!f.frame.resting && !f.grounded && Math.abs(f.v.y) < 0.5)
})
assert(high - low > 0.02 && low > level && high < level + 1.6 && f.v.length() < 4)
f.reset(4)
f.gear = f.gearTarget = 1
run(9)
assert(!f.grounded && f.wheels.some((w) => w.busted) && f.wheels.every((w) => w.stroke === 0))
const plunge = impact({ along: -1700, pitch: -35, speed: 80, sink: 62 })
assert(f.crashed && plunge.effects.has('spray') && !plunge.effects.has('burst'))
assert(f.debris.some((s) => s.kind === 'engine' && s.p.y < level))
assert.deepEqual(impact({ along: -1700, pitch: -35, speed: 80, sink: 62 }), plunge)
console.log('Lake masks, ditching, flotation, gear drag and repeatable high-speed water impact passed')
for (const side of [-1, 1]) {
  const clip = impact({ box: side * 19, pitch: 0, sink: 0 })
  assert.deepEqual(clip.surfaces, ['structure'])
  assert(clip.broken.length > 0 && clip.broken.every((id) => id.startsWith(side < 0 ? 'wingL' : 'wingR')))
  assert(!f.crashed && f.frame.rig.nacelles.every((s) => s.attached))
}
const inside = impact({ box: 15, pitch: 0, sink: 0 })
assert(inside.broken.includes('engineR2') && !inside.broken.includes('engineR1'))
console.log('Mirrored tip strikes and inboard obstacle strike passed')
f.reset(0)
assert(
  !f.crashed && f.frame.rig.seams.every((s) => !s.broken) && f.debris.length === 0 && f.effects.length === 0,
)
console.log('Clean reset passed')
