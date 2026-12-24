import * as T from 'three'
import { daylight } from './daylight'
import type { Flight } from './flight'
import { startsAt } from './starts'
import { B, J, S, canaryFields, parallel, engadinX, height, smooth, waterAt, type Field } from './world'

// Bake a second, sparse texture alongside each facade. Reuse the same
// windows at every dusk without redrawing the canvas or adding geometry.
export function windowLights(width: number, height: number) {
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const ctx = canvas.getContext('2d')!
  function pane(x: number, y: number, w: number, h: number) {
    const seed = Math.abs(Math.sin(41 * x + 79 * y) * 719) % 1
    if (seed < 0.55) return
    ctx.fillStyle = seed > 0.92 ? '#ffe4c4' : seed > 0.78 ? '#ffb568' : '#bc8458'
    ctx.fillRect(x, y, w, h)
  }
  function apply(material: T.MeshStandardMaterial | T.MeshLambertMaterial) {
    material.emissiveMap = new T.CanvasTexture(canvas)
    material.emissiveMap.colorSpace = T.SRGBColorSpace
    material.emissive.setHex(0xffffff)
    material.onBeforeRender = () => {
      material.emissiveIntensity = 0.55 * daylight.lamps.value
    }
  }
  return { pane, apply }
}

// Batch the emissive cores and their halos. Depth testing keeps them behind
// mountains and aircraft parts, even in the water reflection pass.
function lights(aircraft = false) {
  const xyz: number[] = [],
    colors: number[] = [],
    sizes: number[] = [],
    facing: number[] = []
  const add = (p: T.Vector3, color: number, size: number, field?: Field, sign = 1) => {
    xyz.push(p.x, p.y, p.z)
    colors.push((color >> 16) / 255, ((color >> 8) & 255) / 255, (color & 255) / 255)
    sizes.push(size)
    if (!aircraft) facing.push(field ? field.s * sign : 0, field ? -field.c * sign : 0)
  }
  function build() {
    const geometry = new T.BufferGeometry()
    geometry.setAttribute('position', new T.Float32BufferAttribute(xyz, 3))
    geometry.setAttribute('tint', new T.Float32BufferAttribute(colors, 3))
    geometry.setAttribute('size', new T.Float32BufferAttribute(sizes, 1))
    if (!aircraft) geometry.setAttribute('facing', new T.Float32BufferAttribute(facing, 2))
    const material = new T.ShaderMaterial({
      uniforms: { lamps: daylight.lamps },
      defines: { AIRCRAFT: +aircraft },
      transparent: true,
      blending: T.AdditiveBlending,
      depthWrite: false,
      vertexShader: `
        uniform float lamps;
        attribute vec3 tint;
        attribute float size;
        attribute vec2 facing;
        varying vec3 light;
        void main(){
          vec4 eye=modelViewMatrix*vec4(position,1.);
          gl_Position=projectionMatrix*eye;
          float d=length(eye.xyz);
          #if AIRCRAFT
            gl_PointSize=clamp(size*1150./max(1.,d),5.,68.);
            light=tint*min(1.,size*9.)*(.38+.85*lamps);
          #else
            gl_PointSize=size*(4.+240./(d+11.));
            // Thresholds show green on approach and red from the runway.
            vec3 color=dot(cameraPosition.xz-position.xz,facing)>0. ? vec3(1.,.1,.045) : tint;
            light=color*lamps*min(1.,size*.63)*(1.-smoothstep(4200.,16800.,d));
          #endif
        }`,
      fragmentShader: `
        varying vec3 light;
        void main(){
          float r=length(gl_PointCoord-.5)*2.;
          float core=1.-smoothstep(.055,.215,r);
          gl_FragColor=vec4(light*(1.65*core+.61*exp(-4.8*r)),1.);
        }`,
    })
    return new T.Points(geometry, material)
  }
  return { add, build }
}

