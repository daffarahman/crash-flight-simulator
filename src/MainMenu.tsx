import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { Check, Map, MountainSnow, PlaneLanding, PlaneTakeoff, TriangleAlert, Waves, X } from 'lucide-react'
import { aircraft, models, type Model } from './aircraft'
import { airborne, changeAirport, finalApproach, runwayNumber, startsAt, type GroundStart } from './starts'
import { J, S, fields, type Field } from './world'
import { DeparturePicker } from './DeparturePicker'
import { AirportChart } from './AirportChart'
import { RouteChart } from './RouteChart'
import { planRoute } from './routes'
import { sim, type MenuStep } from './sim'
import { base, download, engadin, useDownloads } from './downloads'
import { usePwa } from './pwa'
import './menu.css'
import { Hangar } from './Hangar'

function StartButton({ swiss, launch }: { swiss: boolean; launch: () => void }) {
  useDownloads()
  const { online, applying } = usePwa()
  const missing = !base.loaded ? base : swiss && !engadin.loaded ? engadin : undefined
  useEffect(() => {
    if (swiss && !engadin.error && !engadin.busy) void download(engadin)
  }, [swiss, engadin.busy])
  let label = 'Start flight'
  if (missing) {
    if (missing.busy) label = 'Loading…'
    else if (!online) label = 'Offline'
    else label = missing.error ? 'Retry scenery' : 'Download'
  }
  return (
    <button
      className="menu-action"
      onClick={missing ? () => download(missing) : launch}
      disabled={applying || (missing ? missing.busy || !online : !sim.ready)}
    >
      <PlaneTakeoff /> {label}
    </button>
  )
}

function AirportOptions({
  label,
  selected,
  choose,
}: {
  label: string
  selected: Field
  choose: (field: Field) => void
}) {
  return (
    <div className="airport-options" role="group" aria-label={label}>
      {fields.map((field) => (
        <button
          key={field.id}
          aria-label={field.name}
          aria-pressed={selected === field}
          onClick={() => {
            if (selected !== field) choose(field)
          }}
        >
          <span className="airport-name">{field.name}</span>
          <span className="airport-code">{field.id}</span>
        </button>
      ))}
    </div>
  )
}

function Runways({ arrival = false }: { arrival?: boolean }) {
  const { start, landing } = sim.route
  const selected = arrival ? landing : start
  const Icon = arrival ? PlaneLanding : PlaneTakeoff
  const label = arrival ? 'Landing runway' : 'Takeoff runway'
  return (
    <div>
      <div className="menu-label">
        <Icon />
        {arrival ? 'Landing' : 'Takeoff'} · {selected.field.id}
      </div>
      <div className="choice-pair" role="group" aria-label={label}>
        {startsAt(selected.field, 'Runway').map((runway) => (
          <button
            key={runway.title}
            aria-label={runway.title}
            aria-pressed={selected === runway}
            onClick={() => {
              sim.route = arrival ? planRoute(start, runway) : planRoute(runway, landing)
              sim.dirty()
            }}
          >
            <span>
              <span className="runway-prefix">Runway </span>
              {runwayNumber(runway)}
            </span>
            <small>{runway.detail}</small>
          </button>
        ))}
      </div>
    </div>
  )
}

function RoutePanel({ showMap }: { showMap: () => void }) {
  const { start, destination, runway, distance } = sim.route
  const warning =
    start.field === J && start.course === J.course
      ? 'Uphill takeoff on 22 is experimental. Try runway 04.'
      : !sim.f.spec.fixedGear && (start.field === J || destination === J)
        ? 'Short runway at Courchevel. Try the Cessna 172.'
        : destination === J && runway === '04'
          ? 'Runway 04 has a steep approach over the ridge.'
          : ''
  function chooseDestination(field: Field) {
    sim.route = planRoute(start, startsAt(field, 'Runway')[field === J ? 1 : 0])
    sim.dirty()
  }
  return (
    <section className="route-panel" aria-label="Normal Flight">
      <div className="destination">
        <div className="menu-label">Destination</div>
        <AirportOptions label="Destination" selected={destination} choose={chooseDestination} />
      </div>
      <Runways />
      <Runways arrival />
      <div className="route-actions">
        <button className="route-map" onClick={showMap} aria-haspopup="dialog" title="Route map">
          <Map /> <span>{(distance / 1000).toFixed(1)} km</span>
        </button>
        <StartButton swiss={sim.needsSwiss} launch={() => sim.launch(sim.route)} />
        <button className="menu-close" aria-label="Close route" onClick={() => sim.menuBack()}>
          <X />
        </button>
      </div>
      {warning && (
        <div className="departure-advice" role="status">
          <TriangleAlert />
          {warning}
        </div>
      )}
    </section>
  )
}

