import type { Flight } from '../flight'
import { clamp, formatHeading, nearest, rad } from '../world'
import { Panel, rect, label } from './panel'

type Context = CanvasRenderingContext2D
const green = '#50ff87',
  cyan = '#4ddfff',
  yellow = '#ffdf38',
  white = '#eef9ff',
  black = '#030910',
  amber = '#ffb452'
const round = Math.round
function text(c: Context, value: number | string, x: number, y: number, size = 13, color = white) {
  label(c, String(value), x, y, size, color, 'monospace')
}
function arc(
  c: Context,
  x: number,
  y: number,
  r: number,
  start: number,
  end: number,
  color = white,
  width = 2,
) {
  c.beginPath()
  c.arc(x, y, r, start * rad, end * rad)
  c.strokeStyle = color
  c.lineWidth = width
  c.stroke()
}
function horizon(c: Context, f: Flight) {
  c.save()
  c.beginPath()
  c.roundRect(-65, -78, 130, 156, 36)
  c.clip()
  c.rotate(-f.bank * rad)
  c.translate(0, f.pitch * 3.1)
  rect(c, '#2386db', 0, -300, 420, 600)
  rect(c, '#a66a33', 0, 300, 420, 600)
  rect(c, white, 0, 0, 240, 2)
  for (let i = -16; i <= 16; i++) {
    if (!i) continue
    const y = i * 7.75
    rect(c, white, 0, y, i % 4 === 0 ? 42 : i % 2 === 0 ? 24 : 12, 1.4)
    if (i % 4 === 0) for (const x of [-32, 32]) text(c, Math.abs(i) * 2.5, x, y, 11)
  }
  c.restore()
  for (const x of [-46, 46]) {
    rect(c, yellow, x, 0, 34, 6)
    rect(c, black, x, 0, 31, 3)
    rect(c, yellow, x * 0.68, 4, 5, 11)
  }
  rect(c, yellow, 0, 0, 6, 6)
  for (const angle of [-60, -45, -30, -20, -10, 0, 10, 20, 30, 45, 60]) {
    c.save()
    c.rotate(angle * rad)
    rect(c, angle ? white : yellow, 0, -75, angle ? 2 : 5, angle % 30 ? 6 : 11)
    c.restore()
  }
  c.save()
  c.rotate(-f.bank * rad)
  c.fillStyle = yellow
  c.fill(new Path2D('M0 -71 L-6 -60 H6Z'))
  c.restore()
}
function primary(c: Context, f: Flight) {
  const alt = f.p.y * 3.28084,
    ra = (f.agl - f.spec.clearance) * 3.28084
  text(c, f.reverse ? 'REV' : f.throttle > 0.98 ? 'TOGA' : 'MAN', 26, 12, 14, green)
  text(c, f.fbw!.protection || f.fbw!.phase, 116, 12, 13, f.fbw!.protection ? amber : green)
  text(c, formatHeading(f.hdg) + '°', 207, 12, 12, white)
  for (const x of [56, 174]) rect(c, white, x, 12, 1, 20)
  c.save()
  c.translate(107, 115)
  horizon(c, f)
  c.restore()
  for (const isAlt of [false, true]) {
    const x = isAlt ? 196 : 20
    const value = isAlt ? alt : f.ias,
      step = isAlt ? 100 : 10
    rect(c, '#465262', x, 115, isAlt ? 39 : 34, 155)
    c.save()
    c.beginPath()
    c.rect(x - 21, 39, 42, 153)
    c.clip()
    for (let i = -5; i <= 5; i++) {
      const v = (round(value / step) + i) * step
      if (v < 0) continue
      const y = 115 + ((value - v) / step) * 16
      rect(c, white, x + (isAlt ? -16 : 14), y, 5, 1.6)
      if (v % (step * 2) === 0) text(c, isAlt ? v / 100 : v, x + (isAlt ? 3 : -3), y, 12)
    }
    c.restore()
    rect(c, yellow, x, 115, isAlt ? 49 : 39, 23)
    rect(c, black, x, 115, isAlt ? 46 : 36, 20)
    text(c, isAlt ? round(value / 10) * 10 : round(value), x, 116, isAlt ? 14 : 16, green)
  }
  rect(c, '#445361', 228, 115, 10, 128)
  const vs = clamp(f.v.y * 196.85, -6000, 6000)
  c.save()
  c.translate(240, 115)
  c.rotate(Math.atan2(vs / 100, 21))
  rect(c, green, -31, 0, 62, 2)
  c.restore()
  if (Math.abs(vs) > 100) text(c, round(Math.abs(vs) / 100), 229, vs > 0 ? 40 : 190, 12, green)
  if (ra < 2500) text(c, Math.max(0, round(ra)), 107, 176, 16, green)
  rect(c, '#445361', 107, 215, 135, 29)
  for (let i = -2; i <= 2; i++) {
    const hdg = (round(f.hdg / 10) + i) * 10
    const x = 107 + (hdg - f.hdg) * 3
    rect(c, white, x, 205, 1.5, 7)
    text(c, formatHeading(hdg + 360).slice(0, 2), x, 220, 13)
  }
  rect(c, yellow, 107, 204, 3, 19)
  text(c, 'QNH', 205, 209, 11, cyan)
  text(c, '1013', 205, 224, 13, cyan)
}
function navigation(c: Context, f: Flight) {
  const field = nearest(f.p.x, f.p.z)
  const dx = field.x - f.p.x,
    dz = field.z - f.p.z
  const bearing = Math.atan2(dx, -dz)
  const nm = Math.hypot(dx, dz) / 1852
  text(c, 'GS', 15, 12, 12)
  text(c, round(Math.hypot(f.v.x, f.v.z) * 1.94384), 42, 12, 15, green)
  text(c, field.id, 202, 12, 15, cyan)
  text(c, nm.toFixed(1) + ' NM', 200, 29, 13, green)
  c.save()
  c.translate(120, 127)
  for (const r of [38, 73]) {
    c.setLineDash([4, 4])
    arc(c, 0, 0, r, 0, 360, '#61899d', 1)
  }
  c.setLineDash([])
  arc(c, 0, 0, 83, 0, 360)
  c.save()
  c.rotate(-f.hdg * rad)
  for (let i = 0; i < 72; i++) {
    rect(c, white, 0, -80, 1.5, i % 2 ? 5 : 10)
    if (i % 6 === 0) text(c, i / 2, 0, -66, 14)
    c.rotate(5 * rad)
  }
  c.restore()
  c.save()
  c.rotate(bearing - f.hdg * rad)
  rect(c, cyan, 0, 0, 1.6, 161)
  c.fillStyle = cyan
  c.fill(new Path2D('M0 -82 L-6 -60 L0 -65 L6 -60Z'))
  c.restore()
  c.fillStyle = yellow
  c.fill(new Path2D('M-2 -14 H2 V-4 L14 3 V5 L2 2 V9 L6 13 H-6 L-2 9 V2 L-14 5 V3 L-2 -4Z'))
  rect(c, yellow, 0, -86, 3, 11)
  c.restore()
  text(c, formatHeading(f.hdg) + '°', 120, 27, 16, green)
  text(c, 'BRG ' + formatHeading(360 + bearing / rad) + '°', 44, 226, 13, cyan)
  text(c, 'TAS ' + round(f.v.length() * 1.94384), 193, 226, 13, green)
}
function engines(c: Context, f: Flight) {
  text(c, f.reverse ? 'REV' : 'THR', 38, 13, 14, cyan)
  text(c, round(f.throttle * 100) + ' %', 186, 13, 15, green)
  for (const [i, x] of [55, 185].entries()) {
    const power = f.power * f.health[i]
    for (const [y, value, max] of [
      [67, (21 + power * 78) * f.health[i], 105],
      [137, (350 + power * 485) * f.health[i], 950],
    ]) {
      arc(c, x, y, 33, -191, -7)
      arc(c, x, y, 33, -14, -5, '#ff4837', 4)
      c.save()
      c.translate(x, y)
      c.rotate((-191 + (value / max) * 184) * rad)
      rect(c, green, 18, 0, 35, 2.8)
      c.restore()
      text(c, y === 67 ? value.toFixed(1) : round(value), x, y + 11, 17, green)
    }
    text(c, round(100 + power * 2500), x, 173, 15, green)
  }
  text(c, 'N1', 120, 51, 15)
  text(c, '%', 120, 69, 12, cyan)
  text(c, 'EGT', 120, 119, 15)
  text(c, '°C', 120, 137, 12, cyan)
  text(c, 'KG/H', 120, 173, 12, cyan)
  rect(c, white, 120, 188, 218, 1)
  text(c, 'FLAPS ' + round(f.flaps) + '°', 58, 208, 14, green)
  text(
    c,
    f.gear > 0.99 ? 'GEAR DN' : f.gear < 0.01 ? 'GEAR UP' : 'TRANSIT',
    180,
    208,
    14,
    f.gearTarget === f.gear ? green : amber,
  )
  text(c, f.spoiler ? 'SPEED BRK' : f.brake ? 'PARK BRK' : '', 120, 226, 13, amber)
}
function systems(c: Context, f: Flight) {
  text(c, 'F/CTL', 120, 17, 17)
  rect(c, white, 120, 28, 58, 1)
  const fbw = f.fbw!
  text(
    c,
    fbw.phase === 'DIRECT' ? 'DIRECT LAW' : 'NORMAL LAW',
    120,
    46,
    15,
    fbw.phase === 'DIRECT' ? amber : green,
  )
  for (const side of [-1, 1]) {
    const x = 120 + side * 84
    text(c, side < 0 ? 'L AIL' : 'R AIL', x, 68)
    rect(c, white, x, 104, 2, 46)
    rect(c, green, x, 104 - fbw.aileron * side * 20, 16, 5)
    text(c, 'ELEV', x, 148)
    rect(c, white, x, 176, 2, 32)
    rect(c, green, x, 176 - fbw.elevator * 14, 16, 5)
  }
  text(c, 'PITCH TRIM', 120, 94, 13)
  text(c, f.trim.toFixed(1) + '°', 120, 114, 17, green)
  text(c, 'RUD', 120, 150)
  rect(c, white, 120, 172, 74, 2)
  rect(c, green, 120 + f.yawInput * 35, 172, 5, 13)
  text(c, 'G LOAD   ' + f.load.toFixed(2), 120, 218, 15, cyan)
}

