import { Vector3 as V, Quaternion } from 'three'
import {
  groundNormal,
  height,
  terrainHeight,
  surfaceAt,
  clamp,
  waterAt,
  waveHeight,
  type Surface,
} from './world.ts'
import { buildStructure, obstacles, Section, type Link, type Probe } from './structure.ts'
import { Panel, Shell } from './shell.ts'
import type { Flight } from './flight.ts'
import { aircraft, type Model } from './aircraft.ts'

const gravity = new V(0, -9.81, 0)
const temp = new V(),
  rel = new V(),
  dv = new V(),
  waterMotion = new V(),
  spin = new V(),
  rot = new Quaternion()
type Solid = Exclude<Surface, 'water'>
const materials: Record<Solid, { friction: number; give: number; bite: number }> = {
  pavement: { friction: 0.32, give: 0, bite: 0 },
  grass: { friction: 0.54, give: 0.21, bite: 0.36 },
  woodland: { friction: 0.69, give: 0.29, bite: 0.74 },
  rock: { friction: 0.59, give: 0, bite: 0.14 },
  structure: { friction: 0.42, give: 0, bite: 0 },
}

// Approximate full displaced water mass / section mass, drag per metre
// and planing lift per metre. Dense detached engines flood and sink.
const hydro = {
  hull: { displacement: 6.4, drag: 0.018, lift: 0.027 },
  wing: { displacement: 2.1, drag: 0.055, lift: 0.049 },
  tail: { displacement: 1.6, drag: 0.08, lift: 0.04 },
  engine: { displacement: 0.34, drag: 0.19, lift: 0.012 },
  skin: { displacement: 0.6, drag: 0.24, lift: 0.09 },
}

function inverseAlong(s: Section, r: V, n: V) {
  return s.invMass + s.invI * Math.max(0, r.lengthSq() - r.dot(n) ** 2)
}

// Inelastic velocity constraints. Penetration is corrected separately from
// the velocity solve, so hitting a slope cannot launch the aircraft like a spring.
class Contact {
  normalImpulse = 0
  friction = new V()
  speed: number
  sink: number
  mass: number
  cap: number
  mu: number
  correction: number
  constructor(
    public a: Section,
    public arm: V,
    public n: V,
    public depth: number,
    public material: Solid,
    dt: number,
    public b?: Section,
    public otherArm?: V,
    public left?: Panel,
    public right?: Panel,
  ) {
    const v = this.relative()
    this.sink = -v.dot(n)
    this.speed = v.addScaledVector(n, this.sink).length()
    this.mass = 1 / this.inverse(n)
    const { friction, give, bite } = materials[material]
    const plow = give === 0 ? 1 : clamp(depth / give)
    this.cap =
      give === 0 ? Infinity : this.mass * dt * (12 + plow * plow * 670 + Math.max(depth - give, 0) * 2600)
    this.mu = friction + bite * plow * clamp(this.speed / 16)
    this.correction = clamp(depth - give - 0.008, 0, 0.65)
    if (material === 'structure' && (left || right)) {
      this.cap = dt * Math.min(left?.resistance() ?? Infinity, right?.resistance() ?? Infinity)
      // Plastic motion takes up overlap. Correcting it as well would
      // push the intruder back out through the very skin it is crushing.
      if (this.sink > 3) this.correction = 0
    }
  }
  relative() {
    this.a.velocity(this.arm, rel)
    if (this.b) rel.sub(this.b.velocity(this.otherArm!, temp))
    return rel
  }
  inverse(n: V) {
    return inverseAlong(this.a, this.arm, n) + (this.b ? inverseAlong(this.b, this.otherArm!, n) : 0)
  }
  apply(j: V) {
    this.a.impulse(this.arm, j)
    if (this.b) this.b.impulse(this.otherArm!, j, -1)
  }
  solve() {
    const vn = this.relative().dot(this.n)
    const next = clamp(this.normalImpulse - this.mass * vn, 0, this.cap)
    this.apply(dv.copy(this.n).multiplyScalar(next - this.normalImpulse))
    this.normalImpulse = next
    const tangent = this.relative().projectOnPlane(this.n)
    const speed = tangent.length()
    if (speed < 1e-8) return
    tangent.multiplyScalar(1 / speed)
    temp.copy(this.friction)
    this.friction.addScaledVector(tangent, -speed / this.inverse(tangent)).clampLength(0, this.mu * next)
    this.apply(dv.subVectors(this.friction, temp))
  }
}

