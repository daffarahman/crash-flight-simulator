import * as T from 'three'
import type { Flight } from '../flight'
import type { makePlane } from '../plane'
import { rad, clamp } from '../world'
import { boeing } from './boeing'
import { airbus } from './airbus'
import { cessnaPanel } from './cessna'
import { seals } from './glass'
import { captainEye } from './section'

type Plane = ReturnType<typeof makePlane>
export const aircraftLayer = 1

// The same aircraft meshes are drawn at short range in the pilot view.
// Only the depth range changes. Both cameras share the same world pose.
export function cockpit(model: Flight['model'], plane: Plane, nose: T.BufferGeometry) {
  const camera = new T.PerspectiveCamera(65, 1, 0.012, 60)
  camera.layers.set(aircraftLayer)
  const touch = window.matchMedia('(pointer: coarse)')
  const eye = new T.Vector3()
  const deck = model === '707' ? boeing(nose) : model === '320' ? airbus() : undefined
  const panel = deck?.panel ?? cessnaPanel()
  const seal = plane.windows && seals(plane.windows.geometry)
  if (plane.windows) plane.windows.material.uniforms.seal.value = seal
  else plane.panel.value = panel.map
  if (deck) {
    plane.group.add(deck.root)
    // Follow the nose section if the crash solver takes over.
    deck.root.matrixAutoUpdate = false
    deck.root.matrix = plane.nosePose
  }
  plane.group.traverse((o) => o.layers.set(aircraftLayer))

  function update(f: Flight, inside: boolean) {
    deck?.controls(f)
    // The panel is visible through the windows. Refresh it less often
    // outside, where each instrument only covers a few pixels.
    panel.update(f, inside ? 24 : 4)
  }

  function placeCamera(
    world: T.PerspectiveCamera,
    f: Flight,
    yaw: number,
    pitch: number,
    tiltRoll: number,
    zoom: number,
    shake: boolean,
  ) {
    const heavy = f.model === '707'
    const jolt = shake && f.impact > 1 ? Math.min(0.009, f.impact * 0.0007) : 0
    if (heavy) eye.copy(captainEye)
    else if (f.fbw) eye.set(-0.54, 0.905, -13.52)
    else eye.set(-0.22, 0.528, -0.048)
    eye.x += jolt * Math.sin(56 * f.elapsed)
    eye.y += jolt * Math.sin(79 * f.elapsed)
    camera.aspect = world.aspect
    const span = clamp(1.15 / world.aspect, 1, 1.45)
    // Make room below the yoke for the touch controls in landscape.
    // Match the extra tilt to the field of view to keep the runway in sight.
    const extra = touch.matches && world.aspect > 1 ? 5 : 0
    const lookDown = ((heavy ? 17.5 : f.fbw ? 18 : 15) + extra) * rad
    // Roll about the pilot's line of sight before sharing the pose with the outside view.
    camera.rotation.set(pitch - lookDown, yaw, -tiltRoll * rad, 'YXZ')
    const halfFov = ((heavy ? 37 : f.fbw ? 39 : 34.25) + extra) * rad
    camera.fov = world.fov = (2 * Math.atan(Math.tan(halfFov) * span * zoom)) / rad
    camera.position.copy(f.at(eye))
    camera.quaternion.premultiply(f.q)
    camera.updateProjectionMatrix()
    world.position.copy(camera.position)
    world.quaternion.copy(camera.quaternion)
    world.clearViewOffset()
  }

  function render(gl: T.WebGLRenderer, scene: T.Scene) {
    const clear = gl.autoClear,
      shadows = gl.shadowMap.autoUpdate
    gl.autoClear = false
    gl.shadowMap.autoUpdate = false
    try {
      gl.clearDepth()
      gl.render(scene, camera)
    } finally {
      gl.shadowMap.autoUpdate = shadows
      gl.autoClear = clear
    }
  }
  function dispose() {
    seal?.dispose()
    panel.map.dispose()
    deck?.root.traverse((o) => {
      if (o instanceof T.Mesh) {
        o.geometry.dispose()
        if (o.material.map !== panel.map) o.material.map?.dispose()
        o.material.dispose()
      }
    })
  }
  return { update, placeCamera, render, dispose }
}
