import { strict as assert } from 'node:assert'
import { readFileSync } from 'node:fs'
import { loadCanaries, atlantic } from '../src/canaries.ts'
import { Flight, stepTime } from '../src/flight.ts'
import { testFlightDamage } from './flight-damage.ts'
import { testShell } from './shell-test.ts'
import { testJet } from './ambus-test.ts'
import { airborne, finalApproach, groundStarts, positions, startsAt } from '../src/starts.ts'
import { MenuFlight } from '../src/menuFlight.ts'
import { FollowCamera } from '../src/followCamera.ts'
import { FrameBudget } from '../src/frameBudget.ts'
import { flightPath, flightPathTarget } from '../src/exteriorHud.ts'
import { smoothCameraRoll, TiltStick } from '../src/tilt.ts'
import { NormalFlight } from '../src/normalFlight.ts'
import { placeGates } from '../src/guidance.ts'
import { planRoute } from '../src/routes.ts'
import { pauseForInterruption, sim } from '../src/sim.ts'
import { FlightRecorder, sampleTime } from '../src/replay.ts'
import { clockText, FlightClock } from '../src/time.ts'
import { favoritePlane, flightDuration, PlayerStats } from '../src/stats.ts'
import { daylight, setDaylight } from '../src/daylight.ts'
import { clouds } from '../src/clouds.ts'
import { adjustClouds, altitudeStep, cloudCeiling, defaultClouds, readClouds } from '../src/weather.ts'
import { aircraftLights } from '../src/lights.ts'
import { makePlane, parseParts } from '../src/plane.ts'
import { wells } from '../src/cockpit/zezna.ts'
import { aircraft, aircraftFile, models, type Model } from '../src/aircraft.ts'
import { airportTraffic } from '../src/airport.ts'
import {
  loadLand,
  loadDEM,
  loadEngadin,
  B,
  J,
  S,
  engadinX,
  fields,
  canaryFields,
  regionKey,
  parallel,
  boundary,
  nearest,
  height,
  rad,
  runwaySurface,
  surfaceAt,
  waterAt,
  waveHeight,
  lakes,
} from '../src/world.ts'
import { obstacles } from '../src/structure.ts'
import {
  Box3,
  DoubleSide,
  Euler,
  Group,
  InstancedMesh,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  PerspectiveCamera,
  PlaneGeometry,
  Raycaster,
  ReplaceStencilOp,
  Vector3,
  Vector4,
} from 'three'

// The editor GLBs and the downloaded packs share the same aircraft names.
for (const model of models) {
  const file = aircraftFile(model)
  const glb = readFileSync('models/' + file + '.glb')
  const doc = JSON.parse(glb.toString('utf8', 20, 20 + glb.readUInt32LE(12)))
  assert.equal(doc.asset.extras.title, aircraft[model].name)
  assert.equal(doc.scenes[doc.scene].name, aircraft[model].name)
  assert(!doc.images && !doc.textures)
  assert.equal(doc.materials.length, 1)
  const material = doc.materials[0].pbrMetallicRoughness
  assert.deepEqual(material.baseColorFactor, [1, 1, 1, 1])
  assert.equal(material.metallicFactor, 0)
  assert.equal(material.roughnessFactor, 1)
  for (const mesh of doc.meshes) {
    for (const primitive of mesh.primitives) assert.equal(primitive.material, 0)
  }
}

function aircraftMesh(model: Model) {
  const file = 'public/' + aircraftFile(model)
  return parseParts(JSON.parse(readFileSync(file + '.json', 'utf8')), readFileSync(file + '.bin').buffer)
}

loadDEM(readFileSync('public/alps.bin').buffer)
loadLand(readFileSync('public/land.bin').buffer)
loadEngadin(readFileSync('public/engadin.bin').buffer)
loadCanaries(readFileSync('public/canaries.bin').buffer)
assert.equal(canaryFields.length, 9)
for (const f of [...canaryFields, parallel]) {
  assert(boundary(f.x, f.z) > 60000)
  assert.equal(nearest(f.x, f.z), f)
}
assert(height(-81100, 271500) > 3650, 'Teide massif')
for (const [x, z] of [
  [-260000, 320000],
  [-15000, 272000],
  [275000, 210000],
  [0, 367000],
]) {
  assert.equal(surfaceAt(x, z), 'water')
  assert.equal(waterAt(x, z), atlantic)
  assert.equal(height(x, z), 0)
  assert.equal(height(x, z, 23), waveHeight(x, z, 23))
}
assert.equal(boundary(atlantic.x, 300000), 0)
testFlightDamage()
for (const model of models) if (model !== '172') testJet(model)
for (const hz of [60, 90, 120, 144]) {
  const budget = new FrameBudget()
  let elapsed = 0,
    draws = 0
  for (let i = 0; i < hz * 10; i++) {
    const dt = budget.frame(1 / hz, true, true, false)
    if (dt) draws++
    elapsed += dt
  }
  assert.equal(draws, 300)
  assert(Math.abs(elapsed - 10) < 1e-6)
}
{
  const budget = new FrameBudget()
  for (let i = 0; i < 200; i++) budget.frame(1 / 20, true, false, true)
  assert.equal(budget.quality, 0.6)
  for (let i = 0; i < 1000; i++) budget.frame(1 / 60, true, false, true)
  assert.equal(budget.quality, 1)
}
console.log('Battery saver timing and adaptive resolution passed')
const clock = new FlightClock()
clock.setRunning(true, 0)
assert.equal(clockText(clock.minutes(0, 180_000), true), '00:03:00')
assert.equal(clockText(clock.minutes(0, 3_600_000)), '01:00')
assert.equal(clockText(clock.minutes(1439, 59_999), true), '23:59:59')
assert.equal(clockText(clock.minutes(1439, 60_000), true), '00:00:00')
assert.equal(clock.minutes(773, 86_400_000), 773)
clock.setRunning(false, 30_000)
clock.setRunning(false, 32_000)
assert.equal(clockText(clock.minutes(1439, 500_000), true), '23:59:30')
clock.setRunning(true, 500_000)
assert.equal(clockText(clock.minutes(1439, 530_000), true), '00:00:00')
clock.reset()
assert.equal(clock.minutes(1439, 530_000), 1439)
for (let minute = 0; minute < 1440; minute++) {
  setDaylight(minute)
  const { sun, keyDir, lamps } = daylight
  assert(Math.abs(sun.value.length() - 1) < 1e-6)
  assert(keyDir.value.y >= 0)
  if (minute === 360) assert(sun.value.x > 0.99)
  if (minute === 1080) assert(sun.value.x < -0.99)
  if (minute === 720) assert(sun.value.y > 0.65 && !lamps.value)
  if (!minute) assert(sun.value.y < -0.65 && lamps.value === 1)
}
{
  const custom = { density: 72, base: 800, top: 2100 }
  assert.deepEqual(readClouds(custom), custom)
  assert.deepEqual(readClouds(), defaultClouds)
  for (const [base, top] of [
    [0, 0],
    [5000, 3000],
    [-100, 500],
    [100, 13000],
    [100, 150],
    [NaN, 700],
  ])
    assert.deepEqual(readClouds({ density: 101, base, top }), defaultClouds)
  assert.deepEqual(adjustClouds(custom, 'base', cloudCeiling - altitudeStep), {
    density: 72,
    base: cloudCeiling - altitudeStep,
    top: cloudCeiling,
  })
  assert.deepEqual(adjustClouds(custom, 'top', altitudeStep), { density: 72, base: 0, top: altitudeStep })
  const layer = clouds()
  setDaylight(870)
  const sample = (seconds: number, settings = defaultClouds, altitude = 3200) => {
    layer.update(seconds, false, settings)
    return Array.from({ length: 96 }, (_, i) => layer.sunlight(new Vector3(i * 250 - 12000, altitude, 0)))
  }
  const initial = sample(0)
  assert.ok(initial.every((light) => light >= 0 && light <= 1))
  assert.ok(Math.min(...initial) < 0.1 && Math.max(...initial) === 1)
  assert.equal(layer.sunlight(new Vector3(0, 5100, 0)), 1)
  const drifted = sample(180)
  assert.notDeepEqual(drifted, initial)
  assert.deepEqual(sample(180), drifted)
  assert.deepEqual(sample(0), initial)
  const field = layer.uniforms.field.value
  assert(sample(0, { ...defaultClouds, density: 0 }).every((light) => light === 1))
  assert(!layer.mesh.visible)
  const sparse = sample(0, { ...defaultClouds, density: 25 })
  const dense = sample(0, { ...defaultClouds, density: 100 })
  assert(layer.mesh.visible)
  assert(sparse.every((light, i) => light >= initial[i] && initial[i] >= dense[i]))
  assert(sparse.some((light, i) => light > initial[i]))
  assert(dense.every((light) => light < 0.1))
  assert(sample(0, custom).every((light) => light === 1))
  const higher = sample(0, { ...defaultClouds, base: 5000, top: 7000 }, 5200)
  assert(higher.every((light, i) => Math.abs(light - initial[i]) < 1e-10))
  const thin = sample(0, { density: 100, base: 5100, top: 5200 })
  assert(thin.every((light) => light > 0 && light < 1))
  assert.equal(layer.uniforms.field.value, field)
  assert.equal(layer.uniforms.cloudBase.value, 5100)
  assert.equal(layer.uniforms.cloudTop.value, 5200)
  layer.dispose()
  console.log('Cloud settings, altitude limits, lighting, drift, pause and reset passed')
}
setDaylight(0)
const lights = aircraftLights()
for (const model of models) {
  const plane = new Flight(model)
  plane.reset(startsAt(S, 'Runway')[0])
  lights.update(plane, -1)
  assert.equal(daylight.beamPower.value, 1)
  assert(Math.abs(daylight.beamAxis.value.length() - 1) < 1e-6)
  plane.crashed = true
  lights.update(plane, -1)
  assert.equal(daylight.beamPower.value, 0)
  assert(!lights.points.visible)
}
console.log('Local solar time, midnight rollover, sun path and aircraft lights passed')
const f = new Flight()
for (const model of models) {
  f.reset(airborne[0], model)
  const origin = f.p.clone()
  const attitude = f.q.clone()
  const preview = new MenuFlight()
  const plane = new Group()
  const camera = new PerspectiveCamera(42, 16 / 9)
  preview.update(f, plane, camera, 'mode', 0, 720)
  assert(plane.position.distanceTo(S.at(3400, 280, 1870)) < 1, 'menu preview starts over Samedan')
  const firstView = camera.position.clone().sub(plane.position)
  for (let i = 0; i < 120; i++) preview.update(f, plane, camera, 'mode', 1 / 30, 720)
  assert(plane.position.distanceTo(origin) > 100)
  assert(camera.position.clone().sub(plane.position).distanceTo(firstView) > 1)
  const frozen = camera.position.clone()
  preview.update(f, plane, camera, 'landing', 0, 720)
  assert(camera.position.equals(frozen))
  // The weather sheet and camera share a reversible transition even though the orbit is paused.
  const weatherView = (progress: number) => {
    preview.update(f, plane, camera, 'route', 0, 720, { top: 100, height: 520 }, undefined, {
      height: 460,
      progress,
      clouds: defaultClouds,
    })
    return camera.view!.offsetY
  }
  const resting = weatherView(0)
  const halfway = weatherView(0.5)
  const raised = weatherView(1)
  assert(resting < halfway && halfway < raised)
  assert.equal(weatherView(0.5), halfway)
  assert.equal(weatherView(0), resting)
  assert(camera.position.equals(frozen))
  // Leave the menu open for a complete orbit, including on the slower Zezna.
  for (let second = 0; second < 750; second++) {
    preview.update(f, plane, camera, 'route', 1, 720)
    const { x, y, z } = plane.position
    assert(Math.max(Math.abs(x - engadinX), Math.abs(z - 4500)) < 10000, 'keep 8 km of terrain in view')
    assert(y - height(x, z) > 200, 'menu orbit must clear the ridgelines')
  }
  assert(f.p.equals(origin) && f.q.equals(attitude) && f.elapsed === 0)
}
console.log('Menu camera tracks all aircraft without advancing flight physics')

