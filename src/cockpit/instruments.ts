import type { Flight } from '../flight'
import { clamp, nearest, rad } from '../world'
import { label, rect, type Panel } from './panel'

type Context = CanvasRenderingContext2D
type Reading = (f: Flight) => number
const white = '#f6f5df',
  amber = '#ffad33'
const full = Math.PI * 2
function circle(c: Context, r: number, color: string) {
  c.beginPath()
  c.arc(0, 0, r, 0, full)
  c.fillStyle = color
  c.fill()
}
function band(c: Context, r: number, a: number, b: number, color: string, width = 6) {
  c.beginPath()
  c.arc(0, 0, r, (a - 90) * rad, (b - 90) * rad)
  c.strokeStyle = color
  c.lineWidth = width
  c.stroke()
}
function graduations(
  c: Context,
  a: number,
  b: number,
  count: number,
  major: number,
  number: (i: number) => string,
  size = 15,
) {
  for (let i = 0; i <= count; i++) {
    if (i === count && b - a === 360) break
    const phi = (a + ((b - a) * i) / count) * rad
    c.save()
    c.rotate(phi)
    rect(c, white, 0, -88, i % major === 0 ? 3 : 1.6, i % major === 0 ? 14 : 7, 0)
    c.restore()
    if (i % major === 0) label(c, number(i), Math.sin(phi) * 68, -Math.cos(phi) * 68, size, white)
  }
}
function glass(c: Context) {
  const g = c.createRadialGradient(0, 8, 60, 0, 0, 101)
  g.addColorStop(0, '#00000000')
  g.addColorStop(0.78, '#00000020')
  g.addColorStop(1, '#00030adc')
  c.fillStyle = g
  c.fillRect(-101, -101, 202, 202)
  const reflection = c.createLinearGradient(-20, -100, 15, 28)
  reflection.addColorStop(0, '#acddff35')
  reflection.addColorStop(0.67, '#93caff0d')
  reflection.addColorStop(0.68, '#c6deff03')
  reflection.addColorStop(1, '#ffffff00')
  c.fillStyle = reflection
  c.fillRect(-101, -101, 202, 202)
}

type Face = (c: Context, f: Flight, jet: boolean) => void

// Dynamic and static artwork share the same dial coordinates, including
// on the 172's actual recessed faces. There are no separate dial meshes.
function gauge(p: Panel, x: number, y: number, r: number, paint?: (c: Context) => void) {
  const c = p.c
  c.save()
  c.translate(x, y)
  c.scale(r / 100, r / 100)
  c.shadowColor = '#07090ca8'
  c.shadowBlur = 5
  c.shadowOffsetY = 3
  rect(c, '#131619', 0, 0, 229, 229, 24)
  c.shadowColor = 'transparent'
  rect(c, '#353a3d', 0, -2, 222, 222, 20)
  for (const a of [-93, 93])
    for (const b of [-93, 93]) {
      rect(c, '#090d11', a, b, 17, 17, 9)
      rect(c, '#767a7a', a, b - 1, 13, 13, 7)
      rect(c, '#16191a', a, b - 1, 10, 3)
    }
  circle(c, 111, '#797e80')
  circle(c, 109, '#06080a')
  circle(c, 103, '#2c3236')
  circle(c, 100, '#111619')
  paint?.(c)
  c.restore()
}

function moving(p: Panel, x: number, y: number, r: number, draw: (c: Context, f: Flight) => void) {
  p.animate((c, f) => {
    c.save()
    c.translate(x, y)
    c.scale(r / 100, r / 100)
    c.beginPath()
    c.arc(0, 0, 100, 0, full)
    c.clip()
    c.save()
    draw(c, f)
    c.restore()
    glass(c)
    c.restore()
  })
}

function needle(p: Panel, x: number, y: number, r: number, angle: Reading) {
  moving(p, x, y, r, (c, f) => {
    c.rotate(angle(f) * rad)
    c.fillStyle = white
    c.fill(new Path2D('M0 -91 L-5 -72 L-3 0 L-6 19 H6 L3 0 L5 -72Z'))
    circle(c, 10, '#373b3e')
    circle(c, 6, '#080909')
  })
}

