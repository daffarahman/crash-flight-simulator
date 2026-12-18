import { Vector3 as V, Quaternion } from 'three'
import cuts from './cuts.json'
import lightCuts from './172-cuts.json'
import airbusCuts from './320-cuts.json'
import { aircraft, type Model } from './aircraft.ts'
import { clamp } from './world.ts'

const engines = aircraft['707'].engines
export const mounts = ['engineL2', 'engineL1', 'engineR1', 'engineR2']
export const obstacles: { p: V; size: V; yaw: number }[] = []
export type Probe = { offset: V; r: number }
export type Kind = 'hull' | 'wing' | 'engine' | 'tail'
export class Section {
  p = new V()
  v = new V()
  w = new V()
  q = new Quaternion()
  invMass: number
  invI: number
  probes: Probe[] = []
  attached = true
  island = 0
  parent?: Seam
  damage = 0
  // Fraction of commanded surface travel transmitted through the structure.
  control = 1
  dents = Array.from({ length: 2 }, () => ({ at: new V(), axis: new V(), depth: 0 }))
  scorched = false
  burn = 0
  contactTick = -1
  sprayTick = -100
  index = 0
  age = 0
  constructor(
    public id: string,
    public kind: Kind,
    public center: V,
    public mass: number,
    gyration: number,
    public scale = 1,
  ) {
    this.invMass = 1 / mass
    // Isotropic estimate about the section centroid. The much larger lever
    // arms between sections dominate inertia when the airframe is connected.
    this.invI = 1 / (mass * gyration * gyration)
  }
  probe(x: number, y: number, z: number, r: number) {
    this.probes.push({ offset: new V(x, y, z).sub(this.center), r })
  }
  // Keep creases in the local skin when a section tumbles and strikes a
  // different face. Repeated blows at one site deepen the same indentation.
  indent(arm: V, normal: V, amount: number) {
    const local = inverse.copy(this.q).invert()
    const point = tmp.copy(arm).applyQuaternion(local)
    const dent =
      this.dents.find((d) => d.depth > 0 && d.at.distanceToSquared(point) < 2.8 * this.scale ** 2) ??
      this.dents.find((d) => !d.depth)
    if (!dent) return
    if (!dent.depth) {
      dent.at.copy(point)
      dent.axis.copy(normal).applyQuaternion(local)
    }
    dent.depth += amount * (1 - dent.depth)
  }
  point(offset: V) {
    return offset.clone().applyQuaternion(this.q).add(this.p)
  }
  velocity(arm: V, out: V) {
    return out.crossVectors(this.w, arm).add(this.v)
  }
  impulse(arm: V, j: V, sign = 1) {
    this.v.addScaledVector(j, sign * this.invMass)
    const k = this.invI * sign
    this.w.x += k * (arm.y * j.z - arm.z * j.y)
    this.w.y += k * (arm.z * j.x - arm.x * j.z)
    this.w.z += k * (arm.x * j.y - arm.y * j.x)
  }
}

// One seam spans multiple load paths. Upper and lower spars or opposing
// longerons can yield independently, leaving the skin hanging on one side.
export class Link {
  a: V
  b: V
  ra = new V()
  rb = new V()
  bias = new V()
  j = new V()
  gain = 0
  limit = 0
  wear = 0
  constructor(
    public seam: Seam,
    point: V,
  ) {
    this.a = point.clone().sub(seam.a.center)
    this.b = point.clone().sub(seam.b.center)
  }
  prepare(dt: number) {
    const { a, b, strength } = this.seam
    this.ra.copy(this.a).applyQuaternion(a.q)
    this.rb.copy(this.b).applyQuaternion(b.q)
    this.bias
      .subVectors(a.p, b.p)
      .add(this.ra)
      .sub(this.rb)
      .multiplyScalar(0.17 / dt)
      .clampLength(0, 2)
    this.gain = 0.91 / (a.invMass + b.invMass + this.ra.lengthSq() * a.invI + this.rb.lengthSq() * b.invI)
    this.limit = strength * dt * 0.25 * (1 - 0.74 * clamp((this.wear - 0.18) / 0.82))
    this.j.setScalar(0)
  }
  solve() {
    const { a, b } = this.seam
    const diff = a.velocity(this.ra, tmp).sub(b.velocity(this.rb, other)).add(this.bias)
    const prev = other.copy(this.j)
    this.j.addScaledVector(diff, this.gain).clampLength(0, this.limit)
    const change = prev.sub(this.j)
    a.impulse(this.ra, change)
    b.impulse(this.rb, change, -1)
  }
  yield(dt: number) {
    // Only over-stressed links consume plastic travel. Move the rest anchors
    // to absorb the permanently crushed/sheared distance, without recoil.
    if (this.j.lengthSq() < 0.992 * this.limit * this.limit) return
    const { a, b, travel, axis } = this.seam
    const slip = a.velocity(this.ra, tmp).sub(b.velocity(this.rb, other)).multiplyScalar(dt)
    const extent = slip.length()
    if (extent < 0.00006) return
    const local = slip.clone().applyQuaternion(inverse.copy(a.q).invert())
    const compression = clamp(local.dot(axis) / extent)
    this.wear = Math.min(1, this.wear + (extent * (1 - 0.42 * compression)) / travel)
    this.a.addScaledVector(local, -0.5)
    this.b.addScaledVector(slip.applyQuaternion(inverse.copy(b.q).invert()), 0.5)
  }
}
const tmp = new V(),
  other = new V(),
  inverse = new Quaternion()