{
  const camera = new PerspectiveCamera(42, 16 / 9)
  const target = new Vector3()
  const chase = { angle: 0, elevation: 0.165, zoom: 1 }
  const f = new Flight('172')
  const rig = new FollowCamera()
  const place = (aim = chase, dt = 1 / 60, reduced = false) => {
    rig.place(camera, target, f, aim, dt, reduced, 768)
    return camera.position.clone().sub(target)
  }
  f.hdg = 359
  const initial = place()
  f.hdg = 1
  f.bank = 35
  f.pitch = 8
  f.elapsed += 0.05
  f.p.set(1000, 200, -800)
  const turn = place()
  assert(turn.x > 0 && turn.x < initial.x, 'trail the turn across north on the short arc')
  assert(turn.y < initial.y && Math.abs(turn.length() - initial.length()) < 1e-8)
  assert(rig.roll > 0 && rig.roll < 5 * rad)
  for (let i = 0; i < 30; i++) {
    f.elapsed += 1 / 60
    place()
  }
  assert(place().y < turn.y)
  assert(rig.roll > 5 * rad && rig.roll < 10 * rad, 'follow only part of a sustained bank')
  f.elapsed = 0
  f.hdg = f.bank = f.pitch = 0
  const home = place()
  assert(Math.abs(home.x) < 1e-10 && rig.roll === 0, 'cut when rewinding a replay')

  // A paused replay still responds to the pointer. Use wall time for the
  // return and take the short arc even after several complete revolutions.
  const orbit = { ...chase, angle: 4 * Math.PI + 0.9, elevation: 0.32 }
  const halfway = (hz: number) => {
    rig.reset()
    place(orbit)
    rig.recenter()
    let arm = home
    for (let i = 0; i < hz * 0.4; i++) arm = place(chase, 1 / hz)
    assert(rig.moving && arm.x > 0 && arm.x < arm.z)
    return arm
  }
  const mid = halfway(30)
  assert(mid.distanceTo(halfway(120)) < 1e-8)
  const caught = { ...chase }
  rig.interrupt(caught)
  assert(place(caught).distanceTo(mid) < 1e-8, 'drag can interrupt a return without jumping')
  rig.recenter()
  for (let i = 0; i < 60; i++) place()
  assert(!rig.moving && place().distanceTo(home) < 1e-8)
  const zoomed = { ...orbit, zoom: 2 }
  const first = place(zoomed)
  assert(rig.moving && first.length() > home.length())
  assert(place(zoomed, 1 / 60, true).length() > first.length() && !rig.moving)

  for (const model of models) {
    f.reset(airborne[2], model)
    for (const [angle, elevation] of [
      [0, chase.elevation],
      [0.93, 0.132],
      [0, 0.6],
      [Math.PI, 0.4],
    ]) {
      rig.reset()
      place({ angle, elevation, zoom: 1 })
      camera.updateProjectionMatrix()
      camera.lookAt(target)
      camera.rotateZ(-rig.roll)
      camera.rotateX(rig.lookUp)
      camera.updateMatrixWorld()
      const centre = f.p.clone().project(camera)
      assert(centre.y < 0, 'frame the aircraft below centre')
      for (const part of f.frame.rig.parts) {
        for (const probe of part.probes) {
          const p = f.at(probe.offset.clone().add(part.center)).project(camera)
          assert(Math.max(Math.abs(p.x), Math.abs(p.y)) < 1, model + ' ' + part.id + ' in frame')
        }
      }
    }
  }
}
console.log('Chase damping, orbit, zoom, replay and reduced motion passed')

{
  const preview = new MenuFlight()
  const trainer = new Flight('172')
  const jet = new Flight('330')
  const jumbo = new Flight('747')
  const frame = (ready?: Flight) => preview.select(ready, 1 / 30, true)
  assert.equal(frame(), undefined)
  assert.equal(frame(trainer), trainer)
  assert.equal(frame(), trainer, 'keep the previous model visible during downloads')
  assert.equal(preview.opacity, 1)
  assert.equal(frame(jet), trainer)
  const fading = preview.opacity
  assert(fading < 1 && fading > 0)
  assert.equal(frame(trainer), trainer)
  assert(preview.opacity > fading, 'reselecting the current aircraft reverses the fade')
  assert.equal(frame(jet), trainer)
  for (let i = 0; i < 4; i++) assert.equal(frame(jumbo), trainer)
  assert.equal(frame(jumbo), jumbo, 'only the latest selection is shown')
  assert.equal(preview.opacity, 0, 'swap while invisible')
  assert.equal(frame(jumbo), jumbo)
  assert(preview.opacity > 0 && preview.opacity < 1)
  for (let i = 0; i < 8; i++) frame(jumbo)
  assert.equal(preview.opacity, 1)
  assert.equal(frame(jet), jumbo)
  assert.equal(preview.select(jet, 0, false), jet, 'no transition in flight or with reduced motion')
  assert.equal(preview.opacity, 1)
}

{
  const target = new Vector3()
  const plane = new Flight('330')
  for (const runway of groundStarts.filter((start) => start.kind === 'Runway')) {
    plane.reset(runway)
    assert.equal(flightPathTarget(plane, target), false)
    plane.reset(finalApproach(runway))
    assert(flightPathTarget(plane, target))
    const { field } = runway
    const d = field.along(target.x, target.z)
    assert(d > 0 && d < field.length)
    assert(Math.abs(field.across(target.x, target.z)) < 0.01)
    assert(Math.abs(target.y - height(target.x, target.z)) < 0.02)
  }
  // Changing cameras must keep the birdie on the same part of the runway.
  const camera = new PerspectiveCamera(42, 16 / 9, 0.34, 49000)
  for (const angle of [-0.28, 0, 0.28]) {
    camera.position.copy(plane.at(new Vector3(Math.sin(angle) * 68, 10, Math.cos(angle) * 68)))
    camera.lookAt(plane.p)
    camera.rotateZ(-0.12)
    camera.updateMatrixWorld()
    const marker = flightPath(plane, camera)
    assert(marker && marker.clone().unproject(camera).distanceTo(target) < 0.001)
  }
  camera.rotateY(Math.PI)
  camera.updateMatrixWorld()
  assert.equal(flightPath(plane, camera), undefined)
  plane.v.y *= 2
  const steep = new Vector3()
  assert(flightPathTarget(plane, steep))
  assert(steep.distanceTo(plane.p) < target.distanceTo(plane.p))
  plane.crashed = true
  assert.equal(flightPathTarget(plane, target), false)
}
console.log('Runway intercepts, camera-independent flight path passed')

assert.deepEqual(
  airborne.map((start) => start.kind),
  ['cruise', 'water', 'cruise', 'cruise'],
)
for (const model of models) {
  f.reset(airborne[3], model)
  assert(!f.limit && f.agl > 1000 && waterAt(f.p.x, f.p.z))
  run(20)
  assert(!f.crashed && f.agl > 600)
}
assert.equal(nearest(engadinX, 0), S)
assert.equal(boundary(engadinX, 0), 30720)
assert(height(engadinX + 8000, 0) > 2000)
assert(Math.abs(S.elevation(0) - S.elevation(S.length) - 8.6) < 0.3)
assert.equal(surfaceAt(engadinX - 2760, 4500), 'water')
for (const model of models) {
  f.reset(airborne[2], model)
  assert(!f.limit && f.agl > 600 && nearest(f.p.x, f.p.z) === S)
  run(20)
  assert(!f.crashed && f.agl > 400)
}
console.log('Engadin terrain, lake, boundary and airborne starts passed')
function testGuestFlights() {
  const [south, north] = startsAt(S, 'Runway')
  const french = startsAt(B, 'Runway')[0]
  assert.equal(sim.signedIn, false)
  sim.preview('330')
  sim.selectDeparture(J)
  assert.equal(sim.f.model, '172')
  assert.equal(sim.departure.field, S)
  assert.equal(sim.route.destination, S)
  const circuit = planRoute(south, north)
  const crossing = planRoute(south, french)
  const forbidden = [
    ...airborne.filter((s) => s.field !== S),
    ...groundStarts.filter((s) => s.field !== S),
    finalApproach(french),
    crossing,
    planRoute(french, north),
    planRoute(french, french),
    { ...circuit, gates: crossing.gates },
  ]
  for (const start of forbidden) sim.launch(start)
  sim.reset(south, '330')
  sim.launch(south, '330')
  assert.equal(sim.resetId, 0)
  assert.equal(sim.menu, 'mode')
  sim.startMinutes = 1439
  for (const start of [
    ...groundStarts.filter((s) => s.field === S),
    finalApproach(north),
    airborne[2],
    circuit,
  ]) {
    sim.launch(start)
    assert.equal(sim.menu, '')
    assert.equal(sim.localTime, 1439)
    sim.clock.setRunning(true, 0)
    sim.clock.setRunning(false, 3_600_000)
    assert.equal(clockText(sim.localTime), '00:59')
    assert.equal(sim.f.scenario, 'gates' in start ? start.start : start)
    sim.restart()
    assert.equal(sim.localTime, 1439)
    assert.equal(sim.f.model, '172')
    assert.equal(sim.f.scenario.field, S)
    sim.mainMenu()
  }
  const player = { id: 'test', displayName: 'Pilot' }
  sim.setPlayer(player)
  sim.launch(crossing)
  assert.equal(sim.normalFlight?.route, crossing)
  sim.setPlayer(null)
  assert.equal(sim.normalFlight, undefined)
  assert.equal(sim.menu, 'mode')
  assert.equal(sim.route.destination, S)
  assert.equal(sim.f.model, '172')
}
testGuestFlights()
console.log('Guest Zezna, Samedan starts, circuit, transfer restrictions and session changes passed')
sim.setPlayer({ id: 'test', displayName: 'Pilot' })
sim.launch(airborne[1])
assert.equal(sim.view, 'Chase')
for (const view of ['Cockpit', 'Wing', 'Flyby', 'Map', 'Orbit', 'Chase']) {
  sim.action('KeyC')
  assert.equal(sim.view, view)
}
sim.camera('Flyby')
sim.zoom = 1.25
sim.action('KeyC')
assert.equal(sim.view, 'Map')
sim.action('KeyM')
assert.equal(sim.view, 'Flyby')
assert.equal(sim.zoom, 1.25)
sim.camera('Chase')
console.log('Camera cycle and map shortcut passed')
sim.f.limit = true
sim.open('pause')
sim.open('settings')
sim.open('weather')
assert.equal(sim.panel, 'settings')
sim.close()
sim.close()
sim.start()
assert.equal(sim.panel, 'pause')
sim.action('KeyR')
assert.equal(sim.panel, 'reset')
sim.close()
assert.equal(sim.panel, 'pause')
sim.restart()
assert.equal(sim.panel, undefined)
assert(sim.f.scenario === airborne[1] && !sim.f.limit)
console.log('Scenery boundary holds the pause until the selected scenario is reset')

