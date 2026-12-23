import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import {
  Check,
  ChevronLeft,
  ChevronRight,
  Download,
  FileText,
  HardDriveDownload,
  Keyboard,
  LoaderCircle,
  LockKeyhole,
  Menu,
  Settings,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react'
import { aircraftFile, models } from './aircraft'
import { aircraftPacks, download, mb, starter, type Pack } from './downloads'
import { InstallButton, MenuStatus, UpdateButton } from './Offline'
import { AccountButton, accountsEnabled, localPilot } from './Account'
import { sim } from './sim'
import { canaryFields, fields, granCanaria, losRodeos, S, type Field } from './world'
import './hangar.css'

function lockedOption(name: string) {
  const hint = localPilot
    ? 'Switch to local pilot to unlock'
    : accountsEnabled
      ? 'Sign in to unlock'
      : 'Guest mode includes the ' + starter.label + ' at Samedan'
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
  islands = false,
}: {
  label: 'Departure' | 'Destination' | 'Free flight airport'
  choose: (field: Field) => void
  islands?: boolean
}) {
  const row = useRef<HTMLDivElement>(null)
  function scroll(direction: number) {
    const strip = row.current!
    const width = strip.clientWidth
    strip.scrollBy({
      left: direction * width,
      behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth',
    })
  }
  const choices = islands ? canaryFields : fields.filter((f) => !f.island)
  return (
    <>
      {islands && (
        <button className="airport-arrow" aria-label="Previous airports" onClick={() => scroll(-1)}>
          <ChevronLeft />
        </button>
      )}
      <div
        ref={row}
        className={'hangar-row scenery airports' + (islands ? ' island-list' : '')}
        role="group"
        aria-label={label}
      >
        {choices.map((field) => (
          <button
            key={field.id}
            onClick={() => choose(field)}
            aria-label={
              field === granCanaria
                ? 'Gran Canaria · Las Palmas'
                : field === losRodeos
                  ? 'Tenerife North · Los Rodeos'
                  : field.name
            }
            title={field.name + ' · ' + field.length.toLocaleString('en-US') + ' m runway'}
            {...(!sim.canVisit(field) && lockedOption(field.name))}
          >
            <img src={'/preview-' + field.id + '.jpg'} alt="" draggable={false} />
            <small>
              <span
                className={field.island ? 'spanish-flag' : field === S ? 'swiss-flag' : 'french-flag'}
                aria-hidden="true"
              />
              {label === 'Departure' ? 'From ' : label === 'Destination' ? 'To ' : ''}
              {field.id}
            </small>
            <strong>{field.name}</strong>
            {field === granCanaria && <small>Las Palmas</small>}
            {field === losRodeos && <small>Los Rodeos</small>}
            {!sim.canVisit(field) && <LockKeyhole />}
          </button>
        ))}
        {!islands && (
          <button onClick={() => sim.menuNext('canary-airports')} aria-label="Canary Islands">
            <img src="/preview-canaries.jpg" alt="" draggable={false} />
            <small>
              <span className="spanish-flag" aria-hidden="true" />9 airports
            </small>
            <strong>Canary Islands</strong>
          </button>
        )}
      </div>
      {islands && (
        <button className="airport-arrow" aria-label="Next airports" onClick={() => scroll(1)}>
          <ChevronRight />
        </button>
      )}
    </>
  )
}

function AircraftStrip() {
  return (
    <div className="hangar-row fleet" role="group" aria-label="Aircraft">
      {models.map((model) => {
        const pack = aircraftPacks[model]
        const selected = sim.f.model === model
        const loading = sim.canUse(model) && pack.busy && !pack.loaded
        const needsDownload = !pack.loaded && pack.saved < pack.total
        return (
          <button
            key={model}
            aria-pressed={selected}
            aria-busy={loading || undefined}
            title={needsDownload ? 'Download ' + pack.label + ' · ' + mb(pack.total) : undefined}
            onClick={() => {
              sim.preview(model)
              void download(pack)
            }}
            {...(!sim.canUse(model) && lockedOption(pack.label))}
          >
            <strong>
              {pack.label}
              {!sim.canUse(model) ? (
                <LockKeyhole />
              ) : loading ? (
                <LoaderCircle className="menu-spinner" />
              ) : needsDownload ? (
                <Download />
              ) : (
                selected && <Check />
              )}
            </strong>
            <img src={'/preview-' + aircraftFile(model) + '.png'} alt="" draggable={false} />
          </button>
        )
      })}
    </div>
  )
}

function GameMenu() {
  const [open, setOpen] = useState(false)
  const root = useRef<HTMLDivElement>(null)
  const toggle = useRef<HTMLButtonElement>(null)

  function dismiss() {
    setOpen(false)
    toggle.current?.focus({ preventScroll: true })
  }

  useEffect(() => {
    if (!open) return
    function outside(event: Event) {
      if (!root.current?.contains(event.target as Node)) setOpen(false)
    }
    function escape(event: KeyboardEvent) {
      if (event.key !== 'Escape') return
      // Don't also back out of the current flight setup step.
      event.stopPropagation()
      dismiss()
    }
    document.addEventListener('pointerdown', outside)
    document.addEventListener('focusin', outside)
    document.addEventListener('keydown', escape)
    return () => {
      document.removeEventListener('pointerdown', outside)
      document.removeEventListener('focusin', outside)
      document.removeEventListener('keydown', escape)
    }
  }, [open])

  return (
    <div className="game-menu" ref={root}>
      <button
        ref={toggle}
        className="menu-shortcut"
        aria-expanded={open}
        aria-controls="game-options"
        onClick={() => setOpen(!open)}
      >
        {open ? <X /> : <Menu />}
        Menu
      </button>
      {/* AccountButton also monitors the session while the menu is closed. */}
      <div id="game-options" role="group" aria-label="Game options" hidden={!open}>
        <div
          onClick={(event) => {
            if ((event.target as Element).closest('button')) dismiss()
          }}
        >
          <AccountButton />
          <button title="Settings" aria-haspopup="dialog" onClick={() => sim.open('settings')}>
            <Settings /> Settings
          </button>
          <button title="Controls" aria-haspopup="dialog" onClick={() => sim.open('controls')}>
            <Keyboard /> Controls
          </button>
          <button title="Credits" aria-haspopup="dialog" onClick={() => sim.open('credits')}>
            <FileText /> Credits
          </button>
          <hr />
          <button title="Downloads" aria-haspopup="dialog" onClick={() => sim.open('downloads')}>
            <HardDriveDownload /> Downloads
          </button>
          <InstallButton />
        </div>
        {open && <UpdateButton />}
      </div>
    </div>
  )
}

type HangarProps = { children: ReactNode; missing?: Pack }

export function Hangar({ children, missing }: HangarProps) {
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
        <MenuStatus missing={missing} />
      </div>
      <footer className="menu-tools">
        <GameMenu />
        <AircraftStrip />
        <button
          className="menu-shortcut"
          title={sim.muted ? 'Enable sound' : 'Mute sound'}
          aria-pressed={!sim.muted}
          onClick={() => sim.toggleSound()}
        >
          {sim.muted ? <VolumeX /> : <Volume2 />}
          Sound
        </button>
      </footer>
    </>
  )
}
