import { useEffect, useLayoutEffect, useReducer, useRef, useState } from 'react'
import { Account } from './Account'
import { Credits } from './Credits'
import {
  ArrowLeft,
  ArrowRight,
  Camera,
  Cloud,
  Keyboard,
  Maximize,
  Pause,
  Play,
  History,
  RotateCcw,
  Volume2,
  VolumeX,
  X,
  Plane,
  SlidersHorizontal,
  Eye,
  House,
} from 'lucide-react'
import type { NormalFlight } from './normalFlight'
import { MainMenu } from './MainMenu'
import { Downloads, InstallHelp } from './Offline'
import { toggleFullscreen, useFlightWakeLock } from './pwa'
import {
  ControlPrompt,
  TiltSetting,
  Joystick,
  Throttle,
  WheelBrake,
  useTiltControls,
  useTouchMode,
} from './TouchControls'
import { FlightMap } from './FlightMap'
import { exteriorInstruments } from './exteriorInstruments'
import { drawHeadUp } from './cockpit/headUp'
import { sim, type Panel } from './sim'
import type { Replay } from './replay'
import { adjustClouds, altitudeStep, cloudCeiling, defaultClouds, type CloudLayer } from './weather'
import { formatHeading as hdg, waterAt } from './world'
const round = Math.round
const bearing = (d: number) => ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'][round(d / 45) % 8]
const sequence = (n: number) => Array.from({ length: 2 * n + 1 }, (_, i) => i - n)
function Compass({ map = false }) {
  const h = sim.f.hdg
  return (
    <div className="compass" role="group" aria-label="Aircraft heading">
      <div className="strip" aria-hidden="true">
        {map &&
          sequence(15).map((i) => {
            const a = Math.floor(h / 5) * 5 + i * 5,
              v = (a + 360) % 360
            return (
              <div
                key={a}
                className={'az ' + (v % 15 ? '' : 'major')}
                style={{ left: 50 + (a - h) * 0.97 + '%' }}
              >
                {v % 15 === 0 && (
                  <span className={v % 45 ? '' : 'direction'}>{v % 45 ? hdg(v) : bearing(v)}</span>
                )}
              </div>
            )
          })}
      </div>
      <div className="hdg">
        <svg viewBox="0 0 82 40" preserveAspectRatio="none" aria-hidden="true">
          <path d="M1 8H33L41 1L49 8H81V39H1Z" vectorEffect="non-scaling-stroke" />
        </svg>
        {hdg(h)}°
      </div>
    </div>
  )
}
function Tape({ alt = false, map = false }) {
  const f = sim.f,
    n = alt ? f.wheelHeightFt : f.ias,
    unit = alt ? 50 : 5,
    speed = alt ? f.verticalSpeedFpm : f.groundSpeedKt
  return (
    <div className={'tape ' + (alt ? 'alt' : 'ias')}>
      <div className="ticks" aria-hidden="true">
        {map &&
          sequence(11).map((i) => {
            const x = Math.floor(n / unit) + i
            if (x < 0) return null
            return (
              <div
                className={'tick ' + (x % 2 ? '' : 'major')}
                key={x}
                style={{ top: `calc(50% + ${n / unit - x} * var(--tick-step))` }}
              >
                {x % 2 === 0 && <span>{x * unit}</span>}
              </div>
            )
          })}
      </div>
      <div
        className="readout tape-value"
        role="group"
        aria-label={alt ? 'Height above ground in feet' : 'Indicated airspeed in knots'}
      >
        <svg viewBox="0 0 116 40" preserveAspectRatio="none" aria-hidden="true">
          <path d="M1 1H106V13L115 20L106 27V39H1Z" vectorEffect="non-scaling-stroke" />
        </svg>
        <small aria-hidden="true">{alt ? 'ALT' : 'SPD'}</small>
        <span>{alt && f.crashed ? '—' : round(n)}</span>
      </div>
      <div
        className="readout tape-speed"
        role="group"
        aria-label={alt ? 'Vertical speed in feet per minute' : 'Ground speed in knots'}
      >
        <small aria-hidden="true">{alt ? 'VS' : 'GS'}</small>
        <span>{alt && speed > 0 ? '+' + speed : speed}</span>
      </div>
    </div>
  )
}
function WindshieldDisplay() {
  const canvas = useRef<HTMLCanvasElement>(null)
  useLayoutEffect(() => {
    const context = canvas.current!.getContext('2d')!
    sim.drawHud = (camera, width, height) => drawHeadUp(context, sim.f, camera, width, height)
    sim.redraw()
    return () => {
      sim.drawHud = undefined
    }
  }, [])
  return <canvas className="windshield-display" ref={canvas} aria-label="Windshield instruments" />
}

