import { BufferAttribute, BufferGeometry, Matrix4, Vector3 as V } from 'three'
import type { Shell, Panel } from './shell.ts'
import { profile } from './fuselage.ts'
import { smooth } from './world.ts'
import type { Section } from './structure.ts'

type Vertex = { p: V; n: V; surface: number; indices: Map<number, number> }

// The baked barrel has triangles several metres long. Refine only on
// damage and split indices between panels. All three vertices of a face
// must follow the same piece, including in the shadow pass.
function refine(source: BufferGeometry, shell: Shell) {
  const { position, normal, surface } = source.attributes
  const vertices: Vertex[] = []
  const points: number[] = [],
    normals: number[] = [],
    materials: number[] = [],
    indices: number[] = []
  const panels: (Panel | undefined)[] = []
  const vertex = (p: V, n: V, surface: number): Vertex => ({ p, n, surface, indices: new Map() })
  for (let i = 0; i < position.count; i++)
    vertices.push(
      vertex(
        new V().fromBufferAttribute(position, i),
        new V().fromBufferAttribute(normal, i),
        surface.getX(i),
      ),
    )
  const { scale } = shell.body
  const maxEdge = (0.52 * scale) ** 2
  const center = new V()
  function triangle(a: Vertex, b: Vertex, c: Vertex) {
    const ab = a.p.distanceToSquared(b.p),
      bc = b.p.distanceToSquared(c.p),
      ca = c.p.distanceToSquared(a.p)
    if (Math.max(ab, bc, ca) > maxEdge) {
      if (bc >= ca && bc > ab) [a, b, c] = [b, c, a]
      else if (ca > ab) [a, b, c] = [c, a, b]
      const mid = vertex(a.p.clone().lerp(b.p, 0.5), a.n.clone().lerp(b.n, 0.5).normalize(), a.surface)
      triangle(a, mid, c)
      triangle(mid, b, c)
      return
    }
    center.copy(a.p).add(b.p).add(c.p).divideScalar(3)
    const { row, sector } = shell.coordinates(center.x, center.y, center.z)
    // Follow the triangle edges around the nominal bay boundary. Vary the
    // path slightly across frames instead of leaving a laser-straight cut.
    const ripple = (center.x * 4.1 - center.y * 5.3 + center.z * 2.7) / scale
    const panel =
      a.surface === 32
        ? undefined
        : shell.cell(
            Math.round(row + 0.17 * Math.sin(ripple)),
            Math.round(sector + 0.14 * Math.cos(1.7 * ripple)),
          )
    const key = panel?.index ?? -1
    for (const v of [a, b, c]) {
      let index = v.indices.get(key)
      if (index === undefined) {
        index = panels.length
        v.indices.set(key, index)
        points.push(v.p.x, v.p.y, v.p.z)
        normals.push(v.n.x, v.n.y, v.n.z)
        materials.push(v.surface)
        panels.push(panel)
      }
      indices.push(index)
    }
  }
  const index = source.index!.array
  for (let i = 0; i < index.length; i += 3)
    triangle(vertices[index[i]], vertices[index[i + 1]], vertices[index[i + 2]])

  // A simple floor and transverse frame webs inside the otherwise empty
  // transport shell. The floor stays with the beam when the roof is lost.
  if (scale >= 1) {
    const quad = (a: V, b: V, c: V, d: V, material: number) => {
      const n = b.clone().sub(a).cross(c.clone().sub(a)).normalize()
      const v = [a, b, c, d].map((p) => vertex(p, n, material))
      triangle(v[0], v[1], v[2])
      triangle(v[0], v[2], v[3])
    }
    for (let row = 0; row < shell.rows; row++) {
      const start = shell.start + row * shell.pitch,
        end = start + shell.pitch
      const deck = (z: number, side: number) => {
        const { y, rx, ry } = profile(z, shell.model)
        return new V(side * rx * 0.88, y - ry * 0.2, z)
      }
      quad(deck(start, -1), deck(end, -1), deck(end, 1), deck(start, 1), 32)
      const z = (start + end) / 2
      const { y, rx, ry } = profile(z, shell.model)
      const rim = (i: number, radius: number) => {
        const a = (i * Math.PI) / 12
        return new V(rx * radius * Math.sin(a), y + ry * radius * Math.cos(a), z)
      }
      for (let i = 0; i < 24; i++) quad(rim(i, 0.86), rim(i, 0.96), rim(i + 1, 0.96), rim(i + 1, 0.86), 33)
    }
  }
  const geometry = new BufferGeometry()
  geometry.setAttribute('position', new BufferAttribute(new Float32Array(points), 3))
  geometry.setAttribute('normal', new BufferAttribute(new Float32Array(normals), 3))
  geometry.setAttribute('surface', new BufferAttribute(new Float32Array(materials), 1))
  geometry.setIndex(indices)
  return { geometry, panels }
}

