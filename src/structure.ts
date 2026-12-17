import { Vector3 as V, Quaternion } from 'three'
import cuts from './cuts.json'
import { clamp } from './world.ts'

export const engines = [
  new V(-14.57, -1.22, 2.7),
  new V(-8.57, -1.77, -1.91),
  new V(8.57, -1.77, -1.91),
  new V(14.57, -1.22, 2.7),
]
export const mounts = ['engineL2', 'engineL1', 'engineR1', 'engineR2']
export const spanWeights = [0.32, 0.25, 0.17, 0.13, 0.08, 0.05]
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
      this.dents.find((d) => d.depth > 0 && d.at.distanceToSquared(point) < 2.8) ??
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
export function buildStructure() {
  const parts: Section[] = [],
    seams: Seam[] = []
  function part(...args: ConstructorParameters<typeof Section>) {
    const s = new Section(...args)
    s.index = parts.length
    parts.push(s)
    return s
  }
  function connect(...args: ConstructorParameters<typeof Seam>) {
    seams.push(new Seam(...args))
  }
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
  // Match the flying mass exactly, retaining relative section masses.
  const ratio = 85000 / parts.reduce((m, s) => m + s.mass, 0)
  for (const s of parts) {
    s.mass *= ratio
    s.invMass /= ratio
    s.invI /= ratio
  }
  return { parts, seams, core, hull, wings, fin, nacelles }
}