export class Seam {
  links: Link[] = []
  broken = false
  strain = 0
  axis: V
  constructor(
    public a: Section,
    public b: Section,
    public center: V,
    across: V,
    up: V,
    public strength: number,
    public travel: number,
  ) {
    b.parent = this
    this.axis = b.center.clone().sub(a.center).normalize()
    for (const u of [-1, 1])
      for (const v of [-1, 1]) {
        this.links.push(new Link(this, center.clone().addScaledVector(across, u).addScaledVector(up, v)))
      }
  }
}

// Shape and mass distribution in the original aircraft reference frame.
// Cutting planes in cuts.json also drive scripts/plane.py.
function builder(model: Model) {
  const parts: Section[] = [],
    seams: Seam[] = []
  function part(...args: ConstructorParameters<typeof Section>) {
    const s = new Section(...args)
    s.scale = aircraft[model].scale
    s.index = parts.length
    parts.push(s)
    return s
  }
  function connect(...args: ConstructorParameters<typeof Seam>) {
    seams.push(new Seam(...args))
  }
  function finish(
    hull: Section[],
    core: Section,
    wings: Section[][],
    fin: Section,
    nacelles: Section[],
    gear: Section[],
  ) {
    const ratio = aircraft[model].mass / parts.reduce((m, s) => m + s.mass, 0)
    for (const s of parts) {
      s.mass *= ratio
      s.invMass /= ratio
      s.invI /= ratio
    }
    const stabilizers = parts.filter((s) => s.kind === 'tail' && s !== fin)
    const spec = aircraft[model]
    const stations = { '707': cuts, '172': lightCuts, '320': airbusCuts }[model].wing
    const strips = wings[0].map((s, i) => {
      const x = Math.abs(s.center.x)
      const start = stations[i],
        end = stations[i + 1]
      const aileron = clamp((end - spec.aileronStart) / (end - start))
      return { x, weight: spec.spanWeights[i], aileron }
    })
    const liftArm = strips.reduce((sum, s) => sum + s.weight * s.x, 0)
    const aileronArm = strips.reduce((sum, s) => sum + s.weight * s.aileron * s.x, 0)
    const flapShare = strips.reduce((sum, s) => sum + s.weight * (1 - s.aileron), 0)
    const meanSquare = strips.reduce((sum, s) => sum + s.weight * s.x ** 2, 0)
    const rollInertia = parts.reduce((sum, s) => sum + 1 / s.invI + s.mass * s.center.x ** 2, 0)
    const wingGeometry = {
      strips,
      liftArm,
      aileronArm,
      flapShare,
      meanSquare,
      root: stations[0],
      tip: stations.at(-1)!,
    }
    return { parts, seams, core, hull, wings, fin, stabilizers, nacelles, gear, wingGeometry, rollInertia }
  }
  return { part, connect, finish }
}

