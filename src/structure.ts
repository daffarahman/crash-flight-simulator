import { Vector3 as V, Quaternion } from 'three'
import geometry from './jetGeometry.json'
import lightCuts from './zezna172-cuts.json'
import ambusCuts from './ambus330-cuts.json'
import doubleDeckCuts from './ambus380-cuts.json'
import narrowBodyCuts from './ambaing757-cuts.json'
import ambaingCuts from './ambaing747-cuts.json'
import { profile } from './fuselage.ts'
import { aircraft, type FleetJet, type Model } from './aircraft.ts'
import { clamp } from './world.ts'
import type { Shell } from './shell.ts'

export const obstacles: { p: V; size: V; yaw: number }[] = []
export type Probe = { offset: V; r: number }
export type Kind = 'hull' | 'wing' | 'engine' | 'tail' | 'skin'
export class Section {
  p = new V()
  v = new V()
  w = new V()
  q = new Quaternion()
  invMass: number
  invI: number
  probes: Probe[] = []
  shell?: Shell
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
  support = 1
  constructor(
    public seam: Seam,
    public point: V,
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
    this.limit = strength * dt * 0.25 * this.support * (1 - 0.74 * clamp((this.wear - 0.18) / 0.82))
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
    // A buckling frame can shorten further than the stretched skin on
    // the outside of a bend. Keep the crushed side as a plastic hinge.
    const buckle = b.kind === 'hull' && b.scale >= 1 ? 0.66 : 0.42
    this.wear = Math.min(1, this.wear + (extent * (1 - buckle * compression)) / travel)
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
    const { wing: stations, fuselage } = {
      '172': lightCuts,
      '330': ambusCuts,
      '380': doubleDeckCuts,
      '747': ambaingCuts,
      '757': narrowBodyCuts,
      ...geometry,
    }[model]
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
    return {
      parts,
      seams,
      core,
      hull,
      fuselage,
      wings,
      fin,
      stabilizers,
      nacelles,
      gear,
      wingGeometry,
      rollInertia,
    }
  }
  return { part, connect, finish }
}

export function buildStructure(model: Model = '330') {
  if (model === '172') return buildZezna()
  if (model === '330') return buildAmbus()
  if (model === '757') return build757()
  if (model === '380' || model === '747') return buildFourEngine(model)
  return buildAirliner(model)
}

