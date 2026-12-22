import { models, starterModel, type Model } from './aircraft'
import { readClouds } from './weather'

const key = 'flight-settings-v1'
const defaults = {
  model: starterModel as Model,
  muted: true,
  volume: 0.45,
  shake: true,
  quality: 1,
  adaptive: typeof window !== 'undefined' && window.matchMedia('(pointer: coarse)').matches,
  battery: false,
  clouds: readClouds(),
}

function read() {
  const settings = { ...defaults }
  if (typeof window === 'undefined') return settings
  try {
    const saved = JSON.parse(localStorage.getItem(key) ?? '{}')
    settings.clouds = readClouds(saved.clouds)
    if (models.includes(saved.model)) settings.model = saved.model
    if ([0.7, 1, 1.5].includes(saved.quality)) settings.quality = saved.quality
    if (Number.isFinite(saved.volume) && saved.volume >= 0 && saved.volume <= 1)
      settings.volume = saved.volume
    for (const name of ['muted', 'shake', 'adaptive', 'battery'] as const)
      if (typeof saved[name] === 'boolean') settings[name] = saved[name]
    if (saved.model !== undefined && !models.includes(saved.model)) {
      // Forget retired airframes without resetting the pilot's other settings.
      localStorage.setItem(key, JSON.stringify({ ...saved, model: starterModel }))
    }
  } catch {
    // Storage can be disabled or contain invalid data.
  }
  return settings
}

export const preferences = read()

export function savePreferences({
  muted,
  volume,
  shake,
  quality,
  adaptive,
  battery,
  clouds,
}: Omit<typeof defaults, 'model'>) {
  try {
    localStorage.setItem(
      key,
      JSON.stringify({ model: preferences.model, muted, volume, shake, quality, adaptive, battery, clouds }),
    )
  } catch {
    // Keep session preferences when persistent storage is unavailable.
  }
}