function attitude(c: Context, f: Flight, jet: boolean) {
  c.save()
  c.rotate(-f.bank * rad)
  c.translate(0, f.pitch * 3)
  c.fillStyle = jet ? '#3b94d4' : '#419edd'
  c.fillRect(-170, -500, 340, 500)
  c.fillStyle = jet ? '#90542f' : '#9e602f'
  c.fillRect(-170, 0, 340, 500)
  rect(c, white, 0, 0, 220, 3)
  for (let i = -6; i <= 6; i++)
    if (i) {
      rect(c, white, 0, i * 15, i % 2 ? 19 : 42, 2)
      if (i % 2 === 0) for (const d of [-1, 1]) label(c, String(Math.abs(i * 5)), d * 32, i * 15, 10)
    }
  c.restore()
  band(c, 92, 0, 360, '#111820', 29)
  for (const a of [-90, -60, -45, -30, -20, -10, 0, 10, 20, 30, 45, 60, 90]) {
    c.save()
    c.rotate(a * rad)
    rect(c, white, 0, -86, 3, a % 30 === 0 ? 16 : 9)
    c.restore()
  }
  c.save()
  c.rotate(-f.bank * rad)
  c.fillStyle = amber
  c.fill(new Path2D('M0 -81 L-8 -68 H8Z'))
  c.restore()
  for (const s of [-1, 1]) {
    rect(c, '#171512', 49 * s, 0, 57, 10)
    rect(c, '#171512', 25 * s, 5, 10, 18)
    rect(c, amber, 49 * s, 0, 53, 5)
    rect(c, amber, 25 * s, 5, 5, 14)
  }
  circle(c, 6, '#191711')
  circle(c, 3, amber)
}
function heading(c: Context, f: Flight, jet: boolean) {
  circle(c, 101, '#15191d')
  c.save()
  c.rotate(-f.hdg * rad)
  for (let i = 0; i < 360; i += 5) {
    rect(c, white, 0, -90, i % 10 ? 1.6 : 2.6, i % 10 ? 7 : 14, 0)
    if (i % 30 === 0) label(c, i % 90 ? String(i / 10) : 'NESW'[i / 90], 0, -71, 16)
    c.rotate(5 * rad)
  }
  if (jet) {
    const airport = nearest(f.p.x, f.p.z)
    c.rotate(Math.atan2(airport.x - f.p.x, f.p.z - airport.z))
    rect(c, '#62d6ac', 0, 0, 3, 120)
    c.fillStyle = '#62d6ac'
    c.fill(new Path2D('M0 -71 L-7 -52 L0 -57 L7 -52Z'))
  }
  c.restore()
  c.fillStyle = amber
  c.fill(
    new Path2D(
      'M0 -73 L-7 -99 H7Z M0 -41 L4 -33 L4 -8 L42 4 V10 L4 5 V30 L16 37 V41 H-16 V37 L-4 30 V5 L-42 10 V4 L-4 -8 V-33Z',
    ),
  )
}
function radioCompass(c: Context, f: Flight) {
  circle(c, 101, '#14181c')
  c.save()
  c.rotate(-f.hdg * rad)
  for (let i = 0; i < 360; i += 5) {
    rect(c, white, 0, -88, 2, i % 10 ? 8 : 15, 0)
    if (i % 30 === 0) label(c, String(i / 10 || 36), 0, -67, 18)
    c.rotate(5 * rad)
  }
  const airport = nearest(f.p.x, f.p.z)
  c.rotate(Math.atan2(airport.x - f.p.x, f.p.z - airport.z))
  rect(c, amber, 0, 0, 4, 150)
  c.fillStyle = amber
  c.fill(new Path2D('M0 -85 L-9 -61 L0 -66 L9 -61Z'))
  c.restore()
  rect(c, white, 0, -92, 7, 15)
  circle(c, 12, '#0c0d0e')
  circle(c, 7, '#454445')
}
function altimeter(c: Context, f: Flight) {
  circle(c, 101, '#14181b')
  graduations(c, 0, 360, 50, 5, (i) => String(i / 5), 19)
  const ft = f.p.y * 3.28084
  rect(c, '#c9c9be', 0, -30, 90, 29)
  rect(c, '#080a0a', 0, -30, 87, 26)
  label(c, String(Math.round(ft)).padStart(5, '0'), 0, -29, 24, white, 'monospace')
  label(c, 'FEET', 0, 27, 13)
  label(c, '29.92', 0, 44, 10, '#d9cc94')
  c.save()
  c.rotate((ft / 1000) * full)
  c.fillStyle = white
  c.fill(new Path2D('M0 -92 L-5 -72 L-3 0 L-6 19 H6 L3 0 L5 -72Z'))
  c.restore()
  circle(c, 9, '#373b3e')
  circle(c, 6, '#080909')
}

