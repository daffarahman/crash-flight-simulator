import { Quaternion, Vector3 } from 'three'
import type { Flight } from '../flight'
import { formatHeading, rad, smooth } from '../world'

type Context = CanvasRenderingContext2D
const green = '#71ff97'
const shade = 'rgba(0, 36, 20, .68)'

// The markings are measured on a plane 1000 units in front of the pilot.
// A dark keyline keeps the green legible against snow and sunlit clouds.
function trace(c: Context, width = 2.5) {
  c.lineWidth = width + 2.6
  c.strokeStyle = shade
  c.stroke()
  c.lineWidth = width
  c.strokeStyle = green
  c.stroke()
}
function text(c: Context, value: string | number, x: number, y: number, size: number) {
  c.font = '600 ' + size + 'px Plex, monospace'
  c.lineWidth = 3
  c.strokeStyle = shade
  c.strokeText(String(value), x, y)
  c.fillStyle = green
  c.fillText(String(value), x, y)
}

function tape(c: Context, f: Flight, altitude: boolean, compact: boolean) {
  const sign = altitude ? 1 : -1
  const value = altitude ? f.wheelHeightFt : f.ias
  const step = altitude ? 50 : 5
  const x = sign * 348
  const center = sign * 433
  const end = sign * (altitude ? 512 : 484)
  text(c, altitude ? 'AGL' : 'IAS', center, -217, compact ? 30 : 24)
  c.beginPath()
  c.moveTo(end, -190)
  c.lineTo(x, -190)
  c.lineTo(x, 190)
  c.lineTo(end, 190)
  for (let i = Math.max(0, Math.floor(value / step) - 6); i <= value / step + 6; i++) {
    const y = (value / step - i) * 31
    if (Math.abs(y) > 170 || Math.abs(y) < 32) continue
    c.moveTo(x, y)
    c.lineTo(x + sign * (i % 2 ? 11 : 21), y)
    if (!(i % 2) && Math.abs(y) > 46) text(c, i * step, center, y, compact ? 29 : 23)
  }
  trace(c, compact ? 3.5 : 2)
  c.beginPath()
  c.moveTo(x, 0)
  c.lineTo(x + sign * 14, -13)
  c.lineTo(x + sign * 14, -27)
  c.lineTo(end, -27)
  c.lineTo(end, 27)
  c.lineTo(x + sign * 14, 27)
  c.lineTo(x + sign * 14, 13)
  c.closePath()
  c.fillStyle = '#04281e55'
  c.fill()
  trace(c, compact ? 4 : 3)
  text(c, Math.round(value), (x + sign * 14 + end) / 2, 0, compact ? 42 : 36)
  const vs = f.verticalSpeedFpm
  text(
    c,
    altitude ? 'VS ' + (vs > 0 ? '+' : '') + vs : 'GS ' + f.groundSpeedKt,
    center,
    225,
    compact ? 32 : 27,
  )
}

function heading(c: Context, hdg: number, compact: boolean) {
  c.beginPath()
  c.moveTo(-228, -211)
  c.lineTo(228, -211)
  for (let i = Math.floor(hdg) - 13; i <= hdg + 13; i++) {
    const x = Math.tan((i - hdg) * rad) * 1000
    if (Math.abs(x) > 228 || Math.abs(x) < 49) continue
    c.moveTo(x, -211)
    c.lineTo(x, i % 5 ? -219 : -228)
    if (i % 5 === 0 && Math.abs(x) > 76) text(c, formatHeading((i + 360) % 360), x, -248, compact ? 28 : 22)
  }
  trace(c, compact ? 3.5 : 2)
  c.beginPath()
  c.moveTo(0, -211)
  c.lineTo(-12, -223)
  c.lineTo(-47, -223)
  c.lineTo(-47, -268)
  c.lineTo(47, -268)
  c.lineTo(47, -223)
  c.lineTo(12, -223)
  c.closePath()
  c.fillStyle = '#04281e55'
  c.fill()
  trace(c, compact ? 4 : 2.5)
  text(c, formatHeading(hdg) + '°', 0, -245, compact ? 35 : 30)
}

const velocity = new Vector3()
const inverse = new Quaternion()
function attitude(c: Context, f: Flight, compact: boolean) {
  // Only the horizon and pitch ladder bank relative to the airframe.
  c.save()
  c.beginPath()
  c.rect(-286, -185, 572, 390)
  c.clip()
  const bank = -f.bank * rad
  c.rotate(bank)
  for (let angle = -90; angle <= 90; angle += 5) {
    if (Math.abs(f.pitch - angle) > 17) continue
    const y = Math.tan((f.pitch - angle) * rad) * 1000
    // Fade whole rungs before their numerals reach the heading scale.
    c.globalAlpha = angle ? 1 - smooth(125, 165, Math.abs(y)) : 1
    if (!c.globalAlpha) continue
    c.beginPath()
    c.setLineDash(angle < 0 ? [15, 9] : [])
    for (const side of [-1, 1]) {
      const end = side * (angle ? 135 : 265)
      c.moveTo(side * 66, y)
      c.lineTo(end, y)
      if (angle) {
        c.lineTo(end, y + Math.sign(angle) * 10)
        const labelY = y * Math.cos(bank) + side * 173 * Math.sin(bank)
        if (labelY > -160 && labelY < 180 && (!compact || angle % 10 === 0))
          text(c, angle, side * 173, y, compact ? 28 : 20)
      }
    }
    trace(c, compact ? 3.5 : angle ? 1.9 : 2.5)
  }
  c.restore()

  // Fixed aircraft reference and the actual direction of travel in body axes.
  c.beginPath()
  c.moveTo(-51, 0)
  c.lineTo(-18, 0)
  c.lineTo(-9, 9)
  c.lineTo(0, 0)
  c.lineTo(9, 9)
  c.lineTo(18, 0)
  c.lineTo(51, 0)
  trace(c, 3.5)
  velocity.copy(f.v).applyQuaternion(inverse.copy(f.q).invert())
  if (velocity.z >= -5) return
  const x = (-1000 * velocity.x) / velocity.z
  const y = (1000 * velocity.y) / velocity.z
  if (Math.abs(x) > 235 || Math.abs(y) > 190) return
  c.beginPath()
  c.arc(x, y, 14, 0, 2 * Math.PI)
  c.moveTo(x - 42, y)
  c.lineTo(x - 14, y)
  c.moveTo(x + 14, y)
  c.lineTo(x + 42, y)
  c.moveTo(x, y - 14)
  c.lineTo(x, y - 28)
  trace(c, 3)
}

export function drawHeadUp(c: Context, f: Flight, compact: boolean) {
  c.clearRect(-c.canvas.width / 2, -c.canvas.height / 2, c.canvas.width, c.canvas.height)
  c.textAlign = 'center'
  c.textBaseline = 'middle'
  c.lineCap = c.lineJoin = 'round'
  tape(c, f, false, compact)
  tape(c, f, true, compact)
  heading(c, f.hdg, compact)
  attitude(c, f, compact)
}
