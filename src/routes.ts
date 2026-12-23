import { Vector3 } from 'three'
import { landingThreshold, runwayNumber, type GroundStart } from './starts.ts'
import { B, J, S, engadinX, rad, type Field } from './world.ts'

function gate(position: Vector3, radius = 270, entry?: Vector3) {
  return { position, radius, entry }
}
type Marker = ReturnType<typeof gate>
const point = (x: number, y: number, z: number, radius?: number) => gate(new Vector3(x, y, z), radius)
const b = (d: number, r: number, h: number, radius = 190) => gate(B.at(d, r, h), radius)
const s = (d: number, r: number, h: number, radius = 165) => gate(S.at(d, r, h), radius)

// Paths run outwards from each end of the strip. Reverse them for arrivals.
// d and r are along/across the runway, h is metres above its local elevation.
const chamberySouth = [
  b(B.length + 2350, 0, 155, 120),
  b(B.length + 4450, 0, 268, 140),
  point(-58100, 610, -19400, 160),
  point(-56800, 730, -17600, 210),
]
const chamberyNorth = [
  b(-2300, 0, 155, 120),
  b(-3700, 0, 235, 140),
  b(-4750, -480, 295),
  b(-5100, -1550, 350),
  b(-4570, -2670, 410),
  b(-3200, -3100, 450),
  b(600, -3000, 480),
  b(4200, -2400, 510),
  b(8200, -2250, 560),
]
const courchevelNorth = [
  gate(J.at(-2050, 0, 143), 120),
  point(2200, 2170, -2950, 145),
  point(2050, 2270, -4600, 160),
]
const courchevelWest = [point(980, 2390, -6000, 180), point(-1000, 2530, -8000, 230)]
// The 04 approach comes around the western shoulder of the ridge, then
// drops steeply onto the high end of the strip just like Free Flight.
const courchevelSouth = [
  gate(J.at(J.length + 850, 0, 315), 100),
  gate(J.at(1640, 890, 498), 140),
  gate(J.at(1450, 2230, 560), 170),
  gate(J.at(300, 3550, 570), 190),
  gate(J.at(-2100, 4700, 610), 210),
]
const samedanNorth = [
  s(4080, 0, 151, 115),
  s(5980, 0, 270, 140),
  s(7500, 940, 360),
  s(8760, 1460, 425),
  s(9680, 1070, 480),
  s(9800, 120, 510),
  s(8940, -420, 525),
  s(7140, -470, 530),
  s(4400, -700, 540),
  s(1100, -1020, 555),
  s(-2200, -1200, 570),
]
const samedanSouth = [s(-2000, 0, 178, 115), s(-3800, -260, 291, 140), s(-6200, -1000, 420)]

