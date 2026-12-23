import { useSyncExternalStore } from 'react'
import { Texture } from 'three'
import { aircraft, aircraftFile, models, starterModel, type Model } from './aircraft'
import { parseParts } from './plane'
import { preferences, savePreferences } from './preferences'
import { sim } from './sim'
import { airfields, islandKeys, islandPhotos, loadCanaries } from './canaries'
import { photos } from './terrain'
import { loadDEM, loadLand, loadEngadin, S, type Field } from './world'

declare const __FLIGHT_ASSETS__: Record<string, { size: number; hash: string; url: string }>
const files = __FLIGHT_ASSETS__
const url = (file: string) => new URL(files[file].url, location.origin).href
export const mb = (bytes: number) => (bytes / 1e6).toFixed(1) + ' MB'

const swiss = ['engadin', 'upperEngadin', 'lszs', 'lszs-south', 'lszs-north']
function pack(label: string, names: string[], model?: Model) {
  return {
    label,
    names,
    model,
    total: names.reduce((n, file) => n + files[file].size, 0),
    saved: 0,
    bytes: 0,
    error: '',
    loaded: false,
    busy: false,
  }
}

export const france = pack('French Alps', [
  'alps.bin',
  'land.bin',
  ...Object.keys(photos).map((key) => key + '.jpg'),
])
export const engadin = pack('Swiss Alps', ['engadin.bin', 'samedan.bin', ...swiss.map((key) => key + '.jpg')])
export const canaries = pack('Canary Islands', [
  'canaries.bin',
  'canaries.jpg',
  ...Object.keys(islandPhotos).map((k) => k + '.jpg'),
  ...islandKeys.flatMap((k) => [k + '-0.jpg', k + '-1.jpg']),
])
export type Pack = ReturnType<typeof pack>
export const aircraftPacks = Object.fromEntries(
  models.map((id) => {
    const file = aircraftFile(id)
    return [id, pack(aircraft[id].name, [file + '.json', file + '.bin'], id)]
  }),
) as Record<Model, Pack>
export const starter = aircraftPacks[starterModel]
export const offlinePacks = [engadin, starter]
export const packs = [
  engadin,
  france,
  canaries,
  starter,
  ...models.filter((id) => id !== starterModel).map((id) => aircraftPacks[id]),
]

export const mapPack = (field: Field) => (field.island ? canaries : field === S ? engadin : france)

export function sceneryPacks(field?: Field, other?: Field) {
  if (!field) return []
  const first = mapPack(field)
  return other && mapPack(other) !== first ? [first, mapPack(other)] : [first]
}

export function missingPack(maps: Pack[], obstacle?: Model) {
  const required = [aircraftPacks[sim.f.model], ...maps]
  if (obstacle) required.push(aircraftPacks[obstacle])
  return required.find((p) => !p.loaded && p.error) ?? required.find((p) => !p.loaded)
}

const subscribers = new Set<() => void>()
let scanning = true
let version = 0
function notify() {
  version++
  subscribers.forEach((fn) => fn())
}
function subscribe(fn: () => void) {
  subscribers.add(fn)
  return () => {
    subscribers.delete(fn)
  }
}
export function useDownloads() {
  useSyncExternalStore(subscribe, () => version)
  return !scanning
}

let storage: Cache | undefined
export function hasStorage() {
  return !!storage
}

async function scan() {
  const keys = new Set((await storage?.keys())?.map((key) => key.url))
  for (const p of packs) {
    p.saved = p.names.reduce((n, file) => n + (keys.has(url(file)) ? files[file].size : 0), 0)
  }
  notify()
}

const manualStarter = 'flight-manual-172'

export async function startDownloads() {
  // Don't offer a second download while the saved file list is being read.
  starter.busy = true
  notify()
  if (window.isSecureContext) {
    try {
      storage = await caches.open('flight-assets')
      await scan()
    } catch {
      // Online play still works without Cache Storage.
    }
  }
  scanning = false
  starter.busy = false
  let manual = false
  try {
    manual = !!storage && !!localStorage.getItem(manualStarter) && starter.saved < starter.total
  } catch {}
  if (!manual) void download(starter)
  notify()
}

async function verify(file: string, data: ArrayBuffer) {
  if (data.byteLength !== files[file].size) return false
  if (!crypto.subtle) return !window.isSecureContext
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', data))
  return Array.from(digest, (byte) => byte.toString(16).padStart(2, '0')).join('') === files[file].hash
}

async function read(file: string, progress: (n: number) => void) {
  const key = url(file)
  const cached = await storage?.match(key).catch(() => undefined)
  if (cached) {
    const data = await cached.arrayBuffer().catch(() => undefined)
    if (data && (await verify(file, data))) {
      progress(data.byteLength)
      return data
    }
    await storage?.delete(key).catch(() => false)
  }
  const response = await fetch(key, { cache: 'no-store', signal: AbortSignal.timeout?.(300000) })
  if (!response.ok) throw new Error(file + ' · HTTP ' + response.status)
  const reader = response.body?.getReader()
  if (!reader) throw new Error(file + ' is empty')
  // Fetch decodes Brotli before streaming. The catalog holds uncompressed sizes.
  const data = new ArrayBuffer(files[file].size)
  const bytes = new Uint8Array(data)
  let offset = 0
  for (;;) {
    const { value, done } = await reader.read()
    if (done) break
    if (offset + value.length > data.byteLength) {
      await reader.cancel()
      throw new Error(file + ' has an unexpected size')
    }
    bytes.set(value, offset)
    offset += value.length
    progress(value.length)
  }
  if (offset !== data.byteLength || !(await verify(file, data)))
    throw new Error(file + ' is incomplete or out of date')
  await storage?.put(key, new Response(data)).catch(() => {})
  return data
}

