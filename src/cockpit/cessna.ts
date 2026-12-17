import { flightInstruments, meter, turn } from './instruments'
import { label, Panel, rect } from './panel'

export const wells = { columns: [-302.9, -220.1, -139.3, -54.5], rows: [284.5, 186.9] }

// Project onto the WIP mesh in aircraft coordinates. The dial wells are
// 7.7 mm behind the fascia and the radio stack sits slightly forward of it.
export function cessnaPanel() {
  const p = new Panel(940, 450, 2, '#b8ac95')
  const c = p.c
  const d = flightInstruments(false)
  const y = (height: number) => 380 - height
  const [left, centre, right, aux] = wells.columns
  const [first, second] = wells.rows.map(y)
  d.speed(p, left, first, 33)
  d.attitude(p, centre, first, 33)
  d.altimeter(p, right, first, 33)
  turn(p, left, second, 33)
  d.heading(p, centre, second, 33)
  d.vertical(p, right, second, 33)
  d.bearing(p, aux, first, 33)
  meter(p, aux, second, 33, 'RPM', '× 100', 30, (f) => ((58 + f.power * 194) * f.health[0] * 0.3) / Math.PI)
  meter(p, -376.9, y(269.5), 26, 'TIME', 'MIN', 60, (f) => (f.elapsed / 60) % 60)
  meter(p, left, y(90.7), 33, 'OIL', 'PSI', 100, (f) => f.health[0] * (48 + f.power * 29))
  meter(p, right, y(92.9), 33, 'AMPS', 'DC', 60, (f) => f.health[0] * (16 + f.power * 10))
  meter(p, aux, y(92.9), 33, 'FLAPS', 'DEG', 30, (f) => f.flaps, 10)
  meter(p, 228.3, y(279.2), 34, 'OIL', '°F', 250, (f) => 110 + f.power * 85)
  meter(p, 313.1, y(279.2), 34, 'VAC', 'IN HG', 10, (f) => f.health[0] * (3.9 + f.power))
  meter(p, 215.5, y(187.9), 26, 'VOLTS', 'DC', 30, (f) => 24 + f.health[0] * 4)
  p.tag(centre, 40, 112, 'CESSNA    172', 8)
  p.lamp(-306, 40, 50, 'STALL', (f) => f.stall, '#ff7355')
  p.lamp(-134, 40, 50, 'PARK', (f) => f.brake)
  p.tag(-54, 40, 62, 'ADF', 6)
  p.tag(317, 178, 119, 'FLIGHT   LIMITATIONS')
  label(c, 'NORMAL   /   UTILITY', 317, 196, 6, '#3c3530')
  label(c, 'NO AEROBATIC MANEUVRES', 317, 207, 5, '#3c3530')

  // Paint the radio legends and switch strip onto the moulded panel.
  rect(c, '#191b1e', 86.5, 180, 159, 286, 3)
  for (let i = 0; i < 3; i++) {
    const row = 100 + i * 50
    rect(c, '#30343a', 86.5, row, 154, 47)
    for (const [j, x] of [50, 123].entries()) {
      rect(c, '#171411', x, row - 6, 70, 21, 2)
      label(
        c,
        [
          ['118.30', '110.50'],
          ['121.70', '113.90'],
          ['1200', 'ALT'],
        ][i][j],
        x,
        row - 5,
        14,
        '#ffb05a',
        'monospace',
      )
      label(
        c,
        [
          ['COM 1', 'NAV 1'],
          ['COM 2', 'NAV 2'],
          ['XPDR', 'MODE'],
        ][i][j],
        x,
        row + 13,
        6,
      )
    }
  }
  for (const [i, s] of ['MIC', 'COM 1', 'COM 2', 'NAV', 'MKR'].entries()) {
    const x = 27 + i * 30
    label(c, s, x, 48, 5)
    rect(c, i === 1 ? '#b8d3b5' : '#55595d', x, 61, 20, 9)
  }
  p.tag(86, 256, 130, 'VHF   COMMUNICATIONS')
  rect(c, '#393937', 0, 376, 940, 84)
  for (const [i, s] of ['BAT', 'ALT', 'BCN', 'LAND', 'TAXI', 'NAV', 'PITOT', 'STROBE'].entries()) {
    const x = -371 + i * 36
    label(c, s, x, 352, 6)
    rect(c, '#131416', x, 377, 31, 34, 3)
    rect(c, i < 2 ? '#932e20' : '#404144', x, 376, 25, 27, 3)
    rect(c, '#dbd9c8', x, 367, 12, 2)
  }
  p.tag(-3, 348, 46, 'THROTTLE')
  p.tag(47, 348, 46, 'MIXTURE')
  return p
}
