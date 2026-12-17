import { useEffect, useLayoutEffect, useReducer, useRef } from 'react'
import {
  Camera,
  Check,
  ChevronDown,
  ChevronRight,
  Keyboard,
  Maximize,
  Pause,
  Play,
  RotateCcw,
  Volume2,
  VolumeX,
  X,
  TriangleAlert,
  PlaneTakeoff,
  Expand,
  SlidersHorizontal,
  Eye,
  House,
} from 'lucide-react'
import { MainMenu } from './MainMenu'
import { sim, views, type Panel } from './sim'
import { scenarios } from './flight'
import { J, nearest, fields, heading, rad, waterAt } from './world'
import { bounds } from './terrain'
const round = Math.round
const hdg = (d: number) => String(round(d) % 360).padStart(3, '0')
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
    n = alt ? f.p.y * 3.28084 : f.ias,
    unit = alt ? 50 : 5
  return (
    <section className={'tape ' + (alt ? 'alt' : 'ias')}>
      <div className="ticks">
        {sequence(11).map((i) => {
          const x = Math.floor(n / unit) + i
          if (x < 0) return null
          return (
            <div
              className={'tick ' + (x % 2 ? '' : 'major')}
              key={x}
              style={{ top: 50 + (n / unit - x) * 5.5 + '%' }}
            >
              {x % 2 === 0 && <span>{x * unit}</span>}
            </div>
          )
        })}
      </div>
      <div className="tapeLabel">{alt ? 'ALT · FT' : 'IAS · KT'}</div>
      <div className="readout">{round(n)}</div>

      <div className="supplement">
        {alt ? (
          <>
            <b>VS</b> {f.v.y > 0.04 ? '+' : ''}
            {round(f.v.y * 19.685) * 10} <small>FPM</small>
          </>
        ) : (
          <>
            <b>GS</b> {round(Math.hypot(f.v.x, f.v.z) * 1.94384)} <small>KTS</small>
          </>
        )}
      </div>
    </section>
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
    const cx = large ? -30500 : f.p.x,
      cz = large ? -11900 : f.p.z
    const scale = large
      ? Math.min(0.0099, 393 / (Math.abs(f.p.x - cx) + 1), 207 / (Math.abs(f.p.z - cz) + 1))
      : 0.012
    const map = bounds('region')
    const x = (v: number) => (v - cx) * scale + w / 2,
      z = (v: number) => (v - cz) * scale + h / 2
    g.setTransform(2, 0, 0, 2, 0, 0)
    g.fillStyle = '#192532'
    g.fillRect(0, 0, w, h)
    g.drawImage(sim.images.region.image as HTMLImageElement, x(map.x), z(map.y), map.z * scale, map.w * scale)
    g.fillStyle = 'rgba(10,23,31,.33)'
    g.fillRect(0, 0, w, h)
    g.textAlign = 'center'
    g.textBaseline = 'middle'
    for (const field of fields) {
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
      g.fillRect(a - width / 2, top - 11, width, 22)
      g.fillStyle = '#fff'
      g.fillText(label, a, top)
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
  }, [large, sim.resetId, Math.floor(f.elapsed * 6)])
  return (
    <canvas
      aria-label="Moving map of the French Alps"
      ref={ref}
      width={large ? 1700 : 440}
      height={large ? 960 : 440}
    />
  )
}
function Systems() {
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
    <div className="systems glass">
      <div className="thr" title="Throttle · W / S">
        <label>
          THR{' '}
          <strong>
            {round(f.throttle * 100)}
            <small>%</small>
          </strong>
        </label>
        <div className="level">
          <i style={{ width: 100 * f.throttle + '%' }} />
        </div>
        <input
          type="range"
          min="0"
          max="100"
          aria-label="Throttle"
          value={round(f.throttle * 100)}
          onChange={(e) => {
            f.throttle = +e.target.value / 100
            f.brake = false
            f.reverse = false
            sim.dirty()
          }}
          onPointerUp={(e) => e.currentTarget.blur()}
        />
      </div>
      <button
        title="Flaps · F extends, V retracts"
        onClick={() => {
          if (f.flapTarget === f.spec.maxFlaps) f.flapTarget = 0
          else f.lever(1)
          sim.dirty()
        }}
      >
        <span>FLAPS</span>
        <strong>
          <svg viewBox="0 0 26 18">
            <path d="M1 7 Q1 3 7 4 L16 6 16 9 2 9 Z M18 7 L25 10 24 13 18 10 Z" fill="currentColor" />
          </svg>
          {round(sim.running ? f.flaps : f.flapTarget)}°
        </strong>
      </button>
      <button
        disabled={f.spec.fixedGear}
        title={f.spec.fixedGear ? 'Fixed landing gear' : 'Landing gear · G'}
        onClick={() => sim.action('KeyG')}
      >
        <span>GEAR</span>
        <strong className={gear === 'DOWN' ? 'green' : gear === 'UP' ? '' : 'orange'}>
          <svg viewBox="0 0 20 19" stroke="currentColor" fill="none" strokeWidth="1.8">
            <path d="M4 1h12M10 1v9M7 5l3 3 3-3" />
            <circle cx="10" cy="13" r="4.5" />
          </svg>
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
    ['Orbit / zoom', 'Drag', 'Scroll'],
    ['Map', 'M'],
    ['Hide instruments', 'H'],
    ['Pause / resume', 'P'],
    ['Reset flight', 'R'],
  ],
] as const
const titles = {
  controls: 'Flight controls',
  flights: 'Choose a flight',
  map: 'Navigation map',
  settings: 'Settings',
  pause: 'Flight paused',
}
function Modal({ panel }: { panel: Exclude<Panel, '' | 'camera'> }) {
  const f = sim.f
  function fullscreen() {
    if (document.fullscreenElement) document.exitFullscreen()
    else document.documentElement.requestFullscreen()
  }
  return (
    <div className="overlay" onPointerDown={() => sim.open('')}>
      <div
        role="dialog"
        aria-label={titles[panel]}
        className={'panel ' + panel}
        onPointerDown={(e) => e.stopPropagation()}
      >
        <header>
          <h2>{titles[panel]}</h2>
          <button aria-label="Close" onClick={() => sim.open('')}>
            <X />
          </button>
        </header>
        {panel === 'controls' && (
          <>
            <div className="bindings">
              {bindings.map(([title, ...items]) => (
                <div key={title}>
                  <h3>{title}</h3>
                  {items
                    .filter(([, key]) => sim.menu || f.model === '707' || !['G', 'X', 'T'].includes(key))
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
              {sim.menu ? '55 kt in the Cessna or 140 kt in the 707' : f.spec.rotate + ' kt'}. Hold B to brake
              after touchdown.{' '}
              {sim.menu
                ? 'Gear, speed brakes and reverse thrust are available on the 707.'
                : f.spec.fixedGear
                  ? 'The Cessna has fixed landing gear.'
                  : 'Lower the gear with G before landing. Press X for speed brakes after touchdown.'}
            </p>
            <p>
              Press 1–5 to load a flight, K for controls, or Space to start. Choose Chase view for runway
              alignment.
            </p>
          </>
        )}
        {panel === 'flights' && (
          <>
            {f.limit && (
              <p className="orange">You reached the edge of the scenery. Select a flight to return.</p>
            )}
            {scenarios.map((s, i) => (
              <button className="option" key={s.title} onClick={() => sim.reset(i)}>
                <kbd>{i + 1}</kbd>
                <div>
                  {s.title}
                  <small>{s.description}</small>
                </div>
                <span>{s.code}</span>
                <ChevronRight />
              </button>
            ))}
            <button className="option" onClick={() => sim.mainMenu()}>
              <House /> Main menu
            </button>
          </>
        )}
        {panel === 'pause' && (
          <>
            <button className="option active" onClick={() => sim.open('')}>
              <Play /> Resume flight
            </button>
            <button className="option" onClick={() => sim.reset(f.scenario)}>
              <RotateCcw /> Reset flight
            </button>
            <button className="option" onClick={() => sim.open('flights')}>
              <PlaneTakeoff /> Choose a flight
            </button>
            <button className="option" onClick={() => sim.open('controls')}>
              <Keyboard /> Controls
            </button>
            <button className="option" onClick={() => sim.mainMenu()}>
              <House /> Main menu
            </button>
          </>
        )}
        {panel === 'settings' && (
          <>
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
                  sim.dirty()
                }}
              />
            </div>
            <div className="setting">
              Render quality
              <select
                value={sim.quality}
                onChange={(e) => {
                  sim.quality = +e.target.value
                  sim.dirty()
                }}
              >
                <option value="0.7">Performance</option>
                <option value="1">Standard</option>
                <option value="1.5">High</option>
              </select>
            </div>
            <button
              className="setting"
              onClick={() => {
                sim.shake = !sim.shake
                sim.dirty()
              }}
            >
              Impact camera shake <b>{sim.shake ? 'On' : 'Off'}</b>
            </button>
            {document.fullscreenEnabled && (
              <button className="setting" onClick={fullscreen}>
                Fullscreen <Maximize />
              </button>
            )}
            {!sim.menu && (
              <button
                className="setting"
                onClick={() => {
                  sim.hidden = true
                  sim.open('')
                }}
              >
                Hide instruments <kbd>H</kbd>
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
              ·{' '}
              <a href="https://creativecommons.org/licenses/by/4.0/" target="_blank">
                CC BY 4.0
              </a>{' '}
              · Modified geometry and materials. Terrain © IGN France, Mapzen &amp; contributors. Sky by Poly
              Haven.{' '}
              <a href="/credits.txt" target="_blank">
                Credits
              </a>
            </p>
          </>
        )}
        {panel === 'map' && (
          <>
            <MapImage large />
            {fields.map((a) => (
              <div className="setting" key={a.id}>
                {a.name} · {a.id}
                <b>
                  {hdg(heading(Math.atan2(a.x - f.p.x, f.p.z - a.z)))}° &nbsp; {(dist(a) / 1852).toFixed(1)}{' '}
                  NM
                </b>
              </div>
            ))}
            <button className="option active" onClick={() => sim.open('flights')}>
              <PlaneTakeoff />
              Choose a flight
            </button>
          </>
        )}
      </div>
    </div>
  )
}
function Touch() {
  const key = (k: string, label: string) => (
    <button
      className="glass"
      onPointerDown={(e) => {
        e.currentTarget.setPointerCapture(e.pointerId)
        sim.start()
        sim.f.keys.add(k)
      }}
      onLostPointerCapture={() => sim.f.keys.delete(k)}
    >
      {label}
    </button>
  )
  return (
    <div className="touch">
      <div>
        {key('KeyQ', 'L')}
        {key('KeyB', 'BRK')}
        {key('KeyE', 'R')}
      </div>
      <div>
        {key('ArrowLeft', '←')}
        <span>
          {key('ArrowUp', '↑')}
          {key('ArrowDown', '↓')}
        </span>
        {key('ArrowRight', '→')}
      </div>
    </div>
  )
}
export function HUD() {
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
  const status = f.crashed
    ? 'Airframe failure'
    : f.stall
      ? 'Stall'
      : f.gear < 0.9 && f.agl < 75 && f.v.y < -1 && !waterAt(f.p.x, f.p.z)
        ? 'Gear up'
        : f.reportTime > f.elapsed
          ? f.report
          : f.frame.ditchTime >= 0 && f.agl < 2 && waterAt(f.p.x, f.p.z)
            ? 'Afloat'
            : f.brake
              ? 'Parking brake'
              : f.reverse
                ? 'Reverse thrust'
                : f.spoiler
                  ? 'Speed brakes'
                  : f.grounded && f.ias >= f.spec.rotate - 1
                    ? 'Rotate'
                    : f.integrity < 0.9
                      ? 'Airframe damage'
                      : ''
  const open = (p: Panel) => () => sim.open(p)
  return (
    <div
      className="hud"
      onClickCapture={(e) => {
        if (e.target instanceof Element) (e.target.closest('button') as HTMLElement)?.blur()
      }}
    >
      {sim.menu ? (
        <MainMenu step={sim.menu} />
      ) : !sim.hidden ? (
        <>
          <div className="shade" />
          <button className="aircraft glass" onClick={open('flights')} title="Choose flight · 1–5">
            <svg viewBox="0 0 40 40" className="aircraftIcon">
              <path
                fill="currentColor"
                d="M19 3Q21 0 22 7L23 15 38 24 38 27 23 22 22 32 27 36 27 38 20 36 13 38 13 36 18 32 17 22 2 27 2 24 17 15 18 7Z"
              />
            </svg>
            <span>
              {f.spec.name}
              <small>
                {field.name} <i /> {field.id}
              </small>
            </span>
            <ChevronDown size={16} />
          </button>
          <Compass />
          <div className="topRight">
            <button className="glass viewButton" title="Camera · C" onClick={open('camera')}>
              <Camera />
              <span>{views[sim.view]}</span>
              <ChevronDown size={14} />
            </button>
            <div className="glass tools">
              <button title={sim.muted ? 'Enable sound' : 'Mute sound'} onClick={() => sim.toggleSound()}>
                {sim.muted ? <VolumeX /> : <Volume2 />}
              </button>
              <button title="Settings" onClick={open('settings')}>
                <SlidersHorizontal />
              </button>
            </div>
            {sim.panel === 'camera' && (
              <div className="viewPicker glass">
                {views.map((v, i) => (
                  <button
                    key={v}
                    onClick={() => {
                      sim.camera(i)
                      sim.open('')
                    }}
                  >
                    {v}
                    {i === sim.view && <Check size={16} />}
                  </button>
                ))}
              </div>
            )}
          </div>
          <Tape />
          <Tape alt />
          <Systems />
          <button title="Navigation map · M" className="minimap" onClick={open('map')}>
            <MapImage />
            <span>
              <Expand size={15} />
            </span>
          </button>
          <div className="dock glass">
            <button title="Controls · K" onClick={open('controls')}>
              <Keyboard />
              <span>Controls</span>
            </button>
            <button className="primary" onClick={() => sim.pause()}>
              {sim.running ? (
                <>
                  <Pause fill="currentColor" />
                  Pause <kbd>P</kbd>
                </>
              ) : (
                <>
                  <Play fill="currentColor" />
                  Fly <kbd>SPACE</kbd>
                </>
              )}
            </button>
            <button title="Reset flight · R" onClick={() => sim.reset(f.scenario)}>
              <RotateCcw />
              <span>Reset</span>
            </button>
          </div>
          {status && (
            <div className="status glass">
              {(f.crashed || f.stall) && <TriangleAlert size={17} />} {status}
            </div>
          )}
          {sim.running && f.agl < 360 && !f.crashed && (
            <div className="radioAlt glass">
              RA <b>{Math.max(0, round((f.agl - f.spec.clearance) * 3.28084))}</b> FT
            </div>
          )}
          {sim.flying && <Touch />}
        </>
      ) : (
        <button className="show glass" title="Show instruments" onClick={() => sim.action('KeyH')}>
          <Eye />
        </button>
      )}
      {sim.panel && sim.panel !== 'camera' && <Modal panel={sim.panel} />}
    </div>
  )
}
