import * as T from 'three'
import type { Flight } from '../flight'
import { Panel, label, rect } from './panel'
import { flightInstruments, meter } from './instruments'
import { flightDeck } from './section'
import { boeingYokes } from './yoke'
import { nearest } from '../world'

function instruments() {
  const p = new Panel(2300, 570, 1, '#57636c')
  const c = p.c,
    d = flightInstruments(true)
  for (const side of [-1, 1]) {
    const x = side * 500
    rect(c, '#181e23', side * 254, 230, 3, 460)
    rect(c, '#899196', side * 254 + 3, 230, 1, 460)
    p.tag(x, 45, 132, side < 0 ? 'CAPTAIN    •    707' : 'FIRST OFFICER', 8)
    p.lamp(x - 125, 45, 86, 'STALL', (f) => f.stall, '#ff6c41')
    p.lamp(x + 125, 45, 86, 'PARK BRAKE', (f) => f.brake)
    d.speed(p, x - 127, 135, 47)
    d.attitude(p, x, 135, 57)
    d.altimeter(p, x + 127, 135, 47)
    d.bearing(p, x - 127, 279, 47)
    d.heading(p, x, 279, 55)
    d.vertical(p, x + 127, 279, 47)
    const out = x + side * 238
    meter(
      p,
      out,
      135,
      38,
      'MACH',
      'NUMBER',
      1,
      (f) => f.v.length() / Math.sqrt(401.8 * Math.max(216.65, 288.15 - 0.0065 * f.p.y)),
    )
    meter(
      p,
      out,
      279,
      38,
      'RAD ALT',
      'FT × 100',
      25,
      (f) => Math.max(0, f.agl - f.spec.clearance) * 0.0328084,
    )
    p.lamp(out, 61, 85, 'WARNING', (f) => f.stall || f.health.some((v) => v < 0.5), '#ff634d')
    p.tag(out, 214, 87, 'RADIO ALTIMETER')
    for (const [i, s] of ['ADF    •    VOR', 'GYRO COMPASS', 'VERT SPEED'].entries())
      p.tag(x + (i - 1) * 127, 363, 90, s, 7)
    for (const [i, s] of ['NAV', 'DME', 'ADF'].entries()) {
      const dx = x + (i - 1) * 127
      rect(c, '#23282b', dx, 416, 117, 64, 4)
      label(c, s, dx, 398, 8)
      rect(c, '#100f0c', dx, 422, 93, 25)
      if (i === 1) {
        p.animate((ink, f) => {
          const field = nearest(f.p.x, f.p.z)
          const nm = Math.hypot(field.x - f.p.x, field.z - f.p.z) / 1852
          label(ink, nm.toFixed(1), dx, 423, 18, '#fdbe7a', 'monospace')
        })
      } else label(c, i === 0 ? '110.50' : '345', dx, 423, 18, '#fdbe7a', 'monospace')
    }
  }
  for (let i = 0; i < 4; i++) {
    const x = (i - 1.5) * 82 - 37
    p.tag(x, 44, 70, 'ENGINE  ' + (i + 1), 7)
    meter(p, x, 108, 32, 'EPR', 'RATIO', 2.5, (f) => 1 + f.power * f.health[i] * 1.32)
    meter(p, x, 192, 32, 'N1', 'RPM %', 100, (f) => (24 + f.power * 76) * f.health[i])
    meter(p, x, 276, 32, 'EGT', '°C × 100', 8, (f) => (3.2 + f.power * 4.1) * f.health[i])
    meter(p, x, 360, 32, 'N2', 'RPM %', 100, (f) => (49 + f.power * 51) * f.health[i])
    p.lamp(x, 422, 60, 'REVERSE', (f) => f.reverse && f.health[i] > 0.1)
  }
  p.tag(186, 44, 97, 'LANDING GEAR', 8)
  for (const [i, s] of ['NOSE', 'LEFT', 'RIGHT'].entries()) {
    p.lamp(186, 80 + i * 24, 57, s, (f) => f.gear > 0.99 && !f.wheels[i].busted, '#86d999')
  }
  rect(c, '#15181b', 186, 214, 18, 101, 8)
  label(c, 'UP', 154, 177, 9)
  label(c, 'DN', 154, 250, 9)
  p.lamp(186, 291, 78, 'TRANSIT', (f) => f.gear > 0.01 && f.gear < 0.99)
  meter(p, 186, 360, 34, 'FLAPS', 'DEG', 40, (f) => f.flaps, 10)
  rect(c, '#10151a', 0, 468, p.width, 12)
  rect(c, '#181e24', 0, 524, p.width, 102)
  return p
}