{
  const live = sim.f
  const start = live.p.clone()
  for (let i = 1; i <= 31 / stepTime + 1; i++) {
    live.elapsed = i * stepTime
    live.p.x = start.x + live.elapsed * 90
    live.flaps = live.elapsed
    sim.recorder.record(live, [], live.elapsed)
  }
  sim.camera('Orbit')
  sim.zoom = 1.7
  sim.open('pause')
  sim.openReplay()
  const replay = sim.replay!
  assert.equal(replay.duration, 30)
  assert(!sim.flying && replay.playing)
  const x = live.p.x
  const flap = live.flapTarget
  assert(Math.abs(replay.flight.p.x - (x - 2700)) < 1e-6)
  replay.seek(15.12)
  assert(!replay.playing)
  assert(Math.abs(replay.flight.p.x - (x - 14.88 * 90)) < 1e-6)
  assert(Math.abs(replay.flight.flaps - live.elapsed + 14.88) < 1e-6)
  sim.action('KeyF')
  sim.action('KeyR')
  sim.action('KeyC')
  sim.action('End')
  assert(replay.flight.p.equals(live.p))
  sim.action('Space')
  replay.speed = 0.25
  replay.advance(1)
  assert.equal(replay.position, 0.25)
  pauseForInterruption()
  replay.advance(1)
  assert.equal(replay.position, 0.25)
  sim.action('Comma')
  assert.equal(replay.position, 0.25 - sampleTime)
  sim.action('Escape')
  assert.equal(sim.panel, 'pause')
  assert.equal(sim.view, 'Orbit')
  assert.equal(sim.zoom, 1.7)
  assert.equal(sim.f, live)
  assert.equal(live.p.x, x)
  assert.equal(live.flapTarget, flap)
  sim.restart()
  sim.open('pause')
  sim.openReplay()
  assert.equal(sim.replay, undefined)
  sim.close()
}
console.log('Rolling replay, scrubbing, interruption, input isolation and camera restoration passed')

{
  const trip = new NormalFlight(planRoute(startsAt(S, 'Runway')[0], startsAt(B, 'Runway')[0]))
  trip.captured = trip.route.gates.findIndex((gate) => gate.entry)
  const gate = trip.next!
  const live = new Flight('172')
  live.p.copy(gate.position)
  trip.update(live)
  const recording = new FlightRecorder()
  recording.record(live, [], 1439, trip)
  trip.enterMap(live)
  trip.transition = undefined
  live.elapsed = sampleTime
  live.fx(live.p, 'smoke')
  recording.recordEffects(live)
  live.effects.length = 0
  const replay = recording.playback(live, 0, trip)!
  replay.seek(sampleTime / 2)
  assert(replay.flight.p.equals(gate.position) && replay.route?.next === gate)
  assert.equal(replay.effectsSince(0).length, 0)
  replay.seek(sampleTime)
  assert(replay.flight.p.equals(gate.entry!) && replay.route?.captured === trip.captured)
  assert.equal(replay.effectsSince(0)[0].events[0].kind, 'smoke')
  replay.seek(0)
  assert.equal(replay.effectsSince(0).length, 0)
  assert.equal(replay.minutes, 1439)
  assert(live.p.equals(gate.entry!) && trip.next !== gate)
}

const ambus = aircraftMesh('330')
const jetPlane = makePlane(ambus, '330')
testShell(ambus)
jetPlane.group.traverse((part) => {
  if (!(part instanceof Mesh)) return
  assert(part.material.stencilWrite)
  assert.equal(part.material.stencilRef, 1)
  assert.equal(part.material.stencilZPass, ReplaceStencilOp)
})
function checkGear(extended: boolean) {
  jetPlane.update(f)
  const legs = jetPlane.group.children.filter((o) => o instanceof Group)
  assert.equal(legs.length, 3)
  for (const [i, leg] of legs.entries()) {
    assert.equal(leg.visible, extended)
    const truck = leg.children.find((o) => o instanceof Group)!
    assert.equal(truck.children.length, i ? 2 : 1)
  }
}
function run(seconds: number, control = () => {}) {
  for (let j = 0; j < Math.round(seconds / stepTime); j++) {
    control()
    f.step()
    assert(Number.isFinite(f.p.length() + f.w.length() + f.v.length()))
    assert(Math.abs(f.q.length() - 1) < 0.000001)
  }
}
for (const field of [...fields, parallel])
  for (const d of [0, 65, 156, 410, field.length]) {
    const p = field.at(d)
    assert(Math.abs(height(p.x, p.z) - p.y) < 0.01)
  }
