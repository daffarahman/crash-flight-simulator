import * as T from 'three'
import type { Flight } from '../flight'
import type { makePlane } from '../plane'
import { rad, clamp } from '../world'
import { boeing } from './boeing'
import { airbus } from './airbus'
import { cessnaPanel } from './cessna'
import { seals } from './glass'
import { captainEye } from './section'
import { windshield } from './windshield'

type Plane = ReturnType<typeof makePlane>
export const aircraftLayer = 1

// Keep the original interiors visible through the exterior model's windows.
export function cockpit(model: Flight['model'], plane: Plane, nose: T.BufferGeometry) {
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
    if (inside && deck) return
    deck?.controls(f)
    // The panel is visible through the windows. Refresh it less often
    // outside, where each instrument only covers a few pixels.
    panel.update(f, inside ? 24 : 4)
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
  return { update, dispose }
}

// A close-range pass leaves the terrain camera's depth precision intact.
export function pilotView() {
  const camera = new T.PerspectiveCamera(65, 1, 0.012, 60)
  const touch = window.matchMedia('(pointer: coarse)')
  const eye = new T.Vector3()
  let windowView: ReturnType<typeof windshield> | undefined
  let jet = false

  function placeCamera(
    world: T.PerspectiveCamera,
    f: Flight,
    yaw: number,
    pitch: number,
    tiltRoll: number,
    zoom: number,
    shake: boolean,
    hidden: boolean,
  ) {
    jet = f.model !== '172'
    const jolt = shake && f.impact > 1 ? Math.min(0.009, f.impact * 0.0007) : 0
    if (f.model === '707') eye.copy(captainEye)
    else if (jet) eye.set(-0.54, 0.905, -13.52)
    else eye.set(-0.22, 0.528, -0.048)
    camera.position.set(jolt * Math.sin(56 * f.elapsed), jolt * Math.sin(79 * f.elapsed), 0)
    world.position.copy(f.at(eye.add(camera.position)))
    camera.aspect = world.aspect
    if (jet) {
      windowView ??= windshield()
      windowView.update(f, hidden, world.aspect)
      camera.layers.set(0)
      camera.rotation.set(-1.6 * rad, 0, -tiltRoll * rad, 'YXZ')
      camera.fov = (2 * Math.atan(0.5 * Math.max(1, 1.58 / world.aspect))) / rad
    } else {
      // Leave room below the Cessna's yoke for the landscape touch controls.
      const extra = touch.matches && world.aspect > 1 ? 5 : 0
      const span = clamp(1.15 / world.aspect, 1, 1.45)
      camera.layers.set(aircraftLayer)
      camera.rotation.set(pitch - (15 + extra) * rad, yaw, -tiltRoll * rad, 'YXZ')
      camera.fov = (2 * Math.atan(Math.tan((34.25 + extra) * rad) * span * zoom)) / rad
    }
    // In the jets the entire window is in aircraft coordinates. Only the
    // outside view needs the aircraft's world position and attitude.
    world.quaternion.copy(camera.quaternion).premultiply(f.q)
    if (!jet) {
      camera.position.copy(world.position)
      camera.quaternion.copy(world.quaternion)
    }
    camera.updateProjectionMatrix()
    world.fov = camera.fov
    world.clearViewOffset()
  }

  function render(gl: T.WebGLRenderer, scene: T.Scene) {
    const clear = gl.autoClear,
      shadows = gl.shadowMap.autoUpdate
    gl.autoClear = false
    gl.shadowMap.autoUpdate = false
    try {
      gl.clearDepth()
      gl.render(jet ? windowView!.scene : scene, camera)
    } finally {
      gl.shadowMap.autoUpdate = shadows
      gl.autoClear = clear
    }
  }
  return { placeCamera, render, dispose: () => windowView?.dispose() }
}
