import { useLayoutEffect, useRef, type ReactNode } from 'react'
import {
  Check,
  ChevronLeft,
  ChevronRight,
  Download,
  LoaderCircle,
  LockKeyhole,
  Menu,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react'
import { aircraftFile, models } from './aircraft'
import { aircraftPacks, download, mb, starter, type Pack } from './downloads'
import { MenuStatus } from './Offline'
import { GameMenu } from './GameMenu'
import { accountsEnabled, localPilot, useAccountSession } from './Account'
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

export function AircraftRow({ obstacles = false, children }: { obstacles?: boolean; children: ReactNode }) {
  const strip = useRef<HTMLDivElement>(null)
  const selected = sim.f.model
  useLayoutEffect(() => {
    if (obstacles) return
    const row = strip.current!
    const tile = row.querySelector<HTMLElement>('[aria-pressed=true]')
    function reveal() {
      if (
        tile &&
        (tile.offsetLeft < row.scrollLeft ||
          tile.offsetLeft + tile.offsetWidth > row.scrollLeft + row.clientWidth)
      ) {
        row.scrollLeft = tile.offsetLeft - (row.clientWidth - tile.offsetWidth) / 2
      }
    }
    reveal()
    const observer = new ResizeObserver(reveal)
    observer.observe(row)
    return () => observer.disconnect()
  }, [selected, obstacles])
  function page(dir: number) {
    const row = strip.current!
    const end = row.scrollWidth - row.clientWidth
    const left =
      dir === 1 && row.scrollLeft >= end - 2
        ? 0
        : dir === -1 && row.scrollLeft < 2
          ? end
          : row.scrollLeft + dir * row.clientWidth
    row.scrollTo({
      left,
      behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth',
    })
  }
  const short = obstacles && !sim.signedIn
  const label = obstacles ? 'runway obstacles' : 'aircraft'
  return (
    <div className={obstacles ? 'aircraft-row obstacle-row' : 'aircraft-row fleet-row'}>
      {!short && (
        <button className="fleet-arrow" aria-label={'Previous ' + label} onClick={() => page(-1)}>
          <ChevronLeft />
        </button>
      )}
      <div
        ref={strip}
        onClickCapture={() => sim.closeOptions()}
        className={'hangar-row ' + (obstacles ? 'flight-options' : 'fleet')}
        role="group"
        aria-label={obstacles ? 'Runway obstacle' : 'Aircraft'}
      >
        {children}
      </div>
      {!short && (
        <button className="fleet-arrow" aria-label={'Next ' + label} onClick={() => page(1)}>
          <ChevronRight />
        </button>
      )}
    </div>
  )
}

function AircraftStrip() {
  return (
    <AircraftRow>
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
    </AircraftRow>
  )
}

type HangarProps = { children: ReactNode; missing?: Pack }

export function Hangar({ children, missing }: HangarProps) {
  useAccountSession()
  const preview = useRef<HTMLDivElement>(null)
  const toggle = useRef<HTMLButtonElement>(null)
  const page = sim.menuPanel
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
        {!page && <MenuStatus missing={missing} />}
        <GameMenu toggle={toggle} />
      </div>
      <footer className="menu-tools">
        <button
          ref={toggle}
          className="menu-shortcut"
          aria-expanded={!!page}
          aria-controls={page ? 'game-options' : undefined}
          onClick={() => (page ? sim.closeOptions() : sim.open('options'))}
        >
          {page ? <X /> : <Menu />}
          <span>Menu</span>
        </button>
        <AircraftStrip />
        <button
          className="menu-shortcut"
          title={sim.muted ? 'Enable sound' : 'Mute sound'}
          aria-pressed={!sim.muted}
          onClick={() => sim.toggleSound()}
        >
          {sim.muted ? <VolumeX /> : <Volume2 />}
          <span>Sound</span>
        </button>
      </footer>
    </>
  )
}