// Staying at the airport: join the two sides via a downwind leg for a full
// circuit, or make a teardrop beyond the departure end to land back towards it.
function circuit(field: Field, north: boolean, sameRunway: boolean): Marker[] {
  if (field === B) {
    if (sameRunway) {
      const loop = [
        ...chamberyNorth.slice(0, 7),
        b(4250, -2740, 440),
        b(6100, -2440, 390),
        b(6800, -1500, 330),
        b(6500, -480, 280),
        b(5540, 0, 225, 145),
        chamberySouth[0],
      ]
      return north ? loop : loop.reverse()
    }
    const turn = (d: number, r: number, h: number) => b(north ? -d : B.length + d, r, h)
    return [
      turn(1700, 0, 150),
      turn(3150, -950, 240),
      turn(4500, -2150, 310),
      turn(5770, -2270, 345),
      turn(6500, -1280, 350),
      turn(6100, -330, 330),
      turn(4700, 0, 270),
      north ? chamberyNorth[0] : chamberySouth[0],
    ]
  }
  if (field === S) {
    if (sameRunway) {
      const loop = [
        ...samedanNorth,
        s(-4220, -1470, 475),
        s(-5250, -1280, 390),
        s(-5110, -300, 320),
        samedanSouth[1],
        samedanSouth[0],
      ]
      return north ? loop : loop.reverse()
    }
    return north
      ? [
          s(3600, 0, 155),
          s(5780, 550, 285),
          ...samedanNorth.slice(2, 7),
          s(7200, 0, 360),
          samedanNorth[1],
          samedanNorth[0],
        ]
      : [
          s(-1600, 0, 155),
          s(-3200, -850, 250),
          s(-4800, -1310, 363),
          s(-5890, -1310, 400),
          s(-6090, -460, 390),
          s(-5180, -60, 330),
          samedanSouth[1],
          samedanSouth[0],
        ]
  }
  if (sameRunway) {
    const loop = [
      ...courchevelNorth,
      point(880, 2360, -5790, 180),
      point(-960, 2470, -5630, 190),
      ...courchevelSouth.slice().reverse(),
    ]
    return north ? loop : loop.reverse()
  }
  return north
    ? [
        gate(J.at(-1560, 0, 155), 135),
        point(980, 2190, -2790, 155),
        point(360, 2280, -4250, 165),
        point(920, 2320, -5530, 175),
        point(2310, 2260, -5480, 165),
        point(2920, 2190, -4150, 145),
        point(2410, 2120, -2620, 120),
        courchevelNorth[0],
      ]
    : [
        ...courchevelSouth.slice(0, 3),
        gate(J.at(380, 3230, 570), 180),
        gate(J.at(-1190, 3000, 620), 180),
        gate(J.at(-1280, 1760, 570), 180),
        gate(J.at(-200, 1150, 520), 160),
        gate(J.at(790, 910, 455), 140),
        ...courchevelSouth.slice(0, 2).reverse(),
      ]
}

// Eastbound through the French valleys. The last and first few kilometres
// either side of the map change run due east at the same altitude.
const crossing = [
  point(-53000, 910, -15300),
  point(-48700, 1110, -12500),
  point(-45000, 1300, -11900),
  point(-40000, 1550, -13000),
  point(-34000, 1930, -16000),
  point(-28000, 2330, -17000),
  point(-22000, 2680, -17000),
  point(-16000, 2800, -15000),
  point(-10000, 2800, -12000),
  point(-4000, 2650, -10000),
]
const franceEdge = new Vector3(21800, 3350, -7200)
const swissEdge = new Vector3(engadinX - 28500, 3350, 14000)

function frenchLeg(field: Field, north: boolean, toSwiss: boolean) {
  if (field === B) {
    const valley = [...(north ? chamberyNorth : chamberySouth), ...crossing]
    if (!toSwiss) return valley
    valley.push(point(1100, 2770, -8300))
    return [...valley, ...eastPass]
  }
  if (!toSwiss)
    return north ? [...courchevelNorth, ...courchevelWest] : [...courchevelSouth, point(-2250, 2600, -7500)]
  return [
    ...(north
      ? [...courchevelNorth, point(3500, 2410, -6080, 210)]
      : [...courchevelSouth, point(-980, 2630, -6260), point(2600, 2680, -7160)]),
    ...eastPass,
  ]
}
const eastPass = [
  point(7200, 2670, -7200),
  point(11100, 2900, -7200),
  point(15000, 3180, -7200),
  point(18100, 3350, -7200),
]
function swissLeg(north: boolean) {
  return [
    ...(north ? [...samedanNorth, s(-5800, -1530, 590)] : samedanSouth),
    s(-9000, -2200, 605),
    point(engadinX - 10000, 2670, 11500),
    point(engadinX - 14000, 2890, 13500),
    point(engadinX - 18000, 3150, 14000),
    point(engadinX - 23500, 3350, 14000),
  ]
}

// Each side of a Canary runway has a straight final followed by a turn
// towards open water. Tenerife North has a different coast at either end.
function coastLeg(f: Field, forward: boolean, local = false) {
  const side = f.id === 'GCHI' || (f.id === 'GCXO' && (!forward || local)) ? -1 : 1
  const fix = (d: number, r: number, h: number, radius = 240) =>
    gate(f.at(forward ? f.length + d : -d, r * side, h), radius)
  return [
    fix(2700, 0, f.length < 1000 ? 254 : f.length < 1500 ? 212 : 180, 135),
    fix(5000, 0, 313, 170),
    fix(6500, 900, 425),
    fix(7100, 3000, 540),
    fix(7100, 7200, 775),
  ]
}