function ExteriorDisplay() {
  const frame = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    const display = exteriorInstruments(frame.current!, () => sim.redraw())
    sim.drawHud = (camera, width, height, gl) => display.draw(sim.f, camera, width, height, gl)
    sim.redraw()
    return () => {
      sim.drawHud = undefined
      display.dispose()
    }
  }, [])
  return (
    <div className="aircraft-hud" ref={frame}>
      <Compass />
      <Tape />
      <Tape alt />
      <svg className="flight-path" viewBox="-28 -16 56 32" role="img" aria-label="Flight path">
        <path d="M8 0a8 8 0 1 1-16 0a8 8 0 1 1 16 0M-25 0h17M8 0h17M0-8v-6" />
      </svg>
    </div>
  )
}

type SliderProps = {
  label: string
  value: number
  min?: number
  max: number
  step?: number
  valueText: string
  onChange: (value: number) => void
}

function Slider({ label, value, min = 0, max, step = 1, valueText, onChange }: SliderProps) {
  const fill = (value - min) / (max - min)
  return (
    <div className="slider">
      {fill > 0 && <div className="slider-fill" style={{ inlineSize: fill * 100 + '%' }} />}
      <input
        type="range"
        aria-label={label}
        aria-orientation="horizontal"
        aria-valuetext={valueText}
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => onChange(e.currentTarget.valueAsNumber)}
        onPointerUp={(e) => e.currentTarget.blur()}
      />
    </div>
  )
}

function setClouds(layer: CloudLayer) {
  sim.clouds = layer
  sim.remember()
}

function CloudControls() {
  const controls = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    if (!sim.menu) return
    const panel = controls.current!.closest<HTMLElement>('.panel')!
    const hud = panel.closest<HTMLElement>('.hud')!
    const reduced = matchMedia('(prefers-reduced-motion: reduce)')
    const duration = 460
    let animation = 0
    let closing = false
    let last = performance.now()
    let position = 0
    // Use layout coordinates, independent of the panel's slide transform.
    const frame = { height: panel.offsetTop, progress: 0, dismiss }
    sim.weatherFrame = frame
    function move(now: number) {
      const step = reduced.matches ? 1 : Math.max(0, now - last) / duration
      last = now
      position = closing ? Math.max(0, position - step) : Math.min(1, position + step)
      frame.progress = position * position * (3 - 2 * position)
      hud.style.setProperty('--weather', String(frame.progress))
      hud.toggleAttribute('data-weather-open', position === 1)
      sim.redraw()
      if (position !== (closing ? 0 : 1)) animation = requestAnimationFrame(move)
      else if (closing) sim.close()
    }
    function dismiss() {
      if (closing) return
      closing = true
      // Reverse from the current position if dismissed during entry.
      cancelAnimationFrame(animation)
      last = performance.now()
      move(last)
    }
    const measure = () => {
      frame.height = panel.offsetTop
      sim.redraw()
    }
    const observer = new ResizeObserver(measure)
    observer.observe(panel)
    observer.observe(document.documentElement)
    move(last)
    return () => {
      observer.disconnect()
      cancelAnimationFrame(animation)
      hud.style.removeProperty('--weather')
      hud.removeAttribute('data-weather-open')
      sim.weatherFrame = undefined
      sim.redraw()
    }
  }, [])
  function control(key: keyof CloudLayer, label: string, min: number, max: number) {
    const value = sim.clouds[key]
    const altitude = key !== 'density'
    const reading = altitude ? value.toLocaleString('en-US') + ' m' : value + '%'
    const feet = round(value * 3.28084).toLocaleString('en-US') + ' ft'
    return (
      <div className="cloud-control">
        <div className="cloud-reading">
          {label}
          <strong>{reading}</strong>
        </div>
        <Slider
          label={label}
          value={value}
          valueText={altitude ? reading + ' / ' + feet + ' above sea level' : reading}
          min={min}
          max={max}
          step={altitude ? altitudeStep : 1}
          onChange={(n) => setClouds(adjustClouds(sim.clouds, key, n))}
        />
        {altitude ? (
          <small>{feet}</small>
        ) : (
          <small>
            Clear<span>Overcast</span>
          </small>
        )}
      </div>
    )
  }
  return (
    <div className="cloud-controls" ref={controls}>
      {control('density', 'Cloud density', 0, 100)}
      {control('base', 'Minimum altitude', 0, cloudCeiling - altitudeStep)}
      {control('top', 'Maximum altitude', altitudeStep, cloudCeiling)}
    </div>
  )
}

