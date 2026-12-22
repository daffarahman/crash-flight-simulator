import * as T from 'three'
import type { Flight } from '../flight'
import { daylight } from '../daylight'
import { drawHeadUp } from './headUp'

// Trace the whole windshield in a single loop. The first coordinate is
// azimuth around the left seat, the second is height at a one-metre radius.
function opening() {
  const p = new T.Path()
  p.moveTo(0, -0.488)
  p.bezierCurveTo(0.365, -0.444, 0.535, -0.411, 0.65, -0.219)
  p.bezierCurveTo(0.765, -0.027, 0.875, 0.236, 0.864, 0.34)
  p.bezierCurveTo(0.843, 0.539, 0.47, 0.67, 0, 0.67)
  p.bezierCurveTo(-0.47, 0.67, -0.824, 0.555, -0.836, 0.35)
  p.bezierCurveTo(-0.842, 0.2475, -0.731, -0.127, -0.602, -0.331)
  p.bezierCurveTo(-0.49, -0.508, -0.32, -0.527, 0, -0.488)
  return p.getPoints(32).slice(0, -1)
}

// Sweep a recessed seal and a rolled satin edge into the soft matte trim.
// Each row gives distance from the glass, relief towards the pilot and tone.
const profile = [
  [0, 0, 16],
  [0.003, 0.006, 30],
  [0.006, 0.01, 16],
  [0.01, 0.013, 8],
  [0.012, 0.016, 11],
  [0.014, 0.027, 34],
  [0.018, 0.038, 43],
  [0.024, 0.051, 40],
  [0.032, 0.067, 35],
  [0.044, 0.082, 28],
  [0.059, 0.092, 21],
  [0.08, 0.097, 16],
  [0.108, 0.1, 14],
  [0.18, 0.1, 12],
  [0.55, 0.1, 9],
  [1.8, 0.1, 9],
]

function surround() {
  const positions: number[] = [],
    tones: number[] = [],
    indices: number[] = []
  const edge = opening()
  edge.forEach((point, i) => {
    const next = (i + 1) % edge.length
    const tangent = edge[next]
      .clone()
      .sub(edge[(i + edge.length - 1) % edge.length])
      .normalize()
    for (const [offset, depth, tone] of profile) {
      const angle = T.MathUtils.clamp(point.x + offset * tangent.y, -1.5, 1.5)
      const height = point.y - offset * tangent.x
      const radius = 1 - depth - 0.12 * height
      positions.push(radius * Math.sin(angle), radius * height, -radius * Math.cos(angle))
      tones.push(tone / 255)
    }
    for (let k = 0; k < profile.length - 1; k++) {
      const a = i * profile.length + k,
        b = next * profile.length + k
      indices.push(a, b, b + 1, a, b + 1, a + 1)
    }
  })
  const geometry = new T.BufferGeometry()
  geometry.setAttribute('position', new T.Float32BufferAttribute(positions, 3))
  geometry.setAttribute('tone', new T.Float32BufferAttribute(tones, 1))
  geometry.setIndex(indices)
  const material = new T.ShaderMaterial({
    side: T.DoubleSide,
    uniforms: { ...daylight, cabinSun: { value: new T.Vector3() } },
    vertexShader: `
      attribute float tone;
      varying float value;
      varying vec3 point;
      void main() {
        point = position;
        value = tone;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.);
      }`,
    fragmentShader: `
      uniform vec3 fillTint, glow, cabinSun;
      uniform float day, dusk, exposureAtPlane;
      varying float value;
      varying vec3 point;
      void main() {
        vec3 ray = normalize(point);
        float sun = pow(max(0., dot(ray, cabinSun)), 3.);
        float sky = 1. - smoothstep(-.42, .15, ray.y);
        float grain = fract(52.982 * fract(dot(gl_FragCoord.xy, vec2(.06711,.005837)))) - .5;
        vec3 bounce = mix(vec3(.78,.87,1.), glow * 1.45, dusk * (.45 + .55 * sun));
        vec3 color = value * (vec3(.21,.23,.26) + fillTint * (.42 + .48 * sky));
        color += bounce * value * (.75 * sun * exposureAtPlane * day + .68 * dusk);
        gl_FragColor = vec4(color + grain * (.007 + .01 * day), 1.);
      }`,
  })
  return new T.Mesh(geometry, material)
}

