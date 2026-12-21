import { useEffect, useLayoutEffect, useReducer, useRef, useState } from 'react'
import { Account } from './Account'
import {
  ArrowLeft,
  ArrowRight,
  Camera,
  Keyboard,
  Maximize,
  Pause,
  Play,
  RotateCcw,
  Volume2,
  VolumeX,
  X,
  Plane,
  Expand,
  SlidersHorizontal,
  Eye,
  House,
  Scan,
  PlaneLanding,
} from 'lucide-react'
import type { NormalFlight } from './normalFlight'
import { MainMenu } from './MainMenu'
import { Downloads, InstallHelp } from './Offline'
import { toggleFullscreen, useFlightWakeLock } from './pwa'
import {
  ControlPrompt,
  TiltSetting,
  TouchControls,
  WheelBrake,
  useTiltControls,
  useTouchMode,
} from './TouchControls'
import { TaxiMap } from './AirportChart'
import { sim, type Panel } from './sim'
import {
  J,
  nearest,
  fieldsAt,
  inEngadin,
  engadinX,
  heading,
  formatHeading as hdg,
  rad,
  waterAt,
} from './world'
import { bounds } from './terrain'
const round = Math.round
const bearing = (d: number) => ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'][round(d / 45) % 8]
const dist = (f: typeof J) => Math.hypot(sim.f.p.x - f.x, sim.f.p.z - f.z)
const sequence = (n: number) => Array.from({ length: 2 * n + 1 }, (_, i) => i - n)
function Compass() {
  const h = sim.f.hdg
  return (
    <div className="compass">
      <div className="strip">
        {sequence(15).map((i) => {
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
      <div className="hdg">{hdg(h)}°</div>
    </div>
  )
}
function Tape({ alt = false }) {
  const f = sim.f,
    n = alt ? Math.max(0, f.agl - f.spec.clearance) * 3.28084 : f.ias,
    unit = alt ? 50 : 5,
    speed = alt ? round(f.v.y * 19.685) * 10 : round(Math.hypot(f.v.x, f.v.z) * 1.94384)
  return (
    <div className={'tape ' + (alt ? 'alt' : 'ias')}>
      <div className="ticks" aria-hidden="true">
        {sequence(11).map((i) => {
          const x = Math.floor(n / unit) + i
          if (x < 0) return null
          return (
            <div
              className={'tick ' + (x % 2 ? '' : 'major')}
              key={x}
              style={{ top: `calc(50% + ${n / unit - x} * var(--tick-step, 5.5%))` }}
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
function marker(ctx: CanvasRenderingContext2D, x: number, y: number, size: number, angle: number) {
  ctx.save()
  ctx.translate(x, y)
  ctx.rotate(angle)
  ctx.scale(size / 20, size / 20)
  ctx.fillStyle = '#fff'
  ctx.shadowColor = '#0b1118'
  ctx.shadowBlur = 4
  ctx.fill(
    new Path2D(
      'M0 -20 Q3 -18 3 -12 L3 -5 18 4 18 7 3 3 2 13 7 17 7 19 0 17 -7 19 -7 17 -2 13 -3 3 -18 7 -18 4 -3 -5 -3 -12 Q-3 -18 0 -20',
    ),
  )
  ctx.restore()
}
function MapImage({ large = false }) {
  const ref = useRef<HTMLCanvasElement>(null)
  const f = sim.f
  useLayoutEffect(() => {
    const canvas = ref.current!,
      g = canvas.getContext('2d')!,
      w = large ? 850 : 220,
      h = large ? 480 : 220
    const swiss = inEngadin(f.p.x)
    const flight = sim.normalFlight
    const gates = flight && !flight.result ? flight.route.gates.slice(flight.captured) : []
    const exit = gates.findIndex((g) => g.entry)
    const track = gates.slice(0, exit < 0 ? gates.length : exit + 1).map((g) => g.position)
    if (flight && !flight.result && exit < 0) track.push(flight.route.threshold)
    const cx = large ? (swiss ? engadinX : -30500) : f.p.x,
      cz = large ? (swiss ? 0 : -11900) : f.p.z
    let scale = 0.012
    if (large) {
      scale = swiss ? 0.014 : 0.0099
      for (const p of [f.p, ...track])
        scale = Math.min(scale, 393 / (Math.abs(p.x - cx) + 1), 207 / (Math.abs(p.z - cz) + 1))
    }
    const key = swiss ? 'engadin' : 'region'
    const map = bounds(key)
    const x = (v: number) => (v - cx) * scale + w / 2,
      z = (v: number) => (v - cz) * scale + h / 2
    g.setTransform(2, 0, 0, 2, 0, 0)
    g.fillStyle = '#192532'
    g.fillRect(0, 0, w, h)
    g.drawImage(sim.images[key].image as HTMLImageElement, x(map.x), z(map.y), map.z * scale, map.w * scale)
    g.fillStyle = 'rgba(10,23,31,.33)'
    g.fillRect(0, 0, w, h)
    g.textAlign = 'center'
    g.textBaseline = 'middle'
    if (track.length) {
      g.beginPath()
      g.moveTo(x(f.p.x), z(f.p.z))
      for (const p of track) g.lineTo(x(p.x), z(p.z))
      g.lineWidth = 3
      g.strokeStyle = '#64ffab'
      g.stroke()
      const next = track[0]
      g.fillStyle = '#64ffab'
      g.fillRect(x(next.x) - 5, z(next.z) - 5, 10, 10)
      if (exit >= 0) {
        const end = track[exit]
        g.fillStyle = '#023f2c'
        g.fillRect(x(end.x) - 24, z(end.z) - 12, 48, 24)
        g.fillStyle = 'white'
        g.font = 'bold 15px Inter'
        g.fillText('END', x(end.x), z(end.z))
      }
    }
    for (const field of fieldsAt(f.p.x)) {
      const a = x(field.x),
        b = z(field.z)
      g.save()
      g.translate(a, b)
      g.rotate(field.course * rad)
      g.fillStyle = '#ff993e'
      g.fillRect(-2, -field.length * scale, 4, Math.max(10, field.length * scale))
      g.beginPath()
      g.setLineDash([5, 4])
      g.moveTo(0, 2)
      g.lineTo(0, large ? 42 : 70)
      g.strokeStyle = '#ffae64'
      g.lineWidth = 1.8
      g.stroke()
      g.restore()
      g.font = 'bold 15px Inter'
      const label = large ? field.id + '   ' + field.name : field.id
      const width = g.measureText(label).width + 14
      g.fillStyle = '#17232eee'
      const top = b + (large ? 31 : Math.abs(b - 110) < 38 ? 45 : 18)
      const labelX =
        swiss && Math.abs(top - z(f.p.z)) < 30 ? a + (a < x(f.p.x) ? -1 : 1) * (width / 2 + 22) : a
      g.fillRect(labelX - width / 2, top - 11, width, 22)
      g.fillStyle = '#fff'
      g.fillText(label, labelX, top)
    }
    const px = x(f.p.x),
      py = z(f.p.z)
    g.save()
    g.translate(px, py)
    g.rotate(f.hdg * rad)
    const cone = g.createLinearGradient(0, 0, 0, -110)
    cone.addColorStop(0, 'rgba(255,255,255,.34)')
    cone.addColorStop(1, 'rgba(255,255,255,0)')
    g.fillStyle = cone
    g.beginPath()
    g.moveTo(0, 0)
    g.lineTo(-35, -110)
    g.lineTo(35, -110)
    g.fill()
    g.restore()
    if (!large) {
      for (let i = 0; i < 72; i++) {
        g.save()
        g.translate(110, 110)
        g.rotate(i * 5 * rad)
        g.fillStyle = i % 9 ? '#ffffffaa' : 'white'
        g.fillRect(-0.8, -108, 1.6, i % 9 ? 4 : 9)
        g.restore()
      }
      g.fillStyle = 'white'
      g.font = 'bold 16px Inter'
      g.fillText('N', 110, 24)
    }
    marker(g, px, py, large ? 18 : 19, f.hdg * rad)
  }, [large, sim.resetId, sim.normalFlight?.captured, Math.floor(f.elapsed * 6)])
  return (
    <canvas
      aria-label={inEngadin(f.p.x) ? 'Moving map of the Engadin' : 'Moving map of the French Alps'}
      ref={ref}
      width={large ? 1700 : 440}
      height={large ? 960 : 440}
    />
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
    if (sim.panel || sim.normalFlight?.transition) {
      setOpen(false)
      return
    }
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
  }, [open, sim.panel, sim.normalFlight?.transition])

  return (
    <div ref={control} className="flap-control">
      <button
        title="Flaps · F extends, V retracts"
        aria-expanded={open}
        aria-controls={open ? 'flap-slider' : undefined}
        onClick={() => setOpen(!open)}
      >
        <span>FLAPS</span>
        <strong>{round(sim.running ? f.flaps : f.flapTarget)}°</strong>
      </button>
      {open && (
        <div className="flap-slider glass" id="flap-slider">
          <div className="flap-angles" aria-hidden="true">
            {stops.map((angle, index) => (
              <b key={angle} data-selected={index === selected}>
                {angle}°
              </b>
            ))}
            <div className="flap-fill" style={{ width: (selected / (stops.length - 1)) * 100 + '%' }} />
          </div>
          <input
            type="range"
            aria-label="Flaps"
            aria-valuetext={f.flapTarget + '°'}
            min={0}
            max={stops.length - 1}
            step={1}
            value={selected}
            onChange={(e) => {
              f.flapTarget = stops[e.currentTarget.valueAsNumber]
              sim.dirty()
            }}
            onPointerUp={(e) => e.currentTarget.blur()}
          />
        </div>
      )}
    </div>
  )
}
function Systems({ touch }: { touch: boolean }) {
  const f = sim.f
  const gear = f.wheels.some((w) => w.busted)
    ? 'FAIL'
    : f.gear === 1 && f.gearTarget === 1
      ? 'DOWN'
      : f.gear === 0 && f.gearTarget === 0
        ? 'UP'
        : f.gearTarget
          ? 'EXT'
          : 'RET'
  return (
    <div className="systems" role="group" aria-label="Aircraft systems">
      {touch ? (
        <WheelBrake />
      ) : (
        <label className="thr" title="Throttle · Drag or use W / S">
          <span>THR</span>
          <strong>{round(f.throttle * 100)}%</strong>
          <input
            type="range"
            min="0"
            max="100"
            aria-label="Throttle"
            aria-valuetext={round(f.throttle * 100) + '%'}
            value={round(f.throttle * 100)}
            onChange={(e) => {
              f.setThrottle(+e.target.value / 100)
              sim.dirty()
            }}
            onPointerUp={(e) => e.currentTarget.blur()}
          />
        </label>
      )}
      <FlapControl key={sim.resetId} />
      <button
        disabled={f.spec.fixedGear}
        title={f.spec.fixedGear ? 'Fixed landing gear' : 'Landing gear · G'}
        onClick={() => sim.action('KeyG')}
      >
        <span>GEAR</span>
        <strong className={gear === 'DOWN' ? 'green' : gear === 'UP' ? '' : 'orange'}>
          {f.spec.fixedGear && gear === 'DOWN' ? 'FIXED' : gear}
        </strong>
      </button>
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
    ['Speed brakes', 'X'],
    ['Wheel brakes', 'B'],
    ['Reverse thrust', 'T'],
    ['Parking brake', 'L'],
  ],
  [
    'View & simulation',
    ['Cycle camera', 'C'],
    ['Cockpit / chase', 'I'],
    ['Look / zoom', 'Drag', 'Scroll'],
    ['Map', 'M'],
    ['Hide instruments', 'H'],
    ['Pause / resume', 'P'],
    ['Reset flight', 'R'],
  ],
] as const
const titles = {
  account: 'Player account',
  downloads: 'Downloads',
  install: 'Install game',
  controls: 'Flight controls',
  map: 'Navigation map',
  settings: 'Settings',
  pause: 'Flight paused',
}
function Modal({ panel, tilt }: { panel: Panel; tilt: ReturnType<typeof useTiltControls> }) {
  const dialog = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    const previous = document.activeElement
    dialog.current?.focus()
    return () => {
      if (previous instanceof HTMLElement) previous.focus({ preventScroll: true })
    }
  }, [])
  const f = sim.f
  const flight = sim.normalFlight
  const next = flight?.next
  const touch = useTouchMode()
  const nested = sim.panels.length > 1
  const allAircraft = sim.menu && sim.signedIn
  const atLimit = panel === 'pause' && f.limit
  const title = atLimit ? 'Edge of scenery reached' : titles[panel]
  return (
    <div className="overlay" onPointerDown={() => sim.close()}>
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
            {panel === 'pause' && <span className="pausedAircraft">{f.spec.name}</span>}
          </div>
          {!atLimit && (
            <button aria-label={nested ? 'Back' : 'Close'} onClick={() => sim.close()}>
              {nested ? <ArrowLeft /> : <X />}
            </button>
          )}
        </header>
        {panel === 'account' && <Account />}
        {panel === 'downloads' && <Downloads />}
        {panel === 'install' && <InstallHelp />}
        {panel === 'controls' && touch && (
          <div className="touchGuide">
            <div className="tiltGuide">
              <h3>Tilt</h3>
              <p>
                Tilt left or right to roll. Every camera follows your device, even on the ground.
                Tip the top edge toward you to raise the nose or away to lower it. Pause and resume to recenter.
              </p>
            </div>
            <h3>Left joystick</h3>
            <p>
              Move sideways to roll. Push up to lower the nose. To take off, pull down gently at{' '}
              {allAircraft ? '55 kt in the Cessna or 140 kt in either jet' : f.spec.rotate + ' kt'}.
            </p>
            <h3>Right slider</h3>
            <p>
              Slide up or down to set power. Drag sideways to steer or use the rudder. Release to center the
              rudder and keep your power setting.
            </p>
            <h3>Bottom buttons</h3>
            <p>
              Hold Brake to slow down. Tap Flaps and slide to the angle you want. Tap Flaps again to close.{' '}
              {allAircraft || !f.spec.fixedGear
                ? 'Tap Gear in flight on either jet.'
                : 'The Cessna has fixed gear.'}
            </p>
            <h3>Camera</h3>
            <p>
              Tap the view to bring back the controls after three seconds of inactivity.{' '}
              Drag the scene with one finger to look around. Spread two fingers to zoom in or pinch to zoom
              out. From Chase, tap the camera once for Cockpit. Tap the frame icon to look forward and reset
              zoom.
            </p>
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
                        (allAircraft || !f.spec.fixedGear || !['G', 'X', 'T'].includes(key)),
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
              Hold W for takeoff and gently pull back with ↓ at{' '}
              {allAircraft ? '55 kt in the Cessna or 140 kt in either jet' : f.spec.rotate + ' kt'}. Hold B to
              brake after touchdown.{' '}
              {allAircraft
                ? 'Both jets have retractable gear, speed brakes and reverse thrust.'
                : f.spec.fixedGear
                  ? 'The Cessna has fixed landing gear.'
                  : 'Lower the gear with G before landing. Press X for speed brakes after touchdown.'}
            </p>
            <p>In the cockpit, drag to look around and scroll to zoom. Double-click to look forward again.</p>
          </>
        )}
        {panel === 'controls' && f.fbw && (
          <p>
            In flight the A320 trims automatically. Center the sidestick to hold a bank up to 33°. Above 33°,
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
            <div className="setting">
              Engine volume
              <input
                type="range"
                aria-label="Engine volume"
                value={sim.muted ? 0 : sim.volume * 100}
                onChange={(e) => {
                  sim.volume = +e.target.value / 100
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
            <p>
              707 by{' '}
              <a
                href="https://sketchfab.com/3d-models/boeing-707-98277cafde184981a02c11388468b2aa"
                target="_blank"
              >
                1883
              </a>{' '}
              · Cessna 172 by{' '}
              <a
                href="https://sketchfab.com/3d-models/cessna-172-wip-731b2971c64d42fd9205bb8324f37dc3"
                target="_blank"
              >
                Meee
              </a>{' '}
              · A320-200 by{' '}
              <a
                href="https://sketchfab.com/3d-models/a320-200-with-cockpit-plain-09d408791ef444158166d017a46f1aa1"
                target="_blank"
              >
                TonyWony
              </a>{' '}
              ·{' '}
              <a href="https://creativecommons.org/licenses/by/4.0/" target="_blank">
                CC BY 4.0
              </a>{' '}
              · Modified geometry and materials. Scenery © IGN France, Mapzen &amp; contributors, ©swisstopo.
              Contains modified Copernicus Sentinel data 2025. Sky by Poly Haven.{' '}
              <a href="/credits.txt" target="_blank">
                Credits
              </a>
              {' · '}
              <a href="/about/" target="_blank" rel="noopener">About</a>
              {' · '}
              <a href="/privacy/" target="_blank" rel="noopener">Privacy policy</a>
            </p>
          </>
        )}
        {panel === 'map' && (
          <>
            <MapImage large />
            {flight && !flight.result && (
              <div className="setting">
                {flight.route.destination.name} · RWY {flight.route.runway}
                <b>{(flight.remaining(f.p) / 1000).toFixed(1)} km</b>
              </div>
            )}
            {next && !flight?.result && (
              <div className="setting">
                {next.entry ? 'END' : 'Next gate'}
                <b>
                  {hdg(heading(Math.atan2(next.position.x - f.p.x, f.p.z - next.position.z)))}° ·{' '}
                  {round(next.position.y * 3.28084)} ft
                </b>
              </div>
            )}
            {fieldsAt(f.p.x).map((a) => (
              <div className="setting" key={a.id}>
                {a.name} · {a.id}
                <b>
                  {hdg(heading(Math.atan2(a.x - f.p.x, f.p.z - a.z)))}° &nbsp; {(dist(a) / 1852).toFixed(1)}{' '}
                  NM
                </b>
              </div>
            ))}
          </>
        )}
      </div>
    </div>
  )
}
function MapTransfer({ flight }: { flight: NormalFlight }) {
  const { transition, route } = flight
  useEffect(() => {
    // Show the cover before building terrain, even if all textures are cached.
    if (transition === 'rendering') return
    const timer = window.setTimeout(
      () => {
        if (flight !== sim.normalFlight) return
        if (transition === 'loading') flight.enterMap(sim.f)
        else flight.transition = undefined
        sim.dirty()
      },
      transition === 'loading' ? 600 : 950,
    )
    return () => clearTimeout(timer)
  }, [flight, transition])
  return (
    <div className="loading map-transfer" role="status" data-phase={transition}>
      <PlaneLanding aria-hidden="true" />
      <span>Loading {inEngadin(route.destination.x) ? 'the Engadin' : 'the French Alps'}</span>
      <strong>{route.destination.name}</strong>
      <span>
        {route.destination.id} · Runway {route.runway}
      </span>
      <progress aria-label="Loading scenery" />
    </div>
  )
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
    f.spoiler && 'Speed brakes',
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

export function HUD() {
  useFlightWakeLock(sim.flying)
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
      if (sim.flying) update()
    }
  }, [])
  const f = sim.f,
    field = nearest(f.p.x, f.p.z)
  const atAirport =
    f.agl < 8 &&
    f.ias < 45 &&
    !f.crashed &&
    field.weight(field.along(f.p.x, f.p.z), field.across(f.p.x, f.p.z)) > 0.9
  const status = useFlightStatus(f)
  const open = (p: Panel) => () => sim.open(p)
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
      {!sim.menu && !sim.hidden && !cockpit && <div className="shade" />}
      {!sim.ready && <div className="menu-poster" data-model={f.model} />}
      {sim.menu ? (
        <MainMenu key={sim.signedIn ? 'pilot' : 'guest'} step={sim.menu} />
      ) : !sim.hidden ? (
        <div
          className={cockpit ? 'instruments cockpit' : 'instruments'}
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
            <button
              aria-label="Cycle camera"
              title={`${sim.view} view · Cycle camera (C) · Cockpit (I)`}
              onClick={() => sim.action('KeyC')}
            >
              <Camera />
            </button>
            <button title={sim.muted ? 'Enable sound' : 'Mute sound'} onClick={() => sim.toggleSound()}>
              {sim.muted ? <VolumeX /> : <Volume2 />}
            </button>
            {cockpit && (
              <button title="Recenter cockpit view" onClick={() => sim.camera('Cockpit')}>
                <Scan />
              </button>
            )}
          </div>
          {!cockpit && (
            <>
              <Compass />
              <Tape />
              <Tape alt />
            </>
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
            {(!cockpit || touch) && <Systems touch={touch} />}
          </div>
          <button title="Navigation map · M" className="minimap" onClick={open('map')}>
            {atAirport ? <TaxiMap field={field} flight={f} /> : <MapImage />}
            <span>
              <Expand size={15} />
            </span>
          </button>
          {touch && sim.flying && <TouchControls tilt={tilt.enabled} />}
        </div>
      ) : (
        <button className="show glass" title="Show instruments" onClick={() => sim.action('KeyH')}>
          <Eye />
        </button>
      )}
      {sim.panel && <Modal key={sim.panel} panel={sim.panel} tilt={tilt} />}
      {sim.normalFlight?.transition && <MapTransfer flight={sim.normalFlight} />}
    </div>
  )
}