function buildAmbus() {
  const { part, connect, finish } = builder('330')
  const { fuselage, wing, stabilizer } = ambusCuts
  const hull = [6200, 11000, 14200, 13300, 35700, 12300, 9300, 5150, 2100].map((mass, i) => {
    const start = fuselage[i],
      length = fuselage[i + 1] - start
    const y = [-0.14, 0.12, 0.17, 0.14, 0, 0.1, 0.27, 0.74, 1.74][i]
    const s = part(
      'hull' + i,
      'hull',
      new V(0, y, i === 4 ? 0 : start + length / 2),
      mass,
      Math.hypot(length / Math.sqrt(12), 1.65),
    )
    for (const t of [0.12, 0.38, 0.62, 0.88]) {
      const z = start + length * t
      const taper = Math.max(0, z - 13)
      const r = clamp(Math.min(0.49 + (z + 26.34) * 0.48, 2.85 - taper * 0.125), 0.42, 2.8)
      s.probe(0, 0.15 + taper * 0.112, z, r)
      if (z > -10 && z < 9) s.probe(0, -0.82, z, 2.23)
    }
    return s
  })
  const core = hull[4],
    tail = hull[8]
  for (const dir of [-1, 1]) {
    for (let i = 4 + dir; hull[i]; i += dir) {
      const j = Math.max(i, i - dir)
      const r = j === 8 ? 1.05 : j === 1 ? 1.4 : 1.94
      connect(
        hull[i - dir],
        hull[i],
        new V(0, hull[j].center.y, fuselage[j]),
        new V(r, 0, 0),
        new V(0, r, 0),
        [0, 11, 18, 24, 31, 28, 21, 15, 9][j] * 1e6,
        1.04,
      )
    }
  }
  const fin = part('fin', 'tail', new V(0, 6.57, 26.35), 1640, 3.35)
  for (const h of [3.48, 6, 8.5, 11.5])
    for (const z of [16.9 + 1.06 * h, 27.26 + 0.38 * h]) fin.probe(0, h, z, 0.35)
  connect(tail, fin, new V(0, ambusCuts.fin, 25.2), new V(0, 0, 2.85), new V(0.36, 0, 0), 3.1e6, 0.69)
  const nacelles: Section[] = []
  const wings = [-1, 1].map((dir, index) => {
    const side = dir < 0 ? 'L' : 'R'
    const stab = part('stab' + side, 'tail', new V(4.95 * dir, 2.12, 28.6), 1130, 2.6)
    for (const x of [1.88, 4.45, 6.9, 9.36])
      for (const edge of [-1, 1])
        stab.probe(x * dir, 1.53 + x * 0.126, 25.92 + 0.53 * x + edge * (2.3 - 0.16 * x), 0.21)
    connect(
      tail,
      stab,
      new V(dir * stabilizer, 1.76, 26.9),
      new V(0, 0, 1.6),
      new V(0, 0.22, 0),
      1.96e6,
      0.52,
    )
    const panels: Section[] = []
    const leading = (x: number) => -8.67 + 0.635 * x
    const trailing = (x: number) => (x < 9.16 ? 3.5 + 0.12 * x : 1.04 + 0.384 * x)
    const station = (x: number) => new V(x * dir, 0.094 * x - 1.14, (leading(x) + trailing(x)) / 2)
    const halfChord = (x: number) => (trailing(x) - leading(x)) / 2
    for (let i = 0; i < 6; i++) {
      const a = wing[i],
        b = wing[i + 1],
        mid = (a + b) / 2
      const s = part(
        'wing' + side + i,
        'wing',
        station(mid),
        [8450, 6500, 4710, 3040, 1820, 840][i],
        Math.hypot(halfChord(mid) * 0.58, 1.31),
      )
      for (const u of [a + 0.22, mid, b - 0.22]) {
        const { x, y, z } = station(u)
        for (const edge of [-0.87, 0, 0.87]) s.probe(x, y, z + edge * halfChord(u), 0.77 - 0.021 * u)
      }
      if (i === 5) s.probe(dir * 29.97, 2.8, 12.22, 0.17)
      connect(
        panels.at(-1) ?? core,
        s,
        station(a),
        new V(0, 0, halfChord(a) * 0.69),
        new V(0, 0.68 - 0.019 * a, 0),
        [29, 21, 12, 7.4, 3.7, 1.53][i] * 1e6,
        1.04 - 0.127 * i,
      )
      panels.push(s)
    }
    const e = aircraft['330'].engines[index]
    const engine = part('engine' + side, 'engine', e.clone(), 6320, 2.05)
    for (const dz of [-1.64, -0.1, 1.4]) engine.probe(e.x, e.y, e.z + dz, 1.52)
    engine.probe(e.x, e.y, -2.22, 0.78)
    connect(panels[1], engine, new V(e.x, -0.52, -2.1), new V(0, 0, 1.45), new V(0.34, 0, 0), 3.2e6, 0.54)
    nacelles.push(engine)
    return panels
  })
  return finish(hull, core, wings, fin, nacelles, [hull[1], wings[0][0], wings[1][0]])
}

