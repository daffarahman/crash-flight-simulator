import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import {
  ArrowLeft,
  Check,
  ChevronLeft,
  ChevronRight,
  Cloud,
  LoaderCircle,
  Map,
  CircleParkingOff,
  Plane,
  PlaneTakeoff,
  Sun,
  Sunrise,
  Sunset,
  Moon,
  TriangleAlert,
} from 'lucide-react'
import { aircraftFile, aircraft, models, type Model } from './aircraft'
import { airborne, finalApproach, runwayNumber, startsAt, type FlightStart, type AirStart } from './starts'
import { J, type Field } from './world'
import { DeparturePicker, FreeStarts } from './DeparturePicker'
import { AirportChart } from './AirportChart'
import { RouteChart } from './RouteChart'
import { planRoute, type Route } from './routes'
import { guestFlight, sim, type MenuStep } from './sim'
import { checkSession } from './Account'
import {
  aircraftPacks,
  download,
  missingPack,
  sceneryPacks,
  starter,
  useDownloads,
  type Pack,
} from './downloads'
import { touchPortrait, usePwa } from './pwa'
import './menu.css'
import { Airports, Hangar, AircraftRow } from './Hangar'
import { clockText } from './time'

const presets = [
  { name: 'Sunrise', minutes: 390, icon: Sunrise },
  { name: 'Noon', minutes: 720, icon: Sun },
  { name: 'Sunset', minutes: 1050, icon: Sunset },
  { name: 'Night', minutes: 1170, icon: Moon },
]

function TimeIcon({ minutes }: { minutes: number }) {
  if (minutes < 300 || minutes >= 1140) return <Moon />
  if (minutes < 450) return <Sunrise />
  if (minutes >= 990) return <Sunset />
  return <Sun />
}

function TimePicker() {
  const value = sim.startMinutes
  const hour = Math.floor(value / 60)
  const minute = value % 60
  function change(time: number) {
    sim.startMinutes = time
    sim.dirty()
  }
  function digits(count: number) {
    return Array.from({ length: count }, (_, i) => (
      <option key={i} value={i}>
        {String(i).padStart(2, '0')}
      </option>
    ))
  }
  return (
    <div className="time-picker" role="group" aria-label="Start time">
      <div className="time-digits">
        <select aria-label="Hour" value={hour} onChange={(e) => change(+e.target.value * 60 + minute)}>
          {digits(24)}
        </select>
        <span>:</span>
        <select aria-label="Minute" value={minute} onChange={(e) => change(hour * 60 + +e.target.value)}>
          {digits(60)}
        </select>
      </div>
      <div className="time-scale">
        <input
          type="range"
          aria-label="Time of day"
          min={0}
          max={1439}
          value={value}
          aria-valuetext={clockText(value)}
          onChange={(e) => change(e.target.valueAsNumber)}
        />
        <small>Local time · 24-hour day</small>
      </div>
      <div className="time-presets">
        {presets.map(({ name, minutes, icon: Icon }) => (
          <button key={name} aria-pressed={minutes === value} onClick={() => change(minutes)}>
            <Icon />
            {name}
          </button>
        ))}
      </div>
      <button className="menu-nav time-done" aria-label="Done" onClick={() => sim.menuBack()}>
        <Check />
        <span>Done</span>
      </button>
    </div>
  )
}

