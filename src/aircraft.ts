import { Vector3 as V } from 'three'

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
    maxFlaps: 40,
    fixedGear: false,
    scale: 1,
    controlPressure: 3600,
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
    maxFlaps: 30,
    fixedGear: true,
    scale: 0.24,
    controlPressure: 650,
  },
}
export type Model = keyof typeof aircraft
export const models: Model[] = ['707', '172']
