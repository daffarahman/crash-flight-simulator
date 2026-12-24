import geometry from './jetGeometry.json'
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
// The 380 carries both decks almost all the way to the tail taper.
const doubleDeck = [
  [-28.75, -1.06, 0.24, 0.24],
  [-26, -0.57, 1.88, 2.13],
  [-24, 0, 2.58, 3.13],
  [-21, 0.42, 3.23, 3.84],
  [-17, 0.7, 3.56, 4.22],
  [-7, 0.36, 3.58, 4.6],
  [12, 0.37, 3.58, 4.59],
  [17, 0.7, 3.57, 4.24],
  [24, 1.18, 3.47, 3.74],
  [29, 1.45, 2.98, 3.05],
  [34, 1.85, 1.91, 2.06],
  [38, 2.13, 1.24, 1.4],
  [41.55, 2.38, 0.16, 0.7],
]
const narrowBody = [
  [-23.05, -0.8, 0.18, 0.22],
  [-22, -0.68, 0.94, 0.84],
  [-20, -0.1, 1.62, 1.68],
  [-17, 0.18, 1.87, 2.01],
  [13, 0.16, 1.87, 2.03],
  [17, 0.35, 1.65, 1.58],
  [21, 0.56, 1.02, 0.99],
  [24.2, 0.7, 0.36, 0.38],
]
const light = [
  [-1.02, -0.17, 0.53, 0.52],
  [-0.45, 0, 0.55, 0.7],
  [0.67, 0, 0.55, 0.68],
  [1.55, -0.15, 0.48, 0.45],
  [3.84, -0.04, 0.22, 0.35],
  [5.78, 0.06, 0.12, 0.15],
]
const profiles: Record<Model, number[][]> = {
  '757': narrowBody,
  '747': ambaing,
  '380': doubleDeck,
  '330': jet,
  '172': light,
  '10': geometry['10'].profile,
  '175': geometry['175'].profile,
  '320': geometry['320'].profile,
  '777': geometry['777'].profile,
  '787': geometry['787'].profile,
}
export function profile(z: number, model: Model) {
  const table = profiles[model]
  let i = 1
  while (i < table.length - 1 && z > table[i][0]) i++
  const a = table[i - 1],
    b = table[i]
  const t = clamp((z - a[0]) / (b[0] - a[0]))
  return { y: a[1] + t * (b[1] - a[1]), rx: a[2] + t * (b[2] - a[2]), ry: a[3] + t * (b[3] - a[3]) }
}