assert(Math.abs(J.elevation(260) - J.elevation(160) - 18.6) < 0.01)
for (const field of [B, J, S]) {
  for (const kind of positions) assert.equal(startsAt(field, kind).length, 2)
  const [reverse, forward] = startsAt(field, 'Runway')
  assert(reverse.d > field.length * 0.9 && forward.d < field.length * 0.1)
  assert(Math.abs(Math.abs(reverse.course - forward.course) - 180) < 1e-6)
  assert.equal(forward.course, field.course)
}
for (const start of groundStarts) {
  for (const model of models) {
    f.reset(start, model)
    const origin = f.p.clone()
    const { field, d, r, course, kind } = start
    assert(Math.abs(field.along(f.p.x, f.p.z) - d) < 1e-6)
    assert(Math.abs(field.across(f.p.x, f.p.z) - r) < 1e-6)
    assert(Math.abs(f.hdg - course) < 1e-6)
    assert(f.gear === 1 && f.grounded && f.brake && !f.parked && f.throttle === 0)
    assert.equal(f.flaps, kind === 'Runway' ? f.spec.takeoffFlaps : 0)
    for (const wheel of f.spec.wheels) {
      const p = f.at(wheel)
      assert.equal(surfaceAt(p.x, p.z), 'pavement')
    }
    run(3)
    assert(f.p.distanceTo(origin) < 0.1 && f.wheels.every((w) => w.stroke > 0))
    f.keys.add('KeyW')
    run(6)
    const forward = new Vector3(Math.sin(course * rad), 0, -Math.cos(course * rad))
    assert(!f.brake && f.p.clone().sub(origin).dot(forward) > 1, model + ' ' + start.title)
    assert(!f.frame.active && f.integrity === 1)
    f.reset(f.scenario)
    assert(f.p.equals(origin) && f.model === model && f.brake && !f.keys.size)
  }
}
console.log('All aircraft hold, roll and reset at all runway, taxiway and parking starts')
for (const field of [...fields, parallel]) {
  for (const runway of startsAt(field, 'Runway')) {
    for (const model of models) {
      f.reset(finalApproach(runway), model)
      const origin = f.p.clone()
      const d = field.along(f.p.x, f.p.z)
      assert(runway.course === field.course ? d < 0 : d > field.length)
      assert(Math.abs(field.across(f.p.x, f.p.z)) < 1e-6)
      assert(Math.abs(f.hdg - runway.course) < 1e-6 && f.v.y < 0)
      assert(f.gear === 1 && f.flaps === f.spec.maxFlaps && !f.grounded)
      run(6)
      assert(f.agl > 15 && !f.crashed && f.p.y < origin.y)
      assert(f.p.distanceTo(field.at(runway.d)) < origin.distanceTo(field.at(runway.d)))
      f.reset(f.scenario)
      assert(f.p.equals(origin))
    }
  }
}
console.log('Free Flight final approaches start clear of terrain on every runway heading')
const runways = groundStarts.filter((s) => s.kind === 'Runway')
const routes = runways.flatMap((start) => runways.map((landing) => planRoute(start, landing)))
assert.equal(routes.length, 26 ** 2)
const frames = new InstancedMesh(
  new PlaneGeometry(2.1, 2.1),
  new MeshBasicMaterial(),
  Math.max(...routes.map((route) => route.gates.length)),
)
const matrix = new Matrix4()
for (const route of routes) {
  const flight = new NormalFlight(route)
  f.reset(route.start, '172')
  const origin = f.p.clone()
  const crossMap = regionKey(route.start.field) !== regionKey(route.destination)
  assert.equal(route.gates.filter((g) => g.entry).length, crossMap ? 1 : 0)
  assert.equal(route.landing.title, 'Runway ' + route.runway)
  assert(Math.abs(flight.remaining(origin) - route.distance) < 2)
  // Fly past a later gate first, then miss the active one vertically.
  f.grounded = false
  f.p.copy(route.gates[1].position)
  flight.update(f)
  f.p.copy(route.gates[0].position)
  f.p.y += route.gates[0].radius + 1
  flight.update(f)
  assert.equal(flight.captured, 0)
  let previous = origin
  const exit = route.gates.findIndex((gate) => gate.entry)
  for (const [i, gate] of route.gates.entries()) {
    assert.equal(flight.next, gate)
    assert.equal(placeGates(flight, frames), exit >= i ? exit - i : -1)
    assert.equal(frames.count, (exit >= i ? exit + 1 : route.gates.length) - i)
    if (!i || i === exit + 1) {
      // Every frame on this map faces its approach, including turns and map arrivals.
      let from = i ? previous : route.start.field.at(route.start.d)
      for (let j = 0; j < frames.count; j++) {
        const { position } = route.gates[i + j]
        frames.getMatrixAt(j, matrix)
        assert(new Vector3().setFromMatrixPosition(matrix).distanceTo(position) < 0.05)
        const normal = new Vector3().setFromMatrixColumn(matrix, 2).normalize()
        assert(normal.dot(from.clone().sub(position).normalize()) > 0.99999)
        from = position
      }
    }
    assert(boundary(gate.position.x, gate.position.z) > 1000 + gate.radius)
    const length = previous.distanceTo(gate.position)
    assert(length > gate.radius * 2)
    for (let d = i ? 0 : route.start.field.length; d < length; d += 25) {
      const p = previous.clone().lerp(gate.position, d / length)
      assert(p.y > height(p.x, p.z) + 60, 'Route must clear terrain')
    }
    f.p.copy(gate.position)
    f.grounded = true
    flight.update(f)
    assert.equal(flight.captured, i)
    f.grounded = false
    flight.update(f)
    if (gate.entry) {
      assert.equal(flight.transition, 'loading')
      assert.equal(flight.next, gate)
      f.v.set(route.start.field === S ? -60 : 60, 1, 0)
      f.throttle = 0.78
      f.elapsed = 121
      const v = f.v.clone()
      const q = f.q.clone()
      flight.enterMap(f)
      assert.equal(flight.transition, 'rendering')
      assert(f.p.equals(gate.entry) && !f.limit && f.agl > gate.radius)
      assert(f.v.equals(v) && f.q.equals(q) && f.throttle === 0.78 && f.elapsed === 121)
      flight.update(f)
      assert.equal(flight.captured, i + 1)
      flight.transition = undefined
    }
    assert.equal(flight.captured, i + 1)
    assert(Math.abs(flight.remaining(f.p) - gate.remaining) < 6)
    previous = gate.entry ?? gate.position
  }
  assert(!flight.next && !flight.result)
  assert.equal(flight.visibleGates.length, 0)
  const field = route.destination
  assert(Math.abs(field.across(previous.x, previous.z)) < 1e-6)
  const course = route.landing.course
  const direction = new Vector3(Math.sin(course * rad), 0, -Math.cos(course * rad))
  assert(route.threshold.clone().sub(previous).dot(direction) > 800)
  f.grounded = true
  f.p.copy(field.at(150, field.width))
  f.lastTouch = f.elapsed = 1
  flight.update(f)
  f.elapsed += 2
  flight.update(f)
  assert(!flight.result)
  f.p.copy(field.at(150))
  f.hdg = (course + 180) % 360
  f.v.copy(direction).multiplyScalar(-35)
  f.lastTouch = f.elapsed
  flight.update(f)
  f.elapsed += 2
  flight.update(f)
  assert(!flight.result)
  f.hdg = course
  f.v.copy(direction).multiplyScalar(35)
  f.lastTouch = f.elapsed
  flight.update(f)
  f.elapsed += 1
  flight.update(f)
  assert.equal(flight.result, 'complete')
  assert.equal(flight.remaining(f.p), 0)
  sim.launch(route)
  sim.f.crashed = true
  sim.normalFlight!.update(sim.f)
  assert.equal(sim.normalFlight!.result, 'failed')
  sim.action('KeyR')
  assert.equal(sim.panel, 'reset')
  assert.equal(sim.normalFlight!.result, 'failed')
  sim.restart()
  assert(sim.normalFlight?.route === route && !sim.normalFlight.result && !sim.normalFlight.captured)
  sim.reset(route.start)
  assert.equal(sim.normalFlight, undefined)
}
frames.dispose()
frames.geometry.dispose()
frames.material.dispose()
console.log(
  'All 676 Normal Flight routes passed clearance, gate placement and order, transfers, distance, landing direction, crash and restart checks',
)
f.reset(groundStarts[0], '172')
f.touch.yaw = -0.4
run(0.3)
assert(f.brake && f.steer < 0)
f.setThrottle(0.7)
run(4)
assert(!f.brake && f.ias > 5)
f.setThrottle(0)
f.touch.yaw = 0
f.touch.braking = true
run(4)
assert(f.ias < 1 && !f.brake && f.steer === 0)
// Bounce off the runway with Brake held. Touchdown must not reapply it.
f.reset(groundStarts[0], '172')
run(0.3)
f.touch.braking = true
f.v.y = 2.5
run(0.12)
assert(!f.grounded && !f.touch.braking)
run(1)
assert(f.grounded && !f.touch.braking)
f.touch.braking = true
f.reset(0, '330')
assert(!f.touch.braking)
Object.assign(f.touch, { roll: 0.35, pitch: -0.2, yaw: 0.4 })
run(0.3)
assert.deepEqual([f.rollInput, f.pitchInput, f.yawInput], [0.35, -0.2, 0.4])
Object.assign(f.touch, { roll: 0, pitch: 0, yaw: 0 })
run(0.3)
assert.deepEqual([f.rollInput, f.pitchInput, f.yawInput], [0, 0, 0])
console.log('Proportional flight controls, nose-wheel steering and held wheel brakes passed')
for (const model of models) {
  f.reset(groundStarts[0], model)
  run(1)
  f.holdReverse('throttle')
  if (model === '172') {
    assert(!f.reverse && !f.spec.speedBrakes)
    continue
  }
  assert(f.spec.speedBrakes)
  run(2)
  assert(f.reverse && f.ias < 1)
  f.releaseReverse('throttle')
  f.setThrottle(0.7)
  run(8)
  const rolling = f.ias
  assert(rolling > 10)
  f.holdReverse('keyboard')
  f.holdReverse('throttle')
  f.releaseReverse('keyboard')
  run(3)
  assert(f.reverse && f.throttle === 0 && f.ias < rolling)
  f.releaseReverse('throttle')
  assert(!f.reverse && f.power === 0)
  f.holdReverse('throttle')
  f.setThrottle(0.1)
  assert(!f.reverse)
  f.holdReverse('keyboard')
  f.clearInputs()
  assert(!f.reverse)
  f.reset(0, model)
  const power = f.throttle
  f.holdReverse('keyboard')
  assert(!f.reverse && f.throttle === power)
}
console.log('Jet reverse thrust, overlapping holds, release to idle and airborne interlock passed')
// The same right bank and pull-up in each screen orientation, from a tilted grip.
for (const [angle, x, y, bankX, bankY] of [
  [0, 0, 4, -3, 7],
  [90, 4, 0, 7, 3],
  [180, 0, -4, 3, -7],
  [270, -4, 0, -7, -3],
  [-90, -4, 0, -7, -3],
]) {
  for (const sign of [1, -1]) {
    const stick = new TiltStick()
    const sample = (x: number, y: number, z: number, time: number) =>
      stick.sample({ x: x * sign, y: y * sign, z: z * sign }, angle, time)
    assert(sample(x, y, 9, 0))
    assert(!stick.roll && !stick.pitch)
    sample(bankX, bankY, 6, 20)
    assert(stick.roll > 0 && stick.pitch > 0 && Math.hypot(stick.roll, stick.pitch) < 0.5)
    sample(bankX, bankY, 6, 400)
    assert(stick.roll > 0.5 && stick.pitch > 0.5 && Math.hypot(stick.roll, stick.pitch) <= 1.00001)
    sample(-bankX, -bankY, 6, 850)
    assert(stick.roll < -0.5 && stick.pitch < -0.5)
    sample(x, y, 9, 1500)
    assert(!stick.roll && !stick.pitch, 'recenter on a gap in motion data')
  }
}
{
  const stick = new TiltStick()
  stick.sample({ x: 0, y: 0, z: 9.8 }, 0, 0)
  stick.sample({ x: 0.2, y: -0.2, z: 9.8 }, 0, 300)
  assert(!stick.roll && !stick.pitch, 'ignore noise around neutral')
  for (const x of [null, NaN, Infinity, 0, 20]) assert(!stick.sample({ x, y: 0, z: 0 }, 0, 320))
  assert(!stick.sample(null, 0, 320) && stick.last === 300)
  stick.sample({ x: -6, y: 0, z: 8 }, 0, 600)
  assert(stick.roll === 1 && !stick.pitch)
  stick.sample({ x: 2, y: 5, z: 8 }, 90, 620)
  stick.sample({ x: 5, y: 0, z: 8 }, 90, 850)
  assert(!stick.roll && !stick.pitch, 'recenter after rotating the screen')
  stick.sample({ x: 0, y: 0, z: 9.8 }, 90, 1200)
  assert(!stick.roll && stick.pitch === -1)
}
// Roll is measured from the pilot's grip, even past full stick travel.
for (const angle of [-90, 90]) {
  const stick = new TiltStick()
  const lean = (degrees: number, time: number) => {
    const y = Math.sign(angle) * 9.81 * Math.sin(degrees * rad)
    stick.sample({ x: 0, y, z: 9.81 * Math.cos(degrees * rad) }, angle, time)
    return stick.rollDegrees
  }
  assert.equal(lean(5, 0), 0)
  assert(Math.abs(lean(40, 480) - 35) < 0.05)
  assert.equal(stick.roll, 1)
  assert(Math.abs(lean(-30, 960) + 35) < 0.05)
  assert.equal(stick.roll, -1)
  assert(Math.abs(lean(5, 1440)) < 0.05)
  assert.equal(lean(30, 2100), 0, 'recenter the camera after interrupted readings')
}
// The view keeps moving between sensor samples, at the same rate on each display.
assert.equal(smoothCameraRoll(0, 0.9, 1 / 30), 0, 'ignore small movements around level')
for (const hz of [30, 60, 120]) {
  const dt = 1 / hz
  let roll = 0
  for (let i = 0; i < hz / 5; i++) {
    const next = smoothCameraRoll(roll, 35, dt)
    assert(next > roll && next < 35)
    roll = next
  }
  assert(roll > 25 && Math.abs(roll - smoothCameraRoll(0, 35, 0.2)) < 1e-6)
  for (let i = 0; i < hz; i++) roll = smoothCameraRoll(roll, -35, dt)
  assert(Math.abs(roll + 35) < 0.05, 'follow the full bank in either direction')
  for (let i = 0; i < hz; i++) {
    roll = smoothCameraRoll(roll, i % 2 ? -36 : -34, dt)
    assert(Math.abs(roll + 35) < 0.3, 'dampen jitter while holding a bank')
  }
  for (let i = 0; i < hz; i++) roll = smoothCameraRoll(roll, 0, dt)
  assert.equal(roll, 0, 'settle back to level')
}
console.log('Tilt calibration, screen orientation, polarity, filtering and input limits passed')
for (const field of [B, J, S]) {
  f.reset(startsAt(field, 'Runway')[field === B ? 1 : 0], '172')
  f.keys.add('KeyW')
  run(25, () => {
    if (f.ias >= 55 && f.agl < 5) f.keys.add('ArrowDown')
    else f.keys.delete('ArrowDown')
  })
  assert(!f.grounded && f.agl > 10 && f.integrity === 1 && !f.wheels.some((w) => w.busted))
}
console.log('Zezna takes off on Chambéry 18, Courchevel 04 and Samedan 21')
f.reset(0, '330')
checkGear(false)
const start = f.p.clone()
run(60)
assert(Math.abs(f.p.y - start.y) < 35 && Math.abs(f.ias - 237) < 8 && !f.crashed)
assert(f.hdg > 255 && f.hdg < 290)
console.log('Stable banked cruise over 60 seconds')
f.keys.add('ArrowLeft')
run(1.3)
assert(f.bank < 0)
f.keys.clear()
f.toggleGear()
run(3)
assert(f.gear > 0.4 && f.gear < 0.6)
checkGear(true)
run(3)
assert.equal(f.gear, 1)
assert(
  f.wheels.slice(1).every((w) => Math.abs(w.bogie / rad - 16) < 0.01),
  'Trailing axles should hang low before touchdown',
)
checkGear(true)
f.reset(1)
run(2)
f.toggleGear()
assert.equal(f.gearTarget, 1)
assert(
  f.wheels.every((w) => Math.abs(w.bogie) < 0.02),
  'Loaded axles should settle on the runway',
)
assert(f.grounded && f.wheels.every((w) => w.stroke > 0))
assert(!f.effects.some((e) => e.kind === 'touchdown'), 'Runway start must be silent')
f.keys.add('KeyW')
run(24)
assert(f.grounded && f.ias > 120 && f.wheels.every((w) => w.spin > 30))
run(12, () => {
  if (f.ias > 138 && f.agl < 9) f.keys.add('ArrowDown')
  else f.keys.delete('ArrowDown')
})
assert(!f.grounded && f.agl > 30 && f.v.y > 0 && f.integrity === 1)
assert(B.along(f.p.x, f.p.z) > 0)
f.toggleGear()
run(6)
assert.equal(f.gear, 0)
assert(
  f.wheels.every((w) => w.bogie === 0),
  'Retracted axles should sit flat in the bay',
)
checkGear(false)
console.log('Runway 36 takeoff, wheel spin, suspension, gear interlock and retraction passed')
f.reset(2)
let touch = -1
let rolledOntoRunway = false
assert(f.wheels[1].bogie > 15 * rad)
run(68, () => {
  if (!f.grounded && f.agl < 6 && f.wheels[1].bogie > 0 && f.wheels[1].bogie < 14 * rad)
    rolledOntoRunway = true
  if (f.agl < 12) {
    f.throttle = 0
    if (!f.grounded && f.pitch < 3.3) f.keys.add('ArrowDown')
    else f.keys.delete('ArrowDown')
  }
  if (f.grounded) {
    if (touch === -1) touch = B.along(f.p.x, f.p.z)
    f.spoiler = true
    f.keys.add('KeyB')
  }
})
const contacts = f.effects.filter((e) => e.kind === 'touchdown')
assert.equal(contacts.filter((e) => !e.nose).length, 2)
assert.equal(contacts.filter((e) => e.nose).length, 1)
assert(contacts.every((e) => e.slip > 15 && e.power > 0))
assert(rolledOntoRunway, 'Rear wheels should start levelling the truck before strut compression')
assert(touch > 0 && touch < 850)
assert(f.ias < 1 && f.grounded && !f.crashed && f.integrity === 1 && f.wheels.every((w) => !w.busted))
const distance = B.along(f.p.x, f.p.z)
assert(distance < B.length)
console.log(f.report, 'at', Math.round(touch), 'm, stopped at', Math.round(distance), 'm, undamaged')
f.reset(2)
f.p.copy(B.at(400, 0, 4.2))
f.v.y = -7.5
run(0.4)
assert(f.wheels.some((w) => w.busted))
console.log('Hard touchdown overload collapsed the gear')
f.reset(2)
f.p.copy(B.at(0, 0, 25))
f.v.y = -21
f.gear = f.gearTarget = 0
f.q.setFromEuler(new Euler(-0.1, -B.course * rad, 0.28, 'YXZ'))
let burst = false,
  sparks = false,
  smoke = false
