import { Matrix4, Quaternion, Vector3, type PerspectiveCamera } from 'three'
import type { Flight } from '../flight'
import { formatHeading, rad, smooth } from '../world'
import { zeznaEye } from './section'

type Context = CanvasRenderingContext2D
const green = '#71ff97'

// The markings are measured on a plane 1000 units in front of the pilot.
function trace(c: Context, width = 2.5) {
  c.lineWidth = width
  c.stroke()
}
function text(c: Context, value: string | number, x: number, y: number, size: number) {
  c.font = '600 ' + size + 'px Inter, sans-serif'
  c.fillText(String(value), x, y)
}

function tape(c: Context, f: Flight, altitude: boolean, compact: boolean) {
  const light = f.model === '172'
  const sign = altitude ? 1 : -1
  const value = altitude ? f.wheelHeightFt : f.ias
  const step = altitude ? 50 : 5
  const x = sign * (light ? 395 : 348)
  const center = sign * (light ? 502 : 433)
  const end = sign * (light ? 585 : altitude ? 512 : 484)
  // The Zezna panel reaches higher than the jet combiner. Shorten the
  // scales above the glare shield without moving the nose reference.
  const extent = light ? 132 : 190
  c.save()
  if (light) c.translate(0, -60)
  const label = compact ? (light ? 39 : 30) : 24
  text(c, altitude ? 'AGL' : 'IAS', center, -extent - 30, label)
  c.beginPath()
  c.moveTo(end, -extent)
  c.lineTo(x, -extent)
  c.lineTo(x, extent)
  c.lineTo(end, extent)
  for (let i = Math.max(0, Math.floor(value / step) - 6); i <= value / step + 6; i++) {
    const y = (value / step - i) * 31
    if (Math.abs(y) > extent - 20 || Math.abs(y) < 32) continue
    c.moveTo(x, y)
    c.lineTo(x + sign * (i % 2 ? 11 : 21), y)
    if (!(i % 2) && Math.abs(y) > 46) text(c, i * step, center, y, label)
  }
  trace(c, compact ? 4 : 2.4)
  c.beginPath()
  c.moveTo(x + sign * 14, -13)
  c.lineTo(x, 0)
  c.lineTo(x + sign * 14, 13)
  trace(c, compact ? 4 : 3)
  text(c, Math.round(value), center, 0, compact ? (light ? 52 : 42) : 36)
  const vs = f.verticalSpeedFpm
  text(
    c,
    altitude ? 'VS ' + (vs > 0 ? '+' : '') + vs : 'GS ' + f.groundSpeedKt,
    center,
    extent + 35,
    label + 3,
  )
  c.restore()
}

function heading(c: Context, hdg: number, compact: boolean, small: boolean) {
  c.beginPath()
  c.moveTo(-228, -211)
  c.lineTo(228, -211)
  for (let i = Math.floor(hdg) - 13; i <= hdg + 13; i++) {
    const x = Math.tan((i - hdg) * rad) * 1000
    if (Math.abs(x) > 228 || Math.abs(x) < 49) continue
    c.moveTo(x, -211)
    c.lineTo(x, i % 5 ? -219 : -228)
    if (i % 5 === 0 && Math.abs(x) > (small ? 108 : 76))
      text(c, formatHeading((i + 360) % 360), x, -248, small ? 38 : compact ? 28 : 22)
  }
  trace(c, compact ? 4 : 2.4)
  c.beginPath()
  c.moveTo(-12, -223)
  c.lineTo(0, -211)
  c.lineTo(12, -223)
  trace(c, compact ? 4 : 2.5)
  text(c, formatHeading(hdg) + '°', 0, -245, small ? 46 : compact ? 35 : 30)
}

const velocity = new Vector3()
const inverse = new Quaternion()
function attitude(c: Context, f: Flight, compact: boolean) {
  // Only the horizon and pitch ladder bank relative to the airframe.
  c.save()
  c.beginPath()
  c.rect(-286, -185, 572, f.model === '172' ? 310 : 390)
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
  trace(c, compact ? 5 : 3.5)
  velocity.copy(f.v).applyQuaternion(inverse.copy(f.q).invert())
  if (velocity.z >= -5) return
  const x = (-1000 * velocity.x) / velocity.z
  const y = (1000 * velocity.y) / velocity.z
  if (Math.abs(x) > 235 || Math.abs(y) > 190 || (f.model === '172' && y > 125)) return
  c.beginPath()
  c.arc(x, y, 14, 0, 2 * Math.PI)
  c.moveTo(x - 42, y)
  c.lineTo(x - 14, y)
  c.moveTo(x + 14, y)
  c.lineTo(x + 42, y)
  c.moveTo(x, y - 14)
  c.lineTo(x, y - 28)
  trace(c, compact ? 4.5 : 3)
}