export const fixtures = {
  '10': { tip: [25.1, 0.8, 9.6], tail: [0, 1.84, 25.1], beacon: [0, 4, -3.3], nose: [0, -3.26, -20.88] },
  '175': { tip: [14.22, 1.86, 5.59], tail: [0, 1.06, 17.33], beacon: [0, 1.87, -1.6], nose: [0, -2, -10.33] },
  '320': {
    tip: [16.26, 0.51, 3.85],
    tail: [0, 1.16, 20.73],
    beacon: [0, 2.16, -2.4],
    nose: [0, -2.85, -11.76],
  },
  '777': {
    tip: [30.11, 2.03, 10.51],
    tail: [0, 1.38, 33.39],
    beacon: [0, 3.46, -3.25],
    nose: [0, -3.81, -24.2],
  },
  '787': {
    tip: [29.86, 2.59, 13.92],
    tail: [0, 0.78, 33.17],
    beacon: [0, 2.47, -16.98],
    nose: [0, -3.45, -23.64],
  },
  // Model-space wingtip, tail position light, upper beacon and nose lamp.
  '172': { tip: [5.5, 0.82, -0.17], tail: [0, 0.27, 5.45], beacon: [0, 1.51, 5.23], nose: [0, -0.32, -2.1] },
  '380': {
    tip: [39.83, 1.66, 19.57],
    tail: [0, 2.38, 41.54],
    beacon: [0, 5.03, 2.26],
    nose: [0, -4.54, -24.4],
  },
  '757': {
    tip: [18.97, 0.62, 4.65],
    tail: [0, 0.72, 24.2],
    beacon: [0, 2.28, -12.4],
    nose: [0, -2.98, -17.86],
  },
  '747': {
    tip: [29.94, 0.96, 13.96],
    tail: [0, 2.37, 37.97],
    beacon: [0, 4.57, -18.2],
    nose: [0, -3.87, -23.3],
  },
  // Leading corner of the raised winglet, just above the lens surface.
  '330': {
    tip: [30.096, 2.952, 11.895],
    tail: [0, 2.37, 31.12],
    beacon: [0, 3.09, -2.63],
    nose: [0, -3.69, -20.05],
  },
}

export function beaconPulse(seconds: number) {
  return Math.exp(-105 * ((seconds % 1.1) - 0.7) ** 2)
}

export function aircraftLights() {
  const batch = lights(true)
  for (const color of [0xff0804, 0x00ff75, 0xfff6e4, 0xff1806, 0xffffff, 0xffffff, 0xfff4d9])
    batch.add(new T.Vector3(), color, 0)
  const points = batch.build()
  points.frustumCulled = false
  const { position, size } = points.geometry.attributes
  const lamp = new T.Vector3(),
    inverse = new T.Quaternion()
  function update(f: Flight, previewTime: number) {
    const { tip, tail, beacon, nose } = fixtures[f.model]
    const t = previewTime >= 0 ? previewTime : f.elapsed
    const scale = f.spec.scale
    const phase = t % 1.26
    const flash = 1 - smooth(0.025, 0.095, Math.min(Math.abs(phase - 0.18), Math.abs(phase - 0.36)))
    points.visible = !f.crashed
    const span = f.frame.rig.wingGeometry
    // Match the quadratic bend in the aircraft vertex shader. Both lights
    // also follow the outer section if a strike has twisted the wing.
    const bend = Math.min(1, (tip[0] - span.root) / (span.tip - span.root)) ** 2
    if (f.frame.active) inverse.copy(f.q).invert()
    for (let i = 0; i < 2; i++) {
      const section = f.frame.rig.wings[i][5]
      for (const index of [i, i + 4]) {
        const strobe = index >= 4
        lamp.set((2 * i - 1) * tip[0], tip[1] + bend * f.wingFlex[i], tip[2] + (strobe ? 0.4 * scale : 0))
        if (f.frame.active)
          lamp.sub(section.center).applyQuaternion(section.q).add(section.p).sub(f.p).applyQuaternion(inverse)
        position.setXYZ(index, lamp.x, lamp.y, lamp.z)
        size.setX(index, section.attached ? (strobe ? flash * 2.65 : 1.4) * scale : 0)
      }
    }
    position.setXYZ(2, tail[0], tail[1], tail[2])
    position.setXYZ(3, beacon[0], beacon[1], beacon[2])
    position.setXYZ(6, nose[0], nose[1], nose[2])
    size.setX(2, 0.94 * scale)
    size.setX(3, beaconPulse(t) * 2.15 * scale)
    const { beamOrigin, beamAxis, beamPower } = daylight
    beamPower.value =
      previewTime >= 0 || f.crashed || f.wheels[0].busted
        ? 0
        : daylight.lamps.value * smooth(0.85, 1, f.gear) * (1 - smooth(180, 300, f.agl))
    size.setX(6, beamPower.value * 2.4 * scale)
    position.needsUpdate = size.needsUpdate = true
    beamOrigin.value.fromArray(nose).applyQuaternion(f.q).add(f.p)
    beamAxis.value.set(0, -0.092, -1).normalize().applyQuaternion(f.q)
  }
  return { points, update }
}