run(23, () => {
  for (const e of f.effects) {
    burst ||= e.kind === 'burst'
    smoke ||= e.kind === 'smoke'
    sparks ||= e.kind === 'sparks'
  }
  f.effects.length = 0
})
assert(f.crashed && f.debris.some((d) => d.id.startsWith('engine')))
assert(f.frame.rig.seams.some((s) => s.strain > 0.05))
assert(f.v.length() < 1 && sparks && smoke && burst)
assert(f.frame.rig.wings.flat().every((s) => s.attached))
console.log('Asymmetric impact, permanent strain and slide to rest passed', {
  burst,
  smoke,
  parts: f.debris.map((d) => d.id),
})
f.reset(3)
run(32)
assert(f.crashed && f.wheels.some((w) => w.busted) && f.frame.firstImpact >= 0)
console.log('Uphill impact and gear failure passed')

// Recreate the same approach relative to the terrain. Only the initial
// conditions and map position change. No scripted damage or forces.
function impact({
  pitch = -8,
  bank = 0,
  speed = 80,
  sink = 13,
  field = B,
  along = 200,
  across = 0,
  box = 0,
} = {}) {
  f.reset(2)
  f.gear = f.gearTarget = f.flaps = f.flapTarget = f.throttle = f.power = 0
  f.p.copy(field.at(along, across))
  const clearance = box
    ? 7
    : Math.max(4, Math.abs(Math.sin(pitch * rad)) * 26.34 + 3, Math.abs(Math.sin(bank * rad)) * 30.11 + 2)
  f.p.y = height(f.p.x, f.p.z) + clearance
  f.v.set(field.s * speed, -sink, -field.c * speed)
  f.q.setFromEuler(new Euler(pitch * rad, -field.course * rad, -bank * rad, 'YXZ'))
  if (box)
    obstacles.push({
      p: field.at(along + 18, box, 6),
      size: new Vector3(1.4, 5, 1),
      yaw: -field.course * rad,
    })
  const effects = new Set<string>()
  let rebound = 0
  try {
    run(box ? 0.72 : 2, () => {
      for (const e of f.effects) effects.add(e.kind)
      f.effects.length = 0
      if (f.frame.firstImpact >= 0) rebound = Math.max(rebound, f.v.y)
    })
  } finally {
    if (box) obstacles.pop()
  }
  assert(f.frame.firstImpact >= 0)
  const { parts, seams } = f.frame.rig
  return {
    effects,
    rebound,
    speed: f.v.length(),
    surfaces: [...f.frame.surfaces],
    broken: seams.filter((s) => s.broken).map((s) => s.b.id),
    wear: seams.map((s) => s.links.map((l) => l.wear)),
    dents: parts.map((s) => s.dents.map((d) => [d.depth, ...d.at, ...d.axis])),
    poses: parts.map((s) => [s.id, ...s.p, ...s.q, ...s.v, ...s.w]),
  }
}
const slide = impact({ pitch: 0, speed: 71, sink: 2 })
assert(!slide.broken.length && slide.rebound < 2 && slide.wear.flat().some((w) => w > 0.05))
const hard = impact({ pitch: -35, speed: 86, sink: 62 })
assert(hard.broken.includes('hull1') && !hard.broken.includes('wingR0'))
assert(hard.dents.some((pair) => pair.every(([depth]) => depth > 0)))
assert.deepEqual(impact({ pitch: -35, speed: 86, sink: 62 }), hard)
const dive = impact({ pitch: -68, bank: 5, speed: 57, sink: 114 })
assert(
  dive.broken.filter((id) => id.startsWith('hull')).length >= 4 && dive.broken.length > hard.broken.length,
)
console.log('Low rebound slide, nose crush, steep breakup and exact repeatability passed')

const flat = impact(),
  grass = impact({ across: 43 }),
  lake = impact({ along: -1700 }),
  ocean = impact({ field: canaryFields[0], along: 6500 })
assert(ocean.surfaces.includes('water') && ocean.effects.has('spray'))
assert(
  flat.surfaces.includes('pavement') && grass.surfaces.includes('grass') && lake.surfaces.includes('water'),
)
assert(flat.speed > grass.speed && flat.speed > lake.speed)
assert(
  flat.effects.has('sparks') &&
    grass.effects.has('dust') &&
    lake.effects.has('spray') &&
    !lake.effects.has('burst'),
)
assert.notDeepEqual(flat.wear, lake.wear)
const hillside = impact({ pitch: -7, bank: 38, speed: 88, sink: 17, along: -800, across: 600, field: J })
assert(
  hillside.broken.some((id) => id.startsWith('wingR')) &&
    !hillside.broken.some((id) => id.startsWith('wingL')),
)
console.log('Pavement, grass, water and banked hillside strikes passed')
for (const lake of lakes) {
  const i = lake.mask.indexOf(255)
  assert(i >= 0)
  const x = lake.x + (((i % lake.cols) + 0.5) * lake.width) / lake.cols
  const z = lake.z + ((Math.floor(i / lake.cols) + 0.5) * lake.depth) / lake.rows
  assert.equal(waterAt(x, z), lake)
  assert.equal(height(x, z), lake.level)
  assert.equal(surfaceAt(x, z), 'water')
}
assert.equal(waterAt(B.x, B.z), undefined)
f.reset(4)
const level = height(f.p.x, f.p.z)
assert.equal(level, 227)
assert.notEqual(waveHeight(f.p.x, f.p.z, 0), waveHeight(f.p.x, f.p.z, 1))
let sprayed = false
run(14, () => {
  assert(!f.grounded && !f.crashed)
  for (const e of f.effects) {
    assert.equal(e.kind, 'spray')
    sprayed = true
  }
  f.effects.length = 0
})
assert(sprayed && f.frame.ditchTime > 8 && f.frame.ditchTime < 12)
assert(f.integrity > 0.95 && !f.debris.length && f.v.length() < 35 && f.v.length() > 10)
assert(f.health.every((h) => h === 0))
run(12, () => {
  f.effects.length = 0
})
let high = -Infinity,
  low = Infinity
