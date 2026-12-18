import { useLayoutEffect, useRef, type ReactNode } from 'react'
import {
  ArrowRight,
  Check,
  ChevronRight,
  HardDriveDownload,
  Keyboard,
  MountainSnow,
  PlaneTakeoff,
  Settings,
  Volume2,
  VolumeX,
} from 'lucide-react'
import { aircraft, models } from './aircraft'
import { InstallButton, MenuBrand, MenuStatus } from './Offline'
import { sim } from './sim'
import { fields, S } from './world'
import './hangar.css'

function Departures() {
  return (
    <div className="hangar-row scenery" role="group" aria-label="Departure">
      {fields.map((field) => (
        <button
          key={field.id}
          aria-pressed={sim.departure.field === field}
          aria-expanded={sim.menu === 'normal' && sim.departure.field === field}
          onClick={() => sim.selectDeparture(field)}
          title={field.name + ' · ' + field.length.toLocaleString('en-US') + ' m runway'}
        >
          <img src={'/preview-' + field.id + '.jpg'} alt="" draggable={false} />
          <small>
            <span className={field === S ? 'swiss-flag' : 'french-flag'} aria-hidden="true" />
            {field.id}
          </small>
          <strong>{field.name}</strong>
          {sim.departure.field === field && <Check />}
        </button>
      ))}
    </div>
  )
}

function AircraftStrip() {
  return (
    <div className="hangar-row fleet" role="group" aria-label="Aircraft">
      {models.map((model) => (
        <button key={model} aria-pressed={sim.f.model === model} onClick={() => sim.preview(model)}>
          <img src={'/preview-' + model + '.png'} alt="" draggable={false} />
          <strong>{aircraft[model].name}</strong>
          {sim.f.model === model && <Check />}
        </button>
      ))}
    </div>
  )
}

type Props = {
  children: ReactNode
  open: (mode: 'free' | 'scenarios') => void
}

export function Hangar({ children, open }: Props) {
  const preview = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    const space = preview.current!
    const measure = () => {
      sim.menuFrame = { top: space.offsetTop, height: space.offsetHeight }
      sim.redraw()
    }
    const observer = new ResizeObserver(measure)
    observer.observe(space)
    measure()
    return () => {
      observer.disconnect()
      sim.menuFrame = undefined
    }
  }, [])
  return (
    <>
      <header className="departure-bar">
        <div className="menu-title">
          <MenuBrand />
          <div>
            <h1>Normal Flight</h1>
            <span>
              Choose departure <ArrowRight size={15} />
            </span>
          </div>
        </div>
        <Departures />
        <div className="other-flights">
          <button aria-haspopup="dialog" onClick={() => open('free')}>
            <PlaneTakeoff /> Free Flight <ChevronRight />
          </button>
          <button aria-haspopup="dialog" onClick={() => open('scenarios')}>
            <MountainSnow /> Scenarios <ChevronRight />
          </button>
        </div>
      </header>
      <div className="preview-space" ref={preview} aria-hidden="true" />
      <MenuStatus />
      {children}
      <footer className="menu-tools">
        <div className="menu-files">
          <InstallButton />
          <button title="Downloads" onClick={() => sim.open('downloads')}>
            <HardDriveDownload />
            <span>Downloads</span>
          </button>
        </div>
        <AircraftStrip />
        <div className="menu-options">
          <button title="Controls" onClick={() => sim.open('controls')}>
            <Keyboard />
            <span>Controls</span>
          </button>
          <button title="Settings" onClick={() => sim.open('settings')}>
            <Settings />
            <span>Settings</span>
          </button>
          <button title={sim.muted ? 'Enable sound' : 'Mute sound'} onClick={() => sim.toggleSound()}>
            {sim.muted ? <VolumeX /> : <Volume2 />}
            <span>Sound</span>
          </button>
        </div>
      </footer>
    </>
  )
}
