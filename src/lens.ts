import * as T from 'three'
import { daylight } from './daylight'
import { Lensflare, LensflareElement } from 'three/addons/objects/Lensflare.js'

// Grade the top of the frame before the additive flare, leaving the sun core bright.
export function vignette() {
  const shade = new T.Mesh(
    new T.PlaneGeometry(2, 2),
    new T.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      depthTest: false,
      vertexShader: `
        varying float height;
        void main(){
          height=uv.y;
          gl_Position=vec4(position.x,position.y*.56+.44,0.,1.);
        }`,
      fragmentShader: `
        varying float height;
        void main(){
          float amount=.78*smoothstep(.56,1.26,height);
          gl_FragColor=vec4(.014,.032,.065,amount);
        }`,
    }),
  )
  shade.frustumCulled = false
  shade.renderOrder = 10
  shade.onBeforeRender = (renderer) => {
    shade.material.colorWrite = !renderer.getRenderTarget()
  }
  return shade
}

// Build the lens textures once. Only the small flare sprites need blending each frame.
function sprite(size: number, opacity: (r: number, x: number, y: number) => number) {
  const pixels = new Uint8Array(size * size * 4).fill(255)
  for (let i = 0; i < size * size; i++) {
    const x = (((i % size) + 0.5) * 2) / size - 1
    const y = ((Math.floor(i / size) + 0.5) * 2) / size - 1
    const r = Math.sqrt(x * x + y * y)
    pixels[4 * i + 3] = r >= 1 ? 0 : Math.min(255, Math.round(255 * opacity(r, x, y)))
  }
  const texture = new T.DataTexture(pixels, size, size)
  texture.generateMipmaps = true
  texture.minFilter = T.LinearMipmapLinearFilter
  texture.magFilter = T.LinearFilter
  texture.needsUpdate = true
  return texture
}

export function sunFlare(sunlight: (position: T.Vector3) => number) {
  const flare = new Lensflare()
  flare.frustumCulled = true
  const light = sprite(512, (r, x, y) => {
    const star = Math.min(Math.abs(x), Math.abs(0.5 * x + 0.866 * y), Math.abs(0.5 * x - 0.866 * y))
    const streak = Math.exp(-190 * Math.abs(y) - 2.9 * r)
    const rays = Math.exp(-star / (0.004 + r * 0.018) - 5 * r)
    return 0.46 * Math.exp(-10 * r) + 0.55 * streak + 0.55 * rays
  })
  const glass = sprite(128, (r) => (0.36 + 0.64 * r ** 5) * (1 - T.MathUtils.smoothstep(r, 0.77, 1)))
  const halo = sprite(256, (r) => Math.exp(-7 * r * r) + 0.32 * Math.exp(-400 * (r - 0.78) ** 2))
  const elements = [
    { map: light, size: 1.35, distance: 0, tint: new T.Color(1, 0.83, 0.54) },
    { map: halo, size: 0.67, distance: 0, tint: new T.Color(0.26, 0.11, 0.04) },
    { map: glass, size: 0.09, distance: 0.28, tint: new T.Color(0.32, 0.14, 0.04) },
    { map: glass, size: 0.036, distance: 0.36, tint: new T.Color(0.14, 0.28, 0.29) },
    { map: halo, size: 0.16, distance: 0.68, tint: new T.Color(0.05, 0.17, 0.23) },
    { map: glass, size: 0.105, distance: 0.83, tint: new T.Color(0.05, 0.21, 0.16) },
    { map: halo, size: 0.46, distance: 1.08, tint: new T.Color(0.19, 0.065, 0.025) },
  ].map(({ map, size, distance, tint }) => {
    const element = new LensflareElement(map, size, distance)
    flare.addElement(element)
    return { element, size, tint }
  })
  const viewport = new T.Vector4()
  const projected = new T.Vector3()
  const draw = flare.onBeforeRender
  flare.onBeforeRender = function (renderer, scene, camera, ...rest) {
    // The effect belongs to the camera lens, never to a lake's reflection pass.
    if (renderer.getRenderTarget()) return
    projected.copy(this.position).project(camera)
    if (projected.z > 1) return
    renderer.getCurrentViewport(viewport)
    const scale = Math.min(viewport.w, 1.4 * viewport.z)
    const edge = Math.min((1 - Math.abs(projected.x)) * viewport.z, (1 - Math.abs(projected.y)) * viewport.w)
    // Fade before Three's 16px occlusion sample crosses the edge of the framebuffer.
    const visibility = T.MathUtils.smoothstep(edge, 16, 16 + 0.16 * scale) * sunlight(camera.position)
    if (!visibility) return
    for (const { element, size, tint } of elements) {
      element.size = scale * size
      element.color.copy(tint).multiply(daylight.keyTint.value).multiplyScalar(visibility * (1 - .55 * daylight.dusk.value))
    }
    draw.call(this, renderer, scene, camera, ...rest)
  }
  return flare
}
