import { useEffect, useMemo } from 'react'
import { Canvas, useFrame, useThree } from '@react-three/fiber'
import * as T from 'three'
import { sim, mouse } from './sim'
import { landscape, environment, woods, sunlight } from './terrain'
import { makePlane } from './plane'
import { airports } from './airport'
import { particles } from './effects'
import { water } from './water'
import { stepTime } from './flight'
import { height, rad, clamp } from './world'

function build() {
  const scene = new T.Group(),
    fx = particles()
  scene.add(fx.mesh, fx.flash)
  const plane = makePlane(sim.geos, sim.images.sky),
    lakes = water(sim.images.sky),
    terrain = landscape(sim.images)
  const sky = environment(sim.images),
    sun = new T.DirectionalLight(0xffecd1, 2.05)
  const ambient = new T.HemisphereLight(0xd5e6ff, 0x968674, 1.7)
  sun.castShadow = true
  Object.assign(sun.shadow.camera, { left: -64, right: 64, top: 64, bottom: -64, near: 1, far: 360 })
  sun.shadow.mapSize.set(1024, 1024)
  sun.shadow.bias = -0.00025
  sun.shadow.normalBias = 0.08
  const forest = woods(sim.images)
  scene.add(sky, terrain.group, lakes.group, forest, plane.group, airports(), ambient, sun, sun.target)
  const fly = new T.Vector3(),
    camTarget = new T.Vector3()
  let accumulator = 0,
    lastId = -1,
    lastTime = 0,
    first = true
  function tick(camera: T.PerspectiveCamera, delta: number) {
    const f = sim.f
    if (sim.flying) {
      accumulator += Math.min(0.16, delta)
      while (accumulator >= stepTime) {
        f.step()
        accumulator -= stepTime
        if (f.limit) {
          sim.running = false
          sim.open('flights')
          break
        }
      }
    }
    plane.update(f)
    forest.visible = sim.quality >= 1
    sun.castShadow = f.agl < 95
    terrain.update(f.p)
    const fresh = lastId !== sim.resetId
    if (fresh) {
      lastId = sim.resetId
      fly.set(0, 0, 0)
    }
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
    const high = sim.elevation + spread * 0.21
    const distance =
      (sim.view === 0 ? 68 - sim.align * 7 : 61) *
      sim.zoom *
      (1 + spread * 0.38) *
      Math.max(1, 1.64 / camera.aspect)
    const offset = new T.Vector3(
      Math.sin(yaw) * Math.cos(high),
      Math.sin(high),
      Math.cos(yaw) * Math.cos(high),
    ).multiplyScalar(distance)
    const target = f.p.clone()
    target.y += 1.05 + (f.crashed ? 1.25 : 0)
    if (sim.view === 1 || sim.align > 0) {
      target.x -= Math.cos(yaw) * 4.6 * Math.sin(sim.angle * 2)
      target.z += Math.sin(yaw) * 4.6 * Math.sin(sim.angle * 2)
    }
    if (sim.view === 2) {
      camera.position.copy(f.at(new T.Vector3(2.37, 1, -5.1)))
      target.copy(f.at(new T.Vector3(18, -0.38, 3.1)))
    } else if (sim.view === 3) {
      if (fly.lengthSq() === 0 || fly.distanceTo(f.p) > 750) {
        fly.copy(f.at(new T.Vector3(66, 5, -315)))
        fly.y = Math.max(fly.y, height(fly.x, fly.z) + 6)
      }
      camera.position.copy(fly)
    } else {
      fly.set(0, 0, 0)
      if (sim.view === 0 && !f.crashed)
        offset.y -= (1 - sim.align) * clamp(f.pitch * rad, -0.23, 0.12) * distance * 0.72
      camera.position.copy(target).add(offset)
    }
    camera.position.y = Math.max(height(camera.position.x, camera.position.z) + 1.7, camera.position.y)
    camera.fov =
      sim.view === 3
        ? clamp(2600 / (sim.zoom * camera.position.distanceTo(target)), 12, 52)
        : sim.view === 2
          ? 64
          : 42
    camera.updateProjectionMatrix()
    if (sim.shake && f.impact > 1)
      target.addScaledVector(
        new T.Vector3(Math.sin(f.elapsed * 56) * 0.25, Math.sin(f.elapsed * 79) * 0.46, 0),
        Math.min(0.55, f.impact * 0.045),
      )
    camTarget.copy(target)
    camera.lookAt(camTarget)
    if (sim.view === 2) camera.rotateZ(-f.bank * rad)
    lakes.update(f, camera, sim.quality)
    fx.update(camera)
    sky.position.copy(camera.position)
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
  return { scene, tick, dispose: lakes.dispose }
}
function Scene() {
  const { scene, tick, dispose } = useMemo(build, [])
  const { gl, setDpr, invalidate } = useThree()
  const resolution = useMemo(() => ({ value: 1 }), [])
  useEffect(() => {
    sim.redraw = invalidate
    mouse(gl.domElement)
    invalidate()
    return dispose
  }, [gl, invalidate, dispose])
  useFrame(({ camera }, dt) => {
    if (resolution.value !== sim.quality) {
      resolution.value = sim.quality
      setDpr(sim.quality)
    }
    tick(camera as T.PerspectiveCamera, Math.min(dt, 0.16))
    if (sim.flying) invalidate()
  })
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
