import { Vector3 as V, Quaternion } from 'three'
import { groundNormal, height, surfaceAt, clamp, type Surface } from './world.ts'
import { buildStructure, obstacles, Section, spanWeights, type Link } from './structure.ts'
import type { Flight } from './flight.ts'

const gravity = new V(0, -9.81, 0)
const temp = new V(),
  rel = new V(),
  dv = new V(),
  spin = new V(),
  rot = new Quaternion()
const materials: Record<Surface, { friction: number; give: number; bite: number }> = {
  pavement: { friction: 0.32, give: 0, bite: 0 },
  grass: { friction: 0.54, give: 0.21, bite: 0.36 },
  woodland: { friction: 0.69, give: 0.29, bite: 0.74 },
  rock: { friction: 0.59, give: 0, bite: 0.14 },
  structure: { friction: 0.42, give: 0, bite: 0 },
  water: { friction: 0.085, give: 1.18, bite: 0.16 },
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
    public material: Surface,
    dt: number,
    public b?: Section,
    public otherArm?: V,
  ) {
    const v = this.relative()
    this.sink = -v.dot(n)
    this.speed = v.addScaledVector(n, this.sink).length()
    this.mass = 1 / this.inverse(n)
    const { friction, give, bite } = materials[material]
    const plow = give === 0 ? 1 : clamp(depth / give)
    this.cap =
      give === 0
        ? Infinity
        : this.mass *
          dt *
          (12 + plow * plow * (material === 'water' ? 155 : 670) + Math.max(depth - give, 0) * 2600)
    this.mu = friction + bite * plow * clamp(this.speed / 16)
    // Fluid resistance rises with immersed area and the square of airframe speed.
    if (material === 'water') this.mu += clamp(this.speed ** 2 * 0.0011 * plow, 0, 2.4)
    this.correction = clamp(depth - give - 0.008, 0, 0.65)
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
export class Airframe {
  rig = buildStructure()
  active = false
  separated: Section[] = []
  stepNo = 0
  firstImpact = -1
  contacts: Contact[] = []
  private nearby: typeof obstacles = []
  private solidHits = new Map<Section, Contact>()
  private intact: Link[] = []
  private waterTime = -10
  private sleepTime = 0
  resting = false
  surfaces = new Set<Surface>()
  headingAtImpact: number | undefined
  crashTime = 0
  get losses() {
    return this.rig.wings.map((side) => side.reduce((a, s, i) => a + (s.attached ? 0 : spanWeights[i]), 0))
  }
  get damage() {
    const total = this.rig.parts.reduce((acc, s) => acc + s.mass * (s.attached ? s.damage : 1), 0)
    return clamp(total / 85000)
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
    if (this.active) return
    this.align(f)
    this.active = true
  }
  check(f: Flight) {
    if (this.active) return true
    if (f.agl > 92) return false
    this.align(f)
    this.collect(1 / 120)
    if (this.contacts.length === 0) return false
    this.active = true
    return true
  }
  private collect(dt: number) {
    this.contacts.length = 0
    this.nearby.length = 0
    const core = this.rig.core
    for (const box of obstacles)
      if (Math.abs(box.p.x - core.p.x) < 330 && Math.abs(box.p.z - core.p.z) < 330) this.nearby.push(box)
    for (const s of this.rig.parts) {
      if (s.p.y - height(s.p.x, s.p.z) > 85) continue
      for (const probe of s.probes) {
        const r = probe.r,
          arm = probe.offset.clone().applyQuaternion(s.q)
        const p = arm.clone().add(s.p)
        let depth = height(p.x, p.z) + r - p.y
        let n: V | undefined,
          mat: Surface = 'pavement'
        if (depth > -0.01) {
          n = groundNormal(p.x, p.z)
          depth = (depth - r) * n.y + r
          mat = surfaceAt(p.x, p.z, n.y)
        }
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
        if (!n || depth < 0) continue
        arm.addScaledVector(n, -r)
        this.contacts.push(new Contact(s, arm, n, depth, mat, dt))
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
        let best = 0,
          axis: V | undefined,
          ra: V | undefined,
          rb: V | undefined
        for (const pa of a.probes) {
          const va = pa.offset.clone().applyQuaternion(a.q)
          for (const pb of b.probes) {
            const vb = pb.offset.clone().applyQuaternion(b.q)
            const n = temp.subVectors(a.p, b.p).add(va).sub(vb)
            const radii = (pa.r + pb.r) * 0.7
            if (n.lengthSq() >= radii * radii) continue
            const penetration = radii - n.length()
            if (penetration <= best || n.lengthSq() < 1e-8) continue
            best = penetration
            axis = n.clone().normalize()
            ra = va.clone().addScaledVector(axis, -pa.r * 0.7)
            rb = vb.addScaledVector(axis, pb.r * 0.7)
          }
        }
        if (axis) this.contacts.push(new Contact(a, ra!, axis, best, 'structure', dt, b, rb!))
      }
  }

  private markImpact(f: Flight, c: Contact) {
    const { a, arm, material, n, normalImpulse: j, speed, sink } = c
    if (j < 1) return
    if (!c.b) this.surfaces.add(material)
    a.contactTick = this.stepNo
    if (this.firstImpact < 0) this.firstImpact = f.elapsed
    const pos = a.p.clone().add(arm)
    const dv = j / a.mass
    const work = j * Math.max(0, sink) * 0.5
    const abrasion = c.friction.length() * speed
    const severity = work / a.mass + (abrasion / a.mass) * (material === 'pavement' ? 0.024 : 0.056)
    if (a.attached) f.impact = Math.max(f.impact, clamp(dv, 0, 14))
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
    const combustible = a.kind === 'engine' || (a.kind === 'wing' && a.mass > 1100)
    if (
      material !== 'water' &&
      combustible &&
      !a.scorched &&
      (work > 96000 || (a.damage > 0.27 && abrasion > 36000))
    ) {
      a.burn = 1
      a.scorched = true
      f.fx(pos, 'burst', clamp(0.35 + work / 710000, 0.38, 1.22), a.v.clone().multiplyScalar(0.29))
    }
    if (material === 'water') {
      a.burn = 0
      if (a.attached) this.waterTime = f.elapsed
    }
    if (c.b || speed + Math.max(sink, 0) < 2.5) return
    const power = clamp(((dv * 3 + 0.16) * (speed + Math.max(sink, 0))) / 26, 0.24, 1.5)
    if ((this.stepNo + a.index) % 12 === 0 || dv > 2) {
      f.fx(
        pos,
        material === 'water' ? 'spray' : material === 'grass' || material === 'woodland' ? 'dust' : 'sparks',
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
  private solve(f: Flight, dt: number) {
    const { parts, seams } = this.rig
    this.collect(dt)
    this.intact.length = 0
    for (const seam of seams)
      if (!seam.broken)
        for (const l of seam.links)
          if (l.wear < 1) {
            l.prepare(dt)
            this.intact.push(l)
          }
    for (let pass = 0; pass < 12; pass++) {
      for (const c of this.contacts) c.solve()
      if (pass % 2) for (let i = this.intact.length - 1; i >= 0; i--) this.intact[i].solve()
      else for (const l of this.intact) l.solve()
    }
    this.solidHits.clear()
    for (const c of this.contacts) {
      this.markImpact(f, c)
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
    for (const s of parts) {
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

  advance(f: Flight, dt: number, force: V, torque: V, overload: number[]) {
    const { core, parts, wings } = this.rig
    const acc = force.clone().divideScalar(85000).sub(gravity)
    const angular = torque
      .clone()
      .divide(new V(9.4e6, 14e6, 5.1e6))
      .applyQuaternion(f.q)
    const steps = 2,
      h = dt / steps
    for (let k = 0; k < steps; k++) {
      for (const s of parts) {
        s.v.addScaledVector(gravity, h)
        if (s.attached) {
          s.v.addScaledVector(acc, h)
          s.v.addScaledVector(temp.subVectors(s.p, core.p).cross(angular), -h)
          s.w.addScaledVector(angular, h)
        } else {
          const drag = s.kind === 'engine' ? 0.00048 : s.kind === 'hull' ? 0.00082 : 0.0024
          s.v.multiplyScalar(1 / (1 + h * drag * s.v.length()))
        }
      }
      for (let i = 0; i < 2; i++)
        if (Math.abs(overload[i]) > 0) {
          const dir = new V(0, Math.sign(overload[i]), 0).applyQuaternion(core.q)
          const wing = wings[i]
          for (let j = 0; j < wing.length; j++) {
            const s = wing[j]
            if (!s.attached) continue
            const impulse = spanWeights[j] * Math.abs(overload[i]) * 405000 * h
            s.v.addScaledVector(dir, impulse * s.invMass)
            core.v.addScaledVector(dir, -impulse * core.invMass)
          }
        }
      this.solve(f, h)
    }
    f.integrity = Math.min(f.integrity, 1 - this.damage)
    if (f.integrity < 0.48 || (!this.rig.fin.attached && this.losses.some((l) => l > 0.38))) f.crashed = true
    if (f.crashed) {
      if (this.headingAtImpact === undefined) {
        this.headingAtImpact = f.hdg
        this.crashTime = f.elapsed
      }
      f.throttle = 0
      f.reverse = false
      f.spoiler = true
      const still = parts.every((s) => s.v.lengthSq() < 0.0625 && s.w.lengthSq() < 0.0144)
      this.sleepTime = still ? this.sleepTime + dt : 0
      if (this.sleepTime > 0.4) {
        this.resting = true
        for (const s of parts) {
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
