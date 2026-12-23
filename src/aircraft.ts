import { Vector3 as V } from 'three'

function flapSettings(takeoffFlaps: number, flapDetents: number[]) {
  return { takeoffFlaps, flapDetents, maxFlaps: flapDetents[flapDetents.length - 1] }
}

// Simulation estimates. All dimensions are in the baked meshes' local frame
// (metres, Y up, -Z forward). Wheel positions mark uncompressed contact.
export const aircraft = {
  '330': {
    name: 'Ambus 330',
    category: 'Twin-engine jet',
    mass: 185000,
    thrust: 320000,
    inertia: new V(28.5e6, 43e6, 15.4e6),
    area: 361.6,
    engines: [new V(-9.335, -2.31, -5.48), new V(9.335, -2.31, -5.48)],
    wheels: [new V(0, -5.14, -19.8), new V(-5.27, -5.14, 2.17), new V(5.27, -5.14, 2.17)],
    axleOffset: 0.848,
    radii: [0.522, 0.757, 0.757],
    clearance: 4.94,
    rotate: 140,
    ...flapSettings(15, [0, 10, 15, 20, 35]),
    fixedGear: false,
    scale: 1.38,
    controlPressure: 3100,
    spanWeights: [0.3, 0.25, 0.19, 0.13, 0.085, 0.045],
    // Roll spoilers augment the outboard ailerons.
    aileronStart: 12.4,
    loadLimits: { positive: 2.5, negative: 1 },
    tipFlex: 0.68,
  },
  '747': {
    name: 'Ambaing 747',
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
    axleOffset: 0.706,
    radii: [0.628, 0.628, 0.628, 0.628, 0.628],
    clearance: 5.4,
    rotate: 150,
    ...flapSettings(10, [0, 1, 5, 10, 20, 25, 30]),
    fixedGear: false,
    scale: 1.62,
    controlPressure: 3400,
    spanWeights: [0.31, 0.26, 0.185, 0.125, 0.075, 0.045],
    aileronStart: 13.5,
    loadLimits: { positive: 2.5, negative: 1 },
    tipFlex: 0.82,
  },
  '172': {
    name: 'Cessna 172',
    category: 'Single-engine prop',
    mass: 1080,
    thrust: 3100,
    inertia: new V(1950, 2840, 1320),
    area: 16.2,
    engines: [new V(0, -0.11, -1.62)],
    wheels: [new V(0, -1.264, -1.36), new V(-1.271, -1.23, 0.312), new V(1.271, -1.23, 0.312)],
    axleOffset: 0,
    radii: [0.181, 0.187, 0.187],
    clearance: 1.18,
    rotate: 55,
    ...flapSettings(10, [0, 10, 20, 30]),
    fixedGear: true,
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
export const models: Model[] = ['330', '747', '172']