// Keep the deepest contact per loaded panel. One point for the entire
// section would let a broad object cross a row while only loading one bay.
function sectionContacts(a: Section, b: Section, pa: Probe[], pb: Probe[], dt: number, scale = 1) {
  const manifold = new Map<Panel | undefined, Contact>()
  // Compare in B's local frame. Only rotate the winning B probe.
  const inverse = new Quaternion().copy(b.q).invert()
  const va = new V(),
    local = new V()
  for (const left of pa) {
    if (left instanceof Panel && left.loose) continue
    va.copy(left.offset).applyQuaternion(a.q)
    local.subVectors(a.p, b.p).add(va).applyQuaternion(inverse)
    for (const right of pb) {
      if (right instanceof Panel && right.loose) continue
      const n = temp.subVectors(local, right.offset)
      const radii = (left.r + right.r) * scale
      const d2 = n.lengthSq()
      if (d2 >= radii * radii || d2 < 1e-8) continue
      const penetration = radii - Math.sqrt(d2)
      const panelA = left instanceof Panel ? left : undefined
      const panelB = right instanceof Panel ? right : undefined
      const key = panelA ?? panelB
      if (penetration <= (manifold.get(key)?.depth ?? 0)) continue
      const axis = n.clone().normalize().applyQuaternion(b.q)
      const ra = va.clone().addScaledVector(axis, -left.r * scale)
      const rb = right.offset
        .clone()
        .applyQuaternion(b.q)
        .addScaledVector(axis, right.r * scale)
      manifold.set(key, new Contact(a, ra, axis, penetration, 'structure', dt, b, rb, panelA, panelB))
    }
  }
  return manifold.values()
}

type Strike = { left: Flight; right: Flight; contact: Contact }
export type Motion = { f: Flight; acc: V; angular: V; cg: number }

