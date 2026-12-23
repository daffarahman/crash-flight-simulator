import { Quaternion, Vector3 as V } from 'three'
import { Section, type Probe, type Seam } from './structure.ts'
import { clamp } from './world.ts'

// Local coordinates in the baked airframe, nose toward -Z. The shell
// carries part of the section's mass until material actually separates.
export const sectors = 12
const arc = (2 * Math.PI) / sectors

// [station, centre height, half width, half height] in metres. The floor
// and systems inside the shell remain part of the underlying beam.
const jet = [
  [-26.34, -0.16, 0.42, 0.42],
  [-23, 0.14, 1.99, 2.17],
  [-19, 0.17, 2.71, 2.75],
  [-17, 0.16, 2.8, 2.81],
  [12, 0.2, 2.79, 2.81],
  [18, 0.58, 2.41, 2.44],
  [24, 1.32, 1.64, 1.7],
  [31.12, 2.24, 0.42, 0.51],
]
const light = [
  [-1.02, -0.17, 0.53, 0.52],
  [-0.45, 0, 0.55, 0.7],
  [0.67, 0, 0.55, 0.68],
  [1.55, -0.15, 0.48, 0.45],
  [3.84, -0.04, 0.22, 0.35],
  [5.78, 0.06, 0.12, 0.15],
]
export function profile(z: number, scale: number) {
  const table = scale > 1 ? jet : light
  let i = 1
  while (i < table.length - 1 && z > table[i][0]) i++
  const a = table[i - 1],
    b = table[i]
  const t = clamp((z - a[0]) / (b[0] - a[0]))
  return { y: a[1] + t * (b[1] - a[1]), rx: a[2] + t * (b[2] - a[2]), ry: a[3] + t * (b[3] - a[3]) }
}

export class Panel implements Probe {
  offset: V
  shift = new V()
  impulse = new V()
  strain = 0
  loose?: Section
  neighbors: Panel[] = []
  constructor(
    public at: V,
    public skin: V,
    public r: number,
    public mass: number,
    public capacity: number,
    public index: number,
    owner: Section,
  ) {
    this.offset = at.clone().sub(owner.center)
  }
  // Limit contact force while the frame is collapsing. A fast intruder
  // can expend work over several solver steps and continue into the gap.
  resistance() {
    return (this.capacity / this.r) * (2.7 - 1.1 * this.strain)
  }
}

export class Shell {
  panels: Panel[] = []
  rows: number
  pitch: number
  revision = 0
  private tearing = false
  constructor(
    public body: Section,
    public start: number,
    end: number,
    public joints: Seam[],
  ) {
    const { scale, mass } = body
    this.rows = Math.max(2, Math.round((end - start) / (1.16 * scale)))
    this.pitch = (end - start) / this.rows
    const panelMass = (0.14 * mass) / (this.rows * sectors)
    for (let i = 0; i < this.rows; i++) {
      const z = start + (i + 0.5) * this.pitch
      const { y, rx, ry } = profile(z, scale)
      const r = Math.min(0.72 * scale, 0.76 * Math.min(rx, ry))
      for (let j = 0; j < sectors; j++) {
        const x = Math.sin(arc * j),
          h = Math.cos(arc * j)
        const at = new V((rx - r) * x, y + (ry - r) * h, z)
        // Stronger near the keel and wing carry-through. Specific work
        // to tear a bay is a game estimate (J/kg), not a material test.
        const reinforcement = (1 + 0.36 * Math.max(0, -h)) * (body.parent ? 1 : 1.28)
        const skin = new V(rx * x, y + ry * h, z)
        this.panels.push(
          new Panel(at, skin, r, panelMass, panelMass * 2100 * reinforcement, this.panels.length, body),
        )
      }
    }
    for (const p of this.panels) {
      const row = Math.floor(p.index / sectors),
        j = p.index % sectors
      p.neighbors.push(this.cell(row, j - 1), this.cell(row, j + 1))
      if (row) p.neighbors.push(this.cell(row - 1, j))
      if (row + 1 < this.rows) p.neighbors.push(this.cell(row + 1, j))
    }
  }

  cell(row: number, sector: number) {
    return this.panels[clamp(row, 0, this.rows - 1) * sectors + ((sector + sectors) % sectors)]
  }
  coordinates(x: number, y: number, z: number) {
    const section = profile(z, this.body.scale)
    return {
      row: (z - this.start) / this.pitch - 0.5,
      sector: Math.atan2(x / section.rx, (y - section.y) / section.ry) / arc,
    }
  }

  // A wide ground contact still bears on the floor and frames after the
  // outer sheet gives way. Recede along the support normal, never beyond
  // that inner structure. Water displacement uses the full volume probes.
  recession(arm: V, n: V, radius: number) {
    const inverse = new Quaternion().copy(this.body.q).invert()
    const point = arm.clone().addScaledVector(n, -radius).applyQuaternion(inverse).add(this.body.center)
    const { row, sector } = this.coordinates(point.x, point.y, point.z)
    const p = this.cell(Math.round(row), Math.round(sector))
    return p.loose ? 0.46 * radius : clamp(p.shift.dot(n.clone().applyQuaternion(inverse)), 0, 0.46 * radius)
  }