run(5, () => {
  high = Math.max(high, f.p.y)
  low = Math.min(low, f.p.y)
  assert(!f.frame.resting && !f.grounded && Math.abs(f.v.y) < 0.5)
})
assert(high - low > 0.02 && low > level && high < level + 1.6 && f.v.length() < 4)
f.reset(4)
f.gear = f.gearTarget = 1
run(9)
assert(!f.grounded && f.wheels.some((w) => w.busted) && f.wheels.every((w) => w.stroke === 0))
const plunge = impact({ along: -1700, pitch: -35, speed: 80, sink: 62 })
assert(f.crashed && plunge.effects.has('spray') && !plunge.effects.has('burst'))
assert(f.debris.some((s) => s.kind === 'engine' && s.p.y < level))
assert.deepEqual(impact({ along: -1700, pitch: -35, speed: 80, sink: 62 }), plunge)
console.log('Lake masks, ditching, flotation, gear drag and repeatable high-speed water impact passed')
for (const side of [-1, 1]) {
  const clip = impact({ box: side * 28, pitch: 0, sink: 0 })
  assert.deepEqual(clip.surfaces, ['structure'])
  assert(clip.broken.length > 0 && clip.broken.every((id) => id.startsWith(side < 0 ? 'wingL' : 'wingR')))
  assert(!f.crashed && f.frame.rig.nacelles.every((s) => s.attached))
}
const inside = impact({ box: 9.33, pitch: 0, sink: 0 })
assert(inside.broken.includes('engineR') && !inside.broken.includes('engineL'))
console.log('Mirrored tip strikes and inboard obstacle strike passed')
f.reset(0)
assert(
  !f.crashed && f.frame.rig.seams.every((s) => !s.broken) && f.debris.length === 0 && f.effects.length === 0,
)
console.log('Clean reset passed')

// The lighter aircraft shares the flight and soft-body solvers. Check that
// the section names, geometry, mass and moving parts agree across both.
const zezna = aircraftMesh('172')
// Probe just behind the yokes. Each painted dial centre must land on a
// recessed dial bottom in the original mesh, 7.7 mm behind the fascia.
{
  const panel = new Mesh(zezna.hull0, new MeshBasicMaterial({ side: DoubleSide }))
  for (const x of wells.columns)
    for (const y of wells.rows) {
      const ray = new Raycaster(new Vector3(x / 1000, y / 1000, -0.6), new Vector3(0, 0, -1))
      const face = ray.intersectObject(panel)[0]
      assert(Math.abs(face.point.z + 0.6816) < 0.0001)
    }
}
f.reset(0, '172')
const rig = f.frame.rig
assert.equal(rig.parts.length, 22)
assert.equal(rig.seams.length, rig.parts.length - 1)
assert(rig.seams.every((s) => s.links.length === 4))
assert(Math.abs(rig.parts.reduce((sum, p) => sum + p.mass, 0) - f.spec.mass) < 1e-6)
for (const p of rig.parts) {
  assert(zezna[p.id]?.index?.count, 'missing Zezna mesh for ' + p.id)
  assert(p.probes.length > 0)
}
assert.equal(f.health.length, 1)
f.toggleGear()
assert.equal(f.gearTarget, 1)
run(60)
assert(!f.frame.active && Math.abs(f.p.y - start.y) < 10 && f.ias > 88 && f.ias < 96)
assert(f.propAngle !== 0)
f.reset(1)
run(2)
assert(f.grounded && f.wheels.every((w) => w.stroke > 0))
assert(!f.effects.some((e) => e.kind === 'touchdown'), 'Runway start must be silent')
f.keys.add('KeyW')
run(22, () => {
  if (f.ias >= 55 && f.agl < 5) f.keys.add('ArrowDown')
  else f.keys.delete('ArrowDown')
})
assert(!f.grounded && f.agl > 10 && f.integrity === 1 && f.gear === 1)
// Fly the final gate and touchdown with the physics solver for both kinds of return.
const [north, south] = startsAt(B, 'Runway')
for (const landing of [north, south]) {
  const circuit = new NormalFlight(planRoute(north, landing))
  circuit.captured = circuit.route.gates.length - 1
  f.reset(finalApproach(landing), '172')
  run(114, () => {
    circuit.update(f)
    if (f.agl < 4) {
      f.throttle = 0
      if (!f.grounded && f.pitch < 4) f.keys.add('ArrowDown')
      else f.keys.delete('ArrowDown')
      if (f.grounded) f.keys.add('KeyB')
    }
  })
  assert.equal(circuit.result, 'complete')
  assert(f.grounded && !f.crashed && f.integrity === 1 && f.ias < 1 && B.along(f.p.x, f.p.z) > 0)
}
console.log('Zezna final approach and touchdown passed for Chambéry 36 to 36 and 36 to 18')
console.log('Zezna section mapping, cruise, fixed gear, takeoff and landing passed')
f.reset(3)
run(73)
assert(f.frame.active && f.wheels.some((w) => w.busted) && f.frame.rig.seams.some((s) => s.strain > 0))
f.reset(4)
run(14)
assert(f.frame.ditchTime > 0 && f.frame.surfaces.has('water') && f.effects.some((e) => e.kind === 'spray'))
assert(f.wheels.some((w) => w.busted) && f.health[0] < 1)
function zeznaImpact() {
  f.reset(2)
  f.p.copy(B.at(310, 0, 6))
  f.q.setFromEuler(new Euler(-0.45, -B.course * rad, 0, 'YXZ'))
  f.v.set(B.s * 45, -29, -B.c * 45)
  f.throttle = f.power = 0
  run(1)
  const { parts, seams } = f.frame.rig
  assert(f.crashed && f.health[0] === 0 && f.frame.damage > 0.4)
  assert(seams.some((s) => s.broken) && seams.some((s) => !s.broken && s.strain > 0))
  assert(parts.some((s) => s.dents.some((d) => d.depth > 0)))
  assert(f.debris.some((s) => s.kind === 'engine') && f.debris.some((s) => s.kind === 'hull'))
  return {
    poses: parts.map((s) => [...s.p, ...s.q, ...s.v, ...s.w]),
    wear: seams.map((s) => s.links.map((l) => l.wear)),
  }
}
assert.deepEqual(zeznaImpact(), zeznaImpact())
f.reset(0)
assert.equal(f.model, '172')
assert(!f.frame.active && !f.debris.length && f.integrity === 1)
assert.deepEqual(f.health, [1])
f.reset(0, '330')
assert.equal(f.health.length, 2)
assert.equal(f.frame.rig.parts.length, 26)
assert.equal(f.gear, 0)
console.log('Zezna uphill and water contact, repeatable soft-body breakup, reset and aircraft swap passed')

