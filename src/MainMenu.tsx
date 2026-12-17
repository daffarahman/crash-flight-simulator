import { useEffect, useRef, useState } from 'react'
import {
  ArrowLeft,
  ArrowRight,
  Check,
  Flag,
  Keyboard,
  MapPin,
  MountainSnow,
  Plane,
  PlaneLanding,
  PlaneTakeoff,
  SlidersHorizontal,
  TriangleAlert,
  Volume2,
  VolumeX,
  Waves,
} from 'lucide-react'
import { aircraft, models } from './aircraft'
import { airborne, finalApproach, startsAt, type GroundStart } from './starts'
import { B, fields } from './world'
import { DeparturePicker } from './DeparturePicker'
import { AirportChart } from './AirportChart'
import { RouteChart } from './RouteChart'
import { routes } from './normalFlight'
import { sim, type MenuStep } from './sim'
import './menu.css'

function go(step: MenuStep) {
  sim.menu = step
  // Courchevel's short, steep runway is much easier in the Cessna.
  if (step === 'normal') sim.preview('172')
  sim.dirty()
}

function AircraftPicker() {
  return (
    <div className="setup-group" role="group" aria-label="Aircraft">
      <div className="menu-label">Aircraft</div>
      <div className="choice-pair aircraft-choices">
        {models.map((model) => (
          <button key={model} aria-pressed={sim.f.model === model} onClick={() => sim.preview(model)}>
            <svg viewBox="0 0 40 40" aria-hidden="true">
              <path
                fill="currentColor"
                d={
                  model === '707'
                    ? 'M18 6Q20 -2 22 6L23 15 39 25 39 28 22 22 22 32 28 36 28 38 20 36 12 38 12 36 18 32 18 22 1 28 1 25 17 15Z'
                    : 'M18 5L22 5 23 13 38 14 39 19 23 19 21 32 27 33 27 36 20 35 13 36 13 33 19 32 17 19 1 19 2 14 17 13Z'
                }
              />
            </svg>
            <span>
              {aircraft[model].name}
              <small>{aircraft[model].category}</small>
            </span>
          </button>
        ))}
      </div>
      {sim.menu === 'normal' && sim.f.model === '707' && (
        <div className="departure-advice">
          <TriangleAlert /> Short runway at Courchevel. Try the Cessna 172.
        </div>
      )}
    </div>
  )
}

function RoutePicker() {
  return (
    <>
      {['Departure', 'Destination'].map((label) => (
        <div key={label} className="setup-group" role="group" aria-label={label}>
          <div className="menu-label">{label}</div>
          <div className="choice-pair">
            {fields.map((field) => {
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
  const [approach, setApproach] = useState(false)
  const [runway, setRunway] = useState(() => startsAt(B, 'Runway')[1])
  const start = approach ? runway : sim.departure
  function choose(spot: GroundStart) {
    if (approach) setRunway(spot)
    else {
      sim.departure = spot
      sim.dirty()
    }
  }
  function launch() {
    if (normalFlight) sim.launch(sim.route)
    else if (step === 'scenarios') sim.launch(sim.airStart)
    else sim.launch(approach ? finalApproach(runway) : sim.departure)
  }
  useEffect(() => {
    content.current?.focus({ preventScroll: true })
    content.current?.closest('main')?.scrollTo(0, 0)
  }, [step])

  return (
    <main className={'menu menu-' + step} inert={!!sim.panel}>
      <header className="menu-bar">
        {step === 'mode' ? (
          <div className="menu-brand">
            <svg viewBox="0 0 68 32" aria-hidden="true">
              <path
                fill="currentColor"
                d="M0 4h25l3 6H6zm9 9h20l2 5H15zm10 8h12l1 5h-7zM68 4H43l-3 6h22zm-9 9H39l-2 5h16zm-10 8H37l-1 5h7z"
              />
              <path fill="#fff" d="M34 0l5 12-5 20-5-20z" />
            </svg>
            Main menu
          </div>
        ) : (
          <button className="menu-back" onClick={() => go('mode')}>
            <ArrowLeft /> Back
          </button>
        )}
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
              <span className="speed-bars" aria-hidden="true" />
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
        ) : (
          <>
            <div className="flight-setup">
              <h1>{step === 'free' ? 'Free Flight' : normalFlight ? 'Normal Flight' : 'Scenarios'}</h1>
              {step === 'free' ? (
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
              ) : normalFlight ? (
                <RoutePicker />
              ) : (
                <ScenarioPicker />
              )}
              <AircraftPicker />
              <button className="menu-action" onClick={launch} disabled={!sim.ready}>
                {step === 'free' && approach ? <PlaneLanding /> : <PlaneTakeoff />} Start flight{' '}
                <ArrowRight />
              </button>
            </div>
            {step === 'free' && <AirportChart start={start} choose={choose} />}
            {normalFlight && <RouteChart route={sim.route} />}
          </>
        )}
      </div>
      {step === 'mode' && (
        <footer className="menu-footer">
          <span>
            <MapPin /> French Alps, France
          </span>
          <span>
            <Plane /> {sim.f.spec.name}
          </span>
        </footer>
      )}
    </main>
  )
}
