import { MoveHorizontal } from 'lucide-react'
import { memo } from 'react'
import { photoURL, useDownloads } from './downloads'
import type { Model } from './aircraft'
import { startsAt, type GroundStart } from './starts'
import { bounds } from './terrain'
import { airfields } from './canaries'
import { S, parallel, formatHeading, type Field } from './world'

export const silhouettes = {
  '175':'M18 5Q20 -1 22 5L22 16 24 17 24 14 26 14 26 18 36 22 38 25 22 21 21 32 26 35 26 38 20 36 14 38 14 35 19 32 18 21 2 25 4 22 14 18 14 14 16 14 16 17 18 16Z',
  '320':'M18 5Q20 -1 22 5L22 14 25 16 25 12 28 12 28 18 37 23 37 25 22 20 21 32 27 36 27 38 20 36 13 38 13 36 19 32 18 20 3 25 3 23 12 18 12 12 15 12 15 16 18 14Z',
  '777':'M18 5Q20 -1 22 5L22 13 25 15 25 12 28 12 28 17 39 25 39 27 22 21 21 32 27 37 27 39 20 37 13 39 13 37 19 32 18 21 1 27 1 25 12 17 12 12 15 12 15 15 18 13Z',
  '787':'M18 4Q20 0 22 4L22 14 25 16 25 13 28 13 28 18 36 24 39 28 22 21 21 32 26 38 26 39 20 37 14 39 14 38 19 32 18 21 1 28 4 24 12 18 12 13 15 13 15 16 18 14Z',
  '10':'M18 5Q20 -1 22 5L22 15 25 17 25 14 28 14 28 19 37 26 37 29 22 23 21 31 28 36 28 39 21 36 21 40 19 40 19 36 12 39 12 36 19 31 18 23 3 29 3 26 12 19 12 14 15 14 15 17 18 15Z',
  '380':
    'M18 5Q18 1 20 1Q22 1 22 5L22 11 26 14 26 11 28 11 28 15 32 18 32 15 34 15 34 19 40 24 40 26 22 20 21.5 30 28 35 28 38 20 36 12 38 12 35 18.5 30 18 20 0 26 0 24 6 19 6 15 8 15 8 18 12 15 12 11 14 11 14 14 18 11Z',
  '330':
    'M18 5Q20 -1 22 5L22 14 26 16 26 13 29 13 29 17 38 22 39 26 22 21 22 31 28 35 28 37 20 35 12 37 12 35 18 31 18 21 1 26 2 22 11 17 11 13 14 13 14 16 18 14Z',
  '747':
    'M18 6Q18 0 20 0Q22 0 22 6L22 13 25 15 25 12 27 12 27 17 31 20 31 17 33 17 33 21 38 25 38 28 22 21 21.5 32 26 36 26 38 20 36 14 38 14 36 18.5 32 18 21 2 28 2 25 7 21 7 17 9 17 9 20 13 17 13 12 15 12 15 15 18 13Z',
  '757':
    'M18.5 5Q20 -2 21.5 5L21.5 15 24.5 17 24.5 14 27 14 27 18 36 23 36 25 21.5 21 21 32 26.5 36 26.5 38 20 36 13.5 38 13.5 36 19 32 18.5 21 4 25 4 23 13 18 13 14 15.5 14 15.5 17 18.5 15Z',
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
  if (field.island) {
    const [top, bottom, length, second] = airfields[field.island].strip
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
        <g transform={field === parallel ? 'translate(-1.14 -210.08)' : undefined}>
          <image href={photoURL(key + '-0')} x={-96} y={top} width={length} height={bottom - top} />
          <image href={photoURL(key + '-1')} x={second} y={top} width={length} height={bottom - top} />
        </g>
      </>
    )
  }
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
      <g fill="#8c8d90" stroke="#dddede" strokeWidth={1 / scale}>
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
        fill="var(--bar)"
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

export function TaxiMap({ field, scale }: { field: Field; scale: number }) {
  return (
    <>
      <g transform={`rotate(${field.course - 90}) scale(${scale})`}>
        <AirportSurface field={field} scale={scale} />
      </g>
      {field.ends.map((end, i) => {
        const offset = i ? field.length * scale + 24 : -24
        return (
          <g key={end} transform={`translate(${offset * field.s} ${-offset * field.c})`}>
            <rect x="-16" y="-11" width="32" height="22" rx="4" fill="var(--frame)" />
            <text textAnchor="middle" y="5">
              {end}
            </text>
          </g>
        )
      })}
    </>
  )
}

type Props = {
  start: GroundStart
  model: Model
  choose: (spot: GroundStart) => void
  obstacle?: Model
}

// The satellite image, pavement and spawn markers share the field's (d, r)
// coordinates. Rotate the map so the entire runway fits even on a phone.
export function AirportChart({ start, model, choose, obstacle }: Props) {
  const { field, kind } = start
  const scale = 380 / field.length
  const y = field.island
    ? field === parallel
      ? 105
      : field.island === 'gcla'
        ? 61
        : field.island === 'gclb'
          ? 108
          : 87
    : field.alpine
      ? 76
      : field === S
        ? 82
        : 98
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
              <rect x="-19" y="-14" width="38" height="28" rx="6" fill="var(--frame)" />
              <text textAnchor="middle" y="6">
                {end}
              </text>
            </g>
          ))}
          <g transform="translate(33 29)">
            <circle r="19" fill="var(--frame)" />
            <path d="M0 -14 L8 10 L0 6 L-8 10Z" fill="white" transform={`rotate(${north})`} />
            <text x="26" y="6">
              N
            </text>
          </g>
          {obstacle && (
            <g transform={`translate(260 ${y})`} className="chart-obstacle">
              <circle r="19" fill="#aa2639" stroke="white" strokeWidth="2" />
              <path d={silhouettes[obstacle]} transform="scale(.7) translate(-20 -20)" />
            </g>
          )}
        </svg>
        {spots.map((spot) => (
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
      <div className="chart-data">
        <strong>{field.id}</strong>
        <span>
          <MoveHorizontal /> {field.length.toLocaleString('en-US')} m
        </span>
        <span>
          Elev. <b>{Math.round(field.elevation(start.d) * 3.28084).toLocaleString('en-US')} ft</b>
        </span>
        <span>
          Hdg. <b>{formatHeading(start.course)}°</b>
        </span>
      </div>
    </div>
  )
}