// Show the engines from left to right. The trijet stores its tail engine last.
function jetSystems(c: Context, f: Flight, compact: boolean) {
  const amber = '#ffc35c'
  const label = compact ? 27 : 20
  c.save()
  // Leave room for the touch controls under the windshield on short screens.
  c.translate(0, compact ? 265 : 309)
  const order = f.health.length === 4 ? [1, 0, 2, 3] : f.health.length === 3 ? [0, 2, 1] : [0, 1]
  for (const [i, engine] of order.entries()) {
    const x = (
      order.length === 4 ? [-307, -197, 197, 307] : order.length === 3 ? [-250, -137, -24] : [-197, 197]
    )[i]
    const power = f.power * f.health[engine]
    c.strokeStyle = c.fillStyle = f.health[engine] > 0 ? green : amber
    c.beginPath()
    c.arc(x, 0, 41, Math.PI, Math.PI * 2)
    trace(c, 2)
    c.beginPath()
    c.arc(x, 0, 41, Math.PI, Math.PI * (1 + power))
    trace(c, compact ? 8 : 6)
    text(c, Math.round(power * 100) + '%', x, -10, compact ? 25 : 21)
    text(c, 'ENG ' + (i + 1), x, 24, label)
  }
  if (order.length === 3) c.translate(147, 0)
  // The gear locks report individual failures, including a lost wing.
  for (const [i, [x, y]] of [
    [0, -42],
    [-37, -22],
    [37, -22],
    [-15, -5],
    [15, -5],
  ]
    .slice(0, f.wheels.length)
    .entries()) {
    const failed = f.wheels[i].busted || !f.frame.rig.gear[i].attached
    c.strokeStyle = c.fillStyle = failed || (f.gear > 0 && f.gear < 1) ? amber : green
    c.beginPath()
    c.arc(x - 66, y, 8, 0, Math.PI * 2)
    trace(c, 3)
    if (failed) text(c, '×', x - 66, y, 21)
    else if (f.gear > 0) {
      c.beginPath()
      c.arc(x - 66, y, 8 * f.gear, 0, Math.PI * 2)
      c.fill()
    }
  }
  c.strokeStyle = c.fillStyle = green
  text(c, 'GEAR', -66, 24, label)
  c.beginPath()
  c.moveTo(28, -39)
  c.lineTo(65, -39)
  c.lineTo(65 + 43 * Math.cos(f.flaps * rad), -39 + 43 * Math.sin(f.flaps * rad))
  trace(c, 6)
  text(c, 'FLP ' + Math.round(f.flaps) + '°', 67, 24, label)
  if (f.spoilerTravel > 0) {
    c.strokeStyle = amber
    c.beginPath()
    c.moveTo(33, -40)
    c.lineTo(33 + 27 * Math.cos(f.spoilerTravel), -40 - 27 * Math.sin(f.spoilerTravel))
    trace(c, 5)
  }
  c.restore()
}

const projection = new Matrix4()
const seat = new Matrix4()
const pane = new Matrix4().makeScale(1 / 2000, -1 / 2000, 1).setPosition(0, 0, -0.5)
export function drawHeadUp(c: Context, f: Flight, camera: PerspectiveCamera, width: number, height: number) {
  // CSS and Three use the same homogeneous matrix convention. Keep the
  // marks on the glass through free look, without sampling the WebGL buffer.
  const light = f.model === '172'
  projection
    .makeScale(width / 2, -height / 2, 1)
    .multiply(camera.projectionMatrix)
    .multiply(camera.matrixWorldInverse)
  // The jet camera is already in seat coordinates. The Zezna is in world space.
  if (light) projection.multiply(seat.makeRotationFromQuaternion(f.q).setPosition(f.at(zeznaEye)))
  projection.multiply(pane)
  c.canvas.style.transform = `matrix3d(${projection.elements.join(',')}) translate(-50%, -50%)`

  const scale = (height * camera.projectionMatrix.elements[5]) / 2000
  const density = Math.max(1, Math.ceil(scale * window.devicePixelRatio * 4) / 4)
  const w = light ? 1320 : 1100
  const h = f.isJet ? 720 : 560
  if (c.canvas.width !== w * density || c.canvas.height !== h * density) {
    c.canvas.width = w * density
    c.canvas.height = h * density
    c.canvas.style.width = w + 'px'
    c.canvas.style.height = h + 'px'
  }
  c.setTransform(density, 0, 0, density, c.canvas.width / 2, c.canvas.height / 2)
  c.clearRect(-w / 2, -h / 2, w, h)
  const compact = scale < 0.56
  c.strokeStyle = c.fillStyle = green
  c.textAlign = 'center'
  c.textBaseline = 'middle'
  c.lineCap = c.lineJoin = 'round'
  tape(c, f, false, compact)
  tape(c, f, true, compact)
  heading(c, f.hdg, compact, scale < 0.32)
  attitude(c, f, compact)
  if (f.isJet) jetSystems(c, f, compact)
}
