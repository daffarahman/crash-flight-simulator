import { useLayoutEffect, useRef, type CSSProperties, type ReactNode } from 'react'
import {
  Check,
  Download,
  HardDriveDownload,
  Keyboard,
  LockKeyhole,
  Settings,
  Volume2,
  VolumeX,
} from 'lucide-react'
import { models } from './aircraft'
import { aircraftPacks, download, mb, type Pack } from './downloads'
import { InstallButton, MenuStatus } from './Offline'
import { AccountButton, accountsEnabled, localPilot } from './Account'
import { sim } from './sim'
import { fields, S, type Field } from './world'
import './hangar.css'

function lockedOption(name: string) {
  const hint = localPilot
    ? 'Switch to local pilot to unlock'
    : accountsEnabled
      ? 'Sign in to unlock'
      : 'Guest mode includes the Cessna 172 at Samedan'
  return {
    className: 'locked',
    'aria-label': name + ' · ' + hint,
    title: hint,
    disabled: !accountsEnabled,
    'aria-haspopup': accountsEnabled ? ('dialog' as const) : undefined,
    onClick: () => sim.open('account'),
  }
}

export function Airports({
  label,
  choose,
}: {
  label: 'Departure' | 'Destination' | 'Free flight airport'
  choose: (field: Field) => void
}) {
  return (
    <div className="hangar-row scenery airports" role="group" aria-label={label}>
      {fields.map((field) => (
        <button
          key={field.id}
          onClick={() => choose(field)}
          aria-label={field.name}
          title={field.name + ' · ' + field.length.toLocaleString('en-US') + ' m runway'}
          {...(!sim.canVisit(field) && lockedOption(field.name))}
        >
          <img src={'/preview-' + field.id + '.jpg'} alt="" draggable={false} />
          <small>
            <span className={field === S ? 'swiss-flag' : 'french-flag'} aria-hidden="true" />
            {label === 'Departure' ? 'FROM ' : label === 'Destination' ? 'TO ' : ''}
            {field.id}
          </small>
          <strong>{field.name}</strong>
          {!sim.canVisit(field) && <LockKeyhole />}
        </button>
      ))}
    </div>
  )
}

function AircraftStrip({ field }: { field: Field }) {
  return (
    <div
      className="hangar-row fleet"
      role="group"
      aria-label="Aircraft"
      style={
        {
          '--landscape': 'url(/preview-' + field.id + '.jpg)',
        } as CSSProperties
      }
    >
      {models.map((model) => {
        const pack = aircraftPacks[model]
        const selected = sim.f.model === model
        const needsDownload = !pack.loaded && pack.saved < pack.total
        return (
          <button
            key={model}
            aria-pressed={selected}
            title={needsDownload ? 'Download ' + pack.label + ' · ' + mb(pack.total) : undefined}
            onClick={() => {
              sim.preview(model)
              void download(pack)
            }}
            {...(!sim.canUse(model) && lockedOption(pack.label))}
          >
            <img src={'/preview-' + model + '.png'} alt="" draggable={false} />
            <strong>{pack.label}</strong>
            {!sim.canUse(model) ? <LockKeyhole /> : needsDownload ? <Download /> : selected && <Check />}
          </button>
        )
      })}
    </div>
  )
}

type HangarProps = { children: ReactNode; field: Field; missing?: Pack }

export function Hangar({ children, field, missing }: HangarProps) {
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
      {children}
      <div className="preview-space" ref={preview}>
        {sim.menu !== 'route-map' && sim.menu !== 'free-map' && <MenuStatus missing={missing} />}
      </div>
      <footer className="menu-tools">
        <div className="menu-files">
          <AccountButton />
          <InstallButton />
          <button title="Downloads" onClick={() => sim.open('downloads')}>
            <HardDriveDownload />
            <span>Downloads</span>
          </button>
        </div>
        <AircraftStrip field={field} />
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
