import * as T from 'three'
import type { Flight } from '../flight'
import type { makePlane } from '../plane'
import { rad, clamp } from '../world'
import { zeznaPanel } from './zezna'
import { zeznaEye } from './section'
import { windshield } from './windshield'

type Plane = ReturnType<typeof makePlane>
export const aircraftLayer = 1

// Jets use the shared forward windshield pass. Only the light aircraft
// needs a dynamic instrument texture on its original cabin mesh.
export function cockpit(model: Flight['model'], plane: Plane) {
  const panel = model === '172' ? zeznaPanel() : undefined
  if (panel) plane.panel.value = panel.map
  plane.group.traverse((o) => o.layers.set(aircraftLayer))
  return {
    update: (f: Flight, inside: boolean) => panel?.update(f, inside ? 24 : 4),
    dispose: () => panel?.map.dispose(),
  }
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
  ) {
    jet = f.model !== '172'
    const jolt = shake && f.impact > 1 ? Math.min(0.009, f.impact * 0.0007) : 0
    if (f.model === '747') eye.set(-0.62, 3.16, -24.88)
    else if (f.model === '380') eye.set(-0.61, 1.23, -25.63)
    else if (f.model === '757') eye.set(-0.54, 0.64, -20.33)
    else if (f.model === '10') eye.set(-0.63, 1.46, -27.47)
    else if (f.model === '175') eye.set(-0.48, 0.78, -11.58)
    else if (f.model === '320') eye.set(-0.54, 0.81, -14.16)
    else if (f.model === '777') eye.set(-0.62, 0.86, -27.21)
    else if (f.model === '787') eye.set(-0.61, 0.09, -26.12)
    else if (jet) eye.set(-0.61, 1.1, -23.65)
    else eye.copy(zeznaEye)
    camera.position.set(jolt * Math.sin(56 * f.elapsed), jolt * Math.sin(79 * f.elapsed), 0)
    world.position.copy(f.at(eye.add(camera.position)))
    camera.aspect = world.aspect
    if (jet) {
      windowView ??= windshield()
      windowView.update(f, world.aspect)
      camera.layers.set(0)
      camera.rotation.set(-1.6 * rad, 0, -tiltRoll * rad, 'YXZ')
      camera.fov = (2 * Math.atan(0.5 * Math.max(1, 1.58 / world.aspect))) / rad
    } else {
      // Leave room below the Zezna's yoke for the landscape touch controls.
      const extra = touch.matches && world.aspect > 1 ? 5 : 0
      const span = clamp(1.15 / world.aspect, 1, 1.45)
      camera.layers.set(aircraftLayer)
      camera.rotation.set(pitch - (15 + extra) * rad, yaw, -tiltRoll * rad, 'YXZ')
      camera.fov = (2 * Math.atan(Math.tan((34.25 + extra) * rad) * span * zoom)) / rad
    }
    // The entire jet window is in aircraft coordinates. Only the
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
  return { camera, placeCamera, render, dispose: () => windowView?.dispose() }
}