function islandCircuit(from: Field, to: Field, out: boolean, arrive: boolean) {
  const a = coastLeg(from, out, true),
    b = coastLeg(to, arrive, true)
  const side = from.id === 'GCHI' || from.id === 'GCXO' ? -1 : 1
  if (out !== arrive) {
    return [
      ...a.slice(0, 3),
      gate(from.at(out ? from.length + 6150 : -6150, side * 3000, 510)),
      gate(from.at(out ? from.length + 3600 : -3600, side * 4100, 580)),
      gate(from.at(from.length / 2, side * 4100, 630)),
      gate(to.at(arrive ? to.length + 3600 : -3600, side * 4100, 580)),
      gate(to.at(arrive ? to.length + 6150 : -6150, side * 3000, 510)),
      ...b.slice(0, 3).reverse(),
    ]
  }
  const turn = (d: number, r: number, h: number) => gate(from.at(out ? from.length + d : -d, r * side, h))
  if (from.id === 'GCLA' && out)
    return [
      a[0],
      turn(3800, 1300, 255),
      turn(4900, 2900, 350),
      turn(6700, 3000, 414),
      turn(7700, 1500, 450),
      turn(7000, 260, 420),
      b[1],
      b[0],
    ]
  return [
    a[0],
    turn(4400, 1050, 288),
    turn(6200, 2800, 400),
    turn(8650, 2900, 482),
    turn(9850, 1500, 520),
    turn(9200, 240, 486),
    turn(7250, 0, 408),
    b[1],
    b[0],
  ]
}

// Round the turn from each offshore fix onto the cruise track. A straight
// connection alone can ask the pilot to reverse direction at a single gate.
function turnOntoTrack(leg: Marker[], target: Vector3) {
  const origin = leg.at(-1)!.position
  const prev = leg.at(-2)!.position
  const heading = Math.atan2(origin.z - prev.z, origin.x - prev.x)
  const bearing = Math.atan2(target.z - origin.z, target.x - origin.x)
  const angle = Math.atan2(Math.sin(bearing - heading), Math.cos(bearing - heading))
  if (Math.abs(angle) < 38 * rad) return []
  const radius = Math.sign(angle) * 2450
  const cx = origin.x - radius * Math.sin(heading),
    cz = origin.z + radius * Math.cos(heading)
  const tangent =
    Math.atan2(target.z - cz, target.x - cx) +
    Math.asin(radius / Math.max(2600, Math.hypot(target.x - cx, target.z - cz)))
  const sweep = Math.sign(angle) * ((Math.sign(angle) * (tangent - heading) + 2 * Math.PI) % (2 * Math.PI))
  const count = Math.ceil(Math.abs(sweep) / (40 * rad))
  return Array.from({ length: count }, (_, i) => {
    const dir = heading + (sweep * (i + 1)) / count
    return new Vector3(cx + radius * Math.sin(dir), 0, cz - radius * Math.cos(dir))
  })
}

// Link the two coastal legs with regular cruise gates. Route around Teide
// instead of crossing the summit. The menu can plan before terrain downloads.
function oceanTrack(a: Marker[], b: Marker[]) {
  const begin = a.at(-1)!.position,
    end = b.at(-1)!.position
  const points = [begin]
  const across = (x: number) => begin.z + ((end.z - begin.z) * (x - begin.x)) / (end.x - begin.x)
  if (
    Math.min(begin.x, end.x) < -81000 &&
    Math.max(begin.x, end.x) > -81000 &&
    Math.abs(across(-81000) - 274000) < 22000
  )
    points.push(new Vector3(-81000, 0, across(-81000) < 274000 ? 234000 : 311000))
  points.push(end)
  const entry = turnOntoTrack(a, points[1])
  const exit = turnOntoTrack(b, points.at(-2)!)
  points.splice(1, 0, ...entry)
  points.splice(points.length - 1, 0, ...exit.reverse())
  const fixes: Vector3[] = []
  const distance: number[] = []
  let total = 0
  for (let i = 1; i < points.length; i++) {
    const p = points[i - 1],
      q = points[i]
    const length = Math.hypot(q.x - p.x, q.z - p.z)
    const count = Math.ceil(length / 7400)
    for (let k = 1; k <= count; k++) {
      if (k === count && i === points.length - 1) break
      fixes.push(p.clone().lerp(q, k / count))
      distance.push(total + (length * k) / count)
    }
    total += length
  }
  const cruise = fixes.map((p, i) => {
    p.y = Math.min(3250, begin.y + distance[i] * 0.065, end.y + (total - distance[i]) * 0.065)
    return gate(p, 390)
  })
  return [...a, ...cruise, ...b.slice().reverse()]
}

