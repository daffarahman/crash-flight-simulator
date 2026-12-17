import { CircleParking, CornerUpRight, PlaneTakeoff } from 'lucide-react'
import { startsAt, positions, type GroundStart } from './starts'
import { B, J, formatHeading } from './world'

type Props = { start: GroundStart; choose: (start: GroundStart) => void; approach: boolean }
const icons = { Runway: PlaneTakeoff, Taxiway: CornerUpRight, Parking: CircleParking }
export function DeparturePicker({ start, choose, approach }: Props) {
  const { field, kind } = start
  const choices = startsAt(field, kind)
  const slot = choices.indexOf(start)
  const airportLabel = approach ? 'Arrival airport' : 'Departure airport'
  const positionLabel = approach ? 'Landing runway' : 'Start position'
  return (
    <>
      <div className="setup-group" role="group" aria-label={airportLabel}>
        <div className="menu-label">{airportLabel}</div>
        <div className="choice-pair">
          {[B, J].map((airport) => (
            <button
              key={airport.id}
              aria-pressed={airport === field}
              onClick={() => choose(startsAt(airport, kind)[slot])}
            >
              <span>
                {airport.name}
                <small>{airport.id}</small>
              </span>
            </button>
          ))}
        </div>
      </div>
      <div className="setup-group" role="group" aria-label={positionLabel}>
        <div className="menu-label">{positionLabel}</div>
        {!approach && (
          <div className="position-types">
            {positions.map((type) => {
              const Icon = icons[type]
              return (
                <button
                  key={type}
                  aria-pressed={type === kind}
                  onClick={() => choose(startsAt(field, type)[slot])}
                >
                  <Icon />
                  {type}
                </button>
              )
            })}
          </div>
        )}
        <div className="choice-pair">
          {choices.map((s) => (
            <button key={s.title} aria-pressed={start === s} onClick={() => choose(s)}>
              <span>
                {s.title}
                <small>
                  {s.kind === 'Runway' && formatHeading(s.course) + '° · '}
                  {s.detail}
                </small>
              </span>
            </button>
          ))}
        </div>
      </div>
    </>
  )
}
