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
import { rad } from './world'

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

// A wide turn high above the valley. Move only the display model and
// tracking camera, leaving the selected start and physics clock untouched.
export class MenuFlight {
  time = 0
  private turn = 0
  private planning = 0
  private setup = 0
  private target = new Vector3()

  update(
    f: Flight,
    plane: Group,
    camera: PerspectiveCamera,
    menu: MenuStep,
    dt: number,
    height: number,
    freeStep = 0,
  ) {
    const light = f.model === '172'
    const radius = 6500
    const speed = f.v.length()
    const initial = f.hdg * rad
    this.time += dt
    this.turn += (speed * dt) / radius
    const t = this.time
    const heading = initial + this.turn
    const bank = Math.atan(speed ** 2 / (9.81 * radius)) + 0.035 * Math.sin(t * 0.51)
    const pitch = f.pitch * rad + 0.009 * Math.sin(t * 0.72)
    plane.position.set(
      f.p.x + radius * (Math.cos(initial) - Math.cos(heading)),
      f.p.y + 2.3 * Math.sin(t * 0.24),
      f.p.z + radius * (Math.sin(initial) - Math.sin(heading)),
    )
    plane.rotation.set(pitch, -heading, -bank, 'YXZ')

    // Sweep past the wing, rising and falling slightly out of phase with
    // the orbit. Start closer to the nose on the 172 to show its prop.
    const angle = 1.74 - 0.86 * Math.cos(t * 0.16 + (light ? 2.22 : 0.34))
    const yaw = angle - heading
    const high = (light ? 0.065 : 0.135) + 0.11 * Math.sin(t * 0.27) + 0.024 * Math.sin(t * 0.51)
    const portrait = camera.aspect <= 1.08
    const compact = !portrait && height < 500
    const planning = (menu === 'free' && freeStep > 0) || menu === 'normal'
    // Ease away from the aircraft to make room for the planner and chart.
    this.planning = dt ? MathUtils.damp(this.planning, +planning, 8, dt) : +planning
    this.setup = dt ? MathUtils.damp(this.setup, +(menu !== 'mode'), 8, dt) : +(menu !== 'mode')
    // Leave room for the button column on narrow landscape screens.
    const column = portrait ? 0 : MathUtils.clamp(340 / (camera.aspect * height) + 0.04, 0.34, 0.54)
    const shortPortrait = portrait && height < 650
    const zoom = 1.08 + this.planning * (compact || shortPortrait ? 0.34 : 0.12) + 0.035 * Math.sin(t * 0.37)
    const scale = f.spec.scale
    const distance = 61 * scale * zoom * Math.max(0.9, 1.1 / ((1 - column) * camera.aspect))
    const trim = light ? 0 : scale * (2 + 2.6 * Math.sin(2 * angle))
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
    const center =
      column / 2 +
      (portrait ? 0 : 0.02 * this.setup) +
      (light ? 0.044 : 0.012) +
      (shortPortrait && menu === 'normal' ? 0.21 * this.planning : 0)
    const top = portrait
      ? 225 + this.planning * (menu === 'normal' ? 137 : shortPortrait ? 105 : 75)
      : this.planning * (compact ? 215 : 150)
    camera.fov = 42
    camera.setViewOffset(width, 1000, -width * center, top, width, 1000)
  }
}
