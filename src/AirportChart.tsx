import { MoveHorizontal } from 'lucide-react'
import { memo } from 'react'
import { photoURL, useDownloads } from './downloads'
import { aircraft, type Model } from './aircraft'
import { startsAt, type GroundStart } from './starts'
import { bounds } from './terrain'
import { S, formatHeading, type Field } from './world'
import type { Flight } from './flight'

export const silhouettes = {
  '707':
    'M18 6Q20 -2 22 6L23 15 39 25 39 28 22 22 22 32 28 36 28 38 20 36 12 38 12 36 18 32 18 22 1 28 1 25 17 15Z',
  '172':
    'M18 5L22 5 23 13 38 14 39 19 23 19 21 32 27 33 27 36 20 35 13 36 13 33 19 32 17 19 1 19 2 14 17 13Z',
}

// Local X follows the reference runway, local Y points to its right.
const AirportSurface = memo(function AirportSurface({ field, scale }: { field: Field; scale: number }) {
  useDownloads()
  const key = field.id.toLowerCase()
  const photo = bounds(key)
  const north = 90 - field.course
  const taxi = startsAt(field, 'Taxiway')
  if (field === S)
    return (
      <>
        <image
          href={photoURL('lszs')}
          transform={`rotate(${north})`}
          x={photo.x - field.x}
          y={photo.y - field.z}
          width={photo.z}
          height={photo.w}
        />
        <g transform="rotate(90)">
          <image href={photoURL('lszs-south')} x="-216" y="-944" width="384" height="1024" />
          <image href={photoURL('lszs-north')} x="-216" y="-1920" width="384" height="1024" />
        </g>
      </>
    )
  return (
    <>
      <image
        href={photoURL(key)}
        transform={`rotate(${north})`}
        x={photo.x - field.x}
        y={photo.y - field.z}
        width={photo.z}
        height={photo.w}
      />
      <g fill="#8293a6" stroke="#d0e1ed" strokeWidth={1 / scale}>
        {field.alpine ? (
          <rect x="428" y="-74" width="121" height="148" />
        ) : (
          <>
            <rect x="416" y="-310" width="744" height="162" />
            <path d="M113 -148 H1723 M113 -148 V0 M710 -148 V0 M1723 -148 V0" fill="none" strokeWidth="23" />
          </>
        )}
      </g>
      <g fill="none" stroke="#ffce68" strokeWidth={2 / scale}>
        {taxi.map(({ d, r }) => (
          <path key={r + ':' + d} d={field.alpine ? `M513 ${r} H${d} V0` : `M${d} -148 V0`} />
        ))}
        {!field.alpine && (
          <>
            <path d="M113 -148 H1723 M710 -148 V0" />
            {startsAt(field, 'Parking').map(({ d, r }) => (
              <path key={d} d={`M${d} ${r} V-148`} />
            ))}
          </>
        )}
      </g>
      <rect
        x="0"
        y={-field.width / 2}
        width={field.length}
        height={field.width}
        fill="#1e2d3d"
        stroke="white"
        strokeWidth={1.6 / scale}
      />
      <path
        d={`M0 0 H${field.length}`}
        stroke="white"
        strokeDasharray={`${9 / scale} ${6 / scale}`}
        strokeWidth={1.6 / scale}
      />
    </>
  )
})

export function TaxiMap({ field, flight }: { field: Field; flight: Flight }) {
  const { x, z } = flight.p
  const along = field.along(x, z)
  const across = field.across(x, z)
  const scale = field.alpine ? 0.92 : 0.27
  return (
    <svg className="taxi-map" viewBox="0 0 220 220" aria-label={field.name + ' taxi map'}>
      <g
        transform={`translate(110 110) rotate(${field.course - 90}) scale(${scale}) translate(${-along} ${-across})`}
      >
        <AirportSurface field={field} scale={scale} />
      </g>
      {field.ends.map((end, i) => {
        const p = field.at(i ? field.length + 20 / scale : -20 / scale)
        return (
          <g key={end} transform={`translate(${110 + (p.x - x) * scale} ${110 + (p.z - z) * scale})`}>
            <rect x="-15" y="-11" width="30" height="22" rx="4" fill="#0a1929" />
            <text textAnchor="middle" y="6">
              {end}
            </text>
          </g>
        )
      })}
      <circle
        cx="110"
        cy="110"
        r="108"
        stroke="#ffffffaa"
        strokeWidth="4"
        strokeDasharray="2 7.425"
        fill="none"
      />
      <text x="110" y="27" textAnchor="middle">
        N
      </text>
      <path
        transform={`translate(110 110) rotate(${flight.hdg}) translate(-20 -20)`}
        d={silhouettes[flight.model]}
        stroke="#0a1929"
        strokeWidth="2"
      />
    </svg>
  )
}