function StartButton({ plan, obstacle }: { plan: FlightStart | Route; obstacle?: Model }) {
  const { online, applying } = usePwa()
  const setup = useRef(0)
  const model = sim.f.model
  // A delayed account response must not launch an old setup after edits or dismissal.
  useLayoutEffect(
    () => () => {
      setup.current++
    },
    [plan, obstacle, model],
  )
  const [checking, setChecking] = useState(false)
  const maps = 'gates' in plan ? sceneryPacks(plan.start.field, plan.destination) : sceneryPacks(plan.field)
  const missing = missingPack(maps, obstacle)

  async function launch() {
    if (!guestFlight(plan, model, obstacle)) {
      const page = sim.menu
      const version = setup.current
      setChecking(true)
      const authenticated = await checkSession()
      setChecking(false)
      if (!authenticated) {
        if (!sim.signedIn && !sim.panel && sim.menu === 'mode') sim.open('account')
        return
      }
      if (version !== setup.current || sim.panel || !sim.menu || sim.menu !== page) return
    }
    if (!touchPortrait.matches) sim.launch(plan, obstacle)
  }
  let label = 'Start flight'
  if (checking) label = 'Checking…'
  else if (missing) {
    if (missing.busy) label = 'LOADING'
    else if (!online) label = 'Offline'
    else if (missing.error) label = missing.model ? 'Retry aircraft' : 'Retry scenery'
    else label = 'Download'
  } else if (!sim.ready) label = 'LOADING'
  const waiting = checking || (missing ? missing.busy : !sim.ready)
  return (
    <>
      <button
        className="time-button"
        aria-label={'Start time · ' + clockText(sim.startMinutes)}
        onClick={() => sim.menuNext('time')}
      >
        <small>
          <TimeIcon minutes={sim.startMinutes} /> Time
        </small>
        <strong>{clockText(sim.startMinutes)}</strong>
      </button>
      <button
        className="weather-button"
        aria-label={'Weather · Cloud density ' + sim.clouds.density + '%'}
        aria-haspopup="dialog"
        onClick={() => sim.open('weather')}
      >
        <small>
          <Cloud /> Weather
        </small>
        <strong>{sim.clouds.density}%</strong>
      </button>
      <button
        className="menu-action"
        onClick={missing ? () => download(missing) : launch}
        aria-busy={waiting || undefined}
        disabled={applying || waiting || (!!missing && !online)}
      >
        {(!waiting || checking) && (
          <span className="mode-symbol">
            {checking ? <LoaderCircle className="menu-spinner" /> : <PlaneTakeoff />}
          </span>
        )}
        <strong>{label}</strong>
      </button>
    </>
  )
}

const modes = [
  { id: 'normal', title: 'Normal flight' },
  { id: 'free', title: 'Free flight' },
  { id: 'scenarios', title: 'Scenarios' },
] as const

function Modes() {
  return (
    <div className="hangar-row scenery flight-modes" role="group" aria-label="Flight mode">
      {modes.map(({ id, title }) => (
        <button key={id} onClick={() => sim.menuNext(id)}>
          <img src={'/preview-' + id + '.jpg'} alt="" draggable={false} />
          <strong>{title}</strong>
        </button>
      ))}
    </div>
  )
}