function FlapControl() {
  const f = sim.f
  const stops = f.spec.flapDetents
  const selected = stops.indexOf(f.flapTarget)
  const [open, setOpen] = useState(false)
  const control = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!open) return
    function outside(e: PointerEvent) {
      if (!control.current?.contains(e.target as Node)) setOpen(false)
    }
    function escape(e: KeyboardEvent) {
      if (e.key !== 'Escape') return
      e.stopPropagation()
      setOpen(false)
      control.current?.querySelector('button')?.focus()
    }
    document.addEventListener('pointerdown', outside, true)
    document.addEventListener('keydown', escape)
    return () => {
      document.removeEventListener('pointerdown', outside, true)
      document.removeEventListener('keydown', escape)
    }
  }, [open])
  return (
    <div ref={control} className="flap-control">
      <button
        title="Flaps · F extends, V retracts"
        aria-expanded={open}
        aria-controls={open ? 'flap-slider' : undefined}
        onClick={() => setOpen(!open)}
      >
        <span>Flaps</span>
        <strong>{f.flapTarget}°</strong>
      </button>
      {open && (
        <div className="flap-slider" id="flap-slider">
          <Slider
            label="Flaps"
            valueText={f.flapTarget + '°'}
            max={stops.length - 1}
            value={selected}
            onChange={(index) => {
              f.flapTarget = stops[index]
              sim.dirty()
            }}
          />
          <div className="flap-angles" aria-hidden="true">
            {stops.map((angle, index) => (
              <b key={angle} data-filled={index <= selected} data-selected={index === selected}>
                {angle}°
              </b>
            ))}
          </div>
        </div>
      )}
    </div>
  )
}

function SpeedBrakes() {
  return (
    <button
      className="speed-brakes"
      title="Toggle speed brakes · X"
      aria-label="Speed brakes"
      aria-pressed={sim.f.spoiler}
      onClick={() => sim.action('KeyX')}
    >
      <span>SPD BRK</span>
      <svg viewBox="0 0 32 20" fill="none" stroke="currentColor" strokeLinecap="round" aria-hidden="true">
        <path d="M29 16H7C1 16 1 9 7 9h8l14 7ZM15 9l8-7" />
      </svg>
    </button>
  )
}

