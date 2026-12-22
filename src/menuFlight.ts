import {
  CircleGeometry,
  DoubleSide,
  Group,
  MathUtils,
  Mesh,
  PerspectiveCamera,
  ShaderMaterial,
  Vector3,
} from 'three'
import type { Flight } from './flight'
import type { MenuStep } from './sim'
import { B, J, S, rad } from './world'

// A short exposure of the two blades at the Cessna's propeller hub.
// Sampling the solid blades at engine RPM makes them strobe at low frame rates.
export function propellerBlur() {
  const material = new ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: DoubleSide,
    forceSinglePass: true,
    vertexShader: `
      varying vec2 blade;
      void main(){
        blade = position.xy;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.);
      }`,
    fragmentShader: `
      varying vec2 blade;
      void main(){
        float r = length(blade);
        float sweep = abs(blade.x) / max(.01, r);
        float blur = 1. - smoothstep(.04, .78, sweep);
        float alpha = (.085 + .34 * blur) * (1. - smoothstep(.94, 1.05, r));
        gl_FragColor = vec4(.05, .07, .1, alpha);
      }`,
  })
  const disc = new Mesh(new CircleGeometry(1.05, 64), material)
  disc.position.set(0, -0.045, -2.11)
  return disc
}

const lake = B.at(-3200, -3300, 1680)
const valley = S.at(3400, 280, 1870)
const ridge = J.at(-5900, 1000, 1350)

// A wide turn high above the valley. Move only the display model and
// tracking camera, leaving the selected start and physics clock untouched.
export class MenuFlight {
  time = 0
  private turn = 0
  private offset = 0
  private framing = 1
  private yaw = 0
  private high = 0
  private field = J
  private target = new Vector3()

  update(
    f: Flight,
    plane: Group,
    camera: PerspectiveCamera,
    menu: MenuStep,
    dt: number,
    height: number,
    field = J,
    frame?: { top: number; height: number },
    lightDirection?: Vector3,
  ) {
    if (field !== this.field) {
      this.field = field
      this.turn = this.time = 0
    }
    const light = f.model === '172'
    const origin = field === B ? lake : field === S ? valley : ridge
    const radius = 6500
    const speed = light ? 56 : 122
    const initial = (field === B ? 10 : field === S ? 260 : 241) * rad
    this.time += dt
    this.turn += (speed * dt) / radius
    const t = this.time
    const heading = initial + this.turn
    const bank = Math.atan(speed ** 2 / (9.81 * radius)) + 0.035 * Math.sin(t * 0.51)
    const pitch = (light ? 3.58 : 3.65) * rad + 0.009 * Math.sin(t * 0.72)
    plane.position.set(
      origin.x + radius * (Math.cos(initial) - Math.cos(heading)),
      origin.y + 2.3 * Math.sin(t * 0.24),
      origin.z + radius * (Math.sin(initial) - Math.sin(heading)),
    )
    plane.rotation.set(pitch, -heading, -bank, 'YXZ')

    // Sweep past the wing, rising and falling slightly out of phase with
    // the orbit. Start closer to the nose on the 172 to show its prop.
    const angle = 1.74 - 0.86 * Math.cos(t * 0.16 + (light ? 2.22 : 0.34))
    let yaw = angle - heading
    let high = (light ? 0.085 : 0.14) + (field === J ? 0 : 0.065) + 0.075 * Math.sin(t * 0.27)
    // Fit the aircraft into the space left by the actual menu bars and route controls.
    const offset = frame ? 0.5 - (frame.top + frame.height / 2) / height : 0
    const fill = menu === 'normal' ? 0.68 : 0.65
    const framing = Math.max(1, 1.25 / camera.aspect, frame ? (fill * height) / Math.max(1, frame.height) : 1)
    const smooth = dt && t > dt
    // While choosing a time, frame a low sun or moon beside the aircraft.
    // Leave room above the horizon for the top menu on narrow displays.
    if (menu === 'time' && lightDirection && lightDirection.y < 0.44) {
      const side = Math.min(0.34, camera.aspect * 0.23)
      yaw = Math.atan2(-lightDirection.x, -lightDirection.z) + side
      high = -0.03 - Math.max(0, lightDirection.y - 0.14)
    }
    const delta = yaw - this.yaw
    const track = menu === 'time' && smooth
    this.yaw = track ? this.yaw + Math.atan2(Math.sin(delta), Math.cos(delta)) * (1 - Math.exp(-6 * dt)) : yaw
    this.high = track ? MathUtils.damp(this.high, high, 6, dt) : high
    yaw = this.yaw
    high = this.high
    this.offset = smooth ? MathUtils.damp(this.offset, offset, 12, dt) : offset
    this.framing = smooth ? MathUtils.damp(this.framing, framing, 12, dt) : framing
    const zoom = 1.03 + 0.035 * Math.sin(t * 0.37)
    const scale = f.spec.scale
    const distance = 61 * scale * zoom * this.framing
    const trim = light || menu === 'time' ? 0 : scale * (2 + 2.6 * Math.sin(2 * angle))
    this.target.copy(plane.position)
    this.target.x -= Math.cos(yaw) * trim
    this.target.z += Math.sin(yaw) * trim
    this.target.y += 1.05 * scale
    camera.position
      .set(Math.sin(yaw) * Math.cos(high), Math.sin(high), Math.cos(yaw) * Math.cos(high))
      .multiplyScalar(distance)
      .add(this.target)
    camera.lookAt(this.target)

    const width = camera.aspect * 1000
    const center = light ? 0.044 : 0.012
    const wingOffset = menu === 'time' ? 0 : light ? 10 : 90 * (1 - MathUtils.smoothstep(angle, 1.2, 2.5))
    const top = wingOffset / this.framing + this.offset * 1000
    camera.fov = 42
    camera.setViewOffset(width, 1000, -width * center, top, width, 1000)
  }
}
