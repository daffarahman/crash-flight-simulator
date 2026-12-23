import data from './canary-grid.json'

// UTM zone 28N. X = E - 420000, Z = 3400000 - N. Separate the
// archipelago from both Alpine grids in Z so X stays close to zero.
export const inCanaries = (z: number) => z > 50000
export const atlantic = { x: -300000, z: 80000, width: 600000, depth: 320000, level: 0 }
// The aircraft silhouette uses bit 0. Reserve bit 1 for dry land.
export const islandStencil = 2
export const islandPhotos: Record<string, number[]> = {
  ...data.islands,
  lasPalmas: [28000, 284000, 16000, 16000],
}
export const airfields = data.fields
export type IslandKey = keyof typeof airfields
export const islandKeys = Object.keys(airfields) as IslandKey[]
for (const key of islandKeys) islandPhotos[key] = airfields[key].photo

const step = 40
export const islands = Object.entries(data.islands).map(([name, [x, z, width, depth]]) => ({
  name,
  x,
  z,
  width,
  depth,
  cols: width / step,
  rows: depth / step,
  heights: new Int16Array(0),
  surfaces: new Uint8Array(0),
}))

// The sparse file contains one interval per row. Store a shallow seabed
// outside the coast so the terrain triangles intersect the ocean surface.
export function loadCanaries(buffer: ArrayBufferLike) {
  const words = new Uint16Array(buffer)
  let cursor = 0
  for (const island of islands) {
    const { cols, rows } = island
    island.heights = new Int16Array(cols * rows).fill(-8)
    island.surfaces = new Uint8Array(cols * rows)
    for (let j = 0; j < rows; j++) {
      const start = words[cursor++],
        count = words[cursor++]
      if (start + count > cols) throw new Error('Invalid island row')
      for (let i = j * cols + start, end = i + count; i < end; i++) {
        const word = words[cursor++]
        if (word) {
          island.heights[i] = word & 4095
          island.surfaces[i] = word >> 12
        }
      }
    }
  }
  if (cursor !== words.length) throw new Error('Invalid Canary Islands grid')
}

export function islandAt(x: number, z: number) {
  for (const island of islands) {
    if (
      x >= island.x + step &&
      x < island.x + island.width - step &&
      z >= island.z + step &&
      z < island.z + island.depth - step
    )
      return island
  }
}

// Locations read from the PNOA strips in metres along and to the right of
// the runway. Each apron extends from its taxi lane towards the terminal.
export type Layout = {
  taxi: [number, number, number]
  stands: [number, number, number]
}
export const layouts: Record<IslandKey, Layout> = {
  gclp: { taxi: [420, 2460, -191], stands: [690, 2250, -372] },
  gcxo: { taxi: [410, 2650, -123], stands: [663, 1160, -238] },
  gcts: { taxi: [390, 2610, -200], stands: [440, 1510, -342] },
  gcfv: { taxi: [560, 2870, -191], stands: [1230, 2420, -350] },
  gcrr: { taxi: [720, 2090, -188], stands: [1590, 2020, -358] },
  gcla: { taxi: [370, 900, 110], stands: [420, 810, 181] },
  gcgm: { taxi: [870, 1095, -48], stands: [955, 1040, -84] },
  gchi: { taxi: [738, 813, -40], stands: [701, 857, -78] },
  gclb: { taxi: [85, 154, -65], stands: [110, 158, -143] },
}
