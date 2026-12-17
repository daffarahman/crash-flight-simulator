import { useEffect, useRef, useState } from 'react'
import {
  ArrowLeft,
  ArrowRight,
  Check,
  CircleOff,
  Flag,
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
import { S, fields, frenchFields } from './world'
import { DeparturePicker } from './DeparturePicker'
import { AirportChart, silhouettes } from './AirportChart'
import { RouteChart } from './RouteChart'
import { routes } from './normalFlight'
import { sim, prepareEngadin, type MenuStep } from './sim'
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
  return (
    <div className="setup-group">
      <div className="menu-label">Aircraft</div>
      <AircraftChoices selected={sim.f.model} choose={(model) => sim.preview(model)} />
      {sim.menu === 'normal' && sim.f.model === '707' && (
        <div className="departure-advice">
          <TriangleAlert /> Short runway at Courchevel. Try the Cessna 172.
        </div>
      )}
    </div>
  )
}

function FlightActions({ onAdvance, last = true }: { onAdvance: () => void; last?: boolean }) {
  const swiss =
    (sim.menu === 'free' && sim.departure.field === S) ||
    (sim.menu === 'scenarios' && sim.airStart.field === S)
  const [failed, setFailed] = useState(false)
  const waiting = last && swiss && !sim.buildings
  function prepare() {
    setFailed(false)
    prepareEngadin().then(
      () => sim.dirty(),
      () => setFailed(true),
    )
  }
  useEffect(() => {
    if (swiss) prepare()
  }, [swiss])
  return (
    <div className="flight-actions">
      <button className="menu-back" onClick={() => sim.menuBack()}>
        <ArrowLeft /> Back
      </button>
      <button
        className="menu-action"
        onClick={waiting && failed ? prepare : onAdvance}
        disabled={(last && !sim.ready) || (waiting && !failed)}
      >
        {waiting ? (failed ? 'Retry scenery' : 'Loading…') : last ? 'Start flight' : 'Next'} <ArrowRight />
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

function RoutePicker() {
  return (
    <>
      {['Departure', 'Destination'].map((label) => (
        <div key={label} className="setup-group" role="group" aria-label={label}>
          <div className="menu-label">{label}</div>
          <div className="choice-pair">
            {frenchFields.map((field) => {
              const arrival = label === 'Destination'
              const route = routes.find((r) => (arrival ? r.destination : r.start.field) === field)!
              return (
                <button
                  key={field.id}
                  aria-pressed={sim.route === route}
                  onClick={() => {
                    sim.route = route
                    sim.dirty()
                  }}
                >
                  <span>
                    {field.name}
                    <small>
                      {field.id} · {arrival ? 'Runway ' + route.runway : route.start.title}
                    </small>
                  </span>
                </button>
              )
            })}
          </div>
        </div>
      ))}
    </>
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
        <svg className="menu-brand" viewBox="0 0 68 32" aria-hidden="true">
          <path
            fill="currentColor"
            d="M0 4h25l3 6H6zm9 9h20l2 5H15zm10 8h12l1 5h-7zM68 4H43l-3 6h22zm-9 9H39l-2 5h16zm-10 8H37l-1 5h7z"
          />
          <path fill="#fff" d="M34 0l5 12-5 20-5-20z" />
        </svg>
        <div className="menu-tools">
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
              {normalFlight ? <RoutePicker /> : <ScenarioPicker />}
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