function FreeFlight() {
  const [ground, setGround] = useState(sim.departure)
  const [approach, setApproach] = useState(false)
  const [landingEnd, setLandingEnd] = useState(1)
  const [obstacle, setObstacle] = useState<Model>()
  const { field } = ground
  const runways = startsAt(field, 'Runway')
  const start = approach ? runways[landingEnd] : ground
  function choose(spot: GroundStart) {
    if (approach) setLandingEnd(runways.indexOf(spot))
    else setGround(spot)
  }
  return (
    <div className="free-options">
      <div className="free-start">
        <div className="menu-label">Airport</div>
        <AirportOptions
          label="Free flight airport"
          selected={field}
          choose={(airport) => setGround(changeAirport(ground, airport))}
        />
        <div className="position-types flight-types" role="group" aria-label="Free flight start">
          <button aria-pressed={!approach} onClick={() => setApproach(false)}>
            <PlaneTakeoff /> Takeoff
          </button>
          <button aria-pressed={approach} onClick={() => setApproach(true)}>
            <PlaneLanding /> Final Approach
          </button>
        </div>
        <DeparturePicker start={start} choose={choose} approach={approach} />
      </div>
      <div className="free-map">
        <AirportChart start={start} model={sim.f.model} choose={choose} obstacle={obstacle} />
        <label className="obstacle">
          Runway obstacle
          <select
            value={obstacle ?? ''}
            onChange={(event) => setObstacle(models.find((id) => id === event.target.value))}
          >
            <option value="">Clear runway</option>
            {models.map((model) => (
              <option key={model} value={model}>
                Park a {aircraft[model].name}
              </option>
            ))}
          </select>
        </label>
        <StartButton
          swiss={field === S}
          launch={() => sim.launch(approach ? finalApproach(start) : start, obstacle)}
        />
      </div>
    </div>
  )
}

function Scenarios() {
  const [selected, select] = useState(sim.airStart)
  return (
    <>
      <div className="menu-choices" role="group" aria-label="Scenarios">
        {airborne.map((s) => {
          const Icon = s.kind === 'water' ? Waves : MountainSnow
          return (
            <button key={s.title} aria-pressed={s === selected} onClick={() => select(s)}>
              <Icon />
              <span>
                {s.title}
                <small>{s.description}</small>
              </span>
              {s === selected && <Check />}
            </button>
          )
        })}
      </div>
      <StartButton swiss={selected.field === S} launch={() => sim.launch(selected)} />
    </>
  )
}

const titles = { free: 'Free Flight', scenarios: 'Scenarios', map: 'Route map' }
type Popup = keyof typeof titles

function FlightDialog({ mode, close, children }: { mode: Popup; close: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null)
  useLayoutEffect(() => {
    const dialog = ref.current!
    dialog.showModal()
    return () => dialog.close()
  }, [])
  return (
    <dialog
      ref={ref}
      className={'menu-' + mode}
      aria-labelledby="flight-title"
      onCancel={close}
      onKeyDown={(e) => {
        if (e.key === 'Escape') e.stopPropagation()
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget) close()
      }}
    >
      <div className="dialog-body">
        <header>
          <h2 id="flight-title">{titles[mode]}</h2>
          <span>{sim.f.spec.name}</span>
          <button className="menu-close" aria-label="Close" onClick={close}>
            <X />
          </button>
        </header>
        {children}
      </div>
    </dialog>
  )
}

export function MainMenu({ step }: { step: MenuStep }) {
  const [popup, setPopup] = useState<Popup>()
  return (
    <main className={'menu menu-' + step} inert={!!sim.panel}>
      <Hangar open={setPopup}>{step === 'normal' && <RoutePanel showMap={() => setPopup('map')} />}</Hangar>
      {popup && (
        <FlightDialog mode={popup} close={() => setPopup(undefined)}>
          {popup === 'free' ? (
            <FreeFlight />
          ) : popup === 'scenarios' ? (
            <Scenarios />
          ) : (
            <RouteChart route={sim.route} />
          )}
        </FlightDialog>
      )}
    </main>
  )
}
