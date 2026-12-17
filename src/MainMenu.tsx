import { useEffect, useRef } from 'react'
import {
  ArrowLeft,
  ArrowRight,
  Check,
  ChevronRight,
  Keyboard,
  MapPin,
  MountainSnow,
  Plane,
  PlaneLanding,
  PlaneTakeoff,
  SlidersHorizontal,
  Volume2,
  VolumeX,
  Waves,
} from 'lucide-react'
import { aircraft, models } from './aircraft'
import { scenarios } from './flight'
import { sim, type MenuStep } from './sim'
import './menu.css'

const places = [MountainSnow, PlaneTakeoff, PlaneLanding, MountainSnow, Waves]

function go(step: MenuStep) {
  sim.menu = step
  sim.dirty()
}

export function MainMenu({ step }: { step: MenuStep }) {
  const content = useRef<HTMLDivElement>(null)
  const start = scenarios[sim.departure]
  const f = sim.f
  useEffect(() => {
    content.current?.focus({ preventScroll: true })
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
          <button className="menu-back" onClick={() => go(step === 'location' ? 'mode' : 'location')}>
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
            <button className="menu-action" onClick={() => go('location')}>
              <PlaneTakeoff /> Free Flight <ArrowRight />
            </button>
          </>
        ) : (
          <>
            <div className="menu-label">Free Flight</div>
            <h1>{step === 'location' ? 'Start location' : 'Aircraft'}</h1>
            {step === 'location' ? (
              <div className="menu-choices">
                {scenarios.map((item, i) => {
                  const Icon = places[i]
                  return (
                    <button
                      key={item.title}
                      onClick={() => {
                        sim.departure = i
                        go('aircraft')
                      }}
                    >
                      <Icon />
                      <span>
                        {item.title}
                        <small>{item.description}</small>
                      </span>
                      <ChevronRight />
                    </button>
                  )
                })}
              </div>
            ) : (
              <>
                <button className="departure" onClick={() => go('location')} title="Change start location">
                  <MapPin /> {start.title} · {start.description.split(' · ')[0]}
                </button>
                <div className="menu-choices">
                  {models.map((model) => (
                    <button key={model} aria-pressed={f.model === model} onClick={() => sim.preview(model)}>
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
                      {f.model === model && <Check />}
                    </button>
                  ))}
                </div>
                <button className="menu-action" onClick={() => sim.launch(f.model)} disabled={!sim.ready}>
                  <PlaneTakeoff /> Start flight <ArrowRight />
                </button>
              </>
            )}
          </>
        )}
      </div>
      <footer className="menu-footer">
        <span>
          <MapPin /> French Alps, France
        </span>
        <span>
          <Plane /> {f.spec.name}
        </span>
      </footer>
    </main>
  )
}
