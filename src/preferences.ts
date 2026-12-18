import type { Model } from './aircraft'

const key = 'flight-settings-v1'
const defaults = {
  model: '707' as Model,
  muted: true,
  volume: 0.45,
  shake: true,
  quality: 1,
  adaptive: typeof window !== 'undefined' && window.matchMedia('(pointer: coarse)').matches,
  battery: false,
}

function read() {
  const settings = { ...defaults }
  if (typeof window === 'undefined') return settings
  try {
    const saved = JSON.parse(localStorage.getItem(key) ?? '{}')
    if (saved.model === '172' || saved.model === '707') settings.model = saved.model
    if ([0.7, 1, 1.5].includes(saved.quality)) settings.quality = saved.quality
    if (Number.isFinite(saved.volume) && saved.volume >= 0 && saved.volume <= 1)
      settings.volume = saved.volume
    for (const name of ['muted', 'shake', 'adaptive', 'battery'] as const)
      if (typeof saved[name] === 'boolean') settings[name] = saved[name]
  } catch {
    // Storage can be disabled or contain invalid data.
  }
  return settings
}

export const preferences = read()

export function savePreferences({
  f,
  muted,
  volume,
  shake,
  quality,
  adaptive,
  battery,
}: Omit<typeof defaults, 'model'> & { f: { model: Model } }) {
  try {
    localStorage.setItem(
      key,
      JSON.stringify({ model: f.model, muted, volume, shake, quality, adaptive, battery }),
    )
  } catch {
    // Keep session preferences when persistent storage is unavailable.
  }
}
