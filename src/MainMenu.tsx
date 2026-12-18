import { useEffect, useRef, useState } from 'react'
import {
  ArrowLeft,
  ArrowRight,
  Check,
  CircleOff,
  Flag,
  HardDriveDownload,
  Keyboard,
  MapPin,
  MountainSnow,
  PlaneLanding,
  PlaneTakeoff,
  SlidersHorizontal,
  TriangleAlert,
  Volume2,
  VolumeX,
  Waves,
} from 'lucide-react'
import { aircraft, models, type Model } from './aircraft'
import { airborne, finalApproach, startsAt, type GroundStart } from './starts'
import { B, J, S, fields } from './world'
import { DeparturePicker } from './DeparturePicker'
import { AirportChart, silhouettes } from './AirportChart'
import { RouteChart } from './RouteChart'
import { planRoute } from './routes'
import { sim, type MenuStep } from './sim'
import { base, download, engadin, useDownloads } from './downloads'
import { InstallButton, MenuStatus } from './Offline'
import { usePwa } from './pwa'
import './menu.css'

function go(step: MenuStep) {
  sim.menu = step
  // Courchevel's short, steep runway is much easier in the Cessna.
  if (step === 'normal') sim.preview('172')
  sim.dirty()
}

type AircraftChoicesProps = {
  selected?: Model
  choose: (model: Model) => void
  clear?: () => void
}

function AircraftChoices({ selected, choose, clear }: AircraftChoicesProps) {
  return (
    <div
      className={'choice-pair aircraft-choices' + (clear ? ' obstacle-choices' : '')}
      role="group"
      aria-label={clear ? 'Runway obstacle' : 'Aircraft'}
    >
      {clear && (
        <button aria-pressed={!selected} onClick={clear}>
          <CircleOff /> No obstacle
          {!selected && <Check />}
        </button>
      )}
      {models.map((model) => (
        <button key={model} aria-pressed={selected === model} onClick={() => choose(model)}>
          <svg viewBox="0 0 40 40" aria-hidden="true">
            <path fill="currentColor" d={silhouettes[model]} />
          </svg>
          <span>
            {aircraft[model].name}
            {!clear && <small>{aircraft[model].category}</small>}
          </span>
          {sim.menu === 'free' && selected === model && <Check />}
        </button>
      ))}
    </div>
  )
}

function AircraftPicker() {
  const { start, destination, runway } = sim.route
  const warning =
    start.field === J && start.course === J.course
      ? 'Uphill takeoff on 22 is experimental. Try runway 04.'
      : sim.f.model === '707' && (start.field === J || destination === J)
        ? 'Short runway at Courchevel. Try the Cessna 172.'
        : destination === J && runway === '04'
          ? 'Runway 04 has a steep approach over the ridge.'
          : ''
  return (
    <div className="setup-group">
      <div className="menu-label">Aircraft</div>
      <AircraftChoices selected={sim.f.model} choose={(model) => sim.preview(model)} />
      {sim.menu === 'normal' && warning && (
        <div className="departure-advice">
          <TriangleAlert /> {warning}
        </div>
      )}
    </div>
  )
}

function FlightActions({ onAdvance, last = true }: { onAdvance: () => void; last?: boolean }) {
  const swiss =
    (sim.menu === 'free' && sim.departure.field === S) ||
    (sim.menu === 'normal' && (sim.route.start.field === S || sim.route.destination === S)) ||
    (sim.menu === 'scenarios' && sim.airStart.field === S)
  useDownloads()
  const { online, applying } = usePwa()
  const missing = !base.loaded ? base : swiss && !engadin.loaded ? engadin : undefined
  const waiting = last && missing
  let label = last ? 'Start flight' : 'Next'
  if (waiting) {
    if (waiting.busy) label = 'Loading…'
    else if (!online) label = 'Offline'
    else label = waiting.error ? 'Retry scenery' : 'Download'
  }
  useEffect(() => {
    if (swiss && !engadin.error && !engadin.busy) void download(engadin)
  }, [swiss, engadin.busy])
  return (
    <div className="flight-actions">
      <button className="menu-back" onClick={() => sim.menuBack()}>
        <ArrowLeft /> Back
      </button>
      <button
        className="menu-action"
        onClick={waiting ? () => download(waiting) : onAdvance}
        disabled={applying || (waiting ? waiting.busy || !online : last && !sim.ready)}
      >
        {label} <ArrowRight />
      </button>
    </div>
  )
}