// Templates contain only rest-space data. All instances, including
// aircraft parked on the runway, keep their own geometry and motion.
const templates = new WeakMap<BufferGeometry, ReturnType<typeof template>>()
function template(source: BufferGeometry, shell: Shell, bind: (g: BufferGeometry) => void) {
  const { geometry, panels } = refine(source, shell)
  bind(geometry)
  const { position, frame, edgeDistance } = geometry.attributes
  const scale = shell.body.scale
  // Bilinear interpolation over neighbouring bays keeps unbroken skin
  // continuous. Only split vertices along a tear when their panel leaves.
  const bindings = panels.map((panel, i) => {
    const p = new V().fromBufferAttribute(position, i)
    const { row, sector } = shell.coordinates(p.x, p.y, p.z)
    const r = Math.floor(row),
      s = Math.floor(sector)
    const u = sector - s,
      v = row - r
    const samples = [
      shell.cell(r, s).index,
      shell.cell(r, s + 1).index,
      shell.cell(r + 1, s).index,
      shell.cell(r + 1, s + 1).index,
    ]
    const weights = [(1 - u) * (1 - v), u * (1 - v), (1 - u) * v, u * v]
    const joint = shell.joints.findIndex(
      (j) => j.b.kind === 'hull' && j.b.index === frame.getW(i) && frame.getX(i) !== frame.getY(i),
    )
    const link = (p.x >= 0 ? 2 : 0) + (joint >= 0 && p.y >= shell.joints[joint].center.y ? 1 : 0)
    const edge = 1 - smooth(0, 0.76, edgeDistance.getX(i) / scale)
    const wrinkle = Math.sin((p.z * 8.7 + 3.2 * p.x + 5 * p.y) / scale)
    return {
      p,
      panel: panel?.index ?? -1,
      samples,
      weights,
      joint,
      link,
      edge,
      wrinkle,
      blend: frame.getZ(i),
    }
  })
  return { geometry, bindings }
}

export function prepareSkin(source: BufferGeometry, shell: Shell, bind: (g: BufferGeometry) => void) {
  if (!templates.has(source)) templates.set(source, template(source, shell, bind))
  return templates.get(source)!
}

export function tornSkin(source: BufferGeometry, shell: Shell, bind: (g: BufferGeometry) => void) {
  const rest = prepareSkin(source, shell, bind)
  const { bindings } = rest
  const geometry = rest.geometry.clone()
  const { frame, crumple } = geometry.attributes
  const { scale } = shell.body
  const loose = new Map<Section, number[]>()
  let revision = -1,
    wear = -1
  const delta = new V()
  function update(pose: (s: Section) => Matrix4) {
    const strain = shell.joints.reduce((n, j) => n + j.strain, 0)
    const changed = revision !== shell.revision || strain !== wear
    if (!changed && !loose.size) return
    if (changed) {
      loose.clear()
      for (let i = 0; i < bindings.length; i++) {
        const { p, samples, weights, edge, wrinkle, blend } = bindings[i]
        const panel = shell.panels[bindings[i].panel]
        if (panel?.loose) {
          if (!loose.has(panel.loose)) loose.set(panel.loose, [])
          loose.get(panel.loose)!.push(i)
          continue
        }
        // A failed longeron opens only its side of the joint.
        const joint = shell.joints[bindings[i].joint]
        const split = joint && !joint.broken ? smooth(0.72, 1, joint.links[bindings[i].link].wear) : 0
        frame.setZ(i, blend * (1 - split))
        delta.setScalar(0)
        let damage = 0,
          lip = 0
        for (let j = 0; j < 4; j++) {
          const neighbor = shell.panels[samples[j]]
          delta.addScaledVector(neighbor.shift, weights[j])
          damage += neighbor.strain * weights[j]
          if (neighbor.loose) lip += weights[j]
        }
        const free = joint?.broken ? 1 : split
        delta.multiplyScalar((1 + 0.21 * damage * wrinkle) * (1 - edge * (1 - free)))
        if (!panel) delta.multiplyScalar(0.26)
        else if (lip) {
          const curl = lip * (0.56 + 0.42 * wrinkle)
          delta.x += curl * (panel.at.x - panel.skin.x)
          delta.y += curl * (panel.at.y - panel.skin.y)
          delta.z += lip * scale * wrinkle * 0.22
        }
        delta.z += edge * split * scale * (0.13 + 0.08 * wrinkle) * Math.sign(shell.body.center.z - p.z)
        crumple.setXYZW(i, delta.x, delta.y, delta.z, Math.max(damage, edge * split))
      }
      revision = shell.revision
      wear = strain
      frame.needsUpdate = true
    }
    for (const [piece, vertices] of loose) {
      const transform = pose(piece)
      for (const i of vertices) {
        const { p, panel, wrinkle } = bindings[i]
        delta
          .copy(p)
          .addScaledVector(shell.panels[panel].shift, 1 + 0.18 * wrinkle)
          .applyMatrix4(transform)
          .sub(p)
        crumple.setXYZW(i, delta.x, delta.y, delta.z, -1)
      }
    }
    crumple.needsUpdate = true
  }
  return { geometry, shell, update }
}
