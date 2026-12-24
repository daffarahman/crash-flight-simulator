import { BatteryMedium, Eye, EyeOff, Maximize, Minimize, Monitor, Vibrate, Volume2, VolumeX } from 'lucide-react'
import { useSyncExternalStore } from 'react'
import { toggleFullscreen } from './pwa'
import { sim } from './sim'
import { Slider } from './Slider'
import { TiltSetting, type useTiltControls, useTouchMode } from './TouchControls'

function watchFullscreen(update: () => void) {
  document.addEventListener('fullscreenchange', update)
  return () => document.removeEventListener('fullscreenchange', update)
}

// These preferences apply to both the aircraft preview and the live flight.
function DeviceSettings() {
  const fullscreen = useSyncExternalStore(watchFullscreen, () => !!document.fullscreenElement)
  const volume = sim.muted ? 0 : Math.round(sim.volume * 100)
  return (
    <>
      <div className="setting">
        <span>{volume ? <Volume2 /> : <VolumeX />} Engine volume</span>
        <Slider
          label="Engine volume"
          value={volume}
          max={100}
          valueText={volume + '%'}
          onChange={(percent) => {
            sim.volume = percent / 100
            sim.muted = !sim.volume
            sim.sound()
            sim.remember()
          }}
        />
      </div>
      <label className="setting">
        <span>
          <Monitor /> Render quality
        </span>
        <select
          value={sim.adaptive ? 'auto' : sim.quality}
          onChange={(e) => {
            sim.adaptive = e.target.value === 'auto'
            sim.quality = sim.adaptive ? 1 : +e.target.value
            sim.remember()
          }}
        >
          <option value="auto">Adaptive</option>
          <option value="0.7">Performance</option>
          <option value="1">Standard</option>
          <option value="1.5">High</option>
        </select>
      </label>
      <button
        className="setting"
        aria-pressed={sim.battery}
        onClick={() => {
          sim.battery = !sim.battery
          sim.remember()
        }}
      >
        <span>
          <BatteryMedium /> Battery saver · 30 FPS
        </span>
        <b>{sim.battery ? 'On' : 'Off'}</b>
      </button>
      {document.fullscreenEnabled && (
        <button className="setting" aria-pressed={fullscreen} onClick={toggleFullscreen}>
          <span>{fullscreen ? <Minimize /> : <Maximize />} Fullscreen</span>
          <b>{fullscreen ? 'On' : 'Off'}</b>
        </button>
      )}
    </>
  )
}

export function MenuSettings() {
  return (
    <>
      <div className="device-settings">
        <DeviceSettings />
      </div>
      <footer className="game-links">
        <a href="/about/" target="_blank" rel="noopener">
          About
        </a>
        <a href="/privacy/" target="_blank" rel="noopener">
          Privacy policy
        </a>
      </footer>
    </>
  )
}

export function FlightSettings({ tilt }: { tilt: ReturnType<typeof useTiltControls> }) {
  const touch = useTouchMode()
  return (
    <>
      {touch && <TiltSetting tilt={tilt} />}
      <div className="device-settings">
        <button
          className="setting"
          aria-pressed={sim.shake}
          onClick={() => {
            sim.shake = !sim.shake
            sim.remember()
          }}
        >
          <span>
            <Vibrate /> Impact camera shake
          </span>
          <b>{sim.shake ? 'On' : 'Off'}</b>
        </button>
        <button className="setting" onClick={() => sim.action('KeyH')}>
          <span>
            {sim.hidden ? <Eye /> : <EyeOff />} {sim.hidden ? 'Show' : 'Hide'} instruments
          </span>
          {!touch && <kbd>H</kbd>}
        </button>
        <DeviceSettings />
      </div>
    </>
  )
}
