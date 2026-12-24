import { Vector3 as V } from 'three'
import geometry from './jetGeometry.json'
import names from './aircraftNames.json'

function flapSettings(takeoffFlaps: number, flapDetents: number[]) {
  return { takeoffFlaps, flapDetents, maxFlaps: flapDetents[flapDetents.length - 1] }
}

// Longitudinal axle positions relative to each truck pivot, nose first.
function axleLayout(wing: number[], body?: number[], lowAxle: 'front' | 'rear' = 'rear') {
  const axles = body ? [[0], wing, wing, body, body] : [[0], wing, wing]
  // Positive rotation lowers the aft axle. Limit droop on longer trucks
  // so the low axle hangs no more than 26 cm below its normal position.
  const hangingAngles = axles.map((truck) => {
    const arm = Math.max(-truck[0], truck.at(-1)!)
    if (!arm) return 0
    const angle = Math.asin(Math.min(Math.sin((16 * Math.PI) / 180), 0.26 / arm))
    return lowAxle === 'front' ? -angle : angle
  })
  return { axles, hangingAngles }
}

export type FleetJet = keyof typeof geometry

// The first nacelle is mirrored, the optional second one is mounted in the fin.
// The wheel stations and fan axes are measured in the baked mesh frame.
function airliner(model: FleetJet, scale: number, gear: number[], axles: number[]) {
  const [height, nose, track, main, noseRadius, mainRadius] = gear
  const {
    engines: [[x, y, z], tail],
    wing,
  } = geometry[model]
  const engines = [new V(-x, y, z), new V(x, y, z)]
  if (tail) engines.push(new V(tail[0], tail[1], tail[2]))
  return {
    name: names[model],
    category: tail ? 'Three-engine jet' : 'Twin-engine jet',
    engines,
    wheels: [new V(0, -height, nose), new V(-track, -height, main), new V(track, -height, main)],
    ...axleLayout(axles),
    radii: [noseRadius, mainRadius, mainRadius],
    clearance: height - 0.2,
    fixedGear: false,
    speedBrakes: true,
    reverseThrust: true,
    scale,
    controlPressure: 3100,
    spanWeights: [0.3, 0.25, 0.19, 0.13, 0.085, 0.045],
    aileronStart: wing[2],
    loadLimits: { positive: 2.5, negative: 1 },
  }
}

