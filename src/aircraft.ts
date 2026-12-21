import { Vector3 as V } from 'three'

function flapSettings(takeoffFlaps: number, flapDetents: number[]) {
  return { takeoffFlaps, flapDetents, maxFlaps: flapDetents[flapDetents.length - 1] }
}

// Simulation estimates. All dimensions are in the baked meshes' local frame
// (metres, Y up, -Z forward). Wheel positions mark uncompressed contact.
export const aircraft = {
  '707': {
    name: 'Boeing 707',
    category: 'Four-engine jet',
    mass: 85000,
    inertia: new V(9.4e6, 14e6, 5.1e6),
    area: 283,
    engines: [
      new V(-14.57, -1.22, 2.7),
      new V(-8.57, -1.77, -1.91),
      new V(8.57, -1.77, -1.91),
      new V(14.57, -1.22, 2.7),
    ],
    wheels: [new V(0, -3.768, -15.82), new V(-3.43, -3.768, 1.65), new V(3.43, -3.768, 1.65)],
    radii: [0.405, 0.565, 0.565],
    clearance: 3.56,
    rotate: 140,
    ...flapSettings(20, [0, 10, 20, 30, 40]),
    fixedGear: false,
    scale: 1,
    controlPressure: 3600,
    // Estimated shares of one wing's lift, from the root to the tip.
    spanWeights: [0.32, 0.25, 0.17, 0.13, 0.08, 0.05],
    aileronStart: 12,
    loadLimits: { positive: 2.5, negative: 1 },
    tipFlex: 0.2,
  },
  '320': {
    name: 'Airbus A320-200',
    category: 'Twin-engine jet',
    mass: 64000,
    inertia: new V(4.1e6, 5.7e6, 2.1e6),
    area: 122.6,
    engines: [new V(-5.775, -2.025, -3.14), new V(5.775, -2.025, -3.14)],
    wheels: [new V(0, -3.77, -11.22), new V(-3.795, -3.77, 1.42), new V(3.795, -3.77, 1.42)],
    radii: [0.32, 0.472, 0.472],
    clearance: 3.64,
    rotate: 140,
    ...flapSettings(15, [0, 10, 15, 20, 35]),
    fixedGear: false,
    scale: 0.81,
    controlPressure: 3200,
    spanWeights: [0.3, 0.25, 0.19, 0.13, 0.085, 0.045],
    // Include the mid-span roll spoilers in the available roll moment.
    aileronStart: 9.0,
    loadLimits: { positive: 2.5, negative: 1 },
    tipFlex: 0.29,
  },
  '172': {
    name: 'Cessna 172',
    category: 'Single-engine prop',
    mass: 1080,
    inertia: new V(1950, 2840, 1320),
    area: 16.2,
    engines: [new V(0, -0.11, -1.62)],
    wheels: [new V(0, -1.264, -1.36), new V(-1.271, -1.23, 0.312), new V(1.271, -1.23, 0.312)],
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
export const models: Model[] = ['707', '320', '172']