function profiledHull(model: '747' | '380' | '757' | FleetJet, fuselage: number[]) {
  const { part, connect, finish } = builder(model)
  const radius =
    model === '757' ? 1.13 : model === '747' || model === '380' ? 1.92 : profile(0, model).rx * 0.6
  // The builder normalizes section masses. Scale the joint loads likewise.
  const strength = aircraft[model].mass / aircraft['747'].mass
  const hull = [9500, 16600, 19000, 18200, 50000, 15500, 12600, 7200, 4900].map((mass, i) => {
    const start = fuselage[i],
      length = fuselage[i + 1] - start
    const z = start + length / 2
    const center = i === 4 ? new V() : new V(0, profile(z, model).y, z)
    const s = part('hull' + i, 'hull', center, mass, Math.hypot(length / Math.sqrt(12), radius))
    for (const t of [0.1, 0.3, 0.5, 0.7, 0.9]) {
      const station = start + length * t
      const { y, rx, ry } = profile(station, model)
      s.probe(0, y - ry + rx, station, rx)
      if (ry - rx > 0.15) s.probe(0, y + ry - rx, station, rx)
    }
    return s
  })
  const core = hull[4],
    tail = hull[8]
  for (const dir of [-1, 1]) {
    for (let i = 4 + dir; hull[i]; i += dir) {
      const j = Math.max(i, i - dir),
        z = fuselage[j]
      const { y, rx, ry } = profile(z, model)
      connect(
        hull[i - dir],
        hull[i],
        new V(0, y, z),
        new V(rx * 0.69, 0, 0),
        new V(0, ry * 0.69, 0),
        [0, 16, 26, 34, 44, 41, 31, 22, 14][j] * 1e6 * strength,
        model in geometry ? 0.81 * aircraft[model].scale : 1.2,
      )
    }
  }
  return { part, connect, finish, strength, hull, core, tail }
}

function build757() {
  const { fuselage, wing, stabilizer, fin: finRoot } = narrowBodyCuts
  const { part, connect, finish, strength, hull, core, tail } = profiledHull('757', fuselage)
  const fin = part('fin', 'tail', new V(0, 5.1, 19.85), 1910, 2.75)
  for (const y of [2.4, 4.5, 6.7, 9.1])
    for (const z of [12.5 + 1.04 * y, 20.6 + 0.4 * y]) fin.probe(0, y, z, 0.23)
  connect(tail, fin, new V(0, finRoot, 18.6), new V(0, 0, 2.52), new V(0.32, 0, 0), 4.3e6 * strength, 0.6)

  const nacelles: Section[] = []
  const wings = [-1, 1].map((dir, index) => {
    const side = dir < 0 ? 'L' : 'R'
    const stab = part('stab' + side, 'tail', new V(4 * dir, 0.97, 20.7), 1380, 2.1)
    for (const x of [1.45, 3.6, 5.6, 7.65])
      for (const z of [16.45 + 0.77 * x, 21.4 + 0.29 * x]) stab.probe(x * dir, 0.43 + 0.13 * x, z, 0.16)
    connect(
      tail,
      stab,
      new V(dir * stabilizer, 0.55, 19.5),
      new V(0, 0, 1.35),
      new V(0, 0.2, 0),
      2.8e6 * strength,
      0.48,
    )

    const panels: Section[] = []
    const leading = (x: number) => -5.87 + 0.544 * x
    const trailing = (x: number) => Math.max(2.53 + 0.095 * x, 1.56 + 0.25 * x)
    const station = (x: number) => new V(dir * x, -1.01 + 0.086 * x, (leading(x) + trailing(x)) / 2)
    const chord = (x: number) => trailing(x) - leading(x)
    for (let i = 0; i < wing.length - 1; i++) {
      const a = wing[i],
        b = wing[i + 1],
        mid = (a + b) / 2
      const s = part(
        'wing' + side + i,
        'wing',
        station(mid),
        [11600, 8870, 6350, 4110, 2340, 1090][i],
        Math.hypot(chord(mid) / Math.sqrt(12), 0.85),
      )
      for (const u of [a + 0.15, mid, b - 0.15]) {
        const { x, y, z } = station(u)
        for (const t of [-0.44, 0, 0.44]) s.probe(x, y, z + t * chord(u), 0.49 - 0.019 * u)
      }
      connect(
        panels.at(-1) ?? core,
        s,
        station(a),
        new V(0, 0, chord(a) * 0.34),
        new V(0, 0.48 - 0.019 * a, 0),
        [41, 28, 17, 11, 5, 2.2][i] * 1e6 * strength,
        0.86 - 0.104 * i,
      )
      panels.push(s)
    }
    const e = aircraft['757'].engines[index]
    const engine = part('engine' + side, 'engine', e.clone(), 7750, 1.63)
    for (const dz of [-1.39, -0.05, 1.08, 2.56]) engine.probe(e.x, e.y, e.z + dz, dz > 2 ? 0.7 : 1.21)
    connect(
      panels[1],
      engine,
      new V(e.x, -0.5, -1.3),
      new V(0, 0, 1.18),
      new V(0.28, 0, 0),
      4.6e6 * strength,
      0.44,
    )
    nacelles.push(engine)
    return panels
  })
  return finish(hull, core, wings, fin, nacelles, [hull[1], wings[0][0], wings[1][0]])
}