// Simulation estimates. All dimensions are in the baked meshes' local frame
// (metres, Y up, -Z forward). Wheel positions mark uncompressed contact.
export const aircraft = {
  '175': {
    ...airliner('175', 0.69, [3.048, -10.05, 2.594, 1.304, 0.325, 0.541], [0]),
    mass: 40500,
    thrust: 74000,
    area: 72.7,
    inertia: new V(2.1e6, 3.15e6, 1.04e6),
    rotate: 136,
    tipFlex: 0.32,
    ...flapSettings(15, [0, 7, 15, 20, 25, 35, 45]),
  },
  '320': {
    ...airliner('320', 0.86, [3.999, -11.545, 3.75, 1.398, 0.4, 0.65], [0]),
    mass: 66500,
    thrust: 121000,
    area: 122.6,
    inertia: new V(5.25e6, 7.15e6, 2.28e6),
    rotate: 138,
    tipFlex: 0.41,
    ...flapSettings(15, [0, 10, 15, 20, 35]),
  },
  '777': {
    ...airliner('777', 1.51, [5.588, -23.692, 5.22, 2.162, 0.574, 0.612], [-1.552, 0, 1.552]),
    mass: 240000,
    thrust: 405000,
    area: 428,
    inertia: new V(44.5e6, 66.4e6, 21.8e6),
    rotate: 148,
    tipFlex: 0.97,
    ...flapSettings(10, [0, 1, 5, 10, 15, 20, 25, 30]),
  },
  '787': {
    ...airliner('787', 1.47, [5.588, -23.756, 4.862, 1.957, 0.508, 0.68], [-0.822, 0.822]),
    mass: 195000,
    thrust: 328000,
    area: 360,
    inertia: new V(33.2e6, 50.1e6, 16.9e6),
    rotate: 144,
    tipFlex: 1.52,
    ...flapSettings(10, [0, 1, 5, 10, 15, 17, 18, 20, 25, 30]),
  },
  '10': {
    ...airliner('10', 1.34, [5.001, -20.645, 5.605, 2.083, 0.625, 0.727], [-0.9, 0.9]),
    mass: 184000,
    thrust: 229000,
    area: 358,
    inertia: new V(29.8e6, 41.3e6, 11.5e6),
    rotate: 143,
    tipFlex: 0.59,
    ...flapSettings(15, [0, 5, 15, 22, 35, 50]),
  },
  '330': {
    name: names['330'],
    category: 'Twin-engine jet',
    mass: 185000,
    thrust: 320000,
    inertia: new V(28.5e6, 43e6, 15.4e6),
    area: 361.6,
    engines: [new V(-9.335, -2.31, -5.48), new V(9.335, -2.31, -5.48)],
    wheels: [new V(0, -5.14, -19.8), new V(-5.27, -5.14, 2.17), new V(5.27, -5.14, 2.17)],
    ...axleLayout([-0.848, 0.848]),
    radii: [0.522, 0.757, 0.757],
    clearance: 4.94,
    rotate: 140,
    ...flapSettings(15, [0, 10, 15, 20, 35]),
    fixedGear: false,
    speedBrakes: true,
    reverseThrust: true,
    scale: 1.38,
    controlPressure: 3100,
    spanWeights: [0.3, 0.25, 0.19, 0.13, 0.085, 0.045],
    // Roll spoilers augment the outboard ailerons.
    aileronStart: 12.4,
    loadLimits: { positive: 2.5, negative: 1 },
    tipFlex: 0.68,
  },
  '380': {
    name: names['380'],
    category: 'Double-deck jet',
    mass: 430000,
    thrust: 350000,
    inertia: new V(104e6, 167e6, 59e6),
    area: 845,
    engines: [
      new V(-14.824, -3.54, -3),
      new V(-25.69, -2.5, 4.74),
      new V(14.824, -3.54, -3),
      new V(25.69, -2.5, 4.74),
    ],
    wheels: [
      new V(0, -6.387, -23.981),
      new V(-5.734, -6.387, 0.533),
      new V(5.734, -6.387, 0.533),
      new V(-2.772, -6.387, 5.751),
      new V(2.772, -6.387, 5.751),
    ],
    ...axleLayout([-0.907, 0.907], [-1.622, 0, 1.65], 'front'),
    radii: [0.635, 0.702, 0.702, 0.702, 0.702],
    clearance: 6.19,
    rotate: 150,
    ...flapSettings(15, [0, 10, 15, 20, 35]),
    fixedGear: false,
    speedBrakes: true,
    reverseThrust: true,
    scale: 1.87,
    controlPressure: 3100,
    spanWeights: [0.31, 0.26, 0.185, 0.125, 0.075, 0.045],
    // Outboard spoilers assist the ailerons beyond the inboard engines.
    aileronStart: 16.5,
    loadLimits: { positive: 2.5, negative: 1 },
    tipFlex: 1.16,
  },
  '747': {
    name: names['747'],
    category: 'Four-engine jet',
    mass: 268000,
    thrust: 215000,
    inertia: new V(58e6, 80e6, 24e6),
    area: 511,
    // Inboard, outboard on each wing, in the order used by the damage rig.
    engines: [
      new V(-11.87, -2.89, -3.82),
      new V(-21.04, -1.85, 4.84),
      new V(11.93, -2.96, -3.82),
      new V(21.04, -1.85, 4.84),
    ],
    wheels: [
      new V(0, -5.599, -23.01),
      new V(-5.33, -5.599, 1.422),
      new V(5.33, -5.599, 1.422),
      new V(-1.74, -5.599, 4.53),
      new V(1.74, -5.599, 4.53),
    ],
    ...axleLayout([-0.706, 0.706], [-0.706, 0.706]),
    radii: [0.628, 0.628, 0.628, 0.628, 0.628],
    clearance: 5.4,
    rotate: 150,
    ...flapSettings(10, [0, 1, 5, 10, 20, 25, 30]),
    fixedGear: false,
    speedBrakes: true,
    reverseThrust: true,
    scale: 1.62,
    controlPressure: 3400,
    spanWeights: [0.31, 0.26, 0.185, 0.125, 0.075, 0.045],
    aileronStart: 13.5,
    loadLimits: { positive: 2.5, negative: 1 },
    tipFlex: 0.82,
  },
  '757': {
    name: names['757'],
    category: 'Twin-engine jet',
    mass: 94500,
    thrust: 181000,
    inertia: new V(10.2e6, 13.9e6, 3.8e6),
    area: 185,
    engines: [new V(-6.735, -2.14, -3.48), new V(6.735, -2.14, -3.48)],
    wheels: [new V(0, -4.2164, -17.296), new V(-3.712, -4.2164, 1.592), new V(3.712, -4.2164, 1.592)],
    ...axleLayout([-0.558, 0.558]),
    radii: [0.441, 0.489, 0.489],
    clearance: 4.02,
    rotate: 140,
    ...flapSettings(10, [0, 1, 5, 10, 15, 20, 25, 30]),
    fixedGear: false,
    speedBrakes: true,
    reverseThrust: true,
    scale: 1,
    controlPressure: 3300,
    spanWeights: [0.3, 0.25, 0.19, 0.13, 0.085, 0.045],
    aileronStart: 8.15,
    loadLimits: { positive: 2.5, negative: 1 },
    tipFlex: 0.47,
  },
  '172': {
    name: names['172'],
    category: 'Single-engine prop',
    mass: 1080,
    thrust: 3100,
    inertia: new V(1950, 2840, 1320),
    area: 16.2,
    engines: [new V(0, -0.11, -1.62)],
    wheels: [new V(0, -1.264, -1.36), new V(-1.271, -1.23, 0.312), new V(1.271, -1.23, 0.312)],
    ...axleLayout([0]),
    radii: [0.181, 0.187, 0.187],
    clearance: 1.18,
    rotate: 55,
    ...flapSettings(10, [0, 10, 20, 30]),
    fixedGear: true,
    speedBrakes: false,
    reverseThrust: false,
    scale: 0.24,
    controlPressure: 650,
    spanWeights: [0.22, 0.26, 0.17, 0.16, 0.12, 0.07],
    aileronStart: 2.57,
    loadLimits: { positive: 3.8, negative: 1.52 },
    tipFlex: 0.025,
  },
}
export type Model = keyof typeof aircraft
export const starterModel: Model = '172'
const byName = new Intl.Collator('en', { numeric: true })
export const models = (Object.keys(aircraft) as Model[]).sort((a, b) => byName.compare(names[b], names[a]))

// Keep existing save and account IDs independent of the display name.
export function aircraftFile(model: Model) {
  return names[model].toLowerCase().replaceAll(' ', '')
}
