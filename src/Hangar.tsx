import { useLayoutEffect, useRef, type CSSProperties, type ReactNode } from 'react'
import { Check, HardDriveDownload, Keyboard, LockKeyhole, Settings, Volume2, VolumeX } from 'lucide-react'
import { aircraft, models } from './aircraft'
import { InstallButton, MenuStatus } from './Offline'
import { AccountButton, accountsEnabled } from './Account'
import { sim } from './sim'
import { fields, S, type Field } from './world'
import './hangar.css'

function lockedOption(name: string) {
  const hint = accountsEnabled ? 'Sign in to unlock' : 'Guest mode includes the Cessna 172 at Samedan'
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
      {models.map((model) => (
        <button
          key={model}
          aria-pressed={sim.f.model === model}
          onClick={() => sim.preview(model)}
          {...(!sim.canUse(model) && lockedOption(aircraft[model].name))}
        >
          <img src={'/preview-' + model + '.png'} alt="" draggable={false} />
          <strong>{aircraft[model].name}</strong>
          {!sim.canUse(model) ? <LockKeyhole /> : sim.f.model === model && <Check />}
        </button>
      ))}
    </div>
  )
}

export function Hangar({ children, field, swiss }: { children: ReactNode; field: Field; swiss: boolean }) {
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
        {sim.menu !== 'route-map' && sim.menu !== 'free-map' && <MenuStatus swiss={swiss} />}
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
