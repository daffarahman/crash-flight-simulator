import { useEffect, useMemo } from 'react'
import { Canvas, useFrame, useThree } from '@react-three/fiber'
import * as T from 'three'
import { sim, mouse } from './sim'
import { landscape, environment, woods, sunlight } from './terrain'
import { aircraftLayer, cockpit } from './cockpit'
import { makePlane } from './plane'
import { airports } from './airport'
import { particles } from './effects'
import { sunFlare, vignette } from './lens'
import { water } from './water'
import { stepTime } from './flight'
import { height, rad, clamp, smooth } from './world'

function build() {
  const scene = new T.Group(),
    fx = particles()
  scene.add(fx.mesh, fx.flash)
  const planes = {
      '707': makePlane(sim.geos['707'], sim.images.sky, '707'),
      '172': makePlane(sim.geos['172'], sim.images.sky, '172'),
    },
    lakes = water(sim.images.sky),
    terrain = landscape(sim.images)
  const sky = environment(sim.images),
    shade = vignette(),
    flare = sunFlare(),
    sun = new T.DirectionalLight(0xffecd1, 2.05)
  const ambient = new T.HemisphereLight(0xd5e6ff, 0x968674, 1.7)
  sun.castShadow = true
  Object.assign(sun.shadow.camera, { left: -64, right: 64, top: 64, bottom: -64, near: 1, far: 360 })
  sun.shadow.mapSize.set(1024, 1024)
  sun.shadow.bias = -0.00025
  sun.shadow.normalBias = 0.08
  sun.shadow.camera.layers.enable(aircraftLayer)
  sun.layers.enable(aircraftLayer)
  ambient.layers.enable(aircraftLayer)
  const forest = woods(sim.images)
  const fields = airports(
    { '707': planes['707'].parkedMesh(), '172': planes['172'].parkedMesh() },
    sim.geos,
    sim.images.sky,
  )
  scene.add(
    sky,
    shade,
    flare,
    terrain.group,
    lakes.group,
    forest,
    planes['707'].group,
    planes['172'].group,
    fields.group,
    ambient,
    sun,
    sun.target,
  )
  const cabin = cockpit(planes, sim.geos['707'].hull0)
  const fly = new T.Vector3(),
    camTarget = new T.Vector3()
  let accumulator = 0,
    lastId = -1,
    lastTime = 0,
    first = true
  function tick(camera: T.PerspectiveCamera, delta: number) {
    const f = sim.f
    const scale = f.spec.scale
    const fresh = lastId !== sim.resetId
    if (fresh) {
      lastId = sim.resetId
      fly.set(0, 0, 0)
      accumulator = 0
      fields.reset()
      planes['707'].group.visible = f.model === '707'
      planes['172'].group.visible = f.model === '172'
    }
    if (sim.flying) {
      accumulator += Math.min(0.16, delta)
      while (accumulator >= stepTime) {
        f.step(stepTime, fields.traffic)
        accumulator -= stepTime
        if (f.limit) {
          sim.running = false
          sim.open('flights')
          break
        }
      }
    }
    if (f.crashed && sim.view === 'Cockpit') sim.camera('Chase')
    planes[f.model].update(f, sim.view === 'Cockpit')
    fields.update()
    forest.visible = sim.quality >= 1
    sun.castShadow = f.agl < 95
    terrain.update(f.p)
    if (sim.view === 'Cockpit') {
      camera.layers.disable(aircraftLayer)
      fly.set(0, 0, 0)
      cabin.update(camera, f, sim.angle, sim.elevation, sim.zoom, sim.shake)
    } else {
      camera.layers.enable(aircraftLayer)
      exterior(camera, scale, delta)
    }
    lakes.update(f, camera, sim.quality)
    fx.update(camera)
    sky.position.copy(camera.position)
    flare.position.copy(camera.position).addScaledVector(sunlight, 40000)
    sun.position.copy(f.p).addScaledVector(sunlight, 160)
    sun.target.position.copy(f.p)
    lastTime += delta
    if (first) {
      first = false
      sim.ready = true
      sim.dirty()
    }
    if (lastTime > 0.05) {
      sim.notify()
      lastTime = 0
    }
  }
  function exterior(camera: T.PerspectiveCamera, scale: number, delta: number) {
    const f = sim.f
    if (sim.align > 0 && sim.flying) {
      sim.align = Math.max(0, sim.align - delta * 0.65)
      const t = sim.align * sim.align * (3 - 2 * sim.align)
      sim.angle = 0.93 * t
      sim.elevation = 0.165 - 0.033 * t
    }
    const wreckTime = f.crashed ? Math.max(0, f.elapsed - f.frame.crashTime) : 0
    const spread = Math.min(1, wreckTime * 0.73) * Math.min(1, f.frame.damage * 1.8 + f.debris.length * 0.05)
    // Hold the original viewing direction as the wreck rolls underneath.
    const yaw = -(f.frame.headingAtImpact ?? f.hdg) * rad + sim.angle
    // See over the hangars behind the stands and keep taxi turns in view.
    const taxi = sim.view === 'Chase' && (f.scenario.kind === 'Taxiway' || f.scenario.kind === 'Parking')
    const lift = taxi ? (1 - smooth(8, 28, f.ias)) * (1 - smooth(6, 16, f.agl)) : 0
    const high = sim.elevation + spread * 0.21 + 0.17 * lift
    const portrait = camera.aspect <= 1.08
    const previewCessna = sim.menu && f.model === '172'
    const planning = sim.menu === 'free'
    const compact = camera.aspect > 1.08 && window.innerHeight < 500
    const menuZoom = (previewCessna ? 0.98 : 1) * (planning ? (compact ? 1.45 : 1.15) : 1)
    const distance =
      scale *
      (sim.view === 'Chase' ? 68 - sim.align * 7 : 61) *
      sim.zoom *
      (1 + spread * 0.38 + 0.12 * lift) *
      (sim.menu
        ? menuZoom * Math.max(0.81, (portrait ? 1.15 : 1.66) / camera.aspect)
        : Math.max(1, 1.64 / camera.aspect))
    const offset = new T.Vector3(
      Math.sin(yaw) * Math.cos(high),
      Math.sin(high),
      Math.cos(yaw) * Math.cos(high),
    ).multiplyScalar(distance)
    const target = f.p.clone()
    target.y += scale * (1.05 + (f.crashed ? 1.25 : 0))
    if (!previewCessna && (sim.view === 'Orbit' || sim.align > 0)) {
      target.x -= Math.cos(yaw) * 4.6 * scale * Math.sin(sim.angle * 2)
      target.z += Math.sin(yaw) * 4.6 * scale * Math.sin(sim.angle * 2)
    }
    if (sim.view === 'Wing') {
      const light = f.model === '172'
      camera.position.copy(f.at(light ? new T.Vector3(0.61, 0.32, -0.32) : new T.Vector3(2.37, 1, -5.1)))
      target.copy(f.at(light ? new T.Vector3(4.2, 0.65, 0.43) : new T.Vector3(18, -0.38, 3.1)))
    } else if (sim.view === 'Flyby') {
      if (fly.lengthSq() === 0 || fly.distanceTo(f.p) > 750 * scale) {
        fly.copy(f.at(new T.Vector3(66, 5, -315).multiplyScalar(scale)))
        fly.y = Math.max(fly.y, height(fly.x, fly.z) + 6 * scale)
      }
      camera.position.copy(fly)
    } else {
      fly.set(0, 0, 0)
      if (sim.view === 'Chase' && !f.crashed)
        offset.y -= (1 - sim.align) * clamp(f.pitch * rad, -0.23, 0.12) * distance * 0.72
      camera.position.copy(target).add(offset)
    }
    camera.position.y = Math.max(
      height(camera.position.x, camera.position.z) + 1.7 * scale,
      camera.position.y,
    )
    camera.fov =
      sim.view === 'Flyby'
        ? clamp((2600 * scale) / (sim.zoom * camera.position.distanceTo(target)), 12, 52)
        : sim.view === 'Wing'
          ? 64
          : 42
    // Shift the optical centre so the aircraft stays clear of the menu
    // without rotating or distorting the horizon.
    camera.clearViewOffset()
    if (sim.menu) {
      const width = camera.aspect * 1000
      const center = (portrait ? 0 : sim.menu === 'mode' ? 0.178 : 0.21) + (previewCessna ? 0.066 : 0)
      const top = portrait ? (planning ? 300 : 225) : planning ? (compact ? 215 : 120) : 0
      camera.setViewOffset(width, 1000, -width * center, top, width, 1000)
    }
    camera.updateProjectionMatrix()
    if (sim.shake && f.impact > 1)
      target.addScaledVector(
        new T.Vector3(Math.sin(f.elapsed * 56) * 0.25, Math.sin(f.elapsed * 79) * 0.46, 0),
        Math.min(0.55, f.impact * 0.045),
      )
    camTarget.copy(target)
    camera.lookAt(camTarget)
    if (sim.view === 'Wing') camera.rotateZ(-f.bank * rad)
  }
  function dispose() {
    cabin.dispose()
    lakes.dispose()
    shade.geometry.dispose()
    shade.material.dispose()
    flare.dispose()
    if (!Array.isArray(flare.material)) flare.material.dispose()
  }
  return { scene, tick, dispose, cabin }
}
function Scene() {
  const { scene, tick, dispose, cabin } = useMemo(build, [])
  const { gl, setDpr, invalidate } = useThree()
  const resolution = useMemo(() => ({ value: 1 }), [])
  useEffect(() => {
    sim.redraw = invalidate
    mouse(gl.domElement)
    invalidate()
    return dispose
  }, [gl, invalidate, dispose])
  useFrame(({ camera, scene: world }, dt) => {
    if (resolution.value !== sim.quality) {
      resolution.value = sim.quality
      setDpr(sim.quality)
    }
    tick(camera as T.PerspectiveCamera, Math.min(dt, 0.16))
    gl.render(world, camera)
    if (sim.view === 'Cockpit') cabin.render(gl, world)
    if (sim.flying) invalidate()
  }, 1)
  return <primitive object={scene} />
}
export function View() {
  return (
    <Canvas
      camera={{ near: 0.34, far: 49000, fov: 42 }}
      frameloop="demand"
      dpr={1}
      shadows="percentage"
      gl={{ antialias: true, alpha: false, powerPreference: 'high-performance' }}
      flat
    >
      <fogExp2 attach="fog" args={['#becfdf', 0.000139]} />
      <Scene />
    </Canvas>
  )
}