export class Airframe {
  rig: ReturnType<typeof buildStructure>
  private bodies: Section[]
  private collisionParts: { part: Section; probes: Probe[]; radius: number }[]
  private tyres: (Probe & { dz: number })[][]
  private radius: number
  constructor(public model: Model = '330') {
    this.rig = buildStructure(model)
    const { hull, parts, fuselage, seams } = this.rig
    this.bodies = [...parts]
    hull.forEach((s, i) => {
      const joints = seams.filter((j) => j.a === s || j.b === s)
      s.shell = new Shell(s, fuselage[i], fuselage[i + 1], joints, model)
    })
    // Tyres can strike another aircraft. Keep these separate from terrain
    // probes because the suspension already handles normal wheel contact.
    const spec = aircraft[model]
    this.collisionParts = this.rig.parts.map((part) => ({
      part,
      probes: [...(part.shell?.panels ?? part.probes)],
      radius:
        Math.max(...(part.shell?.panels ?? part.probes).map((p) => p.offset.length() + p.r)) +
        (part.shell ? part.scale : 0),
    }))
    this.tyres = this.rig.gear.map((mount, i) => {
      const distances = spec.axles[i]
      const r = spec.radii[i]
      const section = this.collisionParts[mount.index]
      return distances.map((dz) => {
        const offset = spec.wheels[i].clone().sub(mount.center)
        offset.y += r
        section.radius = Math.max(section.radius, offset.length() + Math.abs(dz) + r)
        return { offset, r, dz }
      })
    })
    this.radius = Math.max(...this.collisionParts.map((s) => s.part.center.length() + s.radius))
  }
  private placeTyres(f: Flight) {
    for (const mount of this.rig.gear)
      this.collisionParts[mount.index].probes.length = (mount.shell?.panels ?? mount.probes).length
    if (f.gear < 0.99) return
    this.tyres.forEach((truck, i) => {
      const wheel = f.wheels[i]
      if (wheel.busted) return
      const mount = this.rig.gear[i]
      for (const tyre of truck) {
        tyre.offset.y =
          f.spec.wheels[i].y - mount.center.y + tyre.r + wheel.stroke - tyre.dz * Math.sin(wheel.bogie)
        tyre.offset.z = f.spec.wheels[i].z - mount.center.z + tyre.dz * Math.cos(wheel.bogie)
        this.collisionParts[mount.index].probes.push(tyre)
      }
    })
  }
  active = false
  separated: Section[] = []
  stepNo = 0
  firstImpact = -1
  contacts: Contact[] = []
  private nearby: typeof obstacles = []
  private solidHits = new Map<Section, Contact>()
  private intact: Link[] = []
  private waterTime = -10
  private wet = false
  ditchTime = -10
  private sleepTime = 0
  resting = false
  surfaces = new Set<Surface>()
  planesHit = new Set<Airframe>()
  headingAtImpact: number | undefined
  crashTime = 0
  get losses() {
    const { spanWeights } = aircraft[this.model]
    return this.rig.wings.map((side) => side.reduce((a, s, i) => a + (s.attached ? 0 : spanWeights[i]), 0))
  }
  get surfaceWarning() {
    if (!this.active) return ''
    const { wings, stabilizers, fin } = this.rig
    const damaged = (s: Section) => !s.attached || s.control < 0.8
    const left = wings[0].some(damaged),
      right = wings[1].some(damaged)
    if (left && right) return 'Both wings damaged'
    if (left || right) return left ? 'Left wing damaged' : 'Right wing damaged'
    return damaged(fin) || stabilizers.some(damaged) ? 'Tail damage' : ''
  }
  get damage() {
    const total = this.bodies.reduce((acc, s) => acc + s.mass * (s.attached ? s.damage : 1), 0)
    return clamp(total / aircraft[this.model].mass)
  }
  align(f: Flight) {
    const omega = spin.copy(f.w).applyQuaternion(f.q)
    for (const s of this.rig.parts) {
      s.q.copy(f.q)
      s.p.copy(s.center).applyQuaternion(f.q)
      s.v.crossVectors(omega, s.p).add(f.v)
      s.p.add(f.p)
      s.w.copy(omega)
    }
  }
  // Switch the undamaged six-DOF flight to its distributed mass model on
  // structural contact. All parts inherit the same rigid velocity field.
  engage(f: Flight) {
    if (this.resting) {
      this.resting = false
      this.sleepTime = 0
    }
    if (this.active) return
    this.align(f)
    this.active = true
  }
  // Sleeping aircraft keep their rest pose until a probe actually hits.
  // Include flying debris in the broad phase even far from its original core.
  static strikes(flights: readonly Flight[], dt: number) {
    const hits: Strike[] = []
    if (flights.length < 2) return hits
    for (const f of flights) {
      if (!f.frame.active) continue
      let radius = 0
      for (const s of f.frame.collisionParts) radius = Math.max(radius, s.part.p.distanceTo(f.p) + s.radius)
      f.frame.radius = radius
    }
    for (let i = 0; i < flights.length; i++) {
      const left = flights[i],
        a = left.frame
      for (let j = i + 1; j < flights.length; j++) {
        const right = flights[j],
          b = right.frame
        if (a.resting && b.resting) continue
        if (left.p.distanceToSquared(right.p) > (a.radius + b.radius) ** 2) continue
        if (!a.active && !a.resting) a.align(left)
        if (!b.active && !b.resting) b.align(right)
        a.placeTyres(left)
        b.placeTyres(right)
        for (const x of a.collisionParts)
          for (const y of b.collisionParts) {
            if (x.part.p.distanceToSquared(y.part.p) > (x.radius + y.radius) ** 2) continue
            for (const contact of sectionContacts(x.part, y.part, x.probes, y.probes, dt)) {
              a.engage(left)
              b.engage(right)
              hits.push({ left, right, contact })
            }
          }
      }
    }
    return hits
  }
  check(f: Flight) {
    if (this.active) return true
    if (f.agl > 92) return false
    this.align(f)
    this.collect(f, 0)
    if (!this.wet && this.contacts.length === 0) return false
    this.active = true
    return true
  }
  private immerse(f: Flight, s: Section, arm: V, r: number, depth: number, rise: number, dt: number) {
    const { displacement, drag, lift } = hydro[s.kind]
    const wet = clamp(depth / (2 * r))
    const count = s.probes.length
    // Apply forces at the immersed part of each probe, including the local
    // rotational velocity. This lets one nacelle catch before the other.
    arm.y -= r * (1 - wet)
    const v = s.velocity(arm, rel)
    const speed = Math.hypot(v.x, v.z)
    const sink = rise * (1 - wet) - v.y
    const buoyancy = 9.81 * displacement * wet * Math.sqrt(wet) * (1.5 - 0.5 * wet)
    const planing = lift * speed ** 2 * wet * (1 - wet)
    const slam = Math.sqrt(wet) * sink * (3.7 + 1.35 * Math.abs(sink))
    // Wider hull and submerged nacelle frontal areas on the transport.
    const dragScale = f.spec.fixedGear ? 1 : s.kind === 'engine' ? 0.52 : s.kind === 'hull' ? 2.15 : 1
    const resistance = wet * speed * (drag * dragScale + 0.015 * s.damage)
    const scale = (s.mass * dt) / count
    dv.set(-v.x * resistance, buoyancy + planing + slam, -v.z * resistance)
    s.impulse(arm, dv.multiplyScalar(scale))
    s.contactTick = this.stepNo
    s.burn = 0
    if (s.attached) this.waterTime = f.elapsed
    if (this.firstImpact < 0) this.firstImpact = f.elapsed
    this.surfaces.add('water')
    if (s.kind === 'engine') {
      const i = this.rig.nacelles.indexOf(s)
      f.health[i] = clamp(f.health[i] - (dt * wet * 22) / count)
    }
    if (s.attached && s.kind === 'hull') {
      if (this.ditchTime < 0) {
        this.ditchTime = f.elapsed
        f.message('Water contact  ·  ' + Math.round(Math.max(0, sink) * 196.85) + ' ft/min', 5)
      }
      f.throttle = 0
      f.releaseReverse()
      f.impact = Math.max(f.impact, clamp((planing + slam) * 0.06, 0, 12))
    }
    if (sink > 6 && slam > 45) {
      const crush = clamp(((slam - 45) * dt * 0.09) / count)
      s.damage = clamp(s.damage + crush)
      s.indent(arm, temp.set(0, 1, 0), crush)
      s.shell?.strike(arm, temp.multiplyScalar(slam * scale), 0.5 * slam * scale * sink)
      if (s.attached && s.kind === 'hull' && s.damage > 0.36) f.crashed = true
    }
    if (depth < 2 * r && speed + sink > 3 && this.stepNo - s.sprayTick >= clamp(700 / speed, 10, 65)) {
      s.sprayTick = this.stepNo
      const p = s.p.clone().add(arm)
      p.y += depth - r * wet
      const strength = clamp((speed * 0.017 + Math.max(0, sink) * 0.08) * Math.sqrt(wet * 3), 0.14, 1.6)
      const side = Math.sign(s.center.x) || ((s.index + Math.floor(this.stepNo / 10)) % 2 ? -1 : 1)
      const jet = new V(v.x * 0.29 - v.z * side * 0.28, strength * 1.8, v.z * 0.29 + v.x * side * 0.28)
      f.fx(p, 'spray', strength, jet)
    }
  }
  private collect(f: Flight, dt: number) {
    this.wet = false
    this.contacts.length = 0
    this.nearby.length = 0
    const core = this.rig.core
    for (const box of obstacles)
      if (Math.abs(box.p.x - core.p.x) < 330 && Math.abs(box.p.z - core.p.z) < 330) this.nearby.push(box)
    for (const s of this.bodies) {
      if (s.p.y - height(s.p.x, s.p.z) > 85) continue
      // Keep the volume samples for buoyancy and broad ground support.
      // Test obstacles against the individual surviving panels.
      const detailed =
        s.shell &&
        this.nearby.some(
          (box) =>
            Math.abs(box.p.x - s.p.x) < box.size.x + box.size.z + 10 &&
            Math.abs(box.p.z - s.p.z) < box.size.x + box.size.z + 10,
        )
      const probes = detailed ? s.probes.concat(s.shell!.panels) : s.probes
      for (const probe of probes) {
        if (probe instanceof Panel && probe.loose) continue
        let r = probe.r
        const arm = probe.offset.clone().applyQuaternion(s.q)
        const p = arm.clone().add(s.p)
        const panel = probe instanceof Panel ? probe : undefined
        const lake = !panel && waterAt(p.x, p.z)
        let depth = -Infinity
        let n: V | undefined,
          mat: Surface = 'pavement'
        if (lake) {
          const immersion = lake.level + r - p.y + waveHeight(p.x, p.z, f.elapsed, waterMotion)
          if (immersion > 0) {
            this.wet = true
            if (dt) this.immerse(f, s, arm, r, immersion, waterMotion.y, dt)
            arm.subVectors(p, s.p)
          }
        } else if (!panel) {
          depth = terrainHeight(p.x, p.z) + r - p.y
          if (depth > -0.01) {
            n = groundNormal(p.x, p.z)
            depth = (depth - r) * n.y + r
            if (s.shell?.revision) {
              const crush = s.shell.recession(arm, n, r)
              r -= crush
              depth -= crush
            }
            mat = surfaceAt(p.x, p.z, n.y)
          }
        }
        if (!s.shell || panel)
          for (const box of this.nearby) {
            if (
              Math.abs(box.p.x - p.x) > box.size.x + box.size.z + r ||
              Math.abs(box.p.z - p.z) > box.size.x + box.size.z + r
            )
              continue
            const up = new V(0, 1, 0)
            const d = p.clone().sub(box.p).applyAxisAngle(up, -box.yaw)
            const ext = box.size
            const delta = d.clone().sub(d.clone().clamp(ext.clone().negate(), ext))
            const gap = delta.length()
            let overlap = r - gap
            if (gap < 1e-7) {
              const x = ext.x - Math.abs(d.x),
                y = ext.y - Math.abs(d.y),
                z = ext.z - Math.abs(d.z)
              overlap += Math.min(x, y, z)
              if (x < y && x < z) delta.x = Math.sign(d.x) || 1
              else if (z < y) delta.z = Math.sign(d.z) || 1
              else delta.y = Math.sign(d.y) || 1
            }
            if (overlap > 0 && overlap > depth) {
              depth = overlap
              n = delta.normalize().applyAxisAngle(up, box.yaw)
              mat = 'structure'
            }
          }
        if (!n || depth < 0 || mat === 'water') continue
        arm.addScaledVector(n, -r)
        this.contacts.push(new Contact(s, arm, n, depth, mat, dt, undefined, undefined, panel))
      }
    }
    if (!this.separated.length) return
    // Recontacts between disconnected islands use smaller inner collision
    // spheres to avoid exerting impulses across a freshly opened joint.
    const list = this.rig.parts
    for (let i = 0; i < list.length; i++)
      for (let j = i + 1; j < list.length; j++) {
        const a = list[i],
          b = list[j]
        if (a.island === b.island || a.p.distanceToSquared(b.p) > 144) continue
        const contacts = sectionContacts(
          a,
          b,
          a.shell?.panels ?? a.probes,
          b.shell?.panels ?? b.probes,
          dt,
          0.7,
        )
        for (const contact of contacts) this.contacts.push(contact)
      }
  }