// Two strips of the same brushed sheet. Only the top gets the throttle
// markings. The sides and control shafts use the bare strip on the right.
function pedestalTexture() {
  const el = document.createElement('canvas')
  el.width = 680
  el.height = 1060
  const c = el.getContext('2d')!
  const sheet = c.createImageData(el.width, el.height)
  let seed = 707
  const noise = () => ((seed = Math.imul(seed, 1664525) + 1013904223) >> 24) / 128
  for (let y = 0; y < el.height; y++) {
    // Correlate adjacent samples along the brush direction. Bake this once
    // so the grain stays attached to the metal as the camera moves.
    let streak = noise() * 12
    const line = noise() * 6
    for (let x = 0; x < el.width; x++) {
      streak = streak * 0.96 + noise() * 4
      const i = (y * el.width + x) * 4
      const value = 94 + line + streak + noise() * 8
      sheet.data[i] = value
      sheet.data[i + 1] = value + 7
      sheet.data[i + 2] = value + 13
      sheet.data[i + 3] = 255
    }
  }
  c.putImageData(sheet, 0, 0)
  const finish = c.createLinearGradient(0, 0, 340, 0)
  finish.addColorStop(0, '#161d25a8')
  finish.addColorStop(0.3, '#26313d59')
  finish.addColorStop(1, '#141a22ab')
  c.fillStyle = finish
  c.fillRect(0, 0, 340, el.height)
  c.strokeStyle = '#a8b0b5'
  c.strokeRect(1.5, 1.5, 337, 1057)
  c.textAlign = 'center'
  c.textBaseline = 'middle'
  rect(c, '#101419', 170, 472, 292, 362)
  rect(c, '#aeb7bd', 170, 471, 288, 356)
  c.putImageData(sheet, 0, 0, 27, 294, 286, 354)
  for (let i = 0; i < 4; i++) {
    const x = 86 + 56 * i
    label(c, String(i + 1), x, 328, 18)
    rect(c, '#a4aeb5', x, 471, 22, 243, 2)
    rect(c, '#101419', x, 470, 18, 240, 2)
    for (let j = -5; j <= 5; j++) rect(c, '#cecbbf', x + 19, 470 + j * 22, j % 5 ? 6 : 12, 2)
  }
  label(c, 'I D L E', 170, 615, 14)
  label(c, 'T H R U S T', 170, 256, 14)
  const map = new T.CanvasTexture(el)
  map.colorSpace = T.SRGBColorSpace
  map.anisotropy = 8
  return map
}

// Straight upholstery panels with just the two exposed corners clipped.
function seatPad(length: number, depth: number, cut: number) {
  const outline = new T.Shape()
  const h = length / 2
  outline.moveTo(-0.24, -h)
  outline.lineTo(-0.24, h - cut)
  outline.lineTo(-0.24 + cut, h)
  outline.lineTo(0.24 - cut, h)
  outline.lineTo(0.24, h - cut)
  outline.lineTo(0.24, -h)
  const pad = new T.ExtrudeGeometry(outline, { depth, bevelEnabled: false }).translate(0, 0, -depth / 2)
  // Shade the crease where the two pads meet without modelling a seam.
  const pos = pad.attributes.position
  const shade = new T.BufferAttribute(new Float32Array(pos.count * 3), 3)
  for (let i = 0; i < pos.count; i++) {
    const value = 0.35 + 0.65 * (pos.getY(i) / length + 0.5)
    shade.setXYZ(i, value, value, value)
  }
  pad.setAttribute('color', shade)
  return pad
}

