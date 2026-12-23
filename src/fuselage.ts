import type { Model } from './aircraft.ts'
import { clamp } from './world.ts'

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
// Raised forward deck and tapered rear pressure shell of the 747.
const ambaing = [
  [-30.74, 0, 0.32, 0.38],
  [-28, 0, 1.75, 1.9],
  [-25, 0.73, 2.48, 3.42],
  [-20, 0.6, 3.11, 3.93],
  [-14, 0.54, 3.26, 3.87],
  [-8, 0.13, 3.38, 3.5],
  [14, 0.14, 3.26, 3.48],
  [21, 0.8, 3.17, 2.94],
  [27, 1.38, 2.5, 2.36],
  [32, 2.04, 1.56, 1.72],
  [38, 2.69, 0.35, 0.85],
]
const light = [
  [-1.02, -0.17, 0.53, 0.52],
  [-0.45, 0, 0.55, 0.7],
  [0.67, 0, 0.55, 0.68],
  [1.55, -0.15, 0.48, 0.45],
  [3.84, -0.04, 0.22, 0.35],
  [5.78, 0.06, 0.12, 0.15],
]
export function profile(z: number, model: Model) {
  const table = model === '747' ? ambaing : model === '330' ? jet : light
  let i = 1
  while (i < table.length - 1 && z > table[i][0]) i++
  const a = table[i - 1],
    b = table[i]
  const t = clamp((z - a[0]) / (b[0] - a[0]))
  return { y: a[1] + t * (b[1] - a[1]), rx: a[2] + t * (b[2] - a[2]), ry: a[3] + t * (b[3] - a[3]) }
}
