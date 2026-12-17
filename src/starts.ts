import { B, J, type Field } from './world.ts'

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
    return { kind, field, title, detail, d, r, course: (course + turn) % 360 }
  }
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

export const groundStarts = [...departures(B), ...departures(J)]
export function startsAt(field: Field, kind: GroundStart['kind']) {
  return groundStarts.filter((s) => s.field === field && s.kind === kind)
}
export type AirStart = {
  kind: 'cruise' | 'approach' | 'water'
  field: Field
  title: string
  description: string
}
export type FlightStart = GroundStart | AirStart
export const airborne: AirStart[] = [
  { kind: 'cruise', field: J, title: 'Alpine flight', description: 'Above the Courchevel valley' },
  { kind: 'approach', field: B, title: 'Final approach', description: 'Chambéry · Runway 18' },
  { kind: 'approach', field: J, title: 'Mountain approach', description: 'Courchevel · Runway 22' },
  { kind: 'water', field: B, title: 'Water landing', description: 'Lac du Bourget' },
]
// The flight picker includes one runway start alongside the airborne scenarios.
export const quickStarts: FlightStart[] = [airborne[0], groundStarts[0], ...airborne.slice(1)]
