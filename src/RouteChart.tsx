import { bounds } from './terrain'
import type { Route } from './normalFlight'

// North-up overview of the two airports and the planned track.
export function RouteChart({ route }: { route: Route }) {
  const map = bounds('region')
  const x = (v: number) => (v + 28500) * 0.0105 + 425
  const y = (v: number) => (v + 14000) * 0.0105 + 195
  const { start, destination } = route
  const path = [start.field, ...route.gates.map((g) => g.position), destination]
    .map((p) => x(p.x) + ',' + y(p.z))
    .join(' ')
  return (
    <div className="airport-chart">
      <div className="chart-map">
        <svg viewBox="0 0 850 390" role="img" aria-label={start.field.name + ' to ' + destination.name}>
          <image
            href="/region.jpg"
            x={x(map.x)}
            y={y(map.y)}
            width={map.z * 0.0105}
            height={map.w * 0.0105}
          />
          <polyline points={path} fill="none" stroke="#64ffab" strokeWidth="5" strokeLinejoin="round" />
          {[start.field, destination].map((field) => {
            const labelX = x(field.x) < 425 ? 130 : -130
            return (
              <g key={field.id} transform={`translate(${x(field.x)} ${y(field.z)})`}>
                <circle
                  r="14"
                  fill={field === destination ? '#64ffab' : '#ff893e'}
                  stroke="white"
                  strokeWidth="4"
                />
                <rect x={labelX - 102} y="-24" width="204" height="48" rx="24" fill="#0a192b" />
                <text x={labelX} y="9" textAnchor="middle" fontFamily="Inter" fontSize="27">
                  {field.name}
                </text>
              </g>
            )
          })}
        </svg>
      </div>
      <div className="chart-data">
        <strong>
          {start.field.id} → {destination.id}
        </strong>
        <span>
          {start.title} → Runway {route.runway}
        </span>
      </div>
    </div>
  )
}
