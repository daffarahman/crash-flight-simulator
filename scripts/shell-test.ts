import { strict as assert } from 'node:assert'
import { Mesh, Vector3 as V } from 'three'
import { Airframe } from '../src/crash.ts'
import { Flight, stepTime } from '../src/flight.ts'
import { makePlane, type PlaneData } from '../src/plane.ts'

// Isolate a nacelle crossing the fuselage, clear of ground and aerodynamic
// loads. Use the same collision detection and shared solve as Flight.step.
function crossing(y: number, speed = 95, z = -14) {
  const source = new Flight(),
    target = new Flight()
  source.p.set(-200, 11000, 0)
  target.p.set(0, 11000, 0)
  const flights = [source, target]
  const motions = flights.map((f) => {
    f.frame.engage(f)
    return { f, acc: new V(), angular: new V(), cg: 0 }
  })
  const engine = source.frame.rig.nacelles[0]
  engine.parent!.broken = true
  engine.attached = false
  engine.p.set(-7, target.p.y + y, z)
  engine.q.setFromAxisAngle(new V(0, 1, 0), -Math.PI / 2)
  engine.v.set(speed, 0, 0)
  for (let i = 0; i < 92; i++) Airframe.advance(motions, Airframe.strikes(flights, stepTime / 2), stepTime)

  const { hull, parts } = target.frame.rig
  const panels = hull.flatMap((s) => s.shell!.panels)
  const torn = panels.filter((p) => p.loose)
  const pieces = target.debris.filter((s) => s.kind === 'skin')
  const mass = [...parts, ...pieces].reduce((sum, s) => sum + s.mass, 0)
  assert(Math.abs(mass - target.spec.mass) < 1e-6)
  assert(pieces.every((s) => s.probes.length && s.age > 0 && Number.isFinite(s.p.lengthSq())))
  assert(torn.every((p) => pieces.includes(p.loose!)))
  return { target, engine, torn, panels, pieces, hull }
}

export function testShell(geos: PlaneData) {
  const miss = crossing(4.9)
  assert(miss.panels.every((p) => p.strain === 0))
  const slow = crossing(3.1, 6)
  assert(!slow.torn.length && slow.panels.some((p) => p.shift.length() > 0.01 && p.strain < 1))
  const roof = crossing(3.1),
    belly = crossing(-2.7)
  assert(roof.torn.length > 1 && roof.torn.every((p) => p.skin.y > 1))
  assert(belly.torn.length > 1 && belly.torn.every((p) => p.skin.y < -1))
  assert(roof.hull.every((s) => s.attached) && roof.engine.p.x > 4)
  assert(roof.hull.filter((s) => s.shell!.revision).every((s) => s.id === 'hull2'))
  const support = roof.hull[2].parent!.links.map((l) => l.support)
  assert(support[0] > support[1] && support[2] > support[3])
  const graze = crossing(3.8)
  assert(graze.torn.length > 0 && graze.torn.length < roof.torn.length)
  const seam = crossing(3.1, 95, -11)
  for (const i of [2, 3]) assert(seam.hull[i].shell!.panels.some((p) => p.loose))
  const repeat = crossing(3.1)
  const poses = (hit: typeof roof) => hit.pieces.map((s) => [s.id, ...s.p, ...s.q, ...s.v, ...s.w])
  assert.deepEqual(poses(repeat), poses(roof))

  // The instance mesh must open for both the visible and shadow passes.
  // No triangle may stretch between the old fuselage and a flying piece.
  const plane = makePlane(geos)
  const mesh = plane.group.children.find((o) => o instanceof Mesh && o.geometry === geos.hull2) as Mesh
  plane.update(roof.target)
  const { index, attributes } = mesh.geometry
  assert.notEqual(mesh.geometry, geos.hull2)
  assert(mesh.customDepthMaterial)
  const delta = attributes.crumple
  let free = 0
  for (let i = 0; i < index!.count; i += 3) {
    const loose = delta.getW(index!.getX(i)) < 0
    if (loose) free++
    assert.equal(delta.getW(index!.getX(i + 1)) < 0, loose)
    assert.equal(delta.getW(index!.getX(i + 2)) < 0, loose)
  }
  assert(free && free < index!.count / 3)
  assert(geos.hull2.attributes.crumple.array.every((v) => v === 0))
  roof.target.reset(0)
  plane.update(roof.target)
  assert.equal(mesh.geometry, geos.hull2)
  assert(!roof.target.debris.length && roof.target.frame.rig.hull.every((s) => !s.shell!.revision))
  console.log(
    'Local roof and belly tears, progressive dents, mass, independent fragments and mesh reset passed',
  )
}
