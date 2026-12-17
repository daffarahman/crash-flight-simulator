import { Vector3 as V } from 'three'
export const rad = Math.PI / 180,
  tile = 6855
export const clamp = (x: number, a = 0, b = 1) => Math.min(b, Math.max(a, x))
export const smooth = (a: number, b: number, v: number) => {
  const t = clamp((v - a) / (b - a))
  return t * t * (3 - 2 * t)
}
export const heading = (a: number) => (((a / rad) % 360) + 360) % 360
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
export const J = new Field('LFLJ', 'Courchevel', 127, -90, 224.5, 537, 40, 1942)
export const B = new Field(
  'LFLB',
  'Chambéry',
  (-8.8125 + 432 / 2080) * tile,
  (-4.125 + 181 / 2080) * tile,
  176.7,
  2020,
  45,
  236,
)
export const fields = [J, B]
export const nearest = (x: number, z: number) => (Math.hypot(x, z) < Math.hypot(x - B.x, z - B.z) ? J : B)
let data: Int16Array
export function loadDEM(buffer: ArrayBufferLike) {
  data = new Int16Array(buffer)
}
export function height(x: number, z: number) {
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
}
export type Surface = 'pavement' | 'grass' | 'rock' | 'woodland' | 'water' | 'structure'
export function surfaceAt(x: number, z: number, normalY = 1): Surface {
  const field = nearest(x, z)
  const d = field.along(x, z),
    r = field.across(x, z)
  if (d >= 0 && d <= field.length) {
    if (Math.abs(r) <= field.width * 0.5 + 1) return 'pavement'
    if (field === J && d > 426 && Math.abs(r) < 74) return 'pavement'
    if (
      field === B &&
      r < 0 &&
      ((Math.abs(r + 241) < 69 && Math.abs(d - 788) < 372) ||
        (Math.abs(r + 148) < 11.5 && Math.abs(d - 916) < 820) ||
        (r > -150 && Math.min(Math.abs(d - 113), Math.abs(d - 710), Math.abs(d - 1723)) < 12))
    )
      return 'pavement'
    if (Math.abs(r) < field.width * 0.5 + 15) return 'grass'
  }
  const ix = clamp(Math.floor((x / tile + 12.5) * 256), 0, 4095)
  const iz = clamp(Math.floor((z / tile + 8) * 256), 0, 3071)
  const code = (land[iz * 1024 + (ix >> 2)] >> ((ix & 3) * 2)) & 3
  if (code === 3) return 'water'
  if (code === 1 || normalY < 0.765) return 'rock'
  return code === 2 ? 'woodland' : 'grass'
}