export function buildStructure(model: Model = '707') {
  if (model === '172') return buildCessna()
  if (model === '320') return buildAirbus()
  const { part, connect, finish } = builder(model)
  const hull: Section[] = []
  const f = cuts.fuselage
  for (let i = 0; i < 9; i++) {
    const z = i === 4 ? 0 : (f[i] + f[i + 1]) * 0.5
    const s = part(
      'hull' + i,
      'hull',
      new V(0, i > 6 ? (i - 6) * 0.52 : 0, z),
      [2800, 6100, 5800, 6200, 15800, 5600, 4700, 3400, 2100][i],
      i === 4 ? 2.5 : 1.95,
    )
    hull.push(s)
    for (let k = 0; k < 3; k++) {
      const a = f[i] + ((f[i + 1] - f[i]) * (k + 0.5)) / 3
      const r = clamp(Math.min(2.16, 0.54 + (a + 21.2) * 0.32, 2.16 - (a - 10) * 0.131), 0.47, 2.16)
      const y = clamp((a - 10) * 0.107, 0, 1.42) - clamp((-a - 16) * 0.082, 0, 0.42)
      s.probe(0, y, a, r)
      if (i >= 1 && i <= 6) s.probe(0, y - 0.49, a, r * 0.88)
    }
  }
  const core = hull[4]
  for (const dir of [-1, 1])
    for (let k = 1; k < 5; k++) {
      const i = 4 + k * dir,
        idx = dir > 0 ? i : i + 1,
        z = f[idx]
      const size = idx === 8 ? 0.85 : idx === 1 ? 1.13 : 1.47
      connect(
        hull[i - dir],
        hull[i],
        new V(0, z > 12 ? (z - 10) * 0.1 : 0, z),
        new V(size, 0, 0),
        new V(0, size, 0),
        [0, 4.8, 8.8, 11, 15, 14, 10.6, 7.2, 4.1][idx] * 1e6,
        idx === 1 ? 0.8 : 0.93,
      )
    }
  const fin = part('fin', 'tail', new V(0, 5.45, 21.3), 850, 2.45)
  for (const h of [3.4, 5.9, 8.3])
    for (const d of [-1, 1]) fin.probe(0, h, 17 + h * 0.78 + d * (3.9 - h * 0.28), 0.39)
  connect(hull[8], fin, new V(0, cuts.fin, 20.1), new V(0, 0, 2.1), new V(0.29, 0, 0), 1.25e6, 0.5)
  const wings: Section[][] = []
  const nacelles: Section[] = []
  for (const dir of [-1, 1]) {
    const side = dir < 0 ? 'L' : 'R'
    const stab = part('stab' + side, 'tail', new V(3.94 * dir, 1.43, 22.17), 545, 1.74)
    for (const x of [2.1, 4.1, 5.9])
      for (const dz of [-1, 1]) stab.probe(x * dir, 1.1 + x * 0.08, 19.2 + 0.79 * x + dz * 1.43, 0.24)
    connect(
      hull[8],
      stab,
      new V(dir * cuts.stabilizer, 1.28, 20.9),
      new V(0, 0, 1.56),
      new V(0, 0.18, 0),
      0.94e6,
      0.41,
    )
    const wing: Section[] = []
    wings.push(wing)
    const centerZ = (x: number) => x * 0.659 - 3.42
    const y = (x: number) => x * 0.101 - 1.21
    const chord = (x: number) => Math.max(1.22, 5.6 - 0.206 * x)
    for (let i = 0; i < 6; i++) {
      const from = cuts.wing[i],
        to = cuts.wing[i + 1],
        x = (from + to) / 2
      const s = part(
        'wing' + side + i,
        'wing',
        new V(x * dir, y(x), centerZ(x)),
        [4300, 3290, 1990, 1480, 739, 406][i],
        chord(x) * 0.54 + 0.53,
      )
      wing.push(s)
      for (const t of [0.08, 0.92]) {
        const u = from + (to - from) * t
        for (const edge of [-0.81, 0, 0.81])
          s.probe(u * dir, y(u), centerZ(u) + edge * chord(u), 0.63 - 0.022 * u)
      }
      connect(
        i === 0 ? core : wing[i - 1],
        s,
        new V(from * dir, y(from), centerZ(from)),
        new V(0, 0, chord(from) * 0.68),
        new V(0, 0.58 - 0.021 * from, 0),
        [13.1, 9.2, 5.2, 3.3, 1.38, 0.68][i] * 1e6,
        [0.87, 0.76, 0.64, 0.62, 0.47, 0.33][i],
      )
    }
  }
  engines.forEach((e, i) => {
    const s = part(mounts[i], 'engine', e.clone(), 1450, 1.85)
    nacelles.push(s)
    for (const dz of [-2.47, -0.86, 0.86, 2.47]) s.probe(e.x, e.y, e.z + dz, 0.81)
    connect(
      wings[i < 2 ? 0 : 1][i === 1 || i === 2 ? 1 : 3],
      s,
      e.clone().add(new V(0, 1.42, 2.22)),
      new V(0, 0, 0.93),
      new V(0.2, 0, 0),
      1.06e6,
      0.45,
    )
  })
  return finish(hull, core, wings, fin, nacelles, [hull[1], wings[0][0], wings[1][0]])
}

