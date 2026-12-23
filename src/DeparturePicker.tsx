import { CircleParking, CornerUpRight, PlaneLanding, PlaneTakeoff } from 'lucide-react'
import { positionChoices, startsAt, type GroundStart } from './starts'
import { formatHeading, type Field } from './world'

const types = [
  ['Runway', PlaneTakeoff],
  ['Taxiway', CornerUpRight],
  ['Parking', CircleParking],
  ['Final approach', PlaneLanding],
] as const

export function FreeStarts({
  field,
  choose,
}: {
  field: Field
  choose: (start: GroundStart, approach: boolean) => void
}) {
  return (
    <div className="hangar-row flight-options" role="group" aria-label="Free flight start">
      {types.map(([type, Icon]) => (
        <button
          key={type}
          onClick={() =>
            choose(startsAt(field, type === 'Final approach' ? 'Runway' : type)[0], type === 'Final approach')
          }
        >
          <span className="mode-symbol">
            <Icon />
          </span>
          <strong>{type}</strong>
        </button>
      ))}
    </div>
  )
}

export function DeparturePicker({
  start,
  label,
  choose,
}: {
  start: GroundStart
  label: 'Takeoff' | 'Landing' | 'Start position' | 'Final approach'
  choose: (start: GroundStart) => void
}) {
  const { field, kind } = start
  return (
    <div className="hangar-row scenery positions" role="group" aria-label={label}>
      {positionChoices(field, kind).map((spot) => (
        <button key={spot.title} aria-label={spot.title} onClick={() => choose(spot)}>
          <img src={'/preview-' + field.id + '.jpg'} alt="" draggable={false} />
          <small>
            {field.id} · {label}
          </small>
          <strong>{spot.title}</strong>
          <span className="spot-detail">
            {formatHeading(spot.course)}° · {spot.detail}
          </span>
        </button>
      ))}
    </div>
  )
}