function islandTrack(start: GroundStart, landing: GroundStart) {
  const from = start.field,
    to = landing.field
  const out = start.course === from.course,
    arrive = landing.course !== to.course
  if (from.id === to.id) return islandCircuit(from, to, out, arrive)
  if (from.island && to.island) return oceanTrack(coastLeg(from, out), coastLeg(to, arrive))

  // Match the heading and level of the existing Alpine transfer corridors.
  const alpine = from.island ? to : from
  const north = from.island ? Math.cos(landing.course * rad) < 0 : Math.cos(start.course * rad) > 0
  const swiss = alpine === S
  const alpineLeg = swiss ? swissLeg(north) : frenchLeg(alpine, north, true)
  const edge = swiss ? swissEdge : franceEdge
  const x = swiss ? 297500 : -297500,
    z = swiss ? 219000 : 262000
  const oceanEdge = new Vector3(x, 3350, z)
  const shore = from.island ? coastLeg(from, out) : coastLeg(to, arrive)
  const ocean = oceanTrack(shore, [point(x * 0.98, 3350, z), point(x * 0.96, 3250, z)])
  return from.island
    ? [...ocean, gate(oceanEdge, 360, edge), ...alpineLeg.reverse()]
    : [...alpineLeg, gate(edge, 360, oceanEdge), ...ocean.reverse()]
}

function track(start: GroundStart, landing: GroundStart) {
  if (start.field.island || landing.field.island) return islandTrack(start, landing)
  const from = start.field,
    to = landing.field
  // A southbound landing approaches from the north, and vice versa.
  const northOut = Math.cos(start.course * rad) > 0
  const northIn = Math.cos(landing.course * rad) < 0
  if (from === to) return circuit(from, northOut, start.course === landing.course)
  if (from === S)
    return [
      ...swissLeg(northOut),
      gate(swissEdge, 360, franceEdge),
      ...frenchLeg(to, northIn, true).reverse(),
    ]
  if (to === S)
    return [
      ...frenchLeg(from, northOut, true),
      gate(franceEdge, 360, swissEdge),
      ...swissLeg(northIn).reverse(),
    ]
  return [...frenchLeg(from, northOut, false), ...frenchLeg(to, northIn, false).reverse()]
}

export function planRoute(start: GroundStart, landing: GroundStart) {
  const destination = landing.field
  const runway = runwayNumber(landing)
  const threshold = destination.at(landingThreshold(landing))
  const markers = track(start, landing)
  // Aim lower on final than on the outbound climb over the same ridge.
  if (destination === J && runway === '04')
    markers[markers.length - 1] = gate(J.at(J.length + 850, 0, 248), 100)
  const gates = markers.map((marker) => ({ ...marker, remaining: 0 }))
  // Only count flown segments. The offset between scenery grids isn't a flight leg.
  let remaining = 0
  for (let i = gates.length - 1; i >= 0; i--) {
    const gate = gates[i]
    remaining += (gate.entry ?? gate.position).distanceTo(gates[i + 1]?.position ?? threshold)
    gate.remaining = remaining
  }
  const distance = start.field.at(start.d).distanceTo(gates[0].position) + remaining
  return { start, landing, destination, runway, threshold, gates, distance }
}
export type Route = ReturnType<typeof planRoute>