function LandingGear() {
  const f = sim.f
  const failed = f.wheels.some((wheel) => wheel.busted)
  const down = f.gearTarget === 1
  const moving = f.gear !== f.gearTarget
  const motion = down ? 'extending' : 'retracting'
  const position = down ? 'down' : 'up'
  const state = failed ? 'failed' : moving ? motion : position
  return (
    <button
      className="landing-gear"
      title="Landing gear · G"
      aria-label={'Landing gear ' + state}
      onClick={() => sim.action('KeyG')}
    >
      <svg viewBox="0 0 40 40" aria-hidden="true" fill="currentColor">
        <path d="M21 2l8 3v8h-8zm2 12h4v6h-4zm6 0 9 5-2 3-7-4z" />
        <circle
          cx="25"
          cy="28"
          r="8"
          fill="none"
          stroke="currentColor"
          strokeWidth="4.5"
          strokeDasharray={moving && !failed ? '7 3' : undefined}
        />
        <circle cx="25" cy="28" r="3" />
        {failed ? (
          <path
            d="M4 9l10 10M14 9 4 19"
            fill="none"
            stroke="currentColor"
            strokeWidth="3.5"
            strokeLinecap="round"
          />
        ) : (
          <path
            d={
              down
                ? 'M2 5h4q0 7 6 10l2-4 2 10-10-1 3-2Q2 14 2 5Z'
                : 'M3 6l10 2-4 3q1 5 8 8l-2 4Q7 20 5 13l-4 2Z'
            }
          />
        )}
      </svg>
    </button>
  )
}
function Systems({ touch }: { touch: boolean }) {
  const { spec, grounded } = sim.f
  return (
    <div className="systems" role="group" aria-label="Aircraft systems">
      {touch && grounded && <WheelBrake />}
      {spec.speedBrakes && <SpeedBrakes />}
      {spec.flapDetents.length > 1 && <FlapControl key={sim.resetId} />}
      {!spec.fixedGear && <LandingGear />}
    </div>
  )
}
const bindings = [
  [
    'Aircraft',
    ['Pitch down / up', '↑', '↓'],
    ['Roll left / right', '←', '→'],
    ['Rudder & steering', 'Q', 'E'],
    ['Throttle up / down', 'W', 'S'],
    ['Trim down / up', '[', ']'],
  ],
  [
    'Takeoff & landing',
    ['Landing gear', 'G'],
    ['Flaps out / in', 'F', 'V'],
    ['Toggle speed brakes', 'X'],
    ['Wheel brakes', 'B'],
    ['Hold reverse thrust', 'T'],
    ['Parking brake', 'L'],
  ],
  [
    'View & simulation',
    ['Cycle camera', 'C'],
    ['Cockpit / chase', 'I'],
    ['Look / zoom', 'Drag', 'Scroll'],
    ['Map / previous view', 'M'],
    ['Hide instruments', 'H'],
    ['Pause / resume', 'P'],
    ['Instant replay', 'J'],
    ['Reset flight', 'R'],
  ],
] as const
const titles = {
  account: 'Player profile',
  downloads: 'Downloads',
  install: 'Install game',
  controls: 'Flight controls',
  credits: 'Credits',
  settings: 'Settings',
  weather: 'Weather',
  pause: 'Flight paused',
}
function Modal({ panel, tilt }: { panel: Panel; tilt: ReturnType<typeof useTiltControls> }) {
  const dialog = useRef<HTMLDivElement>(null)
  // Keep the original opener as panels change, including Settings → Credits → Back.
  useLayoutEffect(() => {
    const previous = document.activeElement
    return () => {
      // React removes inert from the flight menu after this cleanup runs.
      if (previous instanceof HTMLElement) queueMicrotask(() => previous.focus({ preventScroll: true }))
    }
  }, [])
  useLayoutEffect(() => {
    dialog.current?.focus({ preventScroll: true })
  }, [panel])
  const f = sim.f
  const touch = useTouchMode()
  const nested = sim.panels.length > 1
  const volume = sim.muted ? 0 : round(sim.volume * 100)
  const allAircraft = sim.menu && sim.signedIn
  const rotationSpeed = allAircraft
    ? '55 kt in the Zezna, 140 kt in the Ambus 330 and Ambaing 757 or 150 kt in the Ambus 380 and Ambaing 747'
    : f.spec.rotate + ' kt'
  const atLimit = panel === 'pause' && f.limit
  const title = atLimit ? 'Edge of scenery reached' : titles[panel]
  return (
    <div key={panel} className="overlay" onPointerDown={() => sim.close()}>
      <div
        ref={dialog}
        tabIndex={-1}
        aria-modal="true"
        role="dialog"
        aria-label={title}
        className={'panel ' + panel}
        onPointerDown={(e) => e.stopPropagation()}
      >
        <header>
          <div>
            <h2>{title}</h2>
            {panel === 'weather' && <span className="pausedAircraft">Altitudes above sea level</span>}
            {panel === 'pause' && <span className="pausedAircraft">{f.spec.name}</span>}
          </div>
          {panel === 'weather' && (
            <button className="cloud-reset" aria-label="Restore defaults" onClick={() => setClouds(defaultClouds)}>
              <RotateCcw /> <span>Restore defaults</span>
            </button>
          )}
          {!atLimit && (
            <button
              aria-label={nested ? 'Back' : 'Close'}
              onClick={() => sim.close()}
            >
              {nested ? <ArrowLeft /> : <X />}
            </button>
          )}
        </header>
        {panel === 'account' && <Account />}
        {panel === 'credits' && <Credits />}
        {panel === 'weather' && <CloudControls />}
        {panel === 'downloads' && <Downloads />}
        {panel === 'install' && <InstallHelp />}
        {panel === 'controls' && touch && (
          <div className="touchGuide">
            <div className="tiltGuide">
              <h3>Tilt</h3>
              <p>
                Tilt left or right to roll. The 3D cameras follow your device, even on the ground.
                Tip the top edge toward you to raise the nose or away to lower it. Pause and resume to recenter.
              </p>
            </div>
            <h3>Left joystick</h3>
            <p>
              Move sideways to roll. Push up to lower the nose. To take off, pull down gently at{' '}
              {rotationSpeed}.
            </p>
            <h3>Throttle</h3>
            <p>
              The throttle shows the power setting as a percentage. Slide up or down to adjust it and sideways to steer.{' '}
              {(allAircraft || f.spec.reverseThrust) &&
                'On the ground, drag the throttle to the bottom for reverse thrust. Release to return to idle.'}
            </p>
            <h3>Bottom buttons</h3>
            <p>
              Hold Brake on the ground. Tap Flaps and slide right to extend or left to retract.{' '}
              {(allAircraft || f.spec.speedBrakes) && 'Tap SPD BRK to toggle speed brakes. '}
              {(allAircraft || !f.spec.fixedGear) && 'Tap the wheel icon in flight to raise or lower the gear.'}
            </p>
            <h3>Camera</h3>
            <p>
              Tap the view to bring back the controls after three seconds of inactivity.{' '}
              You start in Chase behind the aircraft. Drag to look around and pinch to zoom. Tap the camera
              to cycle through Orbit, Chase, Cockpit, Wing, Flyby and Map. The jet cockpit faces forward.
              In the Zezna cockpit, double-tap the view to look forward again.
            </p>
            <h3>Instant replay</h3>
            <p>Pause and tap Instant replay. Drag the timeline to review the last 30 seconds of flight.</p>
          </div>
        )}
        {panel === 'controls' && !touch && (
          <>
            <div className="bindings">
              {bindings.map(([title, ...items]) => (
                <div key={title}>
                  <h3>{title}</h3>
                  {items
                    .filter(
                      ([, key]) =>
                        (!f.fbw || key !== '[') &&
                        (allAircraft || key !== 'G' || !f.spec.fixedGear) &&
                        (allAircraft || key !== 'X' || f.spec.speedBrakes) &&
                        (allAircraft || key !== 'T' || f.spec.reverseThrust),
                    )
                    .map(([text, ...keys]) => (
                      <div key={text}>
                        {text}
                        <span>
                          {keys.map((k) => (
                            <kbd key={k}>{k}</kbd>
                          ))}
                        </span>
                      </div>
                    ))}
                </div>
              ))}
            </div>
            <p>
              Drag the throttle up or down for power and sideways to steer. Click Flaps to select an angle.
              Hold W for takeoff and gently pull back with ↓ at {rotationSpeed}. Hold B to brake after touchdown.{' '}
              {(allAircraft || !f.spec.fixedGear) && 'Lower the gear with G before landing. '}
              {(allAircraft || f.spec.reverseThrust) && 'On the ground, hold T or drag the throttle to the bottom for reverse thrust.'}
            </p>
            <p>
              In Chase, right-drag for a quick look and release to return. Left-drag to stay in Orbit
              and double-click to return to Chase. The jet cockpit faces forward. In the Zezna cockpit, drag to look around, scroll to zoom
              and double-click to look forward again.
            </p>
            <p>
              Press J to replay up to 30 seconds. Drag the timeline or use the arrow keys to seek.
              Space plays or pauses, and comma and period step through frames. Esc returns to the pause menu.
            </p>
          </>
        )}
        {panel === 'controls' && f.fbw && (
          <p>
            In flight the {f.spec.name} trims automatically. Center the sidestick to hold a bank up to 33°. Above 33°,
            releasing the stick brings the bank back toward 33°.
          </p>
        )}
        {panel === 'pause' && (
          <>
            {!atLimit && (
              <button className="option active" onClick={() => sim.start()}>
                <Play /> Resume flight
              </button>
            )}
            <button className="option" disabled={!f.elapsed} onClick={() => sim.openReplay()}>
              <History /> Instant replay
            </button>
            <button className={atLimit ? 'option active' : 'option'} onClick={() => sim.restart()}>
              <RotateCcw /> Reset flight
            </button>
            <button className="option" onClick={() => sim.open('controls')}>
              <Keyboard /> Controls
            </button>
            <button className="option" onClick={() => sim.open('settings')}>
              <SlidersHorizontal /> Settings
            </button>
            <button className="option" onClick={() => sim.mainMenu()}>
              <House /> Main menu
            </button>
          </>
        )}
        {panel === 'settings' && (
          <>
            {touch && <TiltSetting tilt={tilt} />}
            <button className="setting" aria-haspopup="dialog" onClick={() => sim.open('weather')}>
              Weather <Cloud />
            </button>
            <div className="setting">
              Engine volume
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
            <div className="setting">
              Render quality
              <select
                aria-label="Render quality"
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
            </div>
            <button
              className="setting"
              aria-pressed={sim.battery}
              onClick={() => {
                sim.battery = !sim.battery
                sim.remember()
              }}
            >
              Battery saver · 30 FPS <b>{sim.battery ? 'On' : 'Off'}</b>
            </button>
            <button
              className="setting"
              onClick={() => {
                sim.shake = !sim.shake
                sim.remember()
              }}
            >
              Impact camera shake <b>{sim.shake ? 'On' : 'Off'}</b>
            </button>
            <button className="setting" onClick={() => sim.open('downloads')}>
              Manage downloads <ArrowRight />
            </button>
            {document.fullscreenEnabled && (
              <button className="setting" onClick={toggleFullscreen}>
                Fullscreen <Maximize />
              </button>
            )}
            {!sim.menu && (
              <button
                className="setting"
                onClick={() => {
                  sim.hidden = true
                  sim.close()
                }}
              >
                Hide instruments {!touch && <kbd>H</kbd>}
              </button>
            )}
            <button className="setting" aria-haspopup="dialog" onClick={() => sim.open('credits')}>
              Credits <ArrowRight />
            </button>
            <p>
              <a href="/about/" target="_blank" rel="noopener">About</a>
              {' · '}
              <a href="/privacy/" target="_blank" rel="noopener">Privacy policy</a>
            </p>
          </>
        )}
      </div>
    </div>
  )
}
function LoadingScreen({ phase }: { phase?: NormalFlight['transition'] }) {
  return (
    <div className="loading-screen" role="status" data-phase={phase}>
      <strong>LOADING</strong>
      <progress aria-label="Loading scenery" />
    </div>
  )
}
function MapTransfer({ flight }: { flight: NormalFlight }) {
  const { transition } = flight
  useEffect(() => {
    // Show the cover before building terrain, even if all textures are cached.
    if (transition === 'rendering') return
    const timer = window.setTimeout(
      () => {
        if (flight !== sim.normalFlight) return
        if (transition === 'loading') flight.enterMap(sim.f)
        else flight.transition = undefined
        sim.clock.setRunning(sim.flying)
        sim.dirty()
      },
      transition === 'loading' ? 600 : 950,
    )
    return () => clearTimeout(timer)
  }, [flight, transition])
  return <LoadingScreen phase={transition} />
}
function useFlightStatus(f: typeof sim.f) {
  const flight = sim.normalFlight
  const landing =
    flight && !flight.result && !flight.next && `Land · ${flight.route.destination.id} ${flight.route.runway}`
  const warning = f.crashed ? 'Airframe failure' : f.stall ? 'Stall' : f.overstressed ? 'Wing overload' : ''
  const messages = [
    warning,
    f.gear < 0.9 && f.agl < 75 && f.v.y < -1 && !waterAt(f.p.x, f.p.z) && 'Gear up',
    f.reportTime > f.elapsed && f.report,
    f.frame.ditchTime >= 0 && f.agl < 2 && waterAt(f.p.x, f.p.z) && 'Afloat',
    f.frame.surfaceWarning,
    f.fbw?.protection,
    f.brake && 'Parking brake engaged',
    f.reverse && 'Reverse thrust',
    f.spec.speedBrakes && f.spoiler && 'Speed brakes',
    f.grounded && f.ias >= f.spec.rotate - 1 && 'Rotate',
    f.integrity < 0.9 && 'Airframe damage',
    landing,
  ]
  // Keep a dismissal through higher-priority reports, until the condition clears or the flight resets.
  const [dismissed, setDismissed] = useState<{ flight: number; text: string }[]>([])
  const active = dismissed.filter((item) => item.flight === sim.resetId && messages.includes(item.text))
  if (active.length !== dismissed.length) setDismissed(active)
  const text = messages.find(Boolean)
  if (!text || active.some((item) => item.text === text)) return null
  return {
    text,
    urgent: text === warning,
    landing: text === landing,
    dismiss: () => setDismissed([...active, { flight: sim.resetId, text }]),
  }
}
function useIdleControls(active: boolean, tilt: boolean) {
  const [idle, setIdle] = useState(false)
  useLayoutEffect(() => {
    setIdle(false)
    if (!active) return
    // A stationary thumb can still be steering or braking. Wait for the last finger to lift.
    const held = new Set<number>()
    let timer: number
    function wake() {
      window.clearTimeout(timer)
      setIdle(false)
      if (!held.size) timer = window.setTimeout(() => setIdle(true), 3000)
    }
    function down(e: PointerEvent) {
      held.add(e.pointerId)
      wake()
    }
    function release(e: PointerEvent) {
      held.delete(e.pointerId)
      wake()
    }
    wake()
    window.addEventListener('pointerdown', down, true)
    window.addEventListener('pointerup', release, true)
    window.addEventListener('pointercancel', release, true)
    window.addEventListener('keydown', wake)
    window.addEventListener('resize', wake)
    return () => {
      window.clearTimeout(timer)
      window.removeEventListener('pointerdown', down, true)
      window.removeEventListener('pointerup', release, true)
      window.removeEventListener('pointercancel', release, true)
      window.removeEventListener('keydown', wake)
      window.removeEventListener('resize', wake)
    }
  }, [active, tilt, sim.resetId])
  return idle
}