const ambaing = aircraftMesh('747')
const doubleDeck = aircraftMesh('380')
const narrowBody = aircraftMesh('757')
for (const side of ['L', 'R']) {
  // Each track protrudes farther aft than its flap. Its tip must be in
  // the same moving group, even when the fairing is a separate mesh.
  for (const [i, end] of [3.93, 4.82, 5.03, 5.47].entries()) {
    const { position, surface } = narrowBody['wing' + side + i].attributes
    let tips = 0
    for (let v = 0; v < position.count; v++) {
      if (position.getZ(v) < end - 0.1) continue
      assert.equal(surface.getX(v), i < 2 ? 10 : 11)
      tips++
    }
    assert(tips > 0)
  }
  const { position, surface } = narrowBody['engine' + side].attributes
  assert(surface.array.includes(5) && surface.array.includes(16))
  for (let v = 0; v < position.count; v++)
    if (position.getZ(v) > -4.7) assert.equal(surface.getX(v), 3, 'white rear casing')
}
const fleet = {
  '10': aircraftMesh('10'),
  '175': aircraftMesh('175'),
  '320': aircraftMesh('320'),
  '777': aircraftMesh('777'),
  '787': aircraftMesh('787'),
  '172': zezna,
  '330': ambus,
  '380': doubleDeck,
  '747': ambaing,
  '757': narrowBody,
}
for (const model of ['10', '175', '320', '777', '787'] as const) {
  const jet = new Flight(model)
  const data = fleet[model]
  const plane = makePlane(data, model)
  const { parts, hull, nacelles, wings, fin, stabilizers } = jet.frame.rig
  assert.equal(parts.length, model === '10' ? 27 : 26)
  assert(Math.abs(parts.reduce((n, p) => n + p.mass, 0) - jet.spec.mass) < 0.01)
  for (const part of parts) {
    assert(data[part.id] && part.probes.length, model + ' missing shape ' + part.id)
    assert(part.probes.every((p) => p.r > 0))
  }
  for (const surface of [2, 4])
    assert(hull.some((s) => data[s.id].attributes.surface.array.includes(surface)))
  assert(data[fin.id].attributes.surface.array.includes(13))
  for (const [i, panels] of wings.entries()) {
    assert(data[stabilizers[i].id].attributes.surface.array.includes(14))
    for (const surface of [10, 11, 12, 15, 17])
      assert(panels.some((s) => data[s.id].attributes.surface.array.includes(surface)))
  }
  // A hinge cut must create disconnected indexed triangles, never
  // interpolate control IDs across a shared face.
  for (const g of Object.values(data)) {
    const idx = g.index!.array,
      surface = g.attributes.surface.array
    for (let i = 0; i < idx.length; i += 3)
      assert(surface[idx[i]] === surface[idx[i + 1]] && surface[idx[i]] === surface[idx[i + 2]])
  }
  for (const [i, key] of ['N', 'L', 'R'].entries()) {
    for (const [j, dz] of jet.spec.axles[i].entries()) {
      const wheel = data['gear' + key + 'tyre' + 'ABC'[j]]
      wheel.computeBoundingBox()
      const box = wheel.boundingBox!,
        center = box.getCenter(new Vector3())
      const contact = jet.spec.wheels[i]
      assert(
        Math.abs(box.min.y - contact.y) < 0.002 &&
          Math.abs(center.z - contact.z - dz) < 0.01 &&
          Math.abs(center.x - contact.x) < 0.03,
        model + ' wheel ' + key + j,
      )
    }
  }
  for (const [i, part] of nacelles.entries()) {
    assert(part.center.equals(jet.spec.engines[i]))
    assert(data[part.id].attributes.surface.array.includes(16))
    jet.reset(0)
    jet.frame.engage(jet)
    for (const link of jet.frame.rig.nacelles[i].parent!.links) link.wear = 1
    jet.step()
    assert.deepEqual(
      jet.health,
      jet.spec.engines.map((_, j) => +(i !== j)),
    )
    assert.equal(jet.frame.rig.fin.attached, part.id !== 'engineT')
    const angle = jet.fanAngles[i]
    jet.step()
    assert.equal(jet.fanAngles[i], angle)
    plane.update(jet)
  }
  console.log(jet.spec.name, 'surface cuts, tyre contact, fan drives and engine separation passed')
}
for (const model of ['747', '380', '757'] as const) {
  const twin = model === '757'
  const data = fleet[model]
  const jet = new Flight(model)
  const plane = makePlane(data, model)
  assert.equal(jet.frame.rig.parts.length, twin ? 26 : 28)
  for (const section of jet.frame.rig.parts) assert(data[section.id], section.id)
  assert.equal(jet.frame.rig.gear.length, twin ? 3 : 5)
  assert.equal(jet.frame.rig.nacelles.length, twin ? 2 : 4)
  for (const [i, key] of (twin ? ['N', 'L', 'R'] : ['N', 'L', 'R', 'BL', 'BR']).entries()) {
    const contact = jet.spec.wheels[i]
    for (const [j, offset] of jet.spec.axles[i].entries()) {
      const wheel = data['gear' + key + 'tyre' + 'ABC'[j]]
      wheel.computeBoundingBox()
      const box = wheel.boundingBox!
      const center = box.getCenter(new Vector3())
      assert(Math.abs(box.min.y - contact.y) < 0.001)
      assert(Math.abs(center.x - contact.x) < 0.02 && Math.abs(center.z - contact.z - offset) < 0.01)
    }
  }
  for (const i of jet.spec.engines.keys()) {
    jet.reset(0)
    jet.frame.engage(jet)
    const engine = jet.frame.rig.nacelles[i]
    assert(engine.center.equals(jet.spec.engines[i]))
    assert(data[engine.id].attributes.surface.array.includes(16))
    for (const link of engine.parent!.links) link.wear = 1
    jet.step()
    assert.deepEqual(
      jet.health,
      jet.spec.engines.map((_, j) => +(i !== j)),
    )
    assert.deepEqual(
      jet.debris.map((part) => part.id),
      [engine.id],
    )
    plane.update(jet)
  }
  jet.reset(2)
  assert(jet.wheels.slice(1).every((wheel) => (model === '380' ? wheel.bogie < 0 : wheel.bogie > 0)))
  if (twin || model === '380') {
    if (twin) assert(data.hull4.attributes.surface.array.includes(4))
    assert(data.hull0.attributes.surface.array.includes(2))
    assert(data.fin.attributes.surface.array.includes(13))
    for (const [i, side] of ['L', 'R'].entries()) {
      const surfaces = new Set(
        jet.frame.rig.wings[i].flatMap((s) => Array.from(data[s.id].attributes.surface.array)),
      )
      for (const id of [10, 11, 12, 15, 17]) assert(surfaces.has(id), side + ' surface ' + id)
      if (!twin) assert(surfaces.has(18))
      assert(data['stab' + side].attributes.surface.array.includes(14))
    }
    assert.deepEqual(
      jet.spec.axles.map((a) => a.length),
      twin ? [1, 2, 2] : [1, 2, 2, 3, 3],
    )
    // Exercise the actual mesh hierarchy. Tilting one truck must not
    // move another, and spinning a tyre must leave its axle centre fixed.
    const legs = plane.group.children.filter((o) => o instanceof Group)
    assert.equal(legs.length, jet.spec.wheels.length)
    plane.update(jet)
    for (const leg of legs.slice(1)) {
      const truck = leg.children.find((o) => o instanceof Group)!
      const axles = truck.children.filter((o) => o instanceof Group)
      const front = plane.group.worldToLocal(axles[0].getWorldPosition(new Vector3()))
      const rear = plane.group.worldToLocal(axles.at(-1)!.getWorldPosition(new Vector3()))
      assert(front.z < rear.z)
      if (twin) assert(front.y > rear.y + 0.25, '757 main trucks hang rear axle down')
      else assert(front.y < rear.y - 0.45, '380 main trucks hang front axle down')
    }
    jet.wheels[1].bogie = 0
    jet.wheels.at(-2)!.angle = 1.2
    plane.update(jet)
    for (const [i, leg] of legs.entries()) {
      const truck = leg.children.find((o) => o instanceof Group)!
      const axles = truck.children.filter((o) => o instanceof Group)
      assert.equal(axles.length, jet.spec.axles[i].length)
      assert.equal(truck.rotation.x, jet.wheels[i].bogie)
      if (i) assert(truck.children.some((o) => o instanceof Mesh))
      for (const [j, axle] of axles.entries()) {
        const point = plane.group.worldToLocal(axle.getWorldPosition(new Vector3()))
        const offset = jet.spec.axles[i][j]
        const height = jet.spec.wheels[i].y + jet.spec.radii[i] - offset * Math.sin(jet.wheels[i].bogie)
        assert(Math.abs(point.y - height) < 1e-6)
        assert.equal(axle.rotation.x, -jet.wheels[i].angle)
      }
    }
    jet.reset(1)
    jet.step()
    plane.update(jet)
    assert(jet.wheels.every((wheel) => Math.abs(wheel.bogie) < 0.01))
    jet.reset(0)
    plane.update(jet)
    assert(legs.every((leg) => !leg.visible))
  }
  assert(jet.health.every((value) => value === 1) && jet.debris.length === 0)
  console.log(jet.spec.name, 'axle alignment, independent engine loss and reset passed')
}
{
  const jet = new Flight('330')
  for (const section of jet.frame.rig.parts) assert(ambus[section.id], section.id)
  for (const [i, key] of ['N', 'L', 'R'].entries()) {
    for (const axle of i ? ['A', 'B'] : ['A']) {
      const tyre = ambus['gear' + key + 'tyre' + axle]
      const box = new Box3().setFromBufferAttribute(
        tyre.getAttribute('position') as import('three').BufferAttribute,
      )
      const center = box.getCenter(new Vector3())
      const wheel = jet.spec.wheels[i]
      assert(Math.abs(box.min.y - wheel.y) < 0.001)
      assert(Math.abs(center.x - wheel.x) < 0.01)
      assert(Math.abs(center.z - wheel.z - (i ? (axle === 'A' ? -0.848 : 0.848) : 0)) < 0.01)
    }
  }
  for (const side of ['L', 'R']) {
    const surfaces = new Set(
      jet.frame.rig.parts
        .filter((s) => s.id.includes(side))
        .flatMap((s) => Array.from(ambus[s.id].attributes.surface.array)),
    )
    for (const id of [10, 11, 12, 14, 15, 16, 17]) assert(surfaces.has(id), side + ' surface ' + id)
  }
  assert(ambus.fin.attributes.surface.array.includes(13))

  // The neutral elevator follows the rise of the fixed tailplane all the way to its tip.
  for (const id of ['stabL', 'stabR', 'hull8']) {
    const { position, surface } = ambus[id].attributes
    let count = 0
    for (let j = 0; j < position.count; j++) {
      if (surface.getX(j) !== 14) continue
      const center = 1.66 + 0.1126 * Math.abs(position.getX(j))
      assert(Math.abs(position.getY(j) - center) < 0.18, id + ' elevator droops at neutral')
      count++
    }
    assert(count > 10)
  }

  // Probe the fixed underside and the moving aft tip of every flap track fairing.
  const fairings = [
    [7.32, 2.46, -1.27, 5.63],
    [10.85, 3.03, -0.79, 6.5],
    [14.16, 4.59, -0.5, 7.64],
    [17.61, 5.7, -0.05, 8.86],
  ]
  for (const side of ['L', 'R']) {
    for (const [i, [x, frontZ, bottom, tipZ]] of fairings.entries()) {
      const id = 'wing' + side + i
      const { position, surface } = ambus[id].attributes
      let fixed = 0,
        moving = 0
      for (let j = 0; j < position.count; j++) {
        if (Math.abs(Math.abs(position.getX(j)) - x) > 0.25) continue
        const z = position.getZ(j)
        if (Math.abs(z - frontZ) < 0.1 && position.getY(j) < bottom + 0.06) {
          assert.equal(surface.getX(j), 8, id + ' fairing mount must stay fixed')
          fixed++
        }
        if (z > tipZ - 0.1) {
          assert.equal(surface.getX(j), i === 0 ? 10 : 11, id + ' fairing must follow its flap')
          moving++
        }
      }
      assert(fixed && moving, id + ' missing flap track fairing')
    }
  }

  jet.wingFlex = [0.7, 1.32]
  lights.update(jet, 0.18)
  for (const [i, side] of ['L', 'R'].entries()) {
    const { position } = ambus['wing' + side + '5'].attributes
    for (const lamp of [i, i + 4]) {
      const point = new Vector3().fromBufferAttribute(lights.points.geometry.attributes.position, lamp)
      let gap = Infinity
      for (let j = 0; j < position.count; j++) {
        const vertex = new Vector3().fromBufferAttribute(position, j)
        const { root, tip } = jet.frame.rig.wingGeometry
        vertex.y += jet.wingFlex[i] * Math.min(1, (Math.abs(vertex.x) - root) / (tip - root)) ** 2
        gap = Math.min(gap, vertex.distanceTo(point))
      }
      assert(gap < 0.065, 'Wingtip light must stay on the flexed winglet')
    }
  }

  // Both ailerons meet the raised tips at neutral. The exported pose
  // must not be added to the roll command a second time.
  for (const side of ['L', 'R']) {
    let controls = 0
    for (const id of ['3', '4', '5']) {
      const { position, surface } = ambus['wing' + side + id].attributes
      for (let i = 0; i < position.count; i++) {
        if (surface.getX(i) !== 12) continue
        const span = Math.abs(position.getX(i))
        assert(Math.abs(position.getY(i) - (0.77 + 0.081 * (span - 20))) < 0.17)
        controls++
      }
    }
    assert(controls > 80)
  }
  const nose = jetPlane.group.children.find((o) => o instanceof Group)!
  const axle = nose.children[1]
  const doors = (nose.children[0] as Mesh).material as import('three').ShaderMaterial
  jet.steer = 0.45
  let previous = new Vector3()
  for (let step = 100; step >= 0; step--) {
    jet.gear = step / 100
    jetPlane.update(jet)
    nose.updateMatrix()
    const hub = axle.position.clone().applyMatrix4(nose.matrix)
    if (step < 100) assert(hub.distanceTo(previous) < 0.1, 'Nose wheel must fold smoothly')
    if (doors.uniforms.bay.value < 1) {
      assert(hub.y - jet.spec.radii[0] > -2.04 && hub.z > -21.9 && hub.z < -21)
      assert.equal(nose.rotation.y, 0)
    }
    previous = hub
  }
  assert.equal(doors.uniforms.bay.value, 0)
  console.log('Neutral outer ailerons, nose wheel clearance and door timing passed')
}
for (const model of models) {
  const plane = makePlane(fleet[model], model)
  const parked = plane.parkedMesh()
  f.reset(0, model)
  f.frame.rig.core.scorched = true
  f.frame.rig.core.dents[0].depth = 0.9
  plane.update(f)
  for (const key of ['dent', 'pressure']) {
    const values: Vector4[] = parked.material.uniforms[key].value
    assert(
      values.every((v) => v.w === 0),
      model + ' parked with damage in ' + key,
    )
  }
}
console.log('Unstruck parked models remain clean when the player aircraft is damaged')

