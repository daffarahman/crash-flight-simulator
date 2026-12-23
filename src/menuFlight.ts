import {
  type Camera,
  CircleGeometry,
  DoubleSide,
  FramebufferTexture,
  Group,
  MathUtils,
  Mesh,
  PerspectiveCamera,
  type Scene,
  ShaderMaterial,
  Vector3,
  type WebGLRenderer,
} from 'three'
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js'
import { CopyShader } from 'three/addons/shaders/CopyShader.js'
import type { Flight } from './flight'
import type { MenuStep } from './sim'
import type { CloudLayer } from './weather'
import { S, rad } from './world'

// A short exposure of the two blades at the Zezna's propeller hub.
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

// Blend the finished aircraft (including the propeller and lights) as one image.
// Fading each mesh separately would expose the cabin through the fuselage.
export function aircraftFade(layer: number) {
  let background: FramebufferTexture | undefined
  const material = new ShaderMaterial({
    ...CopyShader,
    uniforms: { tDiffuse: { value: null }, opacity: { value: 0 } },
    transparent: true,
    premultipliedAlpha: true,
    depthTest: false,
    depthWrite: false,
  })
  const quad = new FullScreenQuad(material)
  function render(gl: WebGLRenderer, scene: Scene, camera: Camera, opacity: number) {
    const { drawingBufferWidth: width, drawingBufferHeight: height } = gl.getContext()
    if (!background || background.image.width !== width || background.image.height !== height) {
      background?.dispose()
      background = new FramebufferTexture(width, height)
      material.uniforms.tDiffuse.value = background
    }
    const mask = camera.layers.mask
    const clear = gl.autoClear
    try {
      camera.layers.disable(layer)
      gl.render(scene, camera)
      gl.copyFramebufferToTexture(background)
      gl.autoClear = false
      camera.layers.set(layer)
      gl.render(scene, camera)
      material.uniforms.opacity.value = 1 - opacity
      quad.render(gl)
    } finally {
      camera.layers.mask = mask
      gl.autoClear = clear
    }
  }
  function release() {
    background?.dispose()
    background = undefined
    material.uniforms.tDiffuse.value = null
  }
  function dispose() {
    release()
    material.dispose()
    quad.dispose()
  }
  return { render, release, dispose }
}

const valley = S.at(3400, 280, 1870)
const fadeOut = 0.18
const fadeIn = 0.22

// A wide turn high above the valley. Move only the display model and
// tracking camera, leaving the selected start and physics clock untouched.
export class MenuFlight {
  time = 0
  private turn = 0
  private offset = 0
  private framing = 1
  private yaw = 0
  private high = 0
  private target = new Vector3()
  private shown?: Flight
  private visibility = 1
  private trainerView?: number

  get opacity() {
    return MathUtils.smoothstep(this.visibility, 0, 1)
  }

  // Keep flying the previous model through downloads. Reversing a selection
  // mid-fade continues from the current opacity without queuing stale swaps.
  select(ready: Flight | undefined, delta: number, animate: boolean) {
    const target = ready ?? this.shown
    if (!target) return
    const dt = Math.min(delta, 0.05)
    // Ease the camera across both halves of the swap, including the fade-out.
    const trainer = target.model === '172'
    this.trainerView =
      animate && this.trainerView !== undefined
        ? MathUtils.clamp(this.trainerView + (trainer ? dt : -dt) / (fadeOut + fadeIn), 0, 1)
        : +trainer
    if (!this.shown || !animate) {
      this.visibility = 1
    } else if (target.model !== this.shown.model) {
      this.visibility = Math.max(0, this.visibility - dt / fadeOut)
      if (this.visibility > 0) return this.shown
    } else {
      this.visibility = Math.min(1, this.visibility + dt / fadeIn)
    }
    this.shown = target
    return this.shown
  }

  update(
    f: Flight,
    plane: Group,
    camera: PerspectiveCamera,
    menu: MenuStep,
    dt: number,
    height: number,
    frame?: { top: number; height: number },
    lightDirection?: Vector3,
    weather?: { height: number; progress: number; clouds: CloudLayer },
  ) {
    const light = f.model === '172'
    // A negative radius banks left over Samedan and keeps the entire
    // orbit inside the lightweight terrain, including long menu sessions.
    const radius = -6500
    const speed = light ? 56 : 122
    const initial = 260 * rad
    this.time += dt
    this.turn += (speed * dt) / radius
    const t = this.time
    const heading = initial + this.turn
    const bank = Math.atan(speed ** 2 / (9.81 * radius)) + 0.035 * Math.sin(t * 0.51)
    const pitch = (light ? 3.58 : 3.65) * rad + 0.009 * Math.sin(t * 0.72)
    plane.position.set(
      valley.x + radius * (Math.cos(initial) - Math.cos(heading)),
      valley.y + 2.3 * Math.sin(t * 0.24),
      valley.z + radius * (Math.sin(initial) - Math.sin(heading)),
    )
    plane.rotation.set(pitch, -heading, -bank, 'YXZ')

    // Sweep past the wing, rising and falling slightly out of phase with
    // the orbit. Start closer to the nose on the 172 to show its prop.
    const smooth = dt && t > dt
    const trainer = MathUtils.smoothstep(this.trainerView ?? +light, 0, 1)
    const angle = 1.74 - 0.86 * Math.cos(t * 0.16 + MathUtils.lerp(2.4, 2.22, trainer))
    let yaw = angle - heading
    let high = MathUtils.lerp(0.36, 0.15, trainer) + 0.075 * Math.sin(t * 0.27)
    // Fit the aircraft into the space left by the actual menu bars and route controls.
    const offset = frame ? 0.5 - (frame.top + frame.height / 2) / height : 0
    const fill = menu === 'normal' ? 0.68 : 0.65
    const framing = Math.max(1, 1.25 / camera.aspect, frame ? (fill * height) / Math.max(1, frame.height) : 1)
    if (menu === 'time' && lightDirection && lightDirection.y < 0.44) {
      // While choosing a time, frame a low sun or moon beside the aircraft.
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
    // The orbit is paused in Weather. Blend the view without advancing the
    // aircraft or changing the camera state to which the menu will return.
    let viewOffset = this.offset
    let viewFraming = this.framing
    if (weather) {
      const { progress, clouds } = weather
      const altitude = MathUtils.lerp(clouds.base, clouds.top, 0.35)
      const fit = Math.max(1, 1.25 / camera.aspect, (fill * height) / Math.max(1, weather.height))
      high = MathUtils.lerp(high, Math.atan2(plane.position.y - altitude, 12000), progress)
      viewOffset = MathUtils.lerp(viewOffset, 0.5 - weather.height / (2 * height), progress)
      viewFraming = MathUtils.lerp(viewFraming, fit, progress)
    }
    const zoom = 1.03 + 0.035 * Math.sin(t * 0.37)
    const scale = f.spec.scale
    const distance = 61 * scale * zoom * viewFraming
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
    const center = MathUtils.lerp(0.012, 0.044, trainer)
    const jetOffset = 90 * (1 - MathUtils.smoothstep(angle, 1.2, 2.5))
    const wingOffset = menu === 'time' ? 0 : MathUtils.lerp(jetOffset, 10, trainer)
    const top = wingOffset / viewFraming + viewOffset * 1000
    camera.fov = 42
    camera.setViewOffset(width, 1000, -width * center, top, width, 1000)
  }
}