function CameraButton() {
  return (
    <button
      aria-label="Cycle camera"
      title={`${sim.view} view · Cycle camera (C) · Cockpit (I) · Map (M)`}
      onClick={() => sim.action('KeyC')}
    >
      <Camera />
      {sim.replay && <span>{sim.view}</span>}
    </button>
  )
}

function SoundButton() {
  return (
    <button
      className="soundButton"
      title={sim.muted ? 'Enable sound' : 'Mute sound'}
      onClick={() => sim.toggleSound()}
    >
      {sim.muted ? <VolumeX /> : <Volume2 />}
    </button>
  )
}

const replaySpeeds = [1, 0.5, 0.25, 2]
const timestamp = (seconds: number) => '0:' + seconds.toFixed(1).padStart(4, '0')

function ReplayControls({ replay }: { replay: Replay }) {
  const { position, duration, playing, impact, speed } = replay
  const label = playing ? 'Pause replay' : position === duration ? 'Play again' : 'Play replay'
  const progress = (seconds: number) => (100 * seconds) / duration + '%'
  return (
    <div className="replay" role="group" aria-label="Instant replay">
      <div className="flightTools">
        <button onClick={() => sim.exitReplay()} title="Return to pause menu (Esc)">
          <ArrowLeft /> Exit replay
        </button>
        <CameraButton />
        <SoundButton />
      </div>
      <div className="replay-bar">
        <button className="replay-play" aria-label={label} title={label + ' (Space)'} onClick={() => sim.action('Space')}>
          {playing ? <Pause fill="currentColor" /> : position === duration ? <RotateCcw /> : <Play fill="currentColor" />}
        </button>
        <span>{timestamp(position)}</span>
        <div className="replay-track">
          <div className="replay-rail">
            <div style={{ width: progress(position) }} />
            {impact !== undefined && <i style={{ left: progress(impact) }} />}
          </div>
          <input
            type="range"
            min={0}
            max={duration}
            step="any"
            value={position}
            aria-label="Replay timeline"
            aria-valuetext={`${position.toFixed(2)} of ${duration.toFixed(2)} seconds`}
            onPointerDown={() => {
              replay.playing = false
              sim.dirty()
            }}
            onChange={(e) => {
              replay.seek(e.currentTarget.valueAsNumber)
              sim.dirty()
            }}
          />
        </div>
        <span>{timestamp(duration)}</span>
        <button
          className="replay-speed"
          title="Change playback speed"
          aria-label={`Playback speed ${speed}×`}
          onClick={() => {
            replay.speed = replaySpeeds[(replaySpeeds.indexOf(speed) + 1) % replaySpeeds.length]
            sim.dirty()
          }}
        >
          {speed}×
        </button>
      </div>
    </div>
  )
}