// The map charts reuse the same photo blobs even on memory-constrained GPUs.
const photosByName = new Map<string, string>()
export function photoURL(key: string) {
  return photosByName.get(key)
}
async function decode(key: string, data: ArrayBuffer) {
  if (sim.images[key] || (key === 'canaries' && photosByName.has(key))) return
  const image = new Image()
  image.src = URL.createObjectURL(new Blob([data], { type: 'image/jpeg' }))
  // The regional chart is only used in SVG. Let the browser decode it
  // when the map opens instead of retaining a full-size terrain texture.
  if (key === 'canaries') {
    photosByName.set(key, image.src)
    return
  }
  try {
    await image.decode()
    let pixels: HTMLCanvasElement | HTMLImageElement = image
    const memory = (navigator as Navigator & { deviceMemory?: number }).deviceMemory
    const compact =
      (memory && memory <= 4) || sim.quality < 1 || (sim.adaptive && matchMedia('(pointer: coarse)').matches)
    const strip = key.startsWith('gc') && key.includes('-')
    const limit = strip ? 1536 : key in islandPhotos ? 1024 : 2048
    const scale = limit / Math.max(image.width, image.height)
    if (compact && scale < 1) {
      const canvas = document.createElement('canvas')
      canvas.width = Math.round(image.width * scale)
      canvas.height = Math.round(image.height * scale)
      const ctx = canvas.getContext('2d')
      if (ctx) {
        ctx.drawImage(image, 0, 0, canvas.width, canvas.height)
        pixels = canvas
      }
    }
    if (
      key in airfields ||
      strip ||
      ['region', 'engadin', 'lflb', 'lflj', 'lszs', 'lszs-south', 'lszs-north'].includes(key)
    ) {
      photosByName.set(key, image.src)
    } else URL.revokeObjectURL(image.src)
    const texture = new Texture(pixels)
    texture.name = key
    texture.needsUpdate = true
    sim.images[key] = texture
  } catch (e) {
    URL.revokeObjectURL(image.src)
    throw e
  }
}

function prepare(p: Pack, buffers: Map<string, ArrayBuffer>) {
  const get = (name: string) => buffers.get(name)!
  if (p.model) {
    const meta = JSON.parse(new TextDecoder().decode(get(p.names[0])))
    sim.geos[p.model] = parseParts(meta, get(p.names[1]))
  } else if (p === canaries) {
    loadCanaries(get('canaries.bin'))
  } else if (p === france) {
    loadDEM(get('alps.bin'))
    loadLand(get('land.bin'))
  } else if (p === engadin) {
    loadEngadin(get('engadin.bin'))
    sim.buildings = new Float32Array(get('samedan.bin'))
  }
  p.loaded = true
}

export async function download(p: Pack, forPlay = true) {
  if (scanning || p.busy || (forPlay && p.loaded)) return
  if (p.model && !sim.canUse(p.model)) return
  p.busy = true
  p.bytes = 0
  p.error = ''
  notify()
  const buffers = new Map<string, ArrayBuffer>()
  const queue = [...p.names]
  let last = 0
  function progress(n: number) {
    p.bytes += n
    if (performance.now() - last < 100) return
    last = performance.now()
    notify()
  }
  // Bound peak memory when several 4K photos need decoding together.
  async function next() {
    while (queue.length && !p.error) {
      const file = queue.shift()!
      try {
        const data = await read(file, progress)
        if (!forPlay) continue
        if (file.endsWith('.jpg')) await decode(file.slice(0, -4), data)
        else buffers.set(file, data)
      } catch (error) {
        p.error = !navigator.onLine
          ? 'Offline · connect to finish the download'
          : error instanceof Error && error.message.startsWith(file)
            ? error.message
            : 'Could not load ' + file
      }
    }
  }
  try {
    await Promise.all([next(), next(), next()])
    if (!p.error && forPlay) prepare(p, buffers)
    if (p === starter && !p.error) {
      try {
        localStorage.removeItem(manualStarter)
      } catch {}
    }
  } catch {
    p.error = 'Could not prepare ' + p.label
  } finally {
    await scan().catch(() => {
      storage = undefined
    })
    if (!p.error && storage && p.saved < p.total) p.error = 'Not saved · check free space'
    p.busy = false
    notify()
    sim.dirty()
  }
}

export async function removePack(p: Pack) {
  if (!storage || p.busy) return
  p.busy = true
  p.error = ''
  notify()
  try {
    await Promise.all(p.names.map((file) => storage!.delete(url(file))))
    if (p === starter) {
      try {
        localStorage.setItem(manualStarter, '1')
      } catch {}
    } else if (p.model === preferences.model) {
      // Restoring a removed jet on sign-in would immediately download it again.
      preferences.model = starterModel
      savePreferences(sim)
    }
    p.bytes = 0
    await scan()
  } catch {
    p.error = 'Could not remove files'
  } finally {
    p.busy = false
    notify()
  }
}