  // Distribute irreversible work over the struck skin. A concentrated
  // object loads a smaller area than pavement. Keep the impulse direction
  // (including sliding friction) so an oblique hit can peel along a side.
  strike(arm: V, impulse: V, work: number, hit?: Panel) {
    const { body } = this
    const inverse = new Quaternion().copy(body.q).invert()
    const at = hit ? hit.skin : arm.clone().applyQuaternion(inverse).add(body.center)
    const direction = impulse.clone().applyQuaternion(inverse).normalize()
    const radius = body.scale * (hit ? 1.42 : 2.32)
    let sum = 0
    const weights = this.panels.map((p) => {
      if (p.loose || p.strain >= 1) return 0
      const d2 = p.skin.distanceToSquared(at) / (radius * radius)
      const weight = Math.max(0, 1 - d2) ** 2 * (p === hit ? 3 : 1)
      sum += weight
      return weight
    })
    if (!sum) return
    for (const p of this.panels) {
      const share = weights[p.index] / sum
      if (!share) continue
      const step = Math.min(1 - p.strain, (work * share) / p.capacity)
      p.strain += step
      p.shift.addScaledVector(direction, step * p.r * 0.86)
      p.offset.copy(p.at).sub(body.center).add(p.shift)
      // Only the nearest longerons lose material. The others keep
      // transmitting moment even when the crown or one side tears away.
      for (const seam of this.joints) {
        if (seam.broken) continue
        for (const link of seam.links) {
          const near = Math.max(0, 1 - link.point.distanceToSquared(p.skin) / (2.15 * body.scale) ** 2)
          link.wear = clamp(link.wear + step * near ** 2 * 0.61)
        }
      }
      if (p.strain >= 1) {
        this.tearing = true
        // Most of the work goes into permanent folds. Only a small
        // fraction is available to separate the sheet from the frame.
        const recoil = Math.sqrt(2 * p.mass * step * p.capacity * (hit ? 0.13 : 0.012))
        p.impulse
          .copy(impulse)
          .multiplyScalar(share * 0.32)
          .clampLength(0, recoil)
      }
    }
    this.revision++
  }

  // Longerons carry load along the whole section. Even a tear halfway
  // between joints reduces the strength of that path at both ends.
  private residualStrength() {
    for (let row = 0; row < this.rows; row++) {
      let missing = 0
      for (let i = 0; i < sectors; i++) if (this.cell(row, i).strain >= 1) missing++
      if (!missing) continue
      this.body.damage = Math.max(this.body.damage, missing / sectors)
      for (const seam of this.joints) {
        if (seam.b.kind !== 'hull' || seam.broken) continue
        for (const link of seam.links) {
          const { x, y } = link.point
          const sector = Math.atan2(x, y - seam.center.y) / arc
          let lost = 0
          for (let i = Math.floor(sector) - 1; i <= Math.ceil(sector) + 1; i++) {
            const fraction = Math.max(0, 1.5 - Math.abs(i - sector) * 0.75)
            lost += fraction * this.cell(row, i).strain
          }
          link.support = Math.min(link.support, 1 - 0.85 * clamp(lost / 3))
        }
      }
    }
  }

  // Group contiguous material freed during this substep. A glancing
  // strike can shed a strip while adjacent panels continue to carry load.
  release(add: (piece: Section) => void) {
    if (!this.tearing) return
    this.tearing = false
    this.residualStrength()
    const s = this.body
    for (const first of this.panels) {
      if (first.loose || first.strain < 1) continue
      const patch = new Set([first])
      const center = new V(),
        j = new V()
      for (const p of patch) {
        center.add(p.skin).add(p.shift)
        j.add(p.impulse)
        for (const n of p.neighbors) if (!n.loose && n.strain >= 1) patch.add(n)
      }
      center.divideScalar(patch.size)
      const mass = patch.size * first.mass
      const piece = new Section(
        s.id + '-skin' + first.index,
        'skin',
        center,
        mass,
        first.r * Math.sqrt(patch.size),
        s.scale,
      )
      const moment = new V()
      for (const p of patch) {
        p.loose = piece
        const offset = p.skin.clone().add(p.shift).sub(center)
        moment.add(offset.clone().applyQuaternion(s.q).cross(p.impulse))
        piece.probes.push({ offset, r: 0.36 * p.r })
      }
      const arm = center.clone().sub(s.center).applyQuaternion(s.q)
      piece.p.copy(s.p).add(arm)
      piece.q.copy(s.q)
      piece.w.copy(s.w)
      s.velocity(arm, piece.v)
      piece.attached = false
      // Partition the original mass and momentum. Redirect a share of
      // the solved impulse to the strip instead of adding an explosion.
      s.invI *= s.mass / (s.mass - mass)
      s.mass -= mass
      s.invMass = 1 / s.mass
      s.v.addScaledVector(new V().subVectors(s.v, piece.v), mass * s.invMass)
      s.impulse(arm, j, -1)
      piece.v.addScaledVector(j, piece.invMass)
      s.w.addScaledVector(moment, -s.invI)
      piece.w.addScaledVector(moment, piece.invI)
      add(piece)
    }
  }
}