function Scenarios({ selected, choose }: { selected: AirStart; choose: (start: AirStart) => void }) {
  const options = airborne.filter((s) => sim.canVisit(s.field))
  const index = options.indexOf(selected)
  const row = useRef<HTMLDivElement>(null)
  const drag = useRef<number | undefined>(undefined)
  const moved = useRef(false)
  const multiple = options.length > 1
  function move(delta: number, from = index) {
    const next = (from + delta + options.length) % options.length
    choose(options[next])
    row.current?.querySelectorAll('button')[next]?.focus({ preventScroll: true })
  }
  useLayoutEffect(() => {
    const strip = row.current!
    const current = strip.querySelectorAll('button')[index]
    if (!current) return
    const center = (behavior: ScrollBehavior = 'auto') =>
      strip.scrollTo({ left: current.offsetLeft + (current.offsetWidth - strip.clientWidth) / 2, behavior })
    center()
    let width = strip.clientWidth
    const observer = new ResizeObserver(() => {
      if (width === strip.clientWidth) return
      width = strip.clientWidth
      center('instant')
    })
    observer.observe(strip)
    return () => observer.disconnect()
  }, [index])
  return (
    <div
      className="scenario-strip"
      onKeyDown={(e) => {
        if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
          e.preventDefault()
          const focused = Array.from(row.current!.children).indexOf(e.target as Element)
          move(e.key === 'ArrowRight' ? 1 : -1, focused < 0 ? index : focused)
        }
      }}
    >
      {multiple && (
        <button className="step-arrow" aria-label="Previous scenario" onClick={() => move(-1)}>
          <ChevronLeft />
        </button>
      )}
      <div
        className="hangar-row scenery menu-choices"
        ref={row}
        role="group"
        aria-label="Scenarios"
        onPointerDown={(e) => {
          if (!e.isPrimary || e.button !== 0 || !multiple) return
          drag.current = e.clientX
          moved.current = false
          if (e.target instanceof Element) e.target.closest('button')?.setPointerCapture(e.pointerId)
        }}
        onPointerCancel={() => {
          drag.current = undefined
        }}
        onPointerUp={(e) => {
          if (drag.current === undefined || !e.isPrimary) return
          const distance = e.clientX - drag.current
          drag.current = undefined
          moved.current = Math.abs(distance) > 28
          if (moved.current) move(distance < 0 ? 1 : -1)
        }}
        onClickCapture={(e) => {
          if (e.detail && moved.current) e.stopPropagation()
        }}
      >
        {options.map((s) => (
          <button
            key={s.title}
            onClick={() => {
              choose(s)
              sim.menuNext('scenario-ready')
            }}
          >
            <img
              src={s.field.island ? '/preview-canaries.jpg' : '/preview-' + s.field.id + '.jpg'}
              alt=""
              draggable={false}
            />
            <small>{s.field.id}</small>
            <strong>{s.title}</strong>
          </button>
        ))}
      </div>
      {multiple && (
        <button className="step-arrow" aria-label="Next scenario" onClick={() => move(1)}>
          <ChevronRight />
        </button>
      )}
    </div>
  )
}

function RouteSummary() {
  const { start, destination, landing, runway, distance } = sim.route
  const warning =
    start.field === J && start.course === J.course
      ? 'Uphill takeoff on 22 is experimental. Try runway 04.'
      : !sim.f.spec.fixedGear && [start.field, destination].some((f) => f.island && f.length < 1700)
        ? 'Short island runway. Try the ' + starter.label + '.'
        : !sim.f.spec.fixedGear && (start.field === J || destination === J)
          ? 'Short runway at Courchevel. Try the ' + starter.label + '.'
          : destination === J && runway === '04'
            ? 'Runway 04 has a steep approach over the ridge.'
            : ''
  return (
    <div className="hangar-row scenery route-summary" role="group" aria-label="Normal flight">
      <button className="route-map" aria-label="Route map" onClick={() => sim.menuNext('route-map')}>
        <img src={'/preview-' + destination.id + '.jpg'} alt="" draggable={false} />
        <small>
          <Map /> Route map · {(distance / 1000).toFixed(1)} km
        </small>
        <strong>
          {start.field.id} {runwayNumber(start)} → {destination.id} {runwayNumber(landing)}
        </strong>
        {warning && (
          <span className="route-warning" role="status">
            <TriangleAlert />
            {warning}
          </span>
        )}
      </button>
      <StartButton plan={sim.route} />
    </div>
  )
}

function Obstacles({ choose }: { choose: (model?: Model) => void }) {
  return (
    <AircraftRow obstacles>
      <button onClick={() => choose()}>
        <span className="mode-symbol">
          <CircleParkingOff />
        </span>
        <strong>Clear runway</strong>
      </button>
      {models
        .filter((model) => sim.canUse(model))
        .map((model) => (
          <button key={model} onClick={() => choose(model)}>
            <img
              className="obstacle-plane"
              src={'/preview-' + aircraftFile(model) + '.png'}
              alt=""
              draggable={false}
            />
            <strong>{aircraft[model].name}</strong>
          </button>
        ))}
    </AircraftRow>
  )
}