function buildFourEngine(model: '747' | '380') {
  const doubleDeck = model === '380'
  const { fuselage, wing, stabilizer, fin: finRoot } = doubleDeck ? doubleDeckCuts : ambaingCuts
  const { part, connect, finish, strength, hull, core, tail } = profiledHull(model, fuselage)
  const fin = part('fin', 'tail', doubleDeck ? new V(0, 10.1, 35.5) : new V(0, 7.9, 34.25), 2310, 4.25)
  for (const y of doubleDeck ? [4.8, 8, 11.5, 15, 18] : [4, 7, 10, 13.3]) {
    const edges = doubleDeck ? [22 + y, 35.3 + y * 0.47] : [19.45 + y * 1.16, 34.4 + y * 0.39]
    for (const z of edges) fin.probe(0, y, z, 0.39)
  }
  connect(tail, fin, new V(0, finRoot, 31), new V(0, 0, 4.3), new V(0.45, 0, 0), 4.3e6 * strength, 0.81)

  const nacelles: Section[] = []
  const wings = [-1, 1].map((dir, index) => {
    const side = dir < 0 ? 'L' : 'R'
    const center = doubleDeck ? new V(7.4 * dir, 2.04, 37.75) : new V(5.7 * dir, 2.6, 34.55)
    const stab = part('stab' + side, 'tail', center, 1620, 3.12)
    for (const x of doubleDeck ? [2.8, 6, 9, 12, 14.8] : [2, 4.5, 7.2, 10.6])
      for (const edge of [-1, 1]) {
        if (doubleDeck)
          stab.probe(dir * x, 1.56 + 0.067 * x, 33.6 + 0.55 * x + edge * (4.65 - 0.195 * x), 0.23)
        else stab.probe(dir * x, 1.6 + 0.18 * x, 30.2 + 0.72 * x + edge * (4.25 - 0.26 * x), 0.23)
      }
    connect(
      tail,
      stab,
      new V(dir * stabilizer, 1.9, doubleDeck ? 34 : 31.5),
      new V(0, 0, 2.25),
      new V(0, 0.26, 0),
      2.8e6 * strength,
      0.63,
    )

    const panels: Section[] = []
    const leading = (x: number) => (doubleDeck ? -12.1 + 0.76 * x : -13.08 + 0.922 * x)
    const trailing = (x: number) =>
      doubleDeck ? Math.max(7.1 + 0.275 * x, 5.5 + 0.42 * x) : x < 12 ? 4.45 + 0.27 * x : 0.29 + 0.617 * x
    const station = (x: number) =>
      new V(dir * x, doubleDeck ? -2.15 + 0.096 * x : -1.99 + 0.101 * x, (leading(x) + trailing(x)) / 2)
    const chord = (x: number) => trailing(x) - leading(x)
    for (let i = 0; i < 6; i++) {
      const a = wing[i],
        b = wing[i + 1],
        mid = (a + b) / 2
      const s = part(
        'wing' + side + i,
        'wing',
        station(mid),
        [11800, 9040, 6400, 4130, 2200, 1210][i],
        Math.hypot(chord(mid) / Math.sqrt(12), 1.42),
      )
      for (const u of [a + 0.2, mid, b - 0.2]) {
        const { x, y, z } = station(u)
        for (const t of [-0.44, 0, 0.44])
          s.probe(x, y, z + t * chord(u), doubleDeck ? 1.06 - 0.024 * u : 0.96 - 0.026 * u)
      }
      connect(
        panels.at(-1) ?? core,
        s,
        station(a),
        new V(0, 0, chord(a) * 0.34),
        new V(0, doubleDeck ? 0.95 - 0.021 * a : 0.84 - 0.023 * a, 0),
        [41, 28, 17, 11, 5, 2.2][i] * 1e6 * strength,
        1.22 - 0.15 * i,
      )
      panels.push(s)
    }
    for (const outer of [0, 1]) {
      const e = aircraft[model].engines[2 * index + outer]
      const engine = part('engine' + side + (outer ? 'Out' : ''), 'engine', e.clone(), 5440, 2.4)
      if (doubleDeck) {
        for (const dz of [-1.6, 0, 1.52, 4.12]) engine.probe(e.x, e.y, e.z + dz, dz > 2 ? 1.03 : 1.83)
      } else
        for (const dz of [-1.47, -0.12, 1.45, 3.35]) engine.probe(e.x, e.y, e.z + dz, dz > 0 ? 0.96 : 1.37)
      const mount = station(Math.abs(e.x))
      connect(
        panels[outer ? 3 : 1],
        engine,
        mount,
        new V(0, 0, 1.58),
        new V(0.36, 0, 0),
        3.15e6 * strength,
        0.6,
      )
      nacelles.push(engine)
    }
    return panels
  })
  // A wing strike can take its outboard truck with it. The two body
  // trucks remain independently sprung under the centre wing box.
  return finish(hull, core, wings, fin, nacelles, [hull[1], wings[0][0], wings[1][0], core, core])
}

