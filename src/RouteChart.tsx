import type { Vector3 } from 'three'
import { bounds } from './terrain'
import { photoURL, useDownloads } from './downloads'
import { runwayNumber } from './starts'
import { clamp, regionKey, regionName } from './world'
import type { Route } from './routes'

function Track({
  points,
  title,
  split,
  departure,
  arrival,
}: {
  points: Vector3[]
  title: string
  split: boolean
  departure: boolean
  arrival: boolean
}) {
  const width = split ? 425 : 850
  useDownloads()
  const key = regionKey(points[0])
  const map = bounds(key)
  const xs = points.map((p) => p.x),
    zs = points.map((p) => p.z)
  const left = Math.min(...xs),
    right = Math.max(...xs)
  const top = Math.min(...zs),
    bottom = Math.max(...zs)
  const fit = Math.min((width - 95) / (right - left), 260 / (bottom - top))
  const scale = key === 'canaries' ? fit : Math.max(width / map.z, 390 / map.w, fit)
  const centerX = (left + right - width / scale) / 2
  const ox = key === 'canaries' ? centerX : clamp(centerX, map.x, map.x + map.z - width / scale)
  const centerZ = (top + bottom - 438 / scale) / 2
  const oz = key === 'canaries' ? centerZ : clamp(centerZ, map.y, map.y + map.w - 390 / scale)
  const x = (p: Vector3) => (p.x - ox) * scale
  const y = (p: Vector3) => (p.z - oz) * scale
  const first = points[0],
    last = points[points.length - 1]
  const path = points.map((p) => x(p) + ',' + y(p)).join(' ')
  const arrow = Math.floor(points.length / 2)
  const a = points[arrow - 1],
    b = points[arrow]
  const angle = (Math.atan2(b.z - a.z, b.x - a.x) * 180) / Math.PI
  return (
    <svg x={split && arrival ? width : 0} width={width} height="390" overflow="hidden">
      {key === 'canaries' && <rect width={width} height="390" fill="#0c3550" opacity=".66" />}
      <image
        href={photoURL(key)}
        preserveAspectRatio="none"
        x={(map.x - ox) * scale}
        y={(map.y - oz) * scale}
        width={map.z * scale}
        height={map.w * scale}
      />
      <g fill="none" strokeLinejoin="round">
        <polyline points={path} stroke="var(--frame)" strokeOpacity=".72" strokeWidth="11" />
        <polyline points={path} stroke="#64ffab" strokeWidth="6" />
      </g>
      <path
        d="M18 0 -14 -14 -8 0 -14 14Z"
        fill="white"
        stroke="#103533"
        strokeWidth="2"
        transform={`translate(${(x(a) + x(b)) / 2} ${(y(a) + y(b)) / 2}) rotate(${angle})`}
      />
      {arrival && <circle cx={x(last)} cy={y(last)} r="15" fill="#64ffab" stroke="white" strokeWidth="3" />}
      {departure && (
        <circle cx={x(first)} cy={y(first)} r="10" fill="var(--accent)" stroke="white" strokeWidth="3" />
      )}
      {!arrival && (
        <g transform={`translate(${x(last)} ${y(last)})`}>
          <rect
            x="-10"
            y="-10"
            width="20"
            height="20"
            rx="2"
            fill="#013825"
            stroke="#64ffab"
            strokeWidth="4"
          />
          <g transform={`translate(${clamp(x(last), 54, width - 54) - x(last)} ${y(last) > 307 ? -42 : 42})`}>
            <rect x="-45" y="-21" width="90" height="42" rx="7" fill="#013825" />
            <text textAnchor="middle" fontSize="28" y="10">
              END
            </text>
          </g>
        </g>
      )}
      <text
        x="26"
        y="46"
        fontSize="30"
        stroke="var(--frame)"
        strokeWidth="6"
        paintOrder="stroke"
      >
        {title}
      </text>
    </svg>
  )
}

// Fit each region independently so the transfer never draws a route across the gap.
export function RouteChart({ route }: { route: Route }) {
  const { start, destination, gates, threshold, landing } = route
  const exit = gates.findIndex((g) => g.entry)
  const points = [start.field.at(start.d), ...gates.map((g) => g.position), threshold]
  const local = start.field.id === destination.id
  const title = !local
    ? regionName(start.field)
    : start.course === landing.course
      ? 'Local circuit'
      : 'Opposite direction'
  const region = regionName
  return (
    <div className="airport-chart route-chart">
      <div className="chart-map">
        <svg viewBox="0 0 850 390" role="img" aria-label={start.field.name + ' to ' + destination.name}>
          {exit < 0 ? (
            <Track points={points} title={title} split={false} departure arrival />
          ) : (
            <>
              <Track
                points={points.slice(0, exit + 2)}
                title={region(points[0])}
                split
                departure
                arrival={false}
              />
              <Track
                points={[gates[exit].entry!, ...points.slice(exit + 2)]}
                title={region(threshold)}
                split
                departure={false}
                arrival
              />
              <path d="M425 0V390" stroke="var(--frame)" strokeWidth="5" />
            </>
          )}
        </svg>
      </div>
      <div className="chart-data" aria-live="polite">
        <strong>
          {start.field.id} {runwayNumber(start)} → {destination.id} {route.runway}
        </strong>
        <span>{(route.distance / 1000).toFixed(1)} km</span>
      </div>
    </div>
  )
}
