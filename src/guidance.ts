import * as T from 'three'
import type { NormalFlight } from './normalFlight'

const green = '#3cff81'

// Local +Z points back down the incoming leg, with +Y kept upright. The
// first leg on a new map starts at the transfer's entry, not its exit.
export function placeGates(flight: NormalFlight, frames: T.InstancedMesh) {
  const { route, captured } = flight
  const gates = flight.visibleGates
  const previous = route.gates[captured - 1]
  let from = previous?.entry ?? previous?.position ?? route.start.field.at(route.start.d)
  const pose = new T.Object3D()
  frames.count = gates.length
  for (const [i, gate] of gates.entries()) {
    pose.position.copy(gate.position)
    pose.scale.setScalar(gate.radius)
    pose.lookAt(from)
    pose.updateMatrix()
    frames.setMatrixAt(i, pose.matrix)
    from = gate.position
  }
  frames.instanceMatrix.needsUpdate = true
  frames.computeBoundingSphere()
  return gates.at(-1)?.entry ? gates.length - 1 : -1
}

export function guidance() {
  const group = new T.Group()
  const geometry = new T.PlaneGeometry(2.1, 2.1)
  // All remaining gates share one draw call and the terrain's depth buffer.
  const material = new T.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: T.DoubleSide,
    forceSinglePass: true,
    uniforms: {
      green: { value: new T.Color(green) },
      exitIndex: { value: -1 },
    },
    vertexShader: `
      uniform int exitIndex;
      varying vec2 point;
      varying float opacity;
      varying float isExit;
      void main() {
        point = position.xy;
        opacity = gl_InstanceID == 0 ? 1. : .48;
        isExit = gl_InstanceID == exitIndex ? 1. : 0.;
        gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.);
      }`,
    fragmentShader: `
      varying vec2 point;
      varying float opacity;
      varying float isExit;
      uniform vec3 green;
      void main() {
        vec2 p = abs(point);
        float d = max(abs(max(p.x,p.y) - .955) - .045, .42 - min(p.x,p.y));
        float edge = max(fwidth(d), .001);
        float alpha = 1. - smoothstep(0., edge, d);
        gl_FragColor = vec4(green, alpha * opacity);
        if (isExit > .5) {
          float r = max(p.x, p.y);
          float fill = 1. - smoothstep(1., 1. + fwidth(r), r);
          float rim = smoothstep(.89, .90, r);
          vec3 emerald = vec3(.001, .064, .031);
          gl_FragColor = vec4(mix(emerald, green, .72 * alpha), fill * (.54 + .46 * rim) * opacity);
        }
        #include <colorspace_fragment>
      }`,
  })
  let frames: T.InstancedMesh | undefined
  let active: NormalFlight['next']

  const canvas = document.createElement('canvas')
  canvas.width = 640
  canvas.height = 256
  const ctx = canvas.getContext('2d')!
  const texture = new T.CanvasTexture(canvas)
  texture.colorSpace = T.SRGBColorSpace
  const label = new T.Mesh(
    new T.PlaneGeometry(1, 1),
    new T.MeshBasicMaterial({ map: texture, transparent: true, depthWrite: false, toneMapped: false, fog: false }),
  )
  label.renderOrder = 1
  group.add(label)
  let lastText = ''
  function update(flight: NormalFlight | undefined, p: T.Vector3) {
    group.visible = !!flight?.next && !flight.result
    if (!flight?.next || flight.result) return
    const { radius, entry } = flight.next
    if (flight.next !== active) {
      active = flight.next
      if (!frames || frames.instanceMatrix.count < flight.route.gates.length) {
        frames?.removeFromParent().dispose()
        frames = new T.InstancedMesh(geometry, material, flight.route.gates.length)
        group.add(frames)
      }
      material.uniforms.exitIndex.value = placeGates(flight, frames)
      // Mount the distance label on the same plane as the active frame.
      frames.getMatrixAt(0, label.matrix)
      label.matrix.decompose(label.position, label.quaternion, label.scale)
      const width = radius * (entry ? 1.7 : 2.4)
      label.scale.set(width, (width * canvas.height) / canvas.width, 1)
      if (entry) label.translateY(radius * 0.45)
      else {
        // Leave the inside of the turn clear for the upcoming gates.
        const next = flight.route.gates[flight.captured + 1]?.position ?? flight.route.threshold
        const right = new T.Vector3().setFromMatrixColumn(label.matrix, 0)
        const turn = right.dot(next.clone().sub(active.position))
        label.translateX((turn > 0 ? -1 : 1) * (radius * 1.1 + width / 2))
      }
    }
    const text = entry
      ? 'END\n→ ' + flight.route.destination.name
      : (flight.remaining(p) / 1000).toFixed(1) + ' km left'
    if (text === lastText) return
    lastText = text
    ctx.clearRect(0, 0, canvas.width, canvas.height)
    ctx.font = '750 96px Inter, sans-serif'
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    if (entry) {
      ctx.fillStyle = '#023f2c'
      ctx.beginPath()
      ctx.roundRect(0, 0, canvas.width, canvas.height, 32)
      ctx.fill()
    }
    ctx.fillStyle = entry ? 'white' : green
    const lines = text.split('\n')
    lines.forEach((line, i) => {
      if (entry && i) ctx.font = '650 70px Inter, sans-serif'
      ctx.fillText(line, 320, 128 + (i - (lines.length - 1) / 2) * 100, 606)
    })
    texture.needsUpdate = true
  }
  function dispose() {
    frames?.dispose()
    geometry.dispose()
    material.dispose()
    texture.dispose()
    label.geometry.dispose()
    label.material.dispose()
  }
  return { group, update, dispose }
}