function runway(f: Field, add: ReturnType<typeof lights>['add']) {
  const exits = startsAt(f, 'Taxiway')
  for (const side of [-1, 1]) {
    for (let d = 3; d < f.length; d += f.alpine ? 22 : 45) {
      if (exits.some((s) => Math.sign(s.r) === side && Math.abs(d - s.d) < 12)) continue
      add(f.at(d, side * (f.width / 2 + 0.6), 0.54), 0xfff4dc, 2.15)
    }
    for (let i = 1; i <= 5; i++) {
      add(f.at(1, side * i * 3.75, 0.46), 0x20ff99, 1.9, f)
      add(f.at(f.length - 1, side * i * 3.75, 0.46), 0x20ff99, 1.9, f, -1)
    }
  }
  if (f.island) {
    if (f !== parallel)
      for (const { d, r } of startsAt(f, 'Parking')) add(f.at(d, r + Math.sign(r) * 23, 10), 0xffe1b4, 3)
    return
  }
  for (const { d, r } of exits)
    for (let x = f.width / 2 + 8; x < Math.abs(r) + 10; x += 14)
      for (const sign of [-1, 1]) add(f.at(d + sign * 9, Math.sign(r) * x, 0.45), 0x2486ff, 1.6)
  if (!f.alpine) {
    const end = f === B ? 1720 : 1770
    const offset = f === B ? -148 : 95
    for (let d = 110; d < end; d += 33)
      for (const sign of [-1, 1]) add(f.at(d, offset + sign * 11, 0.45), 0x328aff, 1.55)
  }
}

export function groundLights(buildings?: Float32Array, ocean = false) {
  const { add, build } = lights()
  let seed = 8525
  const random = () => (seed = (Math.imul(1664525, seed) + 1013904223) >>> 0) / 4294967296
  const warm = () => (random() < 0.7 ? 0xffab55 : 0xffe1b4)
  if (ocean) {
    for (const f of [...canaryFields, parallel]) runway(f, add)
  } else if (buildings) {
    runway(S, add)
    // Place street lamps by the actual building footprints.
    for (let i = 0; i < buildings.length; i += 6) {
      const yaw = buildings[i + 5],
        edge = buildings[i + 2] * 0.5 + 2
      const x = engadinX + buildings[i] + Math.cos(yaw) * edge
      const z = buildings[i + 1] - Math.sin(yaw) * edge
      add(new T.Vector3(x, height(x, z) + 4, z), warm(), 0.8 + random() * 0.76)
    }
  } else {
    runway(B, add)
    runway(J, add)
    // France has no building footprints beyond the terminals. Suggest
    // streets in clusters along valley floors, avoiding water and airfields.
    for (let i = 0; i < 2400; i++) {
      const field = i < 1450 ? B : J
      const x = field.x + (random() - 0.5) * 27000,
        z = field.z + (random() - 0.5) * 27000
      const h = height(x, z)
      if (h > (field === B ? 520 : 1980) || Math.abs(height(x + 80, z + 80) - h) > 26) continue
      const a = random() * Math.PI,
        spacing = 18 + 23 * random()
      for (let j = 0; j < 18; j++) {
        const u = x + j * spacing * Math.sin(a),
          v = z + j * spacing * Math.cos(a)
        const y = height(u, v)
        if (
          Math.abs(y - h) > 55 ||
          waterAt(u, v) ||
          field.weight(field.along(u, v), field.across(u, v)) > 0.02
        )
          continue
        add(new T.Vector3(u, y + 5, v), warm(), 0.84 + random() * 0.8)
      }
    }
  }
  return build()
}