{
  const parked: Partial<Record<Model, Mesh>> = { '172': new Mesh() }
  const fields = airportTraffic(parked, fleet)
  fields.park('330', B, 480, -258, 0)
  fields.park('172', B, 558, -258, 0)
  fields.reset(Flight.parkedAcross(B, '172'))
  assert.deepEqual(
    fields.traffic.map((f) => f.model),
    ['172', '172'],
  )
  parked['330'] = new Mesh()
  fields.reset(Flight.parkedAcross(B, '330'))
  assert.deepEqual(
    fields.traffic.map((f) => f.model),
    ['172', '330', '330'],
  )
  fields.reset()
  fields.reset()
  assert.deepEqual(
    fields.traffic.map((f) => f.model),
    ['172', '330'],
  )
}

{
  const meshes = Object.fromEntries(models.map((m) => [m, new Mesh()])) as Record<Model, Mesh>
  const fields = airportTraffic(meshes, fleet)
  fields.park('172', B, 480, -258, 0)
  const [bystander] = fields.traffic
  for (const field of [B, J, S, ...canaryFields, parallel]) {
    const [reverse, forward] = startsAt(field, 'Runway')
    for (const model of models) {
      sim.launch(finalApproach(reverse), model)
      fields.reset(sim.runwayObstacle)
      const target = sim.runwayObstacle!
      const pos = target.p.clone()
      const mesh = meshes[model]
      assert.equal(target.model, model)
      assert.equal(fields.traffic.length, 2)
      assert.equal(fields.traffic[1], target)
      assert(mesh.parent === fields.group && mesh.visible)
      assert(mesh.position.equals(pos) && mesh.quaternion.equals(target.q))
      assert(Math.abs(field.along(pos.x, pos.z) - field.length / 2) < 1e-6)
      assert(Math.abs(field.across(pos.x, pos.z)) < 1e-6)
      assert(Math.abs(Math.cos((target.hdg - reverse.course) * rad)) < 1e-6)
      for (const wheel of target.spec.wheels) {
        const p = target.at(wheel)
        assert(Math.abs(p.y - height(p.x, p.z) - (field === S || field.island ? 0 : runwaySurface)) < 0.04)
      }
      for (let i = 0; i < 240; i++) sim.f.step(stepTime, fields.traffic)
      assert(target.parked && target.brake && !target.frame.active && target.elapsed === 0)
      assert(target.p.equals(pos) && target.q.equals(mesh.quaternion))

      sim.reset(forward, model, model)
      fields.reset(sim.runwayObstacle)
      const player = sim.f
      const parked = sim.runwayObstacle!
      const slope = Math.atan(field.grade(field.length / 2))
      player.p.copy(
        field.at(field.length / 2 - (model === '172' ? 50 : 68), 0, player.spec.clearance / Math.cos(slope)),
      )
      player.q.setFromEuler(new Euler(slope, -field.course * rad, 0, 'YXZ'))
      player.v.set(0, 0, -45).applyQuaternion(player.q)
      player.brake = false
      for (let i = 0; i < 160; i++) player.step(stepTime, fields.traffic)
      fields.update()
      assert(player.frame.surfaces.has('structure') && parked.frame.damage > 0)
      assert(!mesh.visible && !bystander.frame.active)
      sim.restart()
      fields.reset(sim.runwayObstacle)
      assert(mesh.visible && fields.traffic.length === 2 && fields.traffic[1] !== parked)
      assert(fields.traffic[1].p.equals(pos) && fields.traffic[1].frame.damage === 0)
      assert.equal(fields.traffic[1].model, model)
    }
  }
  sim.mainMenu()
  fields.reset(sim.runwayObstacle)
  assert.deepEqual(fields.traffic, [bystander])
  assert(models.every((model) => !meshes[model].parent))
  for (const plan of [groundStarts[0], airborne[0], routes[0]]) {
    sim.launch(plan)
    assert.equal(sim.runwayObstacle, undefined)
  }
}
console.log('Optional runway aircraft placement, collision, restart and removal passed at all airports')

// Place two aircraft nose-to-nose with the player rolling on the pavement.
function apronImpact(model: Model, target: Model, speed: number, offset = 0, recorder?: FlightRecorder) {
  const player = new Flight(model)
  player.reset(1)
  const yaw = -B.course * rad
  const pos = B.at(800, 0, 0.09 - aircraft[target].wheels[1].y)
  const parked = Flight.parkedAt(target, pos, yaw + Math.PI)
  const bystander = Flight.parkedAt('172', B.at(800, -60, 1.32), yaw)
  const traffic = [parked, bystander]
  const nose = (f: Flight) => (f.model === '172' ? 2.45 : -f.frame.rig.fuselage[0])
  player.p.copy(B.at(800 - nose(player) - nose(parked) - 1, offset, player.spec.clearance))
  player.q.setFromEuler(new Euler(0, yaw, 0))
  player.v.set(B.s, 0, -B.c).multiplyScalar(speed)
  player.flaps = player.flapTarget = 0
  player.brake = false
  const duration = speed === 1 ? 4 : 1
  for (let i = 0; i < duration / stepTime; i++) {
    recorder?.record(player, traffic, 720)
    player.step(stepTime, traffic)
  }
  assert(!bystander.frame.active && bystander.elapsed === 0)
  return { player, parked, pos }
}
const clear = apronImpact('172', '172', 24, 15)
assert.equal(clear.player.frame.planesHit.size, 0)
assert(!clear.player.frame.active && !clear.parked.frame.active && clear.parked.p.equals(clear.pos))
const bump = apronImpact('172', '172', 1)
assert.equal(bump.player.frame.planesHit.size, 0)
assert(B.along(bump.parked.p.x, bump.parked.p.z) > 800.1)
for (const plane of [bump.player, bump.parked]) {
  assert(plane.frame.active && plane.grounded && plane.integrity === 1)
  assert(Math.abs(plane.pitch) < 2 && Math.abs(plane.bank) < 2 && !plane.debris.length)
}
for (const model of models) {
  const speed = model === '172' ? 22 : 36
  const { player, parked } = apronImpact(model, model, speed)
  assert.deepEqual([...player.frame.planesHit], [parked.frame])
  for (const plane of [player, parked]) {
    assert(plane.frame.surfaces.has('structure') && plane.frame.damage > 0)
    assert(plane.frame.rig.parts.some((s) => s.dents.some((d) => d.depth > 0)))
    assert(plane.frame.rig.seams.some((s) => s.strain > 0))
  }
  assert(B.along(parked.p.x, parked.p.z) > 801)
  const repeat = apronImpact(model, model, speed)
  const poses = (plane: Flight) => plane.frame.rig.parts.map((s) => [...s.p, ...s.q])
  assert.deepEqual(poses(parked), poses(repeat.parked))
}
const recorder = new FlightRecorder()
const mixed = apronImpact('330', '172', 48, 0, recorder)
assert(mixed.parked.frame.damage > mixed.player.frame.damage && mixed.parked.debris.length > 0)
{
  const replay = recorder.playback(mixed.player, 720)!
  const before = replay.flight.p.clone()
  assert(!replay.flight.frame.active && !replay.traffic.size)
  replay.advance(3)
  assert(!replay.playing && replay.position === replay.duration)
  const other = replay.traffic.get(0)!
  assert(other !== mixed.parked && other.p.equals(mixed.parked.p))
  assert.equal(other.debris.length, mixed.parked.debris.length)
  assert.deepEqual(
    other.frame.rig.parts.map((s) => [s.p, s.q, s.attached, s.shell?.revision]),
    mixed.parked.frame.rig.parts.map((s) => [s.p, s.q, s.attached, s.shell?.revision]),
  )
  replay.seek(0)
  assert(!other.frame.active && !replay.flight.frame.active && replay.flight.p.equals(before))
  replay.seek(replay.duration)
  assert(other.frame.active && other.p.equals(mixed.parked.p))
}

// Send a detached engine from a struck aircraft into another parked plane,
// far beyond the collision radius of either original fuselage.
const engine = mixed.parked.debris.find((s) => s.kind === 'engine')!
const next = Flight.parkedAt('172', B.at(1000, 0, 1.32), -B.course * rad + Math.PI)
engine.p.copy(B.at(995, 0, 1.24))
engine.q.setFromEuler(new Euler(0, -B.course * rad, 0))
engine.v.set(B.s, 0, -B.c).multiplyScalar(40)
engine.w.setScalar(0)
for (let i = 0; i < 30; i++) mixed.player.step(stepTime, [mixed.parked, next])
assert(next.frame.active && next.frame.damage > 0 && next.v.length() > 0)
assert.equal(mixed.player.frame.planesHit.size, 1)
console.log('Parked aircraft near miss, gentle bump, repeatable two-way damage and debris impact passed')

{
  const stats = new PlayerStats()
  const plane = new Flight('172')
  assert.equal(favoritePlane(stats.local), undefined)
  assert.equal(flightDuration(100 * 3600000 + 62000), '100:01:02')
  plane.reset(groundStarts[0])
  stats.begin()
  for (let i = 0; i < 120; i++) stats.step(plane)
  stats.save()
  assert.equal(stats.local.flightMs, 0)
  assert.equal(stats.local.flights['172'], 1)
  stats.begin()
  plane.reset(airborne[0], '330')
  for (let i = 0; i < 120; i++) {
    plane.step()
    stats.step(plane)
  }
  stats.save()
  assert.equal(stats.local.flightMs, 1000)
  plane.frame.planesHit.add(bump.parked.frame)
  plane.frame.planesHit.add(clear.parked.frame)
  plane.crashed = true
  for (let i = 0; i < 120; i++) stats.step(plane)
  stats.save()
  assert.equal(stats.local.flightMs, 1000)
  assert.equal(stats.local.crashes, 1)
  assert.equal(stats.local.planesHit, 2)
  stats.begin()
  plane.reset(airborne[0], '172')
  stats.step(plane)
  plane.crashed = true
  stats.step(plane)
  assert.equal(stats.local.crashes, 2)
  assert.equal(stats.local.planesHit, 2)
  assert.equal(favoritePlane(stats.local), '172')
  assert.deepEqual(stats.local.flights, {
    ...Object.fromEntries(models.map((m) => [m, 0])),
    '172': 2,
    '330': 1,
  })
}
console.log('Player stats, airborne time, crash and aircraft deduplication, and favorite airplane passed')