// Bake the optical coating, edge highlights and overhead clamps once.
// The outside view remains visible through the transparent centre.
function combiner(c: CanvasRenderingContext2D) {
  const pane = new Path2D(
    'M0 -428 C455 -428 661 -375 680 -15 C701 427 585 545 0 545 C-585 545 -701 427 -680 -15 C-661 -375 -455 -428 0 -428Z',
  )
  const tint = c.createLinearGradient(0, -430, 0, 480)
  tint.addColorStop(0, '#41387556')
  tint.addColorStop(0.38, '#12495226')
  tint.addColorStop(0.72, '#052e462b')
  tint.addColorStop(1, '#5265a645')
  c.fillStyle = tint
  c.fill(pane)
  const rim = c.createLinearGradient(-260, -435, 280, 479)
  rim.addColorStop(0, '#d9caff')
  rim.addColorStop(0.29, '#65abc7')
  rim.addColorStop(0.5, '#e1fff3')
  rim.addColorStop(0.7, '#74aeb6')
  rim.addColorStop(1, '#e0c6ff')
  c.lineCap = 'round'
  function edge(path: Path2D, width: number, color: string | CanvasGradient) {
    c.lineWidth = width
    c.strokeStyle = color
    c.stroke(path)
  }
  edge(pane, 12, '#11232e88')
  edge(pane, 8, rim)
  edge(pane, 4, '#33546c8f')
  edge(pane, 1.5, '#e9fffdde')
  for (const side of [-1, 1]) {
    c.save()
    c.scale(side, 1)
    // The overhead support flares smoothly into the curved retaining shoe.
    const shoe = new Path2D(
      'M369 -768 C439 -640 488 -480 511 -420 Q522 -386 483 -399 Q466 -405 458 -380 ' +
        'C594 -329 665 -229 681 -42 Q697 -39 699 -49 C691 -208 638 -287 580 -348 ' +
        'C541 -390 524 -635 461 -768 Z',
    )
    const graphite = c.createLinearGradient(460, -400, 693, -114)
    graphite.addColorStop(0, '#0c1016')
    graphite.addColorStop(0.32, '#242a31')
    graphite.addColorStop(0.62, '#12171c')
    graphite.addColorStop(1, '#070a10')
    c.fillStyle = graphite
    c.fill(shoe)
    edge(shoe, 2, '#080c12')
    edge(new Path2D('M462 -383 C598 -332 669 -231 685 -47'), 2.5, '#64697288')
    c.restore()
  }
}

export function windshield() {
  const scene = new T.Scene()
  const frame = surround()
  scene.add(frame)
  function plane(width: number, height: number, order: number) {
    const canvas = document.createElement('canvas')
    canvas.width = width
    canvas.height = height
    const c = canvas.getContext('2d')!
    c.translate(width / 2, height / 2)
    const map = new T.CanvasTexture(canvas)
    map.colorSpace = T.SRGBColorSpace
    const material = new T.MeshBasicMaterial({ map, transparent: true, depthWrite: false })
    // Both layers occupy the same physical surface, half a metre ahead.
    const mesh = new T.Mesh(new T.PlaneGeometry(width / 2000, height / 2000), material)
    mesh.position.z = -0.5
    mesh.renderOrder = order
    scene.add(mesh)
    return { c, map, mesh }
  }
  const glass = plane(1440, 1536, 1)
  combiner(glass.c)
  const hud = plane(1100, 560, 2)
  let last = -1
  const inverse = new T.Quaternion()
  function update(f: Flight, hidden: boolean, aspect: number) {
    const light = daylight.day.value
    frame.scale.x = T.MathUtils.clamp(aspect / 1.91, 0.88, 1.4)
    frame.material.uniforms.cabinSun.value
      .copy(daylight.keyDir.value)
      .applyQuaternion(inverse.copy(f.q).invert())
    glass.mesh.material.color.setScalar(0.1 + 0.9 * light)
    hud.mesh.visible = !hidden
    if (hidden || (f.elapsed >= last && f.elapsed - last < 1 / 30)) return
    last = f.elapsed
    drawHeadUp(hud.c, f, window.innerHeight < 560)
    hud.map.needsUpdate = true
  }
  function dispose() {
    glass.map.dispose()
    hud.map.dispose()
    for (const mesh of [frame, glass.mesh, hud.mesh]) {
      mesh.material.dispose()
      mesh.geometry.dispose()
    }
  }
  return { scene, update, dispose }
}