// The Zezna's engine sits ahead of the firewall. The main gear loads the
// cabin floor, and the high wing attaches to the roof instead of the belly.
function buildZezna() {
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

// Interpolate the surveyed leading edge, trailing edge and thickness at
// each contact station. Wing cuts in the baked mesh use these same metres.
function sectionAt(rows: number[][], distance: number) {
  let index = 1
  while (index < rows.length - 1 && rows[index][0] < distance) index++
  const a = rows[index - 1],
    b = rows[index]
  const t = clamp((distance - a[0]) / (b[0] - a[0]))
  return a.map((v, i) => v + (b[i] - v) * t)
}

function buildAirliner(model: FleetJet) {
  const { fuselage, wing, planform, vertical, tailplane, engines } = geometry[model]
  const { part, connect, finish, strength, hull, core, tail } = profiledHull(model, fuselage)
  const { scale, engines: centers } = aircraft[model]
  function nacelle(index: number, parent: Section, mount: V) {
    const e = centers[index]
    const [, , , radius, front, back] = engines[index === 2 ? 1 : 0]
    const engine = part(
      'engine' + 'LRT'[index],
      'engine',
      e.clone(),
      7200,
      Math.hypot(radius * 0.69, (front + back) / Math.sqrt(12)),
    )
    const count = Math.ceil((front + back) / radius)
    for (let i = 0; i <= count; i++) {
      const z = e.z - front + radius + ((front + back - 2 * radius) * i) / count
      engine.probe(e.x, e.y, z, radius)
    }
    connect(
      parent,
      engine,
      mount,
      new V(0, 0, front * 0.52),
      new V(radius * 0.26, 0, 0),
      4.5e6 * strength,
      0.41 * scale,
    )
    return engine
  }
  // The trijet carries its fin on top of the centre nacelle. Impacts can
  // tear off just the fin, or separate the engine with the fin still on it.
  const centerEngine = centers[2] && nacelle(2, tail, new V(0, 4.05, centers[2].z))
  const [base, front, rear] = vertical[0]
  const height = vertical[1][0] - base
  const [y, le, te] = sectionAt(vertical, base + height * 0.45)
  const fin = part(
    'fin',
    'tail',
    new V(0, y, (le + te) / 2),
    1950,
    Math.hypot(height, te - le) / Math.sqrt(12),
  )
  for (let i = 0; i < 6; i++) {
    const [y, min, max] = sectionAt(vertical, base + (height * (i + 0.2)) / 5.4)
    for (const t of [0.08, 0.5, 0.92]) fin.probe(0, y, min + t * (max - min), scale * (0.24 - 0.02 * i))
  }
  connect(
    centerEngine || tail,
    fin,
    new V(0, base, (front + rear) / 2),
    new V(0, 0, (rear - front) * 0.34),
    new V(0.26 * scale, 0, 0),
    4.3e6 * strength,
    0.52 * scale,
  )

  const nacelles: Section[] = []
  const wings = [-1, 1].map((sign, index) => {
    const side = sign < 0 ? 'L' : 'R'
    function surface(rows: number[][], x: number) {
      const [, y, leading, trailing, r] = sectionAt(rows, x)
      return { center: new V(sign * x, y, (leading + trailing) / 2), chord: trailing - leading, r }
    }
    function sample(s: Section, rows: number[][], a: number, b: number, count: number) {
      for (let i = 0; i < count; i++) {
        const {
          center: { x, y, z },
          chord,
          r,
        } = surface(rows, a + ((b - a) * (i + 0.12)) / (count - 0.76))
        for (const t of [-0.44, 0, 0.44]) s.probe(x, y, z + t * chord, r)
      }
    }
    const root = tailplane[0][0],
      tip = tailplane[1][0]
    const mount = surface(tailplane, root)
    const stab = part(
      'stab' + side,
      'tail',
      surface(tailplane, (root + tip) / 2).center,
      1380,
      (tip - root) * 0.34,
    )
    sample(stab, tailplane, root, tip, 6)
    connect(
      tail,
      stab,
      mount.center,
      new V(0, 0, mount.chord * 0.31),
      new V(0, mount.r * 0.83, 0),
      2.8e6 * strength,
      0.4 * scale,
    )
    const panels: Section[] = []
    for (let i = 0; i < wing.length - 1; i++) {
      const a = wing[i],
        b = wing[i + 1]
      const mid = surface(planform, (a + b) / 2),
        joint = surface(planform, a)
      const s = part(
        'wing' + side + i,
        'wing',
        mid.center,
        [11800, 9040, 6400, 4130, 2200, 1210][i],
        Math.hypot(mid.chord, b - a) / Math.sqrt(12),
      )
      sample(s, planform, a, b, 3)
      connect(
        panels.at(-1) ?? core,
        s,
        joint.center,
        new V(0, 0, joint.chord * 0.34),
        new V(0, joint.r * 0.85, 0),
        [41, 28, 17, 11, 5, 2.2][i] * 1e6 * strength,
        (0.85 - 0.103 * i) * scale,
      )
      panels.push(s)
    }
    const x = Math.abs(centers[index].x)
    const pylon = surface(planform, x)
    pylon.center.z -= 0.31 * pylon.chord
    nacelles.push(nacelle(index, panels[wing.findIndex((end) => end > x) - 1], pylon.center))
    return panels
  })
  if (centerEngine) nacelles.push(centerEngine)
  return finish(hull, core, wings, fin, nacelles, [hull[1], wings[0][0], wings[1][0]])
}