// A save started in Downloads may still be running when the player selects this pack.
// Recheck after it finishes so the renderer can use the verified files from storage.
function useFlightPack(pack?: Pack) {
  const scanned = useDownloads()
  const { online } = usePwa()
  const saved = pack && !pack.busy && pack.saved === pack.total
  useEffect(() => {
    if (!scanned || !pack || pack.loaded || pack.busy || pack.error) return
    if (online || saved) void download(pack)
  }, [scanned, pack, saved, online])
}

export function MainMenu({ step }: { step: MenuStep }) {
  const [page, setPage] = useState(step)
  const [scenario, setScenario] = useState(sim.airStart)
  const [spot, setSpot] = useState(sim.departure)
  const [approach, setApproach] = useState(false)
  const [obstacle, setObstacle] = useState<Model>()
  const plan = useMemo(() => (approach ? finalApproach(spot) : spot), [approach, spot])
  const { start, landing } = sim.route
  const leaving = step !== page
  // Start loading on selection, while the previous row is still sliding out.
  // Browsing scenarios doesn't commit an airport. Time keeps the existing plan.
  const setupPage = step === 'time' ? (sim.menuHistory.at(-1) ?? 'mode') : step
  const airportPage = page === 'canary-airports' ? sim.menuHistory.at(-1) : page
  function selectedField() {
    if (setupPage === 'scenario-ready') return scenario.field
    if (setupPage === 'landing') return landing.field
    if (
      setupPage === 'takeoff' ||
      setupPage === 'destination' ||
      setupPage === 'route' ||
      setupPage === 'route-map'
    )
      return start.field
    if (setupPage.startsWith('free-') || setupPage === 'obstacle') return spot.field
  }
  const field = selectedField()
  const other =
    setupPage === 'landing'
      ? start.field
      : setupPage === 'route' || setupPage === 'route-map'
        ? landing.field
        : undefined
  const maps = sceneryPacks(field, other)
  const runwayModel = setupPage === 'free-ready' || setupPage === 'free-map' ? obstacle : undefined
  const player = aircraftPacks[sim.f.model]
  const missing = missingPack(maps, runwayModel)
  useFlightPack(maps[0])
  useFlightPack(maps[1])
  // Startup handles the starter aircraft, including a player's choice to remove it.
  useFlightPack(player === starter ? undefined : player)
  useFlightPack(runwayModel && aircraftPacks[runwayModel])

  function chooseAirport(field: Field) {
    if (!sim.canVisit(field)) return
    if (airportPage === 'free') {
      setSpot(startsAt(field, 'Runway')[0])
      setObstacle(undefined)
      sim.menuNext('free-kind')
    } else if (airportPage === 'destination') {
      sim.route = planRoute(start, startsAt(field, 'Runway')[0])
      sim.menuNext('landing')
    } else {
      sim.selectDeparture(field)
      sim.menuNext('takeoff')
    }
  }

  function choices() {
    switch (page) {
      case 'time':
        return <TimePicker />
      case 'mode':
        return <Modes />
      case 'canary-airports':
        return (
          <Airports
            islands
            label={
              airportPage === 'free'
                ? 'Free flight airport'
                : airportPage === 'destination'
                  ? 'Destination'
                  : 'Departure'
            }
            choose={chooseAirport}
          />
        )
      case 'normal':
        return <Airports label="Departure" choose={chooseAirport} />
      case 'takeoff':
        return (
          <DeparturePicker
            start={start}
            label="Takeoff"
            choose={(runway) => {
              sim.route = planRoute(runway, sim.signedIn ? landing : runway)
              sim.menuNext(sim.signedIn ? 'destination' : 'landing')
            }}
          />
        )
      case 'destination':
        return <Airports label="Destination" choose={chooseAirport} />
      case 'landing':
        return (
          <DeparturePicker
            start={landing}
            label="Landing"
            choose={(runway) => {
              sim.route = planRoute(start, runway)
              sim.menuNext('route')
            }}
          />
        )
      case 'route':
        return <RouteSummary />
      case 'route-map':
        return (
          <div className="hangar-row scenery" role="group" aria-label="Route">
            {[start, landing].map((runway, i) => (
              <div className="flight-info" key={i}>
                <img src={'/preview-' + runway.field.id + '.jpg'} alt="" />
                <small>
                  {i ? 'To' : 'From'} · {runway.field.id}
                </small>
                <strong>{runway.title}</strong>
              </div>
            ))}
            <StartButton plan={sim.route} />
          </div>
        )
      case 'free':
        return <Airports label="Free flight airport" choose={chooseAirport} />
      case 'free-kind':
        return (
          <FreeStarts
            field={spot.field}
            choose={(ground, final) => {
              setApproach(final)
              setSpot(ground)
              sim.menuNext('free-spot')
            }}
          />
        )
      case 'free-spot':
      case 'free-map':
        return (
          <DeparturePicker
            start={spot}
            label={approach ? 'Final approach' : 'Start position'}
            choose={(ground) => {
              setSpot(ground)
              if (page === 'free-map') sim.menuBack()
              else sim.menuNext('free-ready')
            }}
          />
        )
      case 'free-ready':
        return (
          <div className="hangar-row scenery free-summary" role="group" aria-label="Free flight">
            <button aria-label="Airport map" onClick={() => sim.menuNext('free-map')}>
              <img src={'/preview-' + spot.field.id + '.jpg'} alt="" draggable={false} />
              <small>
                <Map /> {spot.field.id} {approach && '· Final'}
              </small>
              <strong>{spot.title}</strong>
            </button>
            <button aria-label="Runway obstacle" onClick={() => sim.menuNext('obstacle')}>
              <small>
                <Plane /> Obstacle
              </small>
              <strong>{obstacle ? aircraft[obstacle].name : 'Clear runway'}</strong>
            </button>
            <StartButton plan={plan} obstacle={obstacle} />
          </div>
        )
      case 'obstacle':
        return (
          <Obstacles
            choose={(model) => {
              setObstacle(model)
              sim.menuBack()
            }}
          />
        )
      case 'scenarios':
        return <Scenarios selected={scenario} choose={setScenario} />
      case 'scenario-ready':
        return (
          <div className="hangar-row scenery route-summary" role="group" aria-label="Scenario start">
            <div className="flight-info">
              <img src={'/preview-' + scenario.field.id + '.jpg'} alt="" />
              <strong>{scenario.title}</strong>
              <span className="spot-detail">{scenario.description}</span>
            </div>
            <StartButton plan={scenario} />
          </div>
        )
    }
  }

  return (
    <main className={'menu menu-' + page} inert={sim.panel === 'weather'}>
      <Hangar missing={missing}>
        <header className="departure-bar" inert={leaving} onClickCapture={() => sim.closeOptions()}>
          <nav
            key={page}
            className={'menu-page' + (leaving ? ' leaving' : '')}
            aria-label="Flight setup"
            onAnimationEnd={(event) => {
              if (leaving && event.target === event.currentTarget && event.animationName === 'menu-up')
                setPage(step)
            }}
          >
            {page !== 'mode' && page !== 'time' && (
              <button className="menu-nav menu-back" aria-label="Back" onClick={() => sim.menuBack()}>
                <ArrowLeft />
                <span>Back</span>
              </button>
            )}
            {choices()}
          </nav>
        </header>
        {!sim.menuPanel && page === 'route-map' && (
          <section className="map-view" aria-label="Route preview">
            <RouteChart route={sim.route} />
          </section>
        )}
        {!sim.menuPanel && page === 'free-map' && (
          <section className="map-view" aria-label="Airport preview" inert={leaving}>
            <AirportChart
              start={spot}
              model={sim.f.model}
              obstacle={obstacle}
              choose={(ground) => {
                setSpot(ground)
                sim.menuBack()
              }}
            />
          </section>
        )}
      </Hangar>
    </main>
  )
}