function buildAirbus() {
  const { part, connect, finish } = builder('320')
  const { fuselage, wing, stabilizer } = airbusCuts
  const hull = [3000, 3850, 4400, 3900, 12400, 4420, 3450, 2110, 1350].map((mass, i) => {
    const start = fuselage[i],
      length = fuselage[i + 1] - start
    const y = i < 7 ? 0 : i === 7 ? 0.38 : 0.86
    const s = part(
      'hull' + i,
      'hull',
      new V(0, y, i === 4 ? 0 : start + length / 2),
      mass,
      i === 4 ? 2.15 : 1.65,
    )
    for (const t of [0.15, 0.5, 0.85]) {
      const z = start + length * t
      const r = clamp(Math.min(0.38 + (z + 16.3) * 0.42, 2 - (z - 11) * 0.16), 0.35, 1.98)
      s.probe(0, y - (i === 0 ? 0.31 : 0), z, r)
      if (i >= 3 && i <= 5) s.probe(0, -0.55, z, 1.75)
    }
    return s
  })
  const core = hull[4],
    tail = hull[8]
  for (const dir of [-1, 1]) {
    for (let i = 4 + dir; hull[i]; i += dir) {
      const j = Math.max(i, i - dir)
      const r = j === 8 ? 0.96 : 1.34
      connect(
        hull[i - dir],
        hull[i],
        new V(0, hull[j].center.y, fuselage[j]),
        new V(r, 0, 0),
        new V(0, r, 0),
        [0, 4.2, 7, 9, 11, 10, 8.1, 6, 3.6][j] * 1e6,
        0.75,
      )
    }
  }
  const fin = part('fin', 'tail', new V(0, 4.96, 16.83), 625, 2.1)
  for (const h of [2.7, 5.4, 7.95])
    for (const z of [11.24 + 0.83 * h, 17.16 + 0.35 * h]) fin.probe(0, h, z, 0.35)
  connect(tail, fin, new V(0, airbusCuts.fin, 15.6), new V(0, 0, 1.89), new V(0.24, 0, 0), 1.15e6, 0.43)
  const nacelles: Section[] = []
  const wings = [-1, 1].map((dir, index) => {
    const side = dir < 0 ? 'L' : 'R'
    const stab = part('stab' + side, 'tail', new V(3.73 * dir, 1.38, 17.97), 390, 1.55)
    for (const x of [1.8, 3.75, 5.99])
      for (const edge of [-1, 1])
        stab.probe(x * dir, 1.14 + x * 0.075, 15.84 + 0.58 * x + edge * (1.65 - 0.14 * x), 0.18)
    connect(
      tail,
      stab,
      new V(dir * stabilizer, 1.23, 16.55),
      new V(0, 0, 1.31),
      new V(0, 0.16, 0),
      0.75e6,
      0.36,
    )
    const panels: Section[] = []
    const station = (x: number) => new V(x * dir, 0.095 * x - 0.94, 0.39 * x - 1.56)
    const halfChord = (x: number) => 3.81 - x * 0.17
    for (let i = 0; i < 6; i++) {
      const a = wing[i],
        b = wing[i + 1],
        mid = (a + b) / 2
      const s = part(
        'wing' + side + i,
        'wing',
        station(mid),
        [3070, 2300, 1690, 1180, 625, 320][i],
        halfChord(mid) * 0.55 + 0.49,
      )
      for (const u of [a + 0.14, b - 0.14]) {
        const { x, y, z } = station(u)
        for (const edge of [-0.81, 0, 0.81]) s.probe(x, y, z + edge * halfChord(u), 0.51 - 0.021 * u)
      }
      connect(
        panels.at(-1) ?? core,
        s,
        station(a),
        new V(0, 0, halfChord(a) * 0.68),
        new V(0, 0.46 - 0.018 * a, 0),
        [10.1, 7.5, 4.3, 2.7, 1.2, 0.58][i] * 1e6,
        0.71 - 0.085 * i,
      )
      panels.push(s)
    }
    const e = aircraft['320'].engines[index]
    const engine = part('engine' + side, 'engine', e.clone(), 2360, 1.42)
    for (const dz of [-0.62, 0.49, 1.64]) engine.probe(e.x, e.y, e.z + dz, 1.04)
    connect(panels[1], engine, new V(e.x, -0.69, -1.55), new V(0, 0, 0.86), new V(0.23, 0, 0), 1.34e6, 0.42)
    nacelles.push(engine)
    return panels
  })
  return finish(hull, core, wings, fin, nacelles, [hull[1], wings[0][0], wings[1][0]])
}