  private markImpact(f: Flight, c: Contact, side: 'left' | 'right', internal = false) {
    const { material, normalImpulse: j, speed, sink } = c
    const a = side === 'right' ? c.b! : c.a
    const arm = side === 'right' ? c.otherArm! : c.arm
    const n = side === 'right' ? c.n.clone().negate() : c.n
    const panel = side === 'right' ? c.right : c.left
    const massScale = aircraft[this.model].mass / 85000
    if (j < massScale) return
    if (!internal) this.surfaces.add(material)
    a.contactTick = this.stepNo
    if (this.firstImpact < 0) this.firstImpact = f.elapsed
    const pos = a.p.clone().add(arm)
    const dv = j / a.mass
    const work = j * Math.max(0, sink) * 0.5
    const abrasion = c.friction.length() * speed
    const severity = work / a.mass + (abrasion / a.mass) * (material === 'pavement' ? 0.024 : 0.056)
    if (a.attached) f.impact = Math.max(f.impact, clamp(dv, 0, 14))
    if (a.shell && sink > 1.2) {
      const impulse = n
        .clone()
        .multiplyScalar(j)
        .addScaledVector(c.friction, side === 'right' ? -1 : 1)
      const focused = material === 'structure'
      const energy = focused ? work + abrasion * 0.38 : work * 0.33 + abrasion * 0.009
      if (energy > a.mass * 0.08) a.shell.strike(arm, impulse, energy, focused ? panel : undefined)
    }
    if (sink > 1.2 && dv > 0.18 && severity > 1.5) {
      const bend = clamp((Math.sqrt(severity) - 1.1) * 0.055, 0, 0.95)
      if (bend > 0) a.indent(arm, n, bend)
      a.damage = clamp(a.damage + bend * (1 - a.damage))
      if (a.kind === 'engine') {
        const i = this.rig.nacelles.indexOf(a)
        f.health[i] = clamp(f.health[i] - bend * 1.9)
      }
      if (a.attached && a.kind === 'hull' && (dv > 5 || a.damage > 0.44)) f.crashed = true
    }
    if (this.wet && waterAt(pos.x, pos.z) && pos.y <= height(pos.x, pos.z, f.elapsed)) return
    const combustible = a.kind === 'engine' || (a.kind === 'wing' && a.mass > 1100 * massScale)
    if (
      combustible &&
      !a.scorched &&
      (work > 96000 * massScale || (a.damage > 0.27 && abrasion > 36000 * massScale))
    ) {
      a.burn = 1
      a.scorched = true
      f.fx(
        pos,
        'burst',
        clamp(0.35 + work / (710000 * massScale), 0.38, 1.22),
        a.v.clone().multiplyScalar(0.29),
      )
    }
    if (internal || speed + Math.max(sink, 0) < 2.5) return
    const power = clamp(((dv * 3 + 0.16) * (speed + Math.max(sink, 0))) / 26, 0.24, 1.5)
    if ((this.stepNo + a.index) % 12 === 0 || dv > 2) {
      f.fx(
        pos,
        material === 'grass' || material === 'woodland' ? 'dust' : 'sparks',
        power,
        a.v.clone().multiplyScalar(0.28).addScaledVector(n, Math.min(7, dv)),
      )
    }
  }
  private connectivity(f: Flight) {
    const { parts, core } = this.rig
    // A tree in rest space. A failed parent link starts a new connected
    // component; its surviving descendants keep all remaining constraints.
    for (const s of parts) {
      let root = s
      while (root.parent && !root.parent.broken) root = root.parent.a
      s.island = root.index
      if (root !== core && s.attached) {
        s.attached = false
        this.separated.push(s)
        if (s.kind === 'engine') f.health[this.rig.nacelles.indexOf(s)] = 0
        if (s.kind === 'hull' && s !== this.rig.hull[0]) f.crashed = true
      }
    }
  }
  private prepare(f: Flight, dt: number) {
    const { seams } = this.rig
    this.collect(f, dt)
    this.intact.length = 0
    for (const seam of seams)
      if (!seam.broken)
        for (const l of seam.links)
          if (l.wear < 1) {
            l.prepare(dt)
            this.intact.push(l)
          }
  }
  private solvePass(pass: number) {
    for (const c of this.contacts) c.solve()
    if (pass % 2) for (let i = this.intact.length - 1; i >= 0; i--) this.intact[i].solve()
    else for (const l of this.intact) l.solve()
  }
  private integrate(f: Flight, dt: number) {
    const { seams } = this.rig
    this.solidHits.clear()
    for (const c of this.contacts) {
      this.markImpact(f, c, 'left', !!c.b)
      if (c.b) this.markImpact(f, c, 'right', true)
      if (!c.b && c.correction > (this.solidHits.get(c.a)?.correction ?? 0)) this.solidHits.set(c.a, c)
    }
    for (const [s, c] of this.solidHits) s.p.addScaledVector(c.n, 0.26 * c.correction)
    for (const l of this.intact) l.yield(dt)
    let changed = false
    for (const seam of seams) {
      if (seam.broken) continue
      seam.strain = seam.links.reduce((sum, l) => sum + l.wear, 0) / 4
      if (seam.links.every((l) => l.wear >= 1)) {
        seam.broken = true
        changed = true
        const point = seam.b.point(seam.center.clone().sub(seam.b.center))
        if (f.elapsed - this.waterTime > 0.1)
          f.fx(point, 'sparks', 0.58, seam.b.v.clone().multiplyScalar(0.6))
        if (seam.b.kind === 'engine' && seam.b.damage > 0.16 && f.elapsed - this.waterTime > 0.2) {
          seam.b.burn = 1
          seam.b.scorched = true
        }
      }
    }
    if (changed) this.connectivity(f)
    for (const s of this.rig.hull) {
      s.shell!.release((piece) => {
        if (s.attached && s.damage > 0.44) f.crashed = true
        piece.island = piece.index = this.bodies.length
        this.bodies.push(piece)
        this.separated.push(piece)
        const radius = Math.max(...piece.probes.map((p) => p.offset.length() + p.r))
        this.collisionParts.push({ part: piece, probes: piece.probes, radius })
      })
    }
    for (const s of this.bodies) {
      if (!s.attached) s.age += dt
      s.p.addScaledVector(s.v, dt)
      // Energy dissipation from crumpling, air drag and rolling resistance.
      s.w
        .clampLength(0, 32)
        .multiplyScalar(Math.exp(-dt * (0.18 + (s.contactTick === this.stepNo ? 1.95 : 0))))
      const rate = s.w.length()
      if (rate > 1e-8)
        s.q.premultiply(rot.setFromAxisAngle(temp.copy(s.w).normalize(), dt * rate)).normalize()
      if (s.burn > 0) {
        s.burn = Math.max(0, s.burn - dt * 0.053)
        if ((this.stepNo + s.index) % 10 === 0) f.fx(s.p, 'smoke', s.burn, s.v.clone().multiplyScalar(0.16))
      }
    }
    this.stepNo++
  }