export function HUD() {
  useFlightWakeLock(sim.flying || !!sim.replay?.playing)
  const touch = useTouchMode()
  const tilt = useTiltControls(touch)
  const controlsIdle = useIdleControls(touch && sim.flying && !sim.hidden, tilt.enabled)
  const cockpit = sim.view === 'Cockpit'
  const [, update] = useReducer((x) => x + 1, 0)
  sim.dirty = () => {
    update()
    sim.redraw()
  }
  useEffect(() => {
    sim.notify = () => {
      if (sim.flying || sim.replay?.playing) update()
    }
  }, [])
  const f = sim.f
  const jetWindow = sim.fixedCockpit
  const status = useFlightStatus(f)
  const open = (p: Panel) => () => sim.open(p)
  if (!sim.menu && !sim.ready) return <LoadingScreen />
  if (sim.waitingForControls) {
    return (
      <div className="hud">
        {sim.controlPrompt === 'ready' && tilt.choice === 'available' && <ControlPrompt tilt={tilt} />}
      </div>
    )
  }
  return (
    <div
      className="hud"
      onClickCapture={(e) => {
        if (!sim.menu && e.detail && e.target instanceof Element)
          (e.target.closest('button') as HTMLElement)?.blur()
      }}
    >
      {!sim.menu && sim.view === 'Map' && <FlightMap touch={touch} />}
      {!sim.menu && !sim.hidden && sim.view === 'Map' && <div className="shade" />}
      {!sim.ready && <div className="menu-poster" data-model={f.model} />}
      {sim.menu ? (
        <MainMenu key={sim.signedIn ? 'pilot' : 'guest'} step={sim.menu} />
      ) : sim.replay ? (
        <ReplayControls replay={sim.replay} />
      ) : !sim.hidden ? (
        <div
          className={jetWindow ? 'instruments cockpit jet' : cockpit ? 'instruments cockpit' : 'instruments'}
          data-controls-idle={controlsIdle || undefined}
          inert={!!sim.panel || !!sim.normalFlight?.transition}
        >
          <div className="flightTools" role="group" aria-label="Flight tools">
            <button
              className="pauseButton"
              aria-label="Pause menu"
              aria-haspopup="dialog"
              title={sim.running ? 'Pause menu · P' : 'Pause menu · Start flight'}
              onClick={open('pause')}
            >
              <Pause fill="currentColor" />
              {!sim.running && <span>Paused</span>}
            </button>
            <CameraButton />
            <SoundButton />
            {f.crashed && (
              <button className="crash-replay" title="Instant replay (J)" onClick={() => sim.openReplay()}>
                <History /> Replay
              </button>
            )}
          </div>
          {cockpit ? (
            <WindshieldDisplay />
          ) : sim.view === 'Map' ? (
            <>
              <Compass map />
              <Tape map />
              <Tape alt map />
            </>
          ) : (
            <ExteriorDisplay />
          )}
          <div className="flight-bottom">
            {status && (
              <div className="status">
                <span className="status-avatar">
                  <Plane aria-hidden="true" fill="currentColor" />
                </span>
                <div role={status.urgent ? 'alert' : 'status'} aria-atomic="true">
                  <strong>{f.spec.name}</strong>
                  <span className={status.landing ? 'landing' : undefined}>{status.text}</span>
                </div>
                <button aria-label="Dismiss notification" onClick={status.dismiss}>
                  <X aria-hidden="true" />
                </button>
              </div>
            )}
            {sim.flying && <Systems touch={touch} />}
          </div>
          {sim.flying && (
            <div className="flight-inputs">
              {touch && !tilt.enabled && <Joystick />}
              <Throttle />
            </div>
          )}
        </div>
      ) : (
        <button className="show glass" title="Show instruments" onClick={() => sim.action('KeyH')}>
          <Eye />
        </button>
      )}
      {sim.panel && <Modal panel={sim.panel} tilt={tilt} />}
      {sim.normalFlight?.transition && <MapTransfer flight={sim.normalFlight} />}
    </div>
  )
}
