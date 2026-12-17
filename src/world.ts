import { Vector3 as V } from 'three'
import basins from './lakes.json'
export const rad = Math.PI / 180,
  tile = 6855,
  runwaySurface = 0.14 // Pavement above the terrain mesh, in metres.
export const clamp = (x: number, a = 0, b = 1) => Math.min(b, Math.max(a, x))
export const smooth = (a: number, b: number, v: number) => {
  const t = clamp((v - a) / (b - a))
  return t * t * (3 - 2 * t)
}
export const heading = (a: number) => (((a / rad) % 360) + 360) % 360
// Keep half-degree headings consistent after quaternion round trips.
export const formatHeading = (d: number) => String(Math.round(d + 1e-8) % 360).padStart(3, '0')
export class Field {
  s: number
  c: number
  constructor(
    public id: string,
    public name: string,
    public x: number,
    public z: number,
    public course: number,
    public length: number,
    public width: number,
    public base: number,
    public ends: [string, string],
  ) {
    this.s = Math.sin(course * rad)
    this.c = Math.cos(course * rad)
  }
  along(x: number, z: number) {
    return (x - this.x) * this.s - (z - this.z) * this.c
  }
  across(x: number, z: number) {
    return (x - this.x) * this.c + (z - this.z) * this.s
  }
  get alpine() {
    return this.id === 'LFLJ'
  }
  elevation(d: number) {
    if (!this.alpine) return this.base
    // Shallow threshold, steep middle section and a rounded crest onto the apron.
    const ramp = (t: number) => (t < 0 ? 0 : t < 40 ? (t * t) / 80 : t - 20)
    return this.base + 0.125 * ramp(d + 40) + 0.061 * ramp(d - 112) - 0.186 * ramp(d - 382)
  }
  grade(d: number) {
    return (this.elevation(d + 1) - this.elevation(d - 1)) / 2
  }
  at(d: number, r = 0, h = 0) {
    return new V(this.x + d * this.s + r * this.c, this.elevation(d) + h, this.z - d * this.c + r * this.s)
  }
  weight(d: number, r: number) {
    if (this.alpine) {
      const width = 30 + smooth(325, 425, d) * 55
      return (1 - smooth(width, width + 65, Math.abs(r))) * smooth(-65, -5, d) * (1 - smooth(560, 635, d))
    }
    return (
      (1 - smooth(160, 250, Math.abs(r + 155))) * smooth(-160, -45, d) * (1 - smooth(2080, 2300, d)) +
      (1 - smooth(60, 145, r)) * smooth(0, 5, r) * smooth(-160, -45, d) * (1 - smooth(2080, 2300, d))
    )
  }
}
// Local tangent approximation to the Web Mercator tile grid. +X east, +Z south.
export const J = new Field('LFLJ', 'Courchevel', 127, -90, 224.5, 537, 40, 1942, ['22', '04'])
export const B = new Field(
  'LFLB',
  'Chambéry',
  (-8.8125 + 432 / 2080) * tile,
  (-4.125 + 181 / 2080) * tile,
  176.7,
  2020,
  45,
  236,
  ['18', '36'],
)
export const fields = [J, B]
export const nearest = (x: number, z: number) => (Math.hypot(x, z) < Math.hypot(x - B.x, z - B.z) ? J : B)

// The renderer and collision queries bilinearly sample the same cell centres.
// Index by terrain tile so the common dry height query needn't scan all lakes.
const cell = tile / 256
export const lakes = basins.map(([x0, z0, x1, z1, level]) => ({
  // One dry cell around each patch for filtering at its outer edge.
  x: (x0 - 1) * cell - 12.5 * tile,
  z: (z0 - 1) * cell - 8 * tile,
  width: (x1 - x0 + 2) * cell,
  depth: (z1 - z0 + 2) * cell,
  level,
  cols: x1 - x0 + 2,
  rows: z1 - z0 + 2,
  mask: new Uint8Array((x1 - x0 + 2) * (z1 - z0 + 2)),
}))
type Lake = (typeof lakes)[number]
const byTile: Lake[][] = Array.from({ length: 16 * 12 }, () => [])
for (const [i, [x0, z0, x1, z1]] of basins.entries())
  for (let z = z0 >> 8; z <= (z1 - 1) >> 8; z++)
    for (let x = x0 >> 8; x <= (x1 - 1) >> 8; x++) byTile[z * 16 + x].push(lakes[i])

export function waterAt(x: number, z: number) {
  const local = byTile[Math.floor(z / tile + 8) * 16 + Math.floor(x / tile + 12.5)]
  if (!local?.length) return
  for (const lake of local) {
    const u = (x - lake.x) / cell - 0.5,
      v = (z - lake.z) / cell - 0.5
    const { cols, rows, mask } = lake
    if (u < 0 || v < 0 || u >= cols - 1 || v >= rows - 1) continue
    const i = Math.floor(v) * cols + Math.floor(u),
      a = u % 1,
      b = v % 1
    const wet =
      (mask[i] * (1 - a) + mask[i + 1] * a) * (1 - b) +
      (mask[i + cols] * (1 - a) + mask[i + cols + 1] * a) * b
    if (wet >= 127.5) return lake
  }
}