  private accelerate({ acc, angular, cg }: Motion, h: number) {
    const { core } = this.rig
    const center = spin.set(cg, 0, 0).applyQuaternion(core.q).add(core.p)
    for (const s of this.bodies) {
      s.v.addScaledVector(gravity, h)
      if (s.attached) {
        s.v.addScaledVector(acc, h)
        s.v.addScaledVector(temp.subVectors(s.p, center).cross(angular), -h)
        s.w.addScaledVector(angular, h)
      } else {
        const drag =
          s.kind === 'engine' ? 0.00048 : s.kind === 'hull' ? 0.00082 : s.kind === 'skin' ? 0.019 : 0.0024
        s.v.multiplyScalar(1 / (1 + h * drag * s.v.length()))
      }
    }
  }

  // Solve a shared contact only once per pass, alongside the attachment
  // constraints on both sides. Contact.apply transfers equal/opposite impulses.
  static advance(motions: Motion[], hits: Strike[], dt: number) {
    const h = dt / 2
    for (let k = 0; k < 2; k++) {
      for (const m of motions) {
        m.f.frame.accelerate(m, h)
        m.f.frame.prepare(m.f, h)
      }
      if (k && motions.length > 1)
        hits = this.strikes(
          motions.map((m) => m.f),
          h,
        )
      for (let pass = 0; pass < 12; pass++) {
        for (const hit of hits) hit.contact.solve()
        for (const { f } of motions) f.frame.solvePass(pass)
      }
      for (const { left, right, contact: c } of hits) {
        // A single strike can involve dozens of panels and many solver steps.
        // Only credit direct impacts, not a detached part hitting a bystander.
        if (c.normalImpulse > 0 && c.sink > 1.2 && c.a.attached && c.b!.attached) {
          left.frame.planesHit.add(right.frame)
          right.frame.planesHit.add(left.frame)
        }
        left.frame.markImpact(left, c, 'left')
        right.frame.markImpact(right, c, 'right')
        // Separate overlap in inverse mass proportion without adding energy.
        const correction = (0.26 * c.correction) / (c.a.invMass + c.b!.invMass)
        c.a.p.addScaledVector(c.n, correction * c.a.invMass)
        c.b!.p.addScaledVector(c.n, -correction * c.b!.invMass)
      }
      for (const { f } of motions) f.frame.integrate(f, h)
    }
    for (const { f } of motions) f.frame.finish(f, dt)
  }
  private finish(f: Flight, dt: number) {
    const { core } = this.rig
    f.integrity = Math.min(f.integrity, 1 - this.damage)
    if (f.integrity < 0.48 || (!this.rig.fin.attached && this.losses.some((l) => l > 0.38))) f.crashed = true
    if (f.crashed) {
      if (this.headingAtImpact === undefined) {
        this.headingAtImpact = f.hdg
        this.crashTime = f.elapsed
      }
      f.throttle = 0
      f.releaseReverse()
      f.spoiler = true
    }
    if (f.crashed || f.parked) {
      const still = this.bodies.every((s) => s.v.lengthSq() < 0.0625 && s.w.lengthSq() < 0.0144)
      this.sleepTime = still && !this.wet ? this.sleepTime + dt : 0
      if (this.sleepTime > 0.4) {
        this.resting = true
        for (const s of this.bodies) {
          s.v.setScalar(0)
          s.w.setScalar(0)
        }
      }
    }
    f.p.copy(core.p)
    f.v.copy(core.v)
    f.q.copy(core.q)
    f.w.copy(core.w).applyQuaternion(rot.copy(core.q).invert())
  }
}
