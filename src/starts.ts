import { airfields, layouts } from './canaries.ts'
import { B, J, S, fields, granCanaria, parallel, type Field } from './world.ts'

export const positions = ['Runway', 'Taxiway', 'Parking'] as const
export type GroundStart = {
  kind: (typeof positions)[number]
  field: Field
  title: string
  detail: string
  // Metres along and to the right of the field's reference runway.
  d: number
  r: number
  course: number
}

function departures(field: Field): GroundStart[] {
  const { course, length, ends, alpine } = field
  const inset = alpine ? 32 : 65
  function spot(
    kind: GroundStart['kind'],
    title: string,
    detail: string,
    d: number,
    r: number,
    turn: number,
  ): GroundStart {
    return { kind, field, title, detail, d, r, course: (course + (turn < 0 ? turn + 360 : turn)) % 360 }
  }
  if (field.island) {
    const {
      taxi: [a, b, t],
      stands: [u, v, p],
    } = layouts[field.island]
    const direction = (angle: number) =>
      ['North', 'Northeast', 'East', 'Southeast', 'South', 'Southwest', 'West', 'Northwest'][
        Math.round(angle / 45) % 8
      ]
    const runways = [
      spot('Runway', 'Runway ' + ends[0], direction(course), inset, 0, 0),
      spot('Runway', 'Runway ' + ends[1], direction(course + 180), length - inset, 0, 180),
    ]
    if (field === parallel) return runways
    const turn = p < 0 ? 90 : -90
    return [
      ...runways,
      spot('Taxiway', 'Taxiway A', 'Near RWY ' + ends[0], a, t, 0),
      spot('Taxiway', 'Taxiway B', 'Near RWY ' + ends[1], b, t, 180),
      spot('Parking', 'Stand 01', 'Apron', u, p, turn),
      spot('Parking', 'Stand 02', 'Apron', v, p, turn),
    ]
  }
  if (field === S)
    return [
      spot('Runway', 'Runway 21', 'Southwest', length - inset, 0, 180),
      spot('Runway', 'Runway 03', 'Northeast', inset, 0, 0),
      spot('Taxiway', 'Taxiway A', 'Main apron', 341, -59, 90),
      spot('Taxiway', 'Taxiway B', 'East midfield', 940, 61, -90),
      spot('Parking', 'Stand 01', 'South apron', 391, -97, 90),
      spot('Parking', 'Stand 02', 'North apron', 472, -97, 90),
    ]
  const runways = [
    spot('Runway', 'Runway ' + ends[1], alpine ? 'Downhill' : 'North', length - inset, 0, 180),
    spot('Runway', 'Runway ' + ends[0], alpine ? 'Uphill' : 'South', inset, 0, 0),
  ]
  if (alpine)
    return [
      ...runways,
      spot('Taxiway', 'Taxiway A', 'East apron', 465, -31, 90),
      spot('Taxiway', 'Taxiway B', 'West apron', 465, 31, -90),
      spot('Parking', 'Stand 01', 'East apron', 513, -31, 180),
      spot('Parking', 'Stand 02', 'West apron', 513, 31, 180),
    ]
  return [
    ...runways,
    spot('Taxiway', 'Taxiway A1', 'Near RWY 36', 1723, -105, 90),
    spot('Taxiway', 'Taxiway A2', 'Near RWY 18', 113, -105, 90),
    spot('Parking', 'Stand 01', 'North apron', 636, -258, 90),
    spot('Parking', 'Stand 02', 'South apron', 1104, -258, 90),
  ]
}

export const groundStarts = [...fields, parallel].flatMap(departures)
export function positionChoices(field: Field, kind: GroundStart['kind']) {
  if (kind === 'Runway' && field.id === 'GCLP')
    return [...startsAt(granCanaria, kind), ...startsAt(parallel, kind)]
  return startsAt(field, kind)
}
export function startsAt(field: Field, kind: GroundStart['kind']) {
  return groundStarts.filter((s) => s.field === field && s.kind === kind)
}
export function changeAirport(spot: GroundStart, field: Field) {
  const slot = startsAt(spot.field, spot.kind).indexOf(spot)
  return startsAt(field, spot.kind)[slot] ?? startsAt(field, 'Runway')[0]
}
export type AirStart = {
  field: Field
  title: string
  description: string
} & ({ kind: 'cruise' | 'water' } | { kind: 'approach'; runway: GroundStart })
export type FlightStart = GroundStart | AirStart
export function runwayNumber({ field, course }: GroundStart) {
  return field.ends[course === field.course ? 0 : 1]
}
// Samedan 21 has a displaced landing threshold. Runway starts still use the full strip.
export function landingThreshold(runway: GroundStart) {
  const { field, course } = runway
  if (field.island) {
    const { offset, reverse } = airfields[field.island]
    return course === field.course ? offset : field.length - reverse
  }
  return course === field.course ? 0 : field.length - (field === S ? 110 : 0)
}
export function finalApproach(runway: GroundStart): AirStart {
  const { field } = runway
  return {
    kind: 'approach',
    field,
    runway,
    title: field.alpine ? 'Mountain approach' : 'Final approach',
    description: field.name + ' · ' + runway.title,
  }
}
export const airborne: AirStart[] = [
  { kind: 'cruise', field: J, title: 'Alpine flight', description: 'Above the Courchevel valley' },
  { kind: 'water', field: B, title: 'Water landing', description: 'Lac du Bourget' },
  { kind: 'cruise', field: S, title: 'Engadin valley', description: 'Over Samedan, Switzerland' },
  {
    kind: 'cruise',
    field: granCanaria,
    title: 'Canary Islands',
    description: 'Las Palmas coast, Gran Canaria',
  },
]
// Keep Flight.reset's numeric presets independent of the Scenarios menu.
export const quickStarts: FlightStart[] = [
  airborne[0],
  groundStarts[0],
  finalApproach(startsAt(B, 'Runway')[1]),
  finalApproach(startsAt(J, 'Runway')[1]),
  airborne[1],
]
