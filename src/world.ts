import { Vector3 as V } from 'three'
import { airfields, atlantic, inCanaries, islandAt, layouts, type IslandKey } from './canaries'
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
    public island?: IslandKey,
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
    if (this.island) {
      const end = this === parallel ? 8 : airfields[this.island].end
      return this.base + (end - this.base) * clamp(d / this.length)
    }
    if (this === S) {
      // Cubic fit to the swissALTI3D centreline, sampled every 50 metres.
      const km = clamp(d, 0, this.length) / 1000
      return this.base + km * (-6.033 + km * (-0.546 + km * 0.695))
    }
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
    if (this.island) {
      const { taxi, stands } = layouts[this.island]
      const apron =
        smooth(stands[0] - 320, stands[0] - 70, d) * (1 - smooth(stands[1] + 70, stands[1] + 320, d))
      const side = Math.sign(taxi[2])
      const reach = Math.abs(taxi[2]) + 35 + apron * (Math.abs(stands[2] - taxi[2]) + 30)
      // Grade the full strip between Gando's two parallel runways.
      const inside = this.island === 'gclp' && (this === parallel ? r < 0 : r > 0)
      const width = inside ? 150 : this === parallel ? 57 : r * side > 0 ? reach : this.width + 20
      return (
        smooth(-110, -28, d) *
        (1 - smooth(this.length + 28, this.length + 110, d)) *
        (1 - smooth(width, width + 95, Math.abs(r)))
      )
    }
    if (this === S)
      return (
        smooth(-70, -10, d) * (1 - smooth(1850, 1920, d)) * smooth(-220, -150, r) * (1 - smooth(110, 160, r))
      )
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
// Separate local grids. The offset keeps the two regions outside each other's
// view and collision range. Swiss LV95 E 2787500, N 1156500 is (engadinX, 0).
export const engadinX = 90000,
  engadinSize = 61440
export const inEngadin = (x: number) => x > engadinX / 2
export const S = new Field('LSZS', 'Samedan', engadinX - 357, 732, 27.46, 1840, 40, 1707.64, ['03', '21'])
function islandField(key: IslandKey, name: string, ends: [string, string]) {
  const { x, z, course, length, width, base } = airfields[key]
  return new Field(key.toUpperCase(), name, x, z, course, length, width, base, ends, key)
}
export const granCanaria = islandField('gclp', 'Gran Canaria', ['03L', '21R'])
export const losRodeos = islandField('gcxo', 'Tenerife North', ['12', '30'])
export const canaryFields = [
  granCanaria,
  losRodeos,
  islandField('gcts', 'Tenerife South', ['07', '25']),
  islandField('gcfv', 'Fuerteventura', ['01', '19']),
  islandField('gcrr', 'Lanzarote', ['03', '21']),
  islandField('gcla', 'La Palma', ['36', '18']),
  islandField('gcgm', 'La Gomera', ['09', '27']),
  islandField('gchi', 'El Hierro', ['16', '34']),
  islandField('gclb', 'El Berriel', ['07', '25']),
]
// The second runway shares Gando's terminal, chart and scenery.
export const parallel = new Field(
  'GCLP',
  granCanaria.name,
  41590.96,
  311798.95,
  granCanaria.course,
  3099,
  45,
  21,
  ['03R', '21L'],
  'gclp',
)
export const fields = [B, J, S, ...canaryFields]
export const frenchFields = [J, B]
const swissFields = [S]
export const fieldsAt = (x: number, z: number) =>
  inCanaries(z) ? canaryFields : inEngadin(x) ? swissFields : frenchFields
export const regionKey = (p: { x: number; z: number }) =>
  inCanaries(p.z) ? 'canaries' : inEngadin(p.x) ? 'engadin' : 'region'
export const regionName = (p: { x: number; z: number }) =>
  ({ canaries: 'Canary Islands', engadin: 'Engadin', region: 'French Alps' })[regionKey(p)]
export function nearest(x: number, z: number) {
  if (!inCanaries(z)) return inEngadin(x) ? S : Math.hypot(x, z) < Math.hypot(x - B.x, z - B.z) ? J : B
  let best = granCanaria,
    distance = Infinity
  for (const f of canaryFields) {
    const d = (f.x - x) ** 2 + (f.z - z) ** 2
    if (d < distance) {
      best = f
      distance = d
    }
  }
  return best === granCanaria && best.across(x, z) > 105 ? parallel : best
}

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

