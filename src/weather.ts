// Altitudes are metres above sea level. Density is a percentage, with the
// original scattered cloud field at the midpoint.
export const defaultClouds = { density: 50, base: 3000, top: 5000 }
export type CloudLayer = typeof defaultClouds
export const cloudCeiling = 12000
export const altitudeStep = 100

export function readClouds(saved?: Partial<CloudLayer> | null): CloudLayer {
  const { density, base, top } = saved ?? {}
  const layer = { ...defaultClouds }
  if (typeof density === 'number' && Number.isInteger(density) && density >= 0 && density <= 100)
    layer.density = density
  if (
    typeof base === 'number' &&
    typeof top === 'number' &&
    base >= 0 &&
    top <= cloudCeiling &&
    base < top &&
    base % altitudeStep === 0 &&
    top % altitudeStep === 0
  ) {
    layer.base = base
    layer.top = top
  }
  return layer
}

// Push the opposite edge along when dragging past it, keeping a nonzero thickness.
export function adjustClouds(layer: CloudLayer, key: keyof CloudLayer, value: number): CloudLayer {
  const next = { ...layer, [key]: value }
  if (key === 'base') next.top = Math.max(next.top, value + altitudeStep)
  if (key === 'top') next.base = Math.min(next.base, value - altitudeStep)
  return next
}