export function flightInstruments(jet: boolean) {
  function live(p: Panel, x: number, y: number, r: number, draw: Face) {
    gauge(p, x, y, r)
    moving(p, x, y, r, (c, f) => draw(c, f, jet))
  }
  return {
    attitude: (p: Panel, x: number, y: number, r: number) => live(p, x, y, r, attitude),
    heading: (p: Panel, x: number, y: number, r: number) => live(p, x, y, r, heading),
    bearing: (p: Panel, x: number, y: number, r: number) => live(p, x, y, r, radioCompass),
    altimeter: (p: Panel, x: number, y: number, r: number) => live(p, x, y, r, altimeter),
    speed(p: Panel, x: number, y: number, r: number) {
      const max = jet ? 500 : 200
      const angle = (n: number) => -12 + clamp(n / max) * 328
      gauge(p, x, y, r, (c) => {
        if (!jet) {
          band(c, 93, angle(48), angle(129), '#41b575')
          band(c, 93, angle(129), angle(163), '#ebc83a')
          band(c, 85, angle(40), angle(85), white, 4)
        }
        band(c, 90, angle(jet ? 365 : 163), angle(jet ? 365 : 163) + 4, '#ff3930', 19)
        graduations(c, -12, 316, jet ? 50 : 40, jet ? 5 : 4, (i) => String(i * (jet ? 10 : 5)))
        label(c, 'AIRSPEED', 0, -29, 12)
        label(c, 'KNOTS', 0, 28, 14)
        label(c, jet ? 'IAS' : 'KTS', 0, 43, 9, '#adafa6')
      })
      needle(p, x, y, r, (f) => angle(f.ias))
    },
    vertical(p: Panel, x: number, y: number, r: number) {
      const max = jet ? 6000 : 2000
      gauge(p, x, y, r, (c) => {
        graduations(
          c,
          -240,
          60,
          jet ? 48 : 40,
          jet ? 4 : 5,
          (i) => String(Math.abs(i - (jet ? 24 : 20)) / (jet ? 4 : 1)),
          17,
        )
        label(c, 'VERTICAL', 0, -35, 11)
        label(c, 'SPEED', 0, -22, 11)
        label(c, jet ? '1000 FT/MIN' : '100 FT/MIN', 0, 32, 10)
        label(c, 'UP', -35, -11, 10)
        label(c, 'DN', -35, 11, 10)
      })
      needle(p, x, y, r, (f) => -90 + 150 * clamp((f.v.y * 196.85) / max, -1, 1))
    },
  }
}

export function turn(p: Panel, x: number, y: number, r: number) {
  gauge(p, x, y, r, (c) => {
    for (const s of [-1, 1]) {
      rect(c, white, s * 83, 0, 19, 5)
      rect(c, white, s * 77, 30, 18, 6)
      label(c, s < 0 ? 'L' : 'R', s * 62, 48, 14)
    }
    label(c, 'TURN COORDINATOR', 0, -47, 10)
    label(c, '2 MIN', 0, -31, 11)
    rect(c, '#c2cbd0', 0, 60, 95, 18, 9)
    for (const s of [-1, 1]) rect(c, '#121413', s * 11, 60, 3, 18)
  })

  moving(p, x, y, r, (c, f) => {
    c.save()
    c.rotate(-clamp(f.w.y * 6.8 + f.w.z * 0.29, -0.6, 0.6))
    c.fillStyle = white
    c.fill(new Path2D('M-72 0 L-4 -6 L0 -21 L4 -6 L72 0 V5 L5 6 L0 12 L-5 6 L-72 5Z'))
    c.restore()
    c.translate(-38 * clamp(f.yawInput, -1, 1), 60)
    circle(c, 9, '#0b0c0d')
  })
}

export function meter(
  p: Panel,
  x: number,
  y: number,
  r: number,
  name: string,
  unit: string,
  max: number,
  value: Reading,
  step = max / 5,
) {
  gauge(p, x, y, r, (c) => {
    if (['RPM', 'OIL', 'N1', 'N2', 'EGT', 'EPR', 'AMPS'].includes(name)) {
      band(c, 92, 49, 115, '#469369', 7)
      band(c, 92, 121, 126, '#ea4738', 12)
    }
    graduations(c, -135, 135, 5 * Math.round(max / step), 5, (i) => String(+((i * step) / 5).toFixed(1)), 17)
    label(c, name, 0, -22, 14)
    label(c, unit, 0, 36, 12, '#d7dbca')
  })
  needle(p, x, y, r, (f) => -135 + 270 * clamp(value(f) / max))
}
