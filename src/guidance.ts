import * as T from 'three'
import type { NormalFlight } from './normalFlight'

const green = '#3cff81'

// A flat, open aiming frame in world space. The second gate is a dim preview
// of the next turn. Both use the same depth buffer as the mountains.
export function guidance() {
  const group = new T.Group()
  const geometry = new T.PlaneGeometry(2.1, 2.1)
  const frames = [1, 0.34].map((opacity) => {
    const material = new T.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      uniforms: { opacity: { value: opacity }, green: { value: new T.Color(green) } },
      vertexShader: `
        varying vec2 point;
        void main() {
          point = position.xy;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.);
        }`,
      fragmentShader: `
        varying vec2 point;
        uniform float opacity;
        uniform vec3 green;
        void main() {
          vec2 p = abs(point);
          float d = max(abs(max(p.x,p.y) - .955) - .045, .42 - min(p.x,p.y));
          float edge = max(fwidth(d), .001);
          float alpha = 1. - smoothstep(0., edge, d);
          gl_FragColor = vec4(green, alpha * opacity);
          #include <colorspace_fragment>
        }`,
    })
    const frame = new T.Mesh(geometry, material)
    group.add(frame)
    return frame
  })

  // Keep the text anchored to the active gate, with a readable screen size
  // even when the gate is several kilometres away.
  const canvas = document.createElement('canvas')
  canvas.width = 640
  canvas.height = 256
  const ctx = canvas.getContext('2d')!
  const texture = new T.CanvasTexture(canvas)
  texture.colorSpace = T.SRGBColorSpace
  const label = new T.Sprite(
    new T.SpriteMaterial({ map: texture, depthWrite: false, toneMapped: false, fog: false }),
  )
  group.add(label)
  const right = new T.Vector3()
  const local = new T.Vector3()
  const forward = new T.Vector3()
  let lastText = ''
  function update(flight: NormalFlight | undefined, p: T.Vector3, camera: T.PerspectiveCamera) {
    group.visible = !!flight?.next && !flight.result
    if (!flight?.next || flight.result) return
    frames.forEach((frame, i) => {
      const gate = flight.route.gates[flight.captured + i]
      frame.visible = !!gate
      if (!gate) return
      frame.position.copy(gate.position)
      frame.scale.setScalar(gate.radius)
      frame.quaternion.copy(camera.quaternion)
    })
    const { position, radius } = flight.next
    local.copy(position).sub(camera.position)
    right.set(1, 0, 0).applyQuaternion(camera.quaternion)
    const depth = local.dot(camera.getWorldDirection(forward))
    const units = (2 * depth) / (camera.projectionMatrix.elements[5] * window.innerHeight)
    const portrait = camera.aspect < 1
    const size = Math.min(Math.max(31, window.innerHeight * 0.06), 64, window.innerWidth * 0.061)
    const x = local.dot(right)
    const half = (window.innerWidth * units) / 2
    const scale = (size * units) / 96
    const width = scale * (portrait ? 385 : canvas.width)
    const side = x + radius + width > half ? -1 : 1
    label.visible = depth > 0 && Math.abs(x) < half + radius && Math.abs(x) + half > radius + width
    if (!label.visible) return
    label.position.copy(position).addScaledVector(right, side * (radius + width / 2))
    label.scale.set(canvas.width * scale, canvas.height * scale, 1)
    const text = (flight.remaining(p) / 1000).toFixed(1) + (portrait ? '\n' : ' ') + 'km left'
    if (text === lastText) return
    lastText = text
    ctx.clearRect(0, 0, canvas.width, canvas.height)
    ctx.font = '750 96px Inter, sans-serif'
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillStyle = green
    const lines = text.split('\n')
    lines.forEach((line, i) => ctx.fillText(line, 320, 128 + (i - (lines.length - 1) / 2) * 100, 606))
    texture.needsUpdate = true
  }
  function dispose() {
    geometry.dispose()
    for (const frame of frames) frame.material.dispose()
    texture.dispose()
    label.material.dispose()
  }
  return { group, update, dispose }
}
