import { CircleParking, CornerUpRight, PlaneTakeoff, TriangleAlert } from 'lucide-react'
import { startsAt, positions, type GroundStart } from './starts'
import { B, J, formatHeading } from './world'
import { useTouchMode } from './TouchControls'
import type { Model } from './aircraft'

type Props = { start: GroundStart; choose: (start: GroundStart) => void }
const icons = { Runway: PlaneTakeoff, Taxiway: CornerUpRight, Parking: CircleParking }
export function DeparturePicker({ start, choose, model }: Props & { model: Model }) {
  const touch = useTouchMode()
  const { field, kind } = start
  const choices = startsAt(field, kind)
  const slot = choices.indexOf(start)
  const uphill = field.alpine && kind === 'Runway' && start.course === field.course
  return (
    <>
      <div className="setup-group" role="group" aria-label="Departure airport">
        <div className="menu-label">Departure airport</div>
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
      <div className="setup-group" role="group" aria-label="Start position">
        <div className="menu-label">Start position</div>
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
        <div className="departure-advice" role="status">
          {uphill || (field.alpine && model === '707') ? (
            <>
              <TriangleAlert />
              {uphill
                ? 'Steep uphill start. Use 04 for a downhill takeoff.'
                : 'Short runway for the 707. Try the Cessna 172.'}
            </>
          ) : kind === 'Runway' ? (
            'Takeoff flaps set. Add power to release the brake.'
          ) : touch ? (
            'Slide up to taxi. Drag sideways to steer. Hold Brake to stop.'
          ) : (
            'Add power to taxi. Steer with Q / E and brake with B.'
          )}
        </div>
      </div>
    </>
  )
}