export function boeing(hull: T.BufferGeometry) {
  const root = new T.Group()
  const panel = instruments()
  const { top, front, floor, face, shield, deck, bulkhead } = flightDeck(hull)
  const sheet = pedestalTexture()
  const bare = sheet.clone()
  bare.offset.x = bare.repeat.x = 0.5
  const metal = new T.MeshPhongMaterial({ map: bare, specular: 0x72777b, shininess: 34 })
  const yokes = boeingYokes(root, floor, front, metal)
  const pos = face.attributes.position
  const uv = new T.BufferAttribute(new Float32Array(pos.count * 2), 2)
  for (let i = 0; i < pos.count; i++)
    uv.setXY(i, 0.5 + (pos.getX(i) * 1000) / panel.width, 1 - ((top - pos.getY(i)) * 1000) / panel.height)
  face.setAttribute('uv', uv)
  const dark = new T.MeshPhongMaterial({ color: 0x272d32, side: T.DoubleSide, specular: 0x101112 })
  const cloth = new T.MeshPhongMaterial({ color: 0x4e5c6b, vertexColors: true, specular: 0x060708 })
  root.add(
    new T.Mesh(face, new T.MeshBasicMaterial({ map: panel.map, side: T.DoubleSide })),
    new T.Mesh(shield, dark),
    new T.Mesh(deck, dark),
    new T.Mesh(bulkhead, dark),
  )

  // Each seat has a pedestal, a cushion and a back.
  const base = seatPad(0.5, 0.14, 0.018).rotateX(-Math.PI / 2)
  const back = seatPad(0.9, 0.115, 0.034)
  const mount = new T.BoxGeometry(0.32, 0.43, 0.36)
  for (const x of [-0.5, 0.5]) {
    const cushion = new T.Mesh(base, cloth),
      rest = new T.Mesh(back, cloth),
      support = new T.Mesh(mount, metal)
    support.position.set(x, floor + 0.215, -18.37)
    cushion.position.set(x, -0.065, -18.37)
    rest.position.set(x, 0.32, -18.126)
    rest.rotation.x = 0.12
    root.add(support, cushion, rest)
  }

  const gear = new T.Group()
  gear.position.set(0.186, top - 0.214, front)
  const shaft = new T.Mesh(new T.CylinderGeometry(0.006, 0.006, 0.089, 10), metal)
  shaft.rotation.x = Math.PI / 2
  shaft.position.z = 0.044
  const tyre = new T.Mesh(new T.CylinderGeometry(0.023, 0.023, 0.026, 16), dark)
  tyre.rotation.z = Math.PI / 2
  tyre.position.z = 0.089
  gear.add(shaft, tyre)
  const box = new T.BoxGeometry(0.34, 0.65, 1.06)
  const { normal, uv: pedestalUV } = box.attributes
  for (let i = 0; i < pedestalUV.count; i++)
    pedestalUV.setX(i, (pedestalUV.getX(i) + (normal.getY(i) === 1 ? 0 : 1)) / 2)
  const pedestal = new T.Mesh(box, new T.MeshPhongMaterial({ map: sheet, specular: 0x44484c, shininess: 24 }))
  pedestal.position.set(0, -0.225, front + 0.53)
  const throttle = new T.Group()
  throttle.position.set(0, 0.099, -18.65)
  const ivory = new T.MeshPhongMaterial({ color: 0xe1dac3 })
  const arm = new T.BoxGeometry(0.014, 0.177, 0.024)
  const handle = new T.CylinderGeometry(0.024, 0.024, 0.052, 16)
  for (let i = 0; i < 4; i++) {
    const x = (i - 1.5) * 0.056
    const lever = new T.Mesh(arm, metal),
      grip = new T.Mesh(handle, ivory)
    lever.position.set(x, 0.082, 0)
    grip.position.set(x, 0.17, 0)
    grip.rotation.z = Math.PI / 2
    throttle.add(lever, grip)
  }
  root.add(pedestal, gear, throttle)
  function controls(f: Flight) {
    yokes(f.rollInput, f.pitchInput)
    gear.rotation.x = (f.gearTarget - 0.5) * 0.88
    throttle.rotation.x = 0.48 - f.throttle * 0.96
  }
  return { root, controls, panel }
}