function swissIndex(x: number, z: number) {
  return (
    clamp(Math.floor(z / 30 + 1024), 0, 2047) * 2048 + clamp(Math.floor((x - engadinX) / 30 + 1024), 0, 2047)
  )
}
function swissSurface(i: number) {
  return (swissLand[i >> 2] >> ((i & 3) * 2)) & 3
}
export function waterAt(x: number, z: number) {
  if (inCanaries(z)) return islandHeight(x, z) <= 0 ? atlantic : undefined
  if (inEngadin(x)) {
    const i = swissIndex(x, z)
    return swissSurface(i) === 3 ? { level: mountains[i] } : undefined
  }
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
let mountains: Int16Array, valley: Int16Array, swissLand: Uint8Array
export function loadEngadin(buffer: ArrayBufferLike) {
  mountains = new Int16Array(buffer, 0, 2048 ** 2)
  valley = new Int16Array(buffer, mountains.byteLength, 1000 ** 2)
  swissLand = new Uint8Array(buffer, mountains.byteLength + valley.byteLength, 2048 ** 2 / 4)
}
export function height(x: number, z: number, time?: number) {
  if (inCanaries(z)) {
    const h = islandHeight(x, z)
    return h > 0 ? h : time === undefined ? 0 : waveHeight(x, z, time)
  }
  const lake = waterAt(x, z)
  if (lake) return lake.level + (time === undefined ? 0 : waveHeight(x, z, time))
  return terrainHeight(x, z)
}
function sample(grid: Int16Array, cols: number, u: number, v: number) {
  const i = (u | 0) + (v | 0) * cols,
    a = u % 1,
    b = v % 1
  return (
    (grid[i] * (1 - a) + grid[i + 1] * a) * (1 - b) + (grid[i + cols] * (1 - a) + grid[i + cols + 1] * a) * b
  )
}
function swissHeight(x: number, z: number) {
  const dx = x - engadinX
  const edge = Math.max(Math.abs(dx), Math.abs(z))
  let h = sample(mountains, 2048, clamp(dx / 30 + 1023.5, 0, 2046.999), clamp(z / 30 + 1023.5, 0, 2046.999))
  if (edge >= 2495) return h
  const fine = sample(valley, 1000, dx / 5 + 499.5, z / 5 + 499.5) / 10
  h = fine + (h - fine) * smooth(2200, 2495, edge)
  const d = S.along(x, z)
  return h + (S.elevation(d) - h) * S.weight(d, S.across(x, z))
}
function islandHeight(x: number, z: number) {
  const grid = islandAt(x, z)
  if (!grid) return -8
  const h = sample(grid.heights, grid.cols, (x - grid.x) / 40 - 0.5, (z - grid.z) / 40 - 0.5)
  for (const airport of canaryFields) {
    if (Math.abs(x - airport.x) > 4000 || Math.abs(z - airport.z) > 4000) continue
    const d = airport.along(x, z),
      r = airport.across(x, z)
    const primary = h + (airport.elevation(d) - h) * airport.weight(d, r)
    if (airport !== granCanaria || r <= 60) return primary
    const d2 = parallel.along(x, z)
    const secondary = h + (parallel.elevation(d2) - h) * parallel.weight(d2, parallel.across(x, z))
    return primary + (secondary - primary) * smooth(60, 155, r)
  }
  return h
}
export function terrainHeight(x: number, z: number) {
  if (inCanaries(z)) return islandHeight(x, z)
  if (inEngadin(x)) return swissHeight(x, z)
  const u = clamp((x / tile + 12.5) * 256 - 0.5, 0, 4094.999),
    v = clamp((z / tile + 8) * 256 - 0.5, 0, 3070.999)
  let h = sample(data, 4096, u, v)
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
  if (inCanaries(z))
    return Math.min(
      x - atlantic.x,
      atlantic.x + atlantic.width - x,
      z - atlantic.z,
      atlantic.z + atlantic.depth - z,
    )
  if (inEngadin(x)) return engadinSize / 2 - Math.max(Math.abs(x - engadinX), Math.abs(z))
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
  if (field.island) {
    if (waterAt(x, z)) return 'water'
    const {
      taxi: [a, b, t],
      stands: [u, v, p],
    } = layouts[field.island]
    if (
      d >= 0 &&
      d <= field.length &&
      (Math.abs(r) <= field.width / 2 + 1 ||
        (field !== parallel &&
          ((d >= a - 60 && d <= b + 60 && Math.abs(r - t) < 20) ||
            (d >= u - 60 && d <= v + 60 && Math.abs(r - (t + p) / 2) < Math.abs(p - t) / 2 + 42) ||
            (Math.min(Math.abs(d - a), Math.abs(d - b)) < 18 && Math.abs(r - t / 2) < Math.abs(t / 2) + 20))))
    )
      return 'pavement'
    const grid = islandAt(x, z)!
    const code = grid.surfaces[Math.floor((z - grid.z) / 40) * grid.cols + Math.floor((x - grid.x) / 40)]
    if (normalY < 0.765 || code === 1) return 'rock'
    return code === 2 ? 'woodland' : 'grass'
  }
  if (field === J && d > 428 && d < 550 && Math.abs(r) < 74) return 'pavement'
  if (field === S) {
    if (
      d >= 0 &&
      d <= S.length &&
      (Math.abs(r) <= 20 ||
        (d >= 330 && d <= 502 && r >= -143 && r <= -68) ||
        (Math.abs(d - 341) < 7 && r >= -105 && r < 0) ||
        (r > 0 &&
          r <= 102 &&
          ((r >= 90 && d >= 88 && d <= 1780) ||
            Math.min(Math.abs(d - 49), Math.abs(d - 341), Math.abs(d - 940), Math.abs(d - 1750)) < 7)))
    )
      return 'pavement'
    const code = swissSurface(swissIndex(x, z))
    if (code === 3) return 'water'
    if (normalY < 0.765 || code === 1) return 'rock'
    return code === 2 ? 'woodland' : 'grass'
  }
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
