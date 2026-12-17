import * as T from 'three'
import type { Flight } from '../flight'
import type { makePlane } from '../plane'
import { rad, clamp } from '../world'
import { boeing } from './boeing'
import { cessnaPanel } from './cessna'
import { seals } from './glass'
import { captainEye } from './section'

type Plane = ReturnType<typeof makePlane>
export const aircraftLayer = 1

// The same aircraft meshes are drawn at short range in the pilot view.
// Only the depth range changes. Both cameras share the same world pose.
export function cockpit(planes: Record<Flight['model'], Plane>, nose: T.BufferGeometry) {
  const camera = new T.PerspectiveCamera(65, 1, 0.012, 60)
  camera.layers.set(aircraftLayer)
  const eye = new T.Vector3()
  const jet = boeing(nose)
  const light = cessnaPanel()
  const windows = planes['707'].windows!
  const seal = seals(windows.geometry)
  windows.material.uniforms.seal.value = seal
  planes['707'].group.add(jet.root)
  // Follow the nose section if the crash solver takes over.
  jet.root.matrixAutoUpdate = false
  jet.root.matrix = planes['707'].nosePose
  planes['172'].panel.value = light.map
  for (const plane of Object.values(planes)) plane.group.traverse((o) => o.layers.set(aircraftLayer))

  function update(
    world: T.PerspectiveCamera,
    f: Flight,
    yaw: number,
    pitch: number,
    zoom: number,
    shake: boolean,
  ) {
    const heavy = f.model === '707'
    if (heavy) jet.update(f)
    else light.update(f)
    const jolt = shake && f.impact > 1 ? Math.min(0.009, f.impact * 0.0007) : 0
    if (heavy) eye.copy(captainEye)
    else eye.set(-0.22, 0.528, -0.048)
    eye.x += jolt * Math.sin(56 * f.elapsed)
    eye.y += jolt * Math.sin(79 * f.elapsed)
    camera.rotation.set(pitch - (heavy ? 10 : 9) * rad, yaw, 0, 'YXZ')
    camera.aspect = world.aspect
    const span = clamp(1.15 / world.aspect, 1, 1.45)
    camera.fov = world.fov = (2 * Math.atan((heavy ? 0.605 : 0.565) * span * zoom)) / rad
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
    seal.dispose()
    light.map.dispose()
    jet.root.traverse((o) => {
      if (o instanceof T.Mesh) {
        o.geometry.dispose()
        o.material.map?.dispose()
        o.material.dispose()
      }
    })
  }
  return { update, render, dispose }
}
