import { useLayoutEffect, useRef, useState } from 'react'
import { TaxiMap, silhouettes } from './AirportChart'
import { photoURL } from './downloads'
import { sim } from './sim'
import { bounds } from './terrain'
import { clamp, fieldsAt, inEngadin, nearest } from './world'

function RegionalMap({ x, z, scale }: { x: (n: number) => number; z: (n: number) => number; scale: number }) {
  const { displayedFlight: f, displayedRoute: flight } = sim
  // Stop at the transfer gate. The rest of the route is in a different coordinate system.
  const gates = flight && !flight.result ? flight.route.gates.slice(flight.captured) : []
  const exit = gates.findIndex((gate) => gate.entry)
  const track = gates.slice(0, exit < 0 ? gates.length : exit + 1).map((gate) => gate.position)
  if (flight && !flight.result && exit < 0) track.push(flight.route.threshold)
  const points = [f.p, ...track].map((p) => x(p.x) + ',' + z(p.z)).join(' ')
  return (
    <>
      {track.length > 0 && (
        <g fill="none" strokeLinejoin="round">
          <polyline points={points} stroke="var(--frame)" strokeOpacity=".72" strokeWidth="7" />
          <polyline points={points} stroke="#64ffab" strokeWidth="3" />
          <rect
            x={x(track[0].x) - 5}
            y={z(track[0].z) - 5}
            width="10"
            height="10"
            fill="#64ffab"
            stroke="#052d24"
          />
          {exit >= 0 && (
            <g transform={`translate(${x(track[exit].x)} ${z(track[exit].z)})`}>
              <rect x="-22" y="-12" width="44" height="24" rx="4" fill="#013825" stroke="#64ffab" />
              <text textAnchor="middle" y="5" fill="white">
                END
              </text>
            </g>
          )}
        </g>
      )}
      {fieldsAt(f.p.x).map((field) => {
        const length = field.length * scale
        const side = field.x > f.p.x ? 1 : -1
        return (
          <g key={field.id} transform={`translate(${x(field.x)} ${z(field.z)})`}>
            <g transform={`rotate(${field.course})`}>
              <path d={`M0 0 V${-length}`} stroke="#23190f" strokeWidth="8" />
              <path d={`M0 0 V${-length}`} stroke="#ff993e" strokeWidth="5" />
              <path d="M0 0 v50" stroke="#ffae64" strokeWidth="2" strokeDasharray="6 4" />
            </g>
            <g transform={`translate(${side * 57} 0)`}>
              <rect x="-26" y="-12" width="52" height="24" rx="4" fill="var(--frame)" />
              <text textAnchor="middle" y="5">
                {field.id}
              </text>
            </g>
          </g>
        )
      })}
    </>
  )
}

export function FlightMap({ touch }: { touch: boolean }) {
  const ref = useRef<HTMLDivElement>(null)
  const [{ width, height }, resize] = useState({ width: window.innerWidth, height: window.innerHeight })
  useLayoutEffect(() => {
    const observer = new ResizeObserver(([entry]) => resize(entry.contentRect))
    observer.observe(ref.current!)
    return () => observer.disconnect()
  }, [])
  const f = sim.displayedFlight
  const field = nearest(f.p.x, f.p.z)
  const taxi =
    f.agl < 8 &&
    f.ias < 45 &&
    !f.crashed &&
    field.weight(field.along(f.p.x, f.p.z), field.across(f.p.x, f.p.z)) > 0.9
  const swiss = inEngadin(f.p.x)
  const key = taxi ? field.id.toLowerCase() : swiss ? 'engadin' : 'region'
  const map = bounds(key)
  const span = taxi ? (field.alpine ? 520 : 950) : 18000
  // Track the aircraft until a photo edge reaches the viewport. Only zoom in
  // if needed to keep the marker clear of the tapes, joystick and throttle.
  const marginX = Math.min(width / 2, touch ? 390 : 180)
  const marginY = Math.min(height / 2, 200)
  const scale = Math.max(
    Math.min(width, height) / span,
    width / map.z,
    height / map.w,
    marginX / Math.min(f.p.x - map.x, map.x + map.z - f.p.x),
    marginY / Math.min(f.p.z - map.y, map.y + map.w - f.p.z),
  )
  const left = clamp(f.p.x - width / (2 * scale), map.x, map.x + map.z - width / scale)
  const top = clamp(f.p.z - height / (2 * scale), map.y, map.y + map.w - height / scale)
  const x = (v: number) => (v - left) * scale
  const z = (v: number) => (v - top) * scale
  const label = taxi
    ? field.name + ' taxi map'
    : swiss
      ? 'Moving map of the Engadin'
      : 'Moving map of the French Alps'
  return (
    <div className="flight-map" ref={ref}>
      <svg width="100%" height="100%" role="img" aria-label={label}>
        {taxi ? (
          <g transform={`translate(${x(field.x)} ${z(field.z)})`}>
            <TaxiMap field={field} scale={scale} />
          </g>
        ) : (
          <>
            <image
              href={photoURL(key)}
              x={x(map.x)}
              y={z(map.y)}
              width={map.z * scale}
              height={map.w * scale}
              preserveAspectRatio="none"
            />
            <RegionalMap x={x} z={z} scale={scale} />
          </>
        )}
        <defs>
          <linearGradient id="map-heading" x1="0" y1="1" x2="0" y2="0">
            <stop stopColor="white" stopOpacity=".55" />
            <stop offset="1" stopColor="white" stopOpacity="0" />
          </linearGradient>
        </defs>
        <g className="map-aircraft" transform={`translate(${x(f.p.x)} ${z(f.p.z)}) rotate(${f.hdg})`}>
          <path d="M0 0 L-44 -150 H44 Z" fill="url(#map-heading)" />
          <path
            d={silhouettes[f.model]}
            transform="translate(-20 -20)"
            stroke="var(--frame)"
            strokeWidth="4"
            paintOrder="stroke"
            strokeLinejoin="round"
          />
        </g>
      </svg>
    </div>
  )
}