// The Cessna's engine sits ahead of the firewall. The main gear loads the
// cabin floor, and the high wing attaches to the roof instead of the belly.
function buildCessna() {
  const { part, connect, finish } = builder('172')
  const f = lightCuts.fuselage
  // Match the longitudinal CG of the intact flight model. The empty tail
  // cone must not tip the cabin behind its main axle on solver handoff.
  const hull = [164, 309, 80, 28, 17, 10].map((mass, i) => {
    const y = [0, 0, -0.06, -0.12, -0.12, -0.06][i]
    const r = [0.53, 0.55, 0.47, 0.38, 0.26, 0.16][i]
    const s = part(
      'hull' + i,
      'hull',
      new V(0, y, i === 1 ? 0 : (f[i] + f[i + 1]) / 2),
      mass,
      i < 3 ? 0.49 : 0.45,
    )
    for (const t of [0.15, 0.5, 0.85]) {
      const z = f[i] + (f[i + 1] - f[i]) * t
      s.probe(0, y, z, r)
      if (i < 3) s.probe(0, y - 0.26, z, r * 0.84)
    }
    return s
  })
  const core = hull[1]
  for (let i = 1; i < hull.length; i++) {
    const r = [0, 0.42, 0.39, 0.32, 0.23, 0.15][i]
    connect(
      i === 1 ? core : hull[i - 1],
      i === 1 ? hull[0] : hull[i],
      new V(0, hull[i].center.y, f[i]),
      new V(r, 0, 0),
      new V(0, r, 0),
      [0, 145, 125, 76, 44, 28][i] * 1000,
      i < 3 ? 0.23 : 0.16,
    )
  }
  const engine = part('engine', 'engine', aircraft['172'].engines[0].clone(), 188, 0.46)
  for (const z of [-1.84, -1.45]) engine.probe(0, -0.15, z, 0.44)
  engine.probe(0, -0.04, -2.29, 0.16)
  connect(hull[0], engine, new V(0, -0.1, f[0]), new V(0.35, 0, 0), new V(0, 0.32, 0), 92000, 0.2)
  const tail = hull.at(-1)!
  const fin = part('fin', 'tail', new V(0, 0.86, 5.1), 8, 0.52)
  for (const y of [0.48, 0.93, 1.34])
    for (const z of [4.06 + y * 0.65, 5.19 + y * 0.32]) fin.probe(0, y, z, 0.1)
  connect(tail, fin, new V(0, lightCuts.fin, 4.66), new V(0, 0, 0.55), new V(0.05, 0, 0), 9500, 0.11)
  const wings = [-1, 1].map((dir) => {
    const side = dir < 0 ? 'L' : 'R'
    const stab = part('stab' + side, 'tail', new V(dir, 0.015, 4.64), 6, 0.47)
    for (const x of [0.52, 1.12, 1.6]) for (const z of [4.21, 4.98]) stab.probe(x * dir, 0.02, z, 0.08)
    connect(
      tail,
      stab,
      new V(dir * lightCuts.stabilizer, 0.02, 4.61),
      new V(0, 0, 0.43),
      new V(0, 0.055, 0),
      9000,
      0.11,
    )
    const wing: Section[] = []
    const station = (x: number) => new V(dir * x, 0.63 + 0.039 * x, 0.34 - 0.06 * Math.max(0, x - 2.5))
    for (let i = 0; i < 6; i++) {
      const a = lightCuts.wing[i],
        b = lightCuts.wing[i + 1]
      const s = part('wing' + side + i, 'wing', station((a + b) / 2), [39, 32, 21, 16, 11, 7][i], 0.48)
      for (const d of [a + 0.05, b - 0.05]) {
        const { x, y, z } = station(d)
        for (const edge of [-1, 0, 1]) s.probe(x, y, z + edge * (d < 3 ? 0.64 : 0.51), 0.105)
      }
      connect(
        wing.at(-1) ?? core,
        s,
        station(a),
        new V(0, 0, 0.54 - 0.025 * a),
        new V(0, 0.095, 0),
        [115, 84, 43, 27, 15, 8][i] * 1000,
        0.205 - i * 0.022,
      )
      wing.push(s)
    }
    return wing
  })
  return finish(hull, core, wings, fin, [engine], [engine, core, core])
}