// Travelling deep-water waves. The mesh uses these same wave vectors,
// amplitudes (m) and angular frequencies (rad/s) at simulation time.
export const waves = [
  [0.21, -0.32, 0.095],
  [-0.57, 0.14, 0.052],
  [0.48, 0.89, 0.032],
  [1.35, -0.66, 0.015],
].map(([kx, kz, amplitude]) => ({ kx, kz, amplitude, omega: Math.sqrt(9.81 * Math.hypot(kx, kz)) }))
export function waveHeight(x: number, z: number, time: number, motion?: V) {
  let h = 0
  if (motion) motion.setScalar(0)
  for (const w of waves) {
    const phase = w.kx * x + w.kz * z - w.omega * time
    h += w.amplitude * Math.sin(phase)
    if (motion) motion.y -= w.omega * w.amplitude * Math.cos(phase)
  }
  return h
}

let data: Int16Array
export function loadDEM(buffer: ArrayBufferLike) {
  data = new Int16Array(buffer)
}
export function height(x: number, z: number, time?: number) {
  const lake = waterAt(x, z)
  if (lake) return lake.level + (time === undefined ? 0 : waveHeight(x, z, time))
  return terrainHeight(x, z)
}
export function terrainHeight(x: number, z: number) {
  const u = clamp((x / tile + 12.5) * 256 - 0.5, 0, 4094.999),
    v = clamp((z / tile + 8) * 256 - 0.5, 0, 3070.999)
  const i = (u | 0) + (v | 0) * 4096,
    a = u % 1,
    b = v % 1
  let h =
    (data[i] * (1 - a) + data[i + 1] * a) * (1 - b) + (data[i + 4096] * (1 - a) + data[i + 4097] * a) * b
  if ((Math.abs(x) < 950 && Math.abs(z) < 950) || (Math.abs(x - B.x) < 700 && Math.abs(z - B.z) < 2500)) {
    const field = x < -30000 ? B : J,
      d = field.along(x, z),
      r = field.across(x, z)
    h += (field.elevation(d) - h) * clamp(field.weight(d, r))
  }
  return h
}
export function groundNormal(x: number, z: number) {
  return new V(height(x - 1, z) - height(x + 1, z), 2, height(x, z - 1) - height(x, z + 1)).normalize()
}
export function boundary(x: number, z: number) {
  return Math.min(x + 12.5 * tile, 3.5 * tile - x, z + 8 * tile, 4 * tile - z)
}

let land: Uint8Array
export function loadLand(buffer: ArrayBufferLike) {
  land = new Uint8Array(buffer)
  for (const [i, [x0, z0, x1, z1]] of basins.entries()) {
    const { mask, cols } = lakes[i]
    for (let z = z0; z < z1; z++)
      for (let x = x0; x < x1; x++) mask[(z - z0 + 1) * cols + x - x0 + 1] = landCode(x, z) === 3 ? 255 : 0
  }
}
function landCode(ix: number, iz: number) {
  return (land[iz * 1024 + (ix >> 2)] >> ((ix & 3) * 2)) & 3
}
export type Surface = 'pavement' | 'grass' | 'rock' | 'woodland' | 'water' | 'structure'
export function surfaceAt(x: number, z: number, normalY = 1): Surface {
  const field = nearest(x, z)
  const d = field.along(x, z),
    r = field.across(x, z)
  if (field === J && d > 428 && d < 550 && Math.abs(r) < 74) return 'pavement'
  if (d >= 0 && d <= field.length) {
    if (Math.abs(r) <= field.width * 0.5 + 1) return 'pavement'
    if (
      field === B &&
      r < 0 &&
      ((r > -310 && r < -148 && Math.abs(d - 788) < 372) ||
        (Math.abs(r + 148) < 11.5 && Math.abs(d - 916) < 820) ||
        (r > -150 && Math.min(Math.abs(d - 113), Math.abs(d - 710), Math.abs(d - 1723)) < 12))
    )
      return 'pavement'
    if (Math.abs(r) < field.width * 0.5 + 15) return 'grass'
  }
  const ix = clamp(Math.floor((x / tile + 12.5) * 256), 0, 4095)
  const iz = clamp(Math.floor((z / tile + 8) * 256), 0, 3071)
  const code = landCode(ix, iz)
  if (waterAt(x, z)) return 'water'
  if (code === 1 || normalY < 0.765) return 'rock'
  return code === 2 ? 'woodland' : 'grass'
}