type Props = {
  start: GroundStart
  model: Model
  choose?: (spot: GroundStart) => void
  summary?: { approach: boolean; obstacle?: Model }
}

// The satellite image, pavement and spawn markers share the field's (d, r)
// coordinates. Rotate the map so the entire runway fits even on a phone.
export function AirportChart({ start, model, choose, summary }: Props) {
  const { field, kind } = start
  const obstacle = summary?.obstacle
  const scale = 380 / field.length
  const y = field.alpine ? 76 : field === S ? 82 : 98
  const north = 90 - field.course
  const spots = startsAt(field, kind)
  const middle = (spots[0].d + spots[1].d) / 2
  // The SVG scales to the chart width. Separate the 44px hit areas on small charts.
  const chartWidth = (units: number) => (units / 520) * 100 + 'cqw'
  function separate(center: string, offset: number) {
    return `calc(${center} + ${Math.sign(offset)} * max(22px, ${chartWidth(Math.abs(offset))}))`
  }
  return (
    <div className="airport-chart" role="group" aria-label={field.name + ' airport map'}>
      <div className="chart-map">
        <svg viewBox="0 0 520 152" aria-hidden="true">
          <g transform={`translate(70 ${y}) scale(${scale})`}>
            <AirportSurface field={field} scale={scale} />
          </g>
          {field.ends.map((end, i) => (
            <g key={end} transform={`translate(${i ? 489 : 31} ${y})`}>
              <rect x="-19" y="-14" width="38" height="28" rx="6" fill="#0a1929" />
              <text textAnchor="middle" y="6">
                {end}
              </text>
            </g>
          ))}
          <g transform="translate(33 29)">
            <circle r="19" fill="#0a1929" />
            <path d="M0 -14 L8 10 L0 6 L-8 10Z" fill="white" transform={`rotate(${north})`} />
            <text x="26" y="6">
              N
            </text>
          </g>
          {summary && (
            <g
              transform={`translate(${70 + start.d * scale} ${y + start.r * scale}) rotate(${north + start.course})`}
            >
              <circle r="18" fill="var(--accent)" stroke="white" strokeWidth="2" />
              <path d={silhouettes[model]} transform="scale(.6) translate(-20 -20)" fill="#111c28" />
            </g>
          )}
          {obstacle && (
            <g transform={`translate(260 ${y})`} className="chart-obstacle">
              <circle r="19" fill="#aa2639" stroke="white" strokeWidth="2" />
              <path d={silhouettes[obstacle]} transform="scale(.7) translate(-20 -20)" />
            </g>
          )}
        </svg>
        {choose &&
          spots.map((spot) => (
            <button
              key={spot.title}
              className="chart-spot"
              style={{
                left: separate(chartWidth(70 + middle * scale), (spot.d - middle) * scale),
                top:
                  field.alpine && spot.r
                    ? separate('50%', spot.r * scale)
                    : `calc(50% + ${chartWidth(y - 76 + spot.r * scale)})`,
              }}
              aria-label={'Select ' + spot.title + ' on map'}
              title={spot.title + ' · ' + formatHeading(spot.course) + '°'}
              aria-pressed={spot === start}
              onClick={() => choose(spot)}
            >
              <svg
                viewBox="0 0 40 40"
                aria-hidden="true"
                style={{ transform: `rotate(${north + spot.course}deg)` }}
              >
                <path fill="currentColor" d={silhouettes[model]} />
              </svg>
            </button>
          ))}
      </div>
      {summary ? (
        <div className="chart-summary">
          <strong>
            {aircraft[model].name} · {field.name}
          </strong>
          <span>
            {summary.approach ? 'Final approach' : 'Takeoff'} · {start.title}
          </span>
          <span className={obstacle ? 'chart-warning' : ''}>
            {obstacle ? aircraft[obstacle].name + ' parked across the runway' : 'Runway clear'}
          </span>
        </div>
      ) : (
        <div className="chart-data">
          <strong>{field.id}</strong>
          <span>
            <MoveHorizontal /> {field.length.toLocaleString('en-US')} m
          </span>
          <span>
            ELEV <b>{Math.round(field.elevation(start.d) * 3.28084).toLocaleString('en-US')} ft</b>
          </span>
          {choose ? (
            <span>
              HDG <b>{formatHeading(start.course)}°</b>
            </span>
          ) : (
            <span>
              RWY <b>{field.ends.join('/')}</b>
            </span>
          )}
        </div>
      )}
    </div>
  )
}