const steps = ['Your aircraft', 'Airport', 'Flight start', 'Runway obstacle']

function FreeFlight() {
  const page = sim.freeStep
  const [approach, setApproach] = useState(false)
  const [landingEnd, setLandingEnd] = useState(1)
  const [obstacle, setObstacle] = useState<Model>()
  const { field, kind } = sim.departure
  const runways = startsAt(field, 'Runway')
  const start = approach ? runways[landingEnd] : sim.departure
  function choose(spot: GroundStart) {
    if (approach) setLandingEnd(runways.indexOf(spot))
    else {
      sim.departure = spot
      sim.dirty()
    }
  }
  const last = page === steps.length - 1
  function next() {
    if (last) sim.launch(approach ? finalApproach(start) : start, obstacle)
    else {
      sim.freeStep++
      sim.dirty()
    }
  }
  return (
    <>
      <div className="flight-setup">
        <div className="preflight-heading" aria-live="polite" aria-atomic="true">
          <div className="preflight-progress">
            Free Flight
            <span aria-hidden="true">
              {steps.map((label, i) => (
                <i key={label} className={i <= page ? 'filled' : ''} />
              ))}
            </span>
            Step {page + 1} of {steps.length}
          </div>
          <h1>{steps[page]}</h1>
        </div>
        <div className="preflight-options" key={page}>
          {page === 0 && <AircraftChoices selected={sim.f.model} choose={(model) => sim.preview(model)} />}
          {page === 1 && (
            <div className="choice-pair" role="group" aria-label="Airport">
              {fields.map((airport) => (
                <button
                  key={airport.id}
                  aria-pressed={airport === field}
                  onClick={() => {
                    const slot = startsAt(field, kind).indexOf(sim.departure)
                    sim.departure = startsAt(airport, kind)[slot]
                    sim.dirty()
                  }}
                >
                  <MapPin />
                  <span>
                    {airport.name}
                    {airport === S && ' · Engadin'}
                    <small>
                      {airport.id} · {airport.length.toLocaleString('en-US')} m runway
                    </small>
                  </span>
                  {airport === field && <Check />}
                </button>
              ))}
            </div>
          )}
          {page === 2 && (
            <>
              <div className="position-types flight-types" role="group" aria-label="Free flight start">
                <button aria-pressed={!approach} onClick={() => setApproach(false)}>
                  <PlaneTakeoff /> Takeoff
                </button>
                <button aria-pressed={approach} onClick={() => setApproach(true)}>
                  <PlaneLanding /> Final Approach
                </button>
              </div>
              <DeparturePicker start={start} choose={choose} approach={approach} />
            </>
          )}
          {last && (
            <>
              <p>Park a plane across the middle of the runway.</p>
              <AircraftChoices
                selected={obstacle}
                choose={setObstacle}
                clear={() => setObstacle(undefined)}
              />
            </>
          )}
        </div>
        <FlightActions onAdvance={next} last={last} />
      </div>
      {page > 0 && (
        <AirportChart
          start={start}
          model={sim.f.model}
          choose={page === 2 ? choose : undefined}
          summary={last ? { approach, obstacle } : undefined}
        />
      )}
    </>
  )
}

