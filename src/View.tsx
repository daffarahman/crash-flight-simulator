import { useEffect, useMemo } from 'react'
import { Canvas, useFrame, useThree } from '@react-three/fiber'
import * as T from 'three'
import { sim, mouse, pauseForInterruption } from './sim'
import { touchPortrait } from './pwa'
import { FrameBudget } from './frameBudget'
import { smoothCameraRoll } from './tilt'
import { landscape, environment, woods } from './terrain'
import { daylight, setDaylight, starField } from './daylight'
import { aircraftLights, groundLights } from './lights'
import { aircraftLayer, cockpit, pilotView } from './cockpit'
import { models, type Model } from './aircraft'
import { makePlane } from './plane'
import { airportTraffic, frenchAirports } from './airport'
import { mapPack } from './downloads'
import { samedan } from './samedan'
import { particles } from './effects'
import { sunFlare, vignette } from './lens'
import { water } from './water'
import { guidance } from './guidance'
import { MenuFlight, propellerBlur } from './menuFlight'
import { obstacles, stepTime } from './flight'
import { J, S, inEngadin, height, rad, clamp, smooth, type Field } from './world'

function build() {
  const scene = new T.Group(),
    fx = particles()
  scene.add(fx.mesh, fx.flash)
  const planes: Partial<Record<Model, ReturnType<typeof makePlane>>> = {}
  const cabins: Partial<Record<Model, ReturnType<typeof cockpit>>> = {}
  const pilot = pilotView()
  const parked: Partial<Record<Model, T.Mesh>> = {}
  const markers = guidance(),
    terrain = landscape(sim.images)
  const sky = environment(sim.images),
    stars = starField(),
    lights = aircraftLights(),
    shade = vignette(),
    flare = sunFlare(),
    sun = new T.DirectionalLight(0xffecd1, 2.05)
  const ambient = new T.HemisphereLight(0xd5e6ff, 0x968674, 1.7)
  sky.add(stars.stars)
  lights.points.layers.set(aircraftLayer)
  sun.castShadow = true
  Object.assign(sun.shadow.camera, { left: -64, right: 64, top: 64, bottom: -64, near: 1, far: 360 })
  sun.shadow.mapSize.set(1024, 1024)
  sun.shadow.bias = -0.00025
  sun.shadow.normalBias = 0.08
  sun.shadow.camera.layers.enable(aircraftLayer)
  sun.layers.enable(aircraftLayer)
  ambient.layers.enable(aircraftLayer)
  // Both regions register collision boxes. Clear them once, before either is built.
  obstacles.length = 0
  const fields = airportTraffic(parked, sim.geos, sim.images.sky)
  scene.add(sky, shade, flare, terrain.group, markers.group, fields.group, ambient, sun, sun.target)
  const ground = new Set<ReturnType<typeof groundLights>>()
  function addLights(group: T.Group, buildings?: Float32Array) {
    const lamps = groundLights(buildings)
    ground.add(lamps)
    group.add(lamps)
  }
  function buildFrance() {
    const group = new T.Group()
    const lakes = water(sim.images.sky)
    const forest = woods(sim.images)
    // The apron must be populated before the optional runway aircraft.
    fields.reset()
    group.add(lakes.group, forest, frenchAirports(fields.park))
    addLights(group)
    scene.add(group)
    return { group, forest, lakes }
  }
  let france: ReturnType<typeof buildFrance> | undefined
  let village: T.Group | undefined

  // Use the small photos already in the offline shell while choosing a map.
  const backdrops = new Map<Field, T.Texture>()
  function backdrop(field: Field, aspect: number) {
    let texture = backdrops.get(field)
    if (!texture) {
      texture = new T.TextureLoader().load('/preview-' + field.id + '.jpg', () => sim.redraw())
      texture.colorSpace = T.SRGBColorSpace
      backdrops.set(field, texture)
    }
    const image = texture.image as HTMLImageElement | null
    if (image) {
      const ratio = (aspect * image.height) / image.width
      texture.repeat.set(Math.min(1, ratio), Math.min(1, 1 / ratio))
      texture.offset.set((1 - texture.repeat.x) / 2, (1 - texture.repeat.y) / 2)
    }
    return texture
  }
  const preview = new MenuFlight()
  const propeller = propellerBlur()
  function preparePlanes(selected: Model) {
    for (const model of models) {
      const data = sim.geos[model]
      if (!data) continue
      let plane = planes[model]
      if (!plane) {
        planes[model] = plane = makePlane(data, sim.images.sky, model)
        parked[model] = plane.parkedMesh()
        if (model === '172') plane.group.add(propeller)
        scene.add(plane.group)
      }
      plane.group.visible = model === selected
      if (model === selected) cabins[model] ??= cockpit(model, plane, data.hull0)
    }
  }
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)')
  const fly = new T.Vector3(),
    camTarget = new T.Vector3()
  let accumulator = 0,
    tiltRoll = 0,
    lastId = -1,
    lastTime = 0,
    first = true
  function tick(world: T.Scene, camera: T.PerspectiveCamera, delta: number, quality: number) {
    const f = sim.f
    const field = sim.menu ? (sim.menuField ?? sim.departure.field) : inEngadin(f.p.x) ? S : J
    const loaded = mapPack(field).loaded
    const swiss = field === S
    world.background = loaded ? null : backdrop(field, camera.aspect)
    terrain.group.visible = fields.group.visible = sky.visible = flare.visible = loaded
    if (loaded && !swiss) france ??= buildFrance()
    if (loaded && swiss && !village) {
      village = samedan(sim.buildings!)
      addLights(village, sim.buildings)
      scene.add(village)
    }
    if (village) village.visible = swiss
    if (france) {
      france.group.visible = !swiss
      france.forest.visible = quality >= 1
    }
    const scale = f.spec.scale
    const fresh = lastId !== sim.resetId
    if (fresh) {
      lastId = sim.resetId
      fly.set(0, 0, 0)
      accumulator = 0
      preparePlanes(f.model)
      planes[f.model]!.group.add(lights.points)
      fields.reset(sim.runwayObstacle)
    }
    if (sim.flying) {
      accumulator += Math.min(0.16, delta)
      while (accumulator >= stepTime) {
        f.step(stepTime, fields.traffic)
        sim.normalFlight?.update(f)
        accumulator -= stepTime
        if (sim.normalFlight?.transition) {
          accumulator = 0
          sim.clock.setRunning(false)
          sim.dirty()
          break
        }
        if (f.limit) {
          sim.open('pause')
          break
        }
      }
    }
    lastTime += delta
    if (first) {
      first = false
      sim.ready = true
      sim.clock.setRunning(sim.flying)
      sim.dirty()
    }
    if (lastTime > 0.05) {
      sim.notify()
      lastTime = 0
    }
    // The map covers the scene, but audio and impact effects still follow the flight.
    if (sim.view === 'Map') {
      fx.update(camera)
      return
    }
    if (f.crashed && sim.view === 'Cockpit') sim.camera('Chase')
    const plane = planes[f.model]!
    const cabin = cabins[f.model]!
    const previewDelta = sim.menu && !sim.panel && !reducedMotion.matches ? delta : 0
    const previewTime = sim.menu ? preview.time + previewDelta : -1
    const inside = sim.view === 'Cockpit'
    const minutes = sim.localTime
    setDaylight(minutes, sim.menu ? undefined : f.p)
    for (const lamps of ground) lamps.visible = daylight.lamps.value > 0
    stars.update(minutes)
    lights.update(f, previewTime)
    plane.update(f, inside, previewTime)
    cabin.update(f, inside)
    propeller.visible = previewTime > 0 && f.model === '172'
    if (propeller.visible) propeller.rotation.z = previewTime * 18
    fields.update()
    const { sun: solar, keyDir, keyTint, fillTint, horizon } = daylight
    const direct = keyTint.value
    sun.color.setHex(0xffecd1).multiply(direct).multiply(direct)
    sun.intensity = 2.05 * daylight.exposureAtPlane.value
    ambient.color.setHex(0xd5e6ff).multiply(fillTint.value).multiply(fillTint.value)
    ambient.groundColor.setHex(0x968674).multiply(fillTint.value).multiply(fillTint.value)
    world.fog?.color.copy(horizon.value).convertSRGBToLinear()
    sun.castShadow = !sim.menu && f.agl < 95
    sun.shadow.intensity =
      0.53 * smooth(0, 0.09, keyDir.value.y) * (1 - smooth(72, 95, f.agl)) * daylight.exposureAtPlane.value
    tiltRoll = fresh || !sim.flying || f.crashed ? 0 : smoothCameraRoll(tiltRoll, f.touch.cameraRoll, delta)
    if (sim.menu) {
      camera.layers.enable(aircraftLayer)
      preview.update(
        f,
        plane.group,
        camera,
        sim.menu,
        previewDelta,
        window.innerHeight,
        field,
        sim.menuFrame,
        keyDir.value,
      )
    } else if (inside) {
      camera.layers.disable(aircraftLayer)
      fly.set(0, 0, 0)
      pilot.placeCamera(camera, f, sim.angle, sim.elevation, tiltRoll, sim.zoom, sim.shake, sim.hidden)
    } else {
      camera.layers.enable(aircraftLayer)
      exterior(camera, scale, delta)
    }
    if (loaded) terrain.update(plane.group.position)
    markers.update(sim.normalFlight, f.p, camera)
    if (!swiss) france?.lakes.update(f, camera, quality)
    fx.update(camera)
    sky.position.copy(camera.position)
    flare.visible = loaded && solar.value.y > 0
    flare.position.copy(camera.position).addScaledVector(solar.value, 40000)
    sun.position.copy(plane.group.position).addScaledVector(keyDir.value, 160)
    sun.target.position.copy(plane.group.position)
    if (inside) return pilot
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
    const distance =
      scale *
      (sim.view === 'Chase' ? 68 - sim.align * 7 : 61) *
      sim.zoom *
      (1 + spread * 0.38 + 0.12 * lift) *
      Math.max(1, 1.64 / camera.aspect)
    const offset = new T.Vector3(
      Math.sin(yaw) * Math.cos(high),
      Math.sin(high),
      Math.cos(yaw) * Math.cos(high),
    ).multiplyScalar(distance)
    const target = f.p.clone()
    target.y += scale * (1.05 + (f.crashed ? 1.25 : 0))
    if (sim.view === 'Orbit' || sim.align > 0) {
      target.x -= Math.cos(yaw) * 4.6 * scale * Math.sin(sim.angle * 2)
      target.z += Math.sin(yaw) * 4.6 * scale * Math.sin(sim.angle * 2)
    }
    if (sim.view === 'Wing') {
      const light = f.model === '172'
      camera.position.copy(f.at(light ? new T.Vector3(0.61, 0.32, -0.32) : new T.Vector3(2.37, 1, -5.1)))
      target.copy(f.at(light ? new T.Vector3(4.2, 0.65, 0.43) : new T.Vector3(18, -0.38, 3.1)))
      if (f.fbw) {
        camera.position.copy(f.at(new T.Vector3(2.17, 0.78, -5.8)))
        target.copy(f.at(new T.Vector3(11.2, -0.4, 1.7)))
      }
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
    if (sim.view === 'Wing' || sim.view === 'Flyby') {
      // These cameras have fixed positions, so zoom the lens instead of moving closer.
      const fov =
        sim.view === 'Wing' ? 64 : clamp((2600 * scale) / camera.position.distanceTo(target), 12, 52)
      camera.fov = (2 * Math.atan(Math.tan((fov * rad) / 2) * sim.zoom)) / rad
    } else camera.fov = 42
    camera.clearViewOffset()
    camera.updateProjectionMatrix()
    if (sim.shake && f.impact > 1)
      target.addScaledVector(
        new T.Vector3(Math.sin(f.elapsed * 56) * 0.25, Math.sin(f.elapsed * 79) * 0.46, 0),
        Math.min(0.55, f.impact * 0.045),
      )
    camTarget.copy(target)
    camera.lookAt(camTarget)
    const roll = tiltRoll + (sim.view === 'Wing' ? f.bank : 0)
    if (roll) camera.rotateZ(-roll * rad)
  }
  function dispose() {
    for (const obj of [sky, stars.stars, lights.points, ...ground]) {
      obj.geometry.dispose()
      obj.material.dispose()
    }
    terrain.dispose()
    propeller.geometry.dispose()
    propeller.material.dispose()
    for (const cabin of Object.values(cabins)) cabin.dispose()
    pilot.dispose()
    markers.dispose()
    france?.lakes.dispose()
    for (const texture of backdrops.values()) texture.dispose()
    shade.geometry.dispose()
    shade.material.dispose()
    flare.dispose()
    if (!Array.isArray(flare.material)) flare.material.dispose()
  }
  return { scene, tick, dispose, reducedMotion }
}
type ViewProps = { setLost: (value: boolean) => void }
function Scene({ setLost }: ViewProps) {
  const { scene, tick, dispose, reducedMotion } = useMemo(build, [])
  const { gl, setDpr, invalidate } = useThree()
  const budget = useMemo(() => new FrameBudget(), [])
  useEffect(() => {
    sim.redraw = invalidate
    mouse(gl.domElement)
    invalidate()
    const refresh = () => invalidate()
    const lost = (event: Event) => {
      event.preventDefault()
      pauseForInterruption()
      setLost(true)
    }
    const restored = () => {
      setLost(false)
      invalidate()
    }
    gl.domElement.addEventListener('webglcontextlost', lost)
    gl.domElement.addEventListener('webglcontextrestored', restored)
    reducedMotion.addEventListener('change', refresh)
    return () => {
      gl.domElement.removeEventListener('webglcontextlost', lost)
      gl.domElement.removeEventListener('webglcontextrestored', restored)
      reducedMotion.removeEventListener('change', refresh)
      dispose()
    }
  }, [gl, invalidate, dispose, reducedMotion, setLost])
  useFrame(({ camera, scene: world, viewport }, dt) => {
    if (document.hidden || touchPortrait.matches || gl.getContext().isContextLost()) return
    // The download invalidates the canvas when the new selection is verified.
    if (!sim.geos[sim.f.model]) return
    const moving = sim.flying || !!(sim.menu && !sim.panel && !reducedMotion.matches)
    const delta = budget.frame(dt, moving, sim.battery, sim.adaptive)
    if (!delta && moving && sim.ready) {
      invalidate()
      return
    }
    const quality = sim.adaptive ? budget.quality : sim.quality
    if (viewport.dpr !== quality) setDpr(quality)
    const cabin = tick(world, camera as T.PerspectiveCamera, Math.min(delta, 0.16), quality)
    if (sim.view !== 'Map') {
      gl.render(world, camera)
      cabin?.render(gl, world)
    }
    // Show the choices over the first flight frame, before any physics steps.
    if (!sim.menu && sim.controlPrompt === 'pending') {
      sim.controlPrompt = 'ready'
      sim.dirty()
    }
    // Keep the loading screen opaque through the first frame of the new map.
    if (sim.normalFlight?.transition === 'rendering') {
      sim.normalFlight.transition = 'ready'
      sim.dirty()
    }
    if (sim.flying || (sim.menu && !sim.panel && !reducedMotion.matches)) invalidate()
  }, 1)
  return <primitive object={scene} />
}
export function View({ setLost }: ViewProps) {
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
      <Scene setLost={setLost} />
    </Canvas>
  )
}
