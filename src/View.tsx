import { useEffect, useMemo, useRef } from 'react'
import { Canvas, useFrame, useThree } from '@react-three/fiber'
import * as T from 'three'
import { sim, mouse, pauseForInterruption } from './sim'
import { touchPortrait } from './pwa'
import { FrameBudget } from './frameBudget'
import { smoothCameraRoll } from './tilt'
import { landscape, environment, menuValley, woods } from './terrain'
import { daylight, setDaylight, starField } from './daylight'
import { clouds } from './clouds'
import { aircraftLights, groundLights } from './lights'
import { aircraftLayer, cockpit, pilotView } from './cockpit'
import { models, type Model } from './aircraft'
import { makePlane } from './plane'
import { airportTraffic, frenchAirports, islandTerminals } from './airport'
import { samedan } from './samedan'
import { particles } from './effects'
import { sunFlare, vignette } from './lens'
import { water } from './water'
import { guidance } from './guidance'
import { aircraftFade, MenuFlight, propellerBlur } from './menuFlight'
import { obstacles, stepTime } from './flight'
import { regionKey, height, rad, clamp, smooth } from './world'

function build() {
  const scene = new T.Group(),
    fx = particles()
  scene.add(fx.mesh, fx.flash)
  const planes: Partial<Record<Model, ReturnType<typeof makePlane>>> = {}
  const cabins: Partial<Record<Model, ReturnType<typeof cockpit>>> = {}
  const pilot = pilotView()
  const parked: Partial<Record<Model, T.Mesh>> = {}
  const weather = clouds()
  const markers = guidance(),
    terrain = landscape(sim.images, weather.uniforms)
  const sky = environment(),
    stars = starField(),
    lights = aircraftLights(),
    shade = vignette(),
    flare = sunFlare(weather.sunlight),
    sun = new T.DirectionalLight(0xffecd1, 2.05)
  const ambient = new T.HemisphereLight(0xd5e6ff, 0x968674, 1.7)
  sky.add(stars.stars, weather.mesh)
  lights.points.layers.set(aircraftLayer)
  sun.castShadow = true
  Object.assign(sun.shadow.camera, { left: -64, right: 64, top: 64, bottom: -64, near: 1, far: 360 })
  sun.shadow.mapSize.set(1024, 1024)
  sun.shadow.bias = -0.00025
  sun.shadow.normalBias = 0.08
  sun.shadow.camera.layers.enable(aircraftLayer)
  sun.layers.enable(aircraftLayer)
  ambient.layers.enable(aircraftLayer)
  // Clear collision boxes once before building any region.
  obstacles.length = 0
  const fields = airportTraffic(parked, sim.geos)
  scene.add(sky, shade, flare, terrain.group, markers.group, fields.group, ambient, sun, sun.target)
  const ground = new Set<ReturnType<typeof groundLights>>()
  function addLights(group: T.Group, buildings?: Float32Array, ocean = false) {
    const lamps = groundLights(buildings, ocean)
    // Draw before the clouds so runway and town lights fade into mist.
    lamps.renderOrder = -91
    ground.add(lamps)
    group.add(lamps)
  }
  function buildFrance() {
    const group = new T.Group()
    const lakes = water()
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
  let ocean: ReturnType<typeof water> | undefined

  const valley = new T.Group()
  scene.add(valley)
  const preview = new MenuFlight()
  const fade = aircraftFade(aircraftLayer)
  const propeller = propellerBlur()
  function preparePlanes(selected: Model) {
    for (const model of models) {
      const data = sim.geos[model]
      if (!data) continue
      let plane = planes[model]
      if (sim.menu && model !== selected) {
        if (plane) plane.group.visible = false
        continue
      }
      if (!plane) {
        planes[model] = plane = makePlane(data, model)
        if (model === '172') plane.group.add(propeller)
        scene.add(plane.group)
      }
      if (!sim.menu) parked[model] ??= plane.parkedMesh()
      plane.group.visible = model === selected
      if (model === selected) cabins[model] ??= cockpit(model, plane)
    }
  }
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)')
  const fly = new T.Vector3(),
    replayFly = new T.Vector3(),
    camTarget = new T.Vector3()
  let accumulator = 0,
    tiltRoll = 0,
    lastId = -1,
    lastTime = 0
  function tick(
    world: T.Scene,
    camera: T.PerspectiveCamera,
    delta: number,
    quality: number,
    f: typeof sim.f,
  ) {
    const region = regionKey(f.p)
    const swiss = region === 'engadin'
    const canaries = !sim.menu && region === 'canaries'
    const french = !sim.menu && region === 'region'
    if (canaries && !ocean) {
      ocean = water(true)
      ocean.group.add(islandTerminals())
      addLights(ocean.group, undefined, true)
      scene.add(ocean.group)
    }
    if (ocean) ocean.group.visible = canaries
    valley.visible = !!sim.menu
    shade.visible = !sim.menu
    terrain.group.visible = fields.group.visible = !sim.menu
    if (french) france ??= buildFrance()
    if (!sim.menu && swiss && !village) {
      village = samedan(sim.buildings!)
      addLights(village, sim.buildings)
      scene.add(village)
    }
    if (village) village.visible = !sim.menu && swiss
    if (france) {
      france.group.visible = french
      france.forest.visible = quality >= 1
    }
    const scale = f.spec.scale
    const fresh = f === sim.f && lastId !== sim.resetId
    if (fresh) {
      lastId = sim.resetId
      fly.set(0, 0, 0)
      accumulator = 0
      preparePlanes(f.model)
      planes[f.model]!.group.add(lights.points)
      if (!sim.menu) {
        fade.release()
        fields.reset(sim.runwayObstacle)
      }
    }
    if (sim.flying) {
      accumulator += Math.min(0.16, delta)
      while (accumulator >= stepTime) {
        f.step(stepTime, fields.traffic)
        sim.normalFlight?.update(f)
        sim.recorder.record(f, fields.traffic, sim.localTime, sim.normalFlight)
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
    if (lastTime > 0.05) {
      sim.notify()
      lastTime = 0
    }
    // The map covers the scene, but audio and impact effects still follow the flight.
    if (sim.view === 'Map' && sim.panel !== 'weather') {
      fx.update(camera)
      return
    }
    if (f.crashed && sim.view === 'Cockpit') sim.camera('Chase')
    const plane = planes[f.model]!
    const cabin = cabins[f.model]!
    const previewDelta = sim.menu && !sim.panel && !reducedMotion.matches ? delta : 0
    const previewTime = sim.menu ? preview.time + previewDelta : -1
    const inside = sim.view === 'Cockpit'
    const minutes = sim.replay?.minutes ?? sim.localTime
    setDaylight(minutes, sim.menu ? undefined : f.p)
    weather.update(sim.menu ? previewTime : f.elapsed, !!sim.menu, sim.clouds)
    const sunlight = sim.menu ? 1 : weather.sunlight(f.p)
    daylight.exposureAtPlane.value *= 0.54 + 0.46 * sunlight
    for (const lamps of ground) lamps.visible = daylight.lamps.value > 0
    stars.update(minutes)
    lights.update(f, previewTime)
    plane.update(f, inside, previewTime)
    cabin.update(f, inside)
    propeller.visible = previewTime > 0 && f.model === '172'
    if (propeller.visible) propeller.rotation.z = previewTime * 18
    if (!sim.menu) fields.update(sim.replay?.traffic)
    const { sun: solar, keyDir, keyTint, fillTint, horizon } = daylight
    const direct = keyTint.value
    sun.color.setHex(0xffecd1).multiply(direct).multiply(direct)
    sun.intensity = 2.05 * daylight.exposureAtPlane.value
    ambient.color.setHex(0xd5e6ff).multiply(fillTint.value).multiply(fillTint.value)
    ambient.groundColor.setHex(0x968674).multiply(fillTint.value).multiply(fillTint.value)
    world.fog?.color.copy(horizon.value).convertSRGBToLinear()
    sun.castShadow = !sim.menu && f.agl < 95
    sun.shadow.intensity =
      0.53 *
      smooth(0, 0.09, keyDir.value.y) *
      (1 - smooth(72, 95, f.agl)) *
      daylight.exposureAtPlane.value *
      (0.18 + 0.82 * sunlight)
    tiltRoll = fresh || !sim.flying || f.crashed ? 0 : smoothCameraRoll(tiltRoll, f.touch.cameraRoll, delta)
    if (!sim.replay) replayFly.set(0, 0, 0)
    const flyPosition = sim.replay ? replayFly : fly
    if (sim.menu) {
      camera.layers.enable(aircraftLayer)
      preview.update(
        f,
        plane.group,
        camera,
        sim.menu,
        previewDelta,
        window.innerHeight,
        sim.menuFrame,
        keyDir.value,
        sim.weatherFrame && { ...sim.weatherFrame, clouds: sim.clouds },
      )
    } else if (inside) {
      camera.layers.disable(aircraftLayer)
      flyPosition.set(0, 0, 0)
      pilot.placeCamera(camera, f, sim.angle, sim.elevation, tiltRoll, sim.zoom, sim.shake)
    } else {
      camera.layers.enable(aircraftLayer)
      exterior(camera, scale, flyPosition)
    }
    if (!sim.menu) terrain.update(plane.group.position)
    markers.update(sim.displayedRoute, f.p, camera)
    if (canaries) ocean?.update(f, camera, quality, sim.replay)
    if (french) france?.lakes.update(f, camera, quality, sim.replay)
    fx.update(camera)
    sky.position.copy(camera.position)
    flare.visible = solar.value.y > 0
    flare.position.copy(camera.position).addScaledVector(solar.value, 40000)
    sun.position.copy(plane.group.position).addScaledVector(keyDir.value, 160)
    sun.target.position.copy(plane.group.position)
    if (inside) return pilot
  }
  function exterior(camera: T.PerspectiveCamera, scale: number, fly: T.Vector3) {
    const f = sim.displayedFlight
    const wreckTime = f.crashed ? Math.max(0, f.elapsed - f.frame.crashTime) : 0
    const spread = Math.min(1, wreckTime * 0.73) * Math.min(1, f.frame.damage * 1.8 + f.debris.length * 0.05)
    // Hold the original viewing direction as the wreck rolls underneath.
    const yaw = -(f.frame.headingAtImpact ?? f.hdg) * rad + sim.angle
    // See over the hangars behind the stands and keep taxi turns in view.
    const taxi =
      (sim.view === 'Chase' || sim.view === 'Orbit') &&
      (f.scenario.kind === 'Taxiway' || f.scenario.kind === 'Parking')
    const lift = taxi ? (1 - smooth(8, 28, f.ias)) * (1 - smooth(6, 16, f.agl)) : 0
    const high = sim.elevation + spread * 0.21 + 0.17 * lift
    const distance =
      scale * 68 * sim.zoom * (1 + spread * 0.38 + 0.12 * lift) * Math.max(1, 1.64 / camera.aspect)
    const offset = new T.Vector3(
      Math.sin(yaw) * Math.cos(high),
      Math.sin(high),
      Math.cos(yaw) * Math.cos(high),
    ).multiplyScalar(distance)
    const target = f.p.clone()
    target.y += scale * (1.05 + (f.crashed ? 1.25 : 0))
    if (sim.view === 'Orbit') {
      target.x -= Math.cos(yaw) * 4.6 * scale * Math.sin(sim.angle * 2)
      target.z += Math.sin(yaw) * 4.6 * scale * Math.sin(sim.angle * 2)
    }
    if (sim.view === 'Wing') {
      const light = f.model === '172'
      const jumbo = f.model === '747'
      camera.position.copy(
        f.at(
          light
            ? new T.Vector3(0.61, 0.32, -0.32)
            : jumbo
              ? new T.Vector3(3.45, 0.85, -13.7)
              : new T.Vector3(2.97, 0.79, -10.7),
        ),
      )
      target.copy(
        f.at(
          light
            ? new T.Vector3(4.2, 0.65, 0.43)
            : jumbo
              ? new T.Vector3(16, -1.3, -0.3)
              : new T.Vector3(16.2, -0.3, 1.8),
        ),
      )
    } else if (sim.view === 'Flyby') {
      if (fly.lengthSq() === 0 || fly.distanceTo(f.p) > 750 * scale) {
        fly.copy(f.at(new T.Vector3(66, 5, -315).multiplyScalar(scale)))
        fly.y = Math.max(fly.y, height(fly.x, fly.z) + 6 * scale)
      }
      camera.position.copy(fly)
    } else {
      fly.set(0, 0, 0)
      if (!f.crashed)
        offset.y -= Math.max(0, Math.cos(sim.angle)) * clamp(f.pitch * rad, -0.23, 0.12) * distance * 0.72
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
    weather.dispose()
    fade.dispose()
    propeller.geometry.dispose()
    propeller.material.dispose()
    for (const cabin of Object.values(cabins)) cabin.dispose()
    pilot.dispose()
    markers.dispose()
    france?.lakes.dispose()
    ocean?.dispose()
    shade.geometry.dispose()
    shade.material.dispose()
    flare.dispose()
    if (!Array.isArray(flare.material)) flare.material.dispose()
  }
  return { scene, valley, tick, dispose, reducedMotion, preview, fade }
}
type ViewProps = { setLost: (value: boolean) => void }
function Scene({ setLost }: ViewProps) {
  const { scene, valley, tick, dispose, reducedMotion, preview, fade } = useMemo(build, [])
  const covered = useRef(false)
  const { gl, setDpr, invalidate } = useThree()
  const budget = useMemo(() => new FrameBudget(), [])
  useEffect(() => {
    let active = true
    let terrain: Awaited<ReturnType<typeof menuValley>> | undefined
    // If the menu assets are unavailable, the aircraft and sky still work.
    void menuValley()
      .then((result) => {
        if (!active) return result.dispose()
        terrain = result
        valley.add(result.mesh)
      })
      .catch(() => {})
      .finally(() => {
        if (!active) return
        sim.loadingValley = false
        sim.dirty()
      })
    return () => {
      active = false
      if (terrain) valley.remove(terrain.mesh)
      terrain?.dispose()
    }
  }, [valley])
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
  useFrame(({ camera, scene: world, viewport, size }, dt) => {
    if (document.hidden || touchPortrait.matches || gl.getContext().isContextLost()) return
    // Give the loading screen a paint before building the airport and uploading textures.
    if (!sim.menu && !sim.ready && !covered.current) {
      covered.current = true
      invalidate()
      return
    }
    const animatePreview = !!(sim.menu && !sim.panel && !reducedMotion.matches)
    const moving = sim.flying || !!sim.replay?.playing || animatePreview
    const delta = budget.frame(dt, moving, sim.battery, sim.adaptive)
    if (!delta && moving && sim.ready) {
      invalidate()
      return
    }
    if (sim.replay?.playing) {
      sim.replay.advance(Math.min(delta, 0.16))
      if (!sim.replay.playing) sim.dirty()
    }
    const f = preview.select(sim.geos[sim.f.model] ? sim.displayedFlight : undefined, delta, animatePreview)
    if (!f) return
    const quality = sim.adaptive ? budget.quality : sim.quality
    if (viewport.dpr !== quality) setDpr(quality)
    const cabin = tick(world, camera as T.PerspectiveCamera, Math.min(delta, 0.16), quality, f)
    if (sim.view !== 'Map' || sim.panel === 'weather') {
      if (preview.opacity < 1) fade.render(gl, world, camera, preview.opacity)
      else gl.render(world, camera)
      cabin?.render(gl, world)
      // The exterior HUD uses the player silhouette left in the stencil buffer.
      if (sim.panel !== 'weather')
        sim.drawHud?.(cabin?.camera ?? (camera as T.PerspectiveCamera), size.width, size.height, gl)
    }
    if (!sim.ready) {
      covered.current = false
      sim.ready = true
      sim.clock.setRunning(sim.flying)
      sim.dirty()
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
    if (sim.flying || sim.replay?.playing || animatePreview) invalidate()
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
      gl={{ antialias: true, alpha: false, stencil: true, powerPreference: 'high-performance' }}
      flat
    >
      <fogExp2 attach="fog" args={['#becfdf', 0.000139]} />
      <Scene setLost={setLost} />
    </Canvas>
  )
}