function RouteEndpoint({ arrival = false }: { arrival?: boolean }) {
  const label = arrival ? 'Destination' : 'Departure'
  const { start, landing } = sim.route
  const selected = arrival ? landing : start
  const Icon = arrival ? PlaneLanding : PlaneTakeoff
  function choose(runway: GroundStart) {
    sim.route = arrival ? planRoute(start, runway) : planRoute(runway, landing)
    sim.dirty()
  }
  return (
    <div className="setup-group route-endpoint">
      <div className="menu-label">
        <Icon /> {label}
      </div>
      <div className="choice-pair" role="group" aria-label={label}>
        {fields.map((field) => (
          <button
            key={field.id}
            aria-pressed={selected.field === field}
            onClick={() => {
              if (selected.field === field) return
              const preferred = arrival ? field === J : field === B
              choose(startsAt(field, 'Runway')[preferred ? 1 : 0])
            }}
          >
            <span>
              {field.name}
              <small>{field.id}</small>
            </span>
          </button>
        ))}
      </div>
      <div className="position-types" role="group" aria-label={arrival ? 'Landing runway' : 'Takeoff runway'}>
        {startsAt(selected.field, 'Runway').map((runway) => (
          <button key={runway.title} aria-pressed={selected === runway} onClick={() => choose(runway)}>
            {runway.title} <span>· {runway.detail}</span>
          </button>
        ))}
      </div>
    </div>
  )
}

function ScenarioPicker() {
  return (
    <div className="menu-choices" role="group" aria-label="Scenarios">
      {airborne.map((s) => {
        const Icon = s.kind === 'water' ? Waves : MountainSnow
        return (
          <button
            key={s.title}
            aria-pressed={s === sim.airStart}
            onClick={() => {
              sim.airStart = s
              sim.dirty()
            }}
          >
            <Icon />
            <span>
              {s.title}
              <small>{s.description}</small>
            </span>
            {s === sim.airStart && <Check />}
          </button>
        )
      })}
    </div>
  )
}

export function MainMenu({ step }: { step: MenuStep }) {
  const content = useRef<HTMLDivElement>(null)
  const normalFlight = step === 'normal'
  useEffect(() => {
    content.current?.focus({ preventScroll: true })
    content.current?.closest('main')?.scrollTo(0, 0)
  }, [step, sim.freeStep])

  return (
    <main className={'menu menu-' + step} inert={!!sim.panel}>
      <header className="menu-bar">
        <MenuStatus />
        <div className="menu-tools">
          {step === 'mode' && <InstallButton />}
          <button title="Downloads" onClick={() => sim.open('downloads')}>
            <HardDriveDownload />
            <span>Downloads</span>
          </button>
          <button title="Controls" onClick={() => sim.open('controls')}>
            <Keyboard />
            <span>Controls</span>
          </button>
          <button title="Settings" onClick={() => sim.open('settings')}>
            <SlidersHorizontal />
            <span>Settings</span>
          </button>
          <button title={sim.muted ? 'Enable sound' : 'Mute sound'} onClick={() => sim.toggleSound()}>
            {sim.muted ? <VolumeX /> : <Volume2 />}
          </button>
        </div>
      </header>
      <div key={step} className="menu-body" tabIndex={-1} ref={content}>
        {step === 'mode' ? (
          <>
            <h1>
              Crash
              <br />
              Flight Sim
            </h1>
            <div className="menu-label">Select mode</div>
            <button className="menu-action" onClick={() => go('free')}>
              <PlaneTakeoff /> Free Flight <ArrowRight />
            </button>
            <button className="menu-action secondary" onClick={() => go('normal')}>
              <Flag /> Normal Flight <ArrowRight />
            </button>
            <button className="menu-action secondary" onClick={() => go('scenarios')}>
              <MountainSnow /> Scenarios <ArrowRight />
            </button>
          </>
        ) : step === 'free' ? (
          <FreeFlight />
        ) : (
          <>
            <div className="flight-setup">
              <h1>{normalFlight ? 'Normal Flight' : 'Scenarios'}</h1>
              {normalFlight ? (
                <>
                  <RouteEndpoint />
                  <RouteEndpoint arrival />
                </>
              ) : (
                <ScenarioPicker />
              )}
              <AircraftPicker />
              <FlightActions onAdvance={() => sim.launch(normalFlight ? sim.route : sim.airStart)} />
            </div>
            {normalFlight && <RouteChart route={sim.route} />}
          </>
        )}
      </div>
    </main>
  )
}