export function airbusPanel() {
  // One atlas, projected onto the supplied model. Below the CRTs each
  // millimetre of the panel is one canvas unit, measured from its centre.
  const panel = new Panel(1600, 896, 1.25, '#44596d')
  const c = panel.c
  panel.animate((ctx, f) => {
    for (const [slot, draw] of [primary, navigation, engines, systems].entries()) {
      ctx.save()
      ctx.translate(-800 + slot * 240, 0)
      rect(ctx, black, 120, 120, 240, 240)
      draw(ctx, f)
      ctx.restore()
    }
  })

  const key = (x: number, y: number, name: string, w = 30, h = 31, tint = '#141e29', size = 8) => {
    rect(c, tint, x, y, w, h, 2)
    label(c, name, x, y, size)
  }
  // The switch positions and selector diameters follow meshes 489–538.
  for (const side of [-1, 1]) {
    const left = side < 0
    const mode = left ? -436 : 339,
      range = left ? -294 : 444
    rect(c, '#202d3a', side * 259, 319, 2, 134)
    for (const [i, name] of ['CSTR', 'WPT', 'VOR.D', 'NDB', 'ARPT'].entries())
      key((left ? -441 : 293) + i * 42, 277, name)
    for (const [x, name] of [
      [mode, 'MODE'],
      [range, 'RANGE'],
    ] as const) {
      label(c, name, x, 300, 9)
      arc(c, x, 330, 27, -206, 26, white, 1.3)
      rect(c, '#172332', x, 330, 42, 42, 21)
      label(c, x === mode ? 'NAV    ARC' : '10  20  40', x, 364, 9)
    }
    const baro = left ? -534 : 547
    rect(c, black, baro, 277, 46, 32)
    text(c, '1013', baro, 277, 16, amber)
    label(c, 'QNH', baro, 304, 9)
    for (const x of left ? [-549, -518] : [534, 562])
      key(x, 370, x === -549 || x === 534 ? 'FD' : 'LS', 18, 20)
    const master = left ? -738 : 724
    key(master, 304, 'WARN', 31, 31, '#8f2727')
    key(master, 346, 'CAUT', 31, 31, '#9b581e')
  }
  rect(c, black, -3, 274, 483, 31, 3)
  const selectors = [-201, -128, 104, 177]
  for (const [i, name] of ['SPD', 'HDG', 'ALT', 'V/S'].entries()) {
    const x = selectors[i]
    label(c, name, x, 255, 9)
    arc(c, x, 318, 18, -211, 31, white, 1)
    rect(c, '#bcc3c7', x, 318, 27, 27, 12)
    rect(c, '#343e4a', x, 310, 3, 10)
  }
  for (const [x, y, name] of [
    [-46, 334, 'AP1'],
    [42, 334, 'AP2'],
    [-5, 370, 'A/THR'],
    [-127, 370, 'LOC'],
    [95, 370, 'EXPED'],
    [181, 370, 'APPR'],
  ] as const)
    key(x, y, name)
  panel.animate((ctx, f) => {
    const values = [
      round(f.ias),
      formatHeading(f.hdg),
      round((f.p.y * 3.28084) / 100) * 100,
      round(f.v.y * 1.9685) * 100,
    ]
    values.forEach((v, i) => text(ctx, v, selectors[i], 275, 18, amber))
  })

  // Standby dials, gear indicators and autobrake keys on the original stack.
  for (const [x, y, r] of [
    [-198, 556, 45],
    [-198, 688, 45],
    [250, 687, 32],
  ]) {
    arc(c, x, y, r * 0.5, 0, 360, black, r)
    for (let i = 0; i < 24; i++) {
      c.save()
      c.translate(x, y)
      c.rotate(i * 15 * rad)
      rect(c, white, 0, 3 - r, 1.5, i % 3 ? 3 : 6)
      c.restore()
    }
  }
  label(c, 'STBY', -198, 617, 10)
  label(c, 'LDG GEAR', 179, 480, 10)
  label(c, 'AUTO BRK', 179, 527, 10)
  for (const [i, s] of ['LO', 'MED', 'MAX'].entries()) key(151 + i * 30, 547, s, 25, 25)
  label(c, 'UP', 154, 668, 10)
  label(c, 'DOWN', 154, 748, 10)
  rect(c, black, 153, 708, 15, 57)
  label(c, 'BRK', 250, 681, 10)
  text(c, 'PSI', 250, 694, 10, cyan)
  panel.animate((ctx, f) => {
    ctx.save()
    ctx.translate(-198, 556)
    ctx.scale(0.45, 0.45)
    horizon(ctx, f)
    ctx.restore()
    text(ctx, formatHeading(f.hdg) + '°', -198, 688, 19, green)
    for (let i = 0; i < 3; i++) {
      const x = 151 + 30 * i
      rect(ctx, black, x, 504, 25, 25)
      text(
        ctx,
        '▼',
        x,
        504,
        17,
        f.wheels[[1, 0, 2][i]].busted ? '#ff3131' : f.gear > 0.99 ? green : '#283341',
      )
    }
  })

  // Both flight management units use the same screen and key legends.
  rect(c, '#172333', 500, 599, 192, 294)
  rect(c, black, 500, 535, 125, 96)
  text(c, 'PROG', 500, 500, 10)
  text(c, 'BRG / DIST', 500, 541, 10, cyan)
  panel.animate((ctx, f) => {
    const field = nearest(f.p.x, f.p.z)
    text(ctx, field.id, 500, 519, 14, green)
    const dx = field.x - f.p.x,
      dz = field.z - f.p.z
    text(
      ctx,
      formatHeading(360 + Math.atan2(dx, -dz) / rad) +
        '° / ' +
        (Math.hypot(dx, dz) / 1852).toFixed(1) +
        ' NM',
      500,
      561,
      11,
      green,
    )
  })
  for (const [i, name] of [
    'DIR',
    'PROG',
    'PERF',
    'INIT',
    'DATA',
    'F-PLN',
    'RAD',
    'FUEL',
    'SEC',
    'ATC',
  ].entries())
    key(437 + (i % 5) * 24, 593 + Math.floor(i / 5) * 18, name, 18, 12, '#0b1119', 5)
  for (const [row, s] of ['   ABCDE', '   FGHIJ', '123KLMNO', '456PQRST', '789UVWXY', '.0±Z/-←Δ'].entries())
    for (const [i, letter] of [...s].entries()) text(c, letter, 433 + 19 * i, 632 + row * 18, 8)
  return panel
}
