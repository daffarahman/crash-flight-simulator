import * as T from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { B, J, Field, canaryFields, rad, height, runwaySurface } from './world'
import { Flight, obstacles } from './flight'
import { startsAt } from './starts'
import { aircraft, type Model } from './aircraft'
import { makePlane, type PlaneData } from './plane'
import { beamShader, daylight } from './daylight'
import { windowLights } from './lights'

// Runway and apron meshes cover the orthophoto. Project the same cone on
// them as on the terrain, here in the standard material's linear space.
function pavement(options: T.MeshStandardMaterialParameters) {
  const material = new T.MeshStandardMaterial(options)
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, daylight)
    shader.vertexShader =
      'varying vec3 pavementPoint;\n' +
      shader.vertexShader.replace(
        '#include <project_vertex>',
        '#include <project_vertex>\npavementPoint=(modelMatrix*vec4(transformed,1.)).xyz;',
      )
    shader.fragmentShader =
      beamShader +
      '\nvarying vec3 pavementPoint;\n' +
      shader.fragmentShader.replace(
        '#include <emissivemap_fragment>',
        'totalEmissiveRadiance+=diffuseColor.rgb*vec3(.84,.81,.71)*pow(landingBeam(pavementPoint),1.7);',
      )
  }
  return material
}

function surface(w: number, h: number, draw: (c: CanvasRenderingContext2D) => void) {
  const canvas = document.createElement('canvas')
  canvas.width = w
  canvas.height = h
  draw(canvas.getContext('2d')!)
  const map = new T.CanvasTexture(canvas)
  map.colorSpace = T.SRGBColorSpace
  map.anisotropy = 8
  return map
}
function runwayTexture(f: Field) {
  const W = 512,
    H = f.alpine ? 4096 : 8192
  return surface(W, H, (c) => {
    c.fillStyle = f.alpine ? '#888684' : '#545557'
    c.fillRect(0, 0, W, H)
    for (let i = 0; i < 190000; i++) {
      c.fillStyle = i % 2 ? '#ffffff0b' : '#00000012'
      c.fillRect(Math.random() * W, Math.random() * H, Math.random() * 6, Math.random() * 12)
    }
    c.scale(W / f.width, H / f.length)
    const w = f.width,
      l = f.length
    c.fillStyle = '#f2efe5'
    for (const x of [1, w - 1.4]) c.fillRect(x, 0, 0.4, l)
    for (let i = 78; i < l - 78; i += f.alpine ? 27 : 55)
      c.fillRect(w / 2 - 0.32, i, 0.64, f.alpine ? 15 : 30)
    for (let i = 0; i < 2; i++) {
      c.save()
      c.translate(w * 0.5, i ? 0 : l)
      if (i) c.rotate(Math.PI)
      c.fillStyle = '#f7f6ef'
      for (let j = 0; j < 6; j++)
        for (const sign of [-1, 1]) c.fillRect(sign * (j * 2.9 + 2.35) - 0.95, -34, 1.9, 29)
      c.save()
      c.font = 'bold 18px Arial'
      c.textAlign = 'center'
      c.scale(0.78, 1.65)
      c.fillText(f.ends[i], 0, -29)
      c.restore()
      for (const sign of [-1, 1]) {
        if (!f.alpine) {
          c.fillRect(11 * sign - 3, -335, 6, 43)
          for (let j = 0; j < 3; j++) c.fillRect(sign * (9 + j * 2.5), -168, 1.35, 24)
        }
        for (let j = 0; j < 165; j++) {
          c.fillStyle = 'rgba(12,12,19,' + Math.random() * 0.038 + ')'
          c.fillRect(
            sign * (1 + Math.random() * 6),
            -l * (0.06 + Math.random() * 0.21),
            0.3 + Math.random() * 0.55,
            Math.random() * l * 0.08,
          )
        }
      }
      c.restore()
    }
  })
}
function facade() {
  const windows = windowLights(512, 256)
  const map = surface(512, 256, (c) => {
    c.fillStyle = '#b7b5aa'
    c.fillRect(0, 0, 512, 256)
    for (let i = 0; i < 512; i += 5) {
      c.fillStyle = '#20243224'
      c.fillRect(i, 0, 1, 256)
    }
    c.fillStyle = '#48515b'
    c.fillRect(0, 1, 512, 15)
    for (let row = 0; row < 2; row++)
      for (let i = 0; i < 14; i++) {
        const x = i * 37,
          y = row * 103 + 42
        c.fillStyle = '#343944'
        c.fillRect(x, y, 35, 64)
        c.fillStyle = i % 4 ? '#63859b' : '#7996a9'
        c.fillRect(x + 2, y + 2, 31, 51)
        c.fillStyle = '#bac7ce'
        c.fillRect(x + 15, y, 2, 63)
        windows.pane(x + 2, y + 2, 13, 51)
        windows.pane(x + 17, y + 2, 15, 51)
      }
    c.fillStyle = '#51545a'
    c.fillRect(0, 224, 512, 32)
  })
  const wall = new T.MeshStandardMaterial({ map })
  windows.apply(wall)
  return wall
}
type Spot = { stationary: T.Object3D; plane?: ReturnType<typeof makePlane> }
type Parked = Partial<Record<Model, T.Mesh>>
type Geometry = Partial<Record<Model, PlaneData>>

export function airportTraffic(parked: Parked, geos: Geometry) {
  const group = new T.Group()
  const traffic: Flight[] = []
  const apron: (Spot & { yaw: number })[] = []
  // Keep one reusable renderer per model. Only the selected aircraft joins
  // the collision list, and it stays visible from the start of final approach.
  const runway: Partial<Record<Model, Spot>> = {}
  const pending: Parameters<typeof park>[] = []

  function park(model: Model, f: Field, d: number, r: number, angle: number) {
    const mesh = parked[model]?.clone()
    if (!mesh) {
      // An empty stand must have no collision body and must never trigger a download.
      pending.push([model, f, d, r, angle])
      return
    }
    const yaw = -f.course * rad + angle
    mesh.rotation.y = yaw
    const lod = new T.LOD()
    lod.position.copy(f.at(d, r, -aircraft[model].wheels[1].y + (f.alpine ? 0.11 : 0.09)))
    lod.addLevel(mesh, 0)
    lod.addLevel(new T.Object3D(), model === '172' ? 1400 : 3100)
    group.add(lod)
    apron.push({ stationary: lod, yaw })
    traffic.push(Flight.parkedAt(model, lod.position, yaw))
  }

  function reset(obstacle?: Flight) {
    apron.forEach(({ stationary, yaw, plane }, i) => {
      if (!traffic[i].frame.active) return
      traffic[i] = Flight.parkedAt(traffic[i].model, stationary.position, yaw)
      stationary.visible = true
      if (plane) plane.group.visible = false
    })
    const previous = traffic[apron.length]
    if (previous) {
      const { stationary, plane } = runway[previous.model]!
      group.remove(stationary)
      if (plane) plane.group.visible = false
      traffic.pop()
    }
    // Only populate newly available stands between flights.
    for (const args of pending.splice(0)) park(...args)
    if (obstacle) {
      const { stationary } = (runway[obstacle.model] ??= { stationary: parked[obstacle.model]! })
      stationary.position.copy(obstacle.p)
      stationary.quaternion.copy(obstacle.q)
      stationary.visible = true
      group.add(stationary)
      traffic.push(obstacle)
    }
  }

  function update(replay?: ReadonlyMap<number, Flight>) {
    traffic.forEach((live, i) => {
      if (!live.frame.active) return
      const spot = apron[i] ?? runway[live.model]!
      const f = replay ? replay.get(i) : live
      if (!f?.frame.active) {
        spot.stationary.visible = true
        if (spot.plane) spot.plane.group.visible = false
        return
      }
      // Keep the one-draw static version until contact. Reuse this aircraft's
      // independent deformable renderer on subsequent flights.
      if (!spot.plane) {
        spot.plane = makePlane(geos[f.model]!, f.model)
        group.add(spot.plane.group)
      }
      spot.stationary.visible = false
      spot.plane.group.visible = true
      spot.plane.update(f)
    })
  }
  return { group, traffic, park, reset, update }
}

// Approximate terminal footprints measured in the runway orthophotos.
// Leave the real aprons, painted markings and taxi lanes visible.
export function islandTerminals() {
  const layout: Record<string, number[][]> = {
    GCLP: [
      [2100, -520, 635, 90, 19],
      [1740, -528, 82, 110, 24],
      [2450, -505, 60, 69, 14],
      [960, -500, 185, 54, 12],
      [620, -486, 80, 51, 13],
    ],
    GCXO: [
      [968, -361, 238, 84, 17],
      [736, -343, 124, 49, 11],
      [1240, -334, 135, 43, 11],
    ],
    GCTS: [
      [1180, -513, 645, 87, 17],
      [932, -527, 123, 127, 21],
      [665, -485, 100, 51, 11],
    ],
    GCFV: [
      [2230, -471, 600, 86, 15],
      [2430, -522, 165, 65, 20],
      [1160, -422, 159, 76, 12],
    ],
    GCRR: [
      [1780, -455, 400, 75, 15],
      [1520, -553, 184, 70, 14],
      [2090, -486, 101, 71, 11],
    ],
    GCLA: [
      [541, 269, 400, 73, 17],
      [830, 260, 69, 54, 11],
    ],
    GCGM: [[1030, -174, 130, 40, 10]],
    GCHI: [[780, -131, 109, 31, 8]],
    GCLB: [[140, -220, 100, 61, 7]],
  }
  const group = new T.Group()
  const wall = facade()
  const roof = new T.MeshStandardMaterial({ color: 0xd5d2c8 })
  const box = new T.BoxGeometry()
  for (const f of canaryFields) {
    for (const [d, r, length, width, rise] of layout[f.id]) {
      const p = f.at(d, r)
      const top = height(p.x, p.z) + rise
      const yaw = -f.course * rad
      let floor = top - rise - 2
      for (const a of [-1, 1])
        for (const b of [-1, 1]) {
          const corner = f.at(d + (a * length) / 2, r + (b * width) / 2)
          floor = Math.min(floor, height(corner.x, corner.z) - 1)
        }
      const size = new T.Vector3(width, top - floor, length)
      p.y = (floor + top) / 2
      obstacles.push({ p, size: size.clone().multiplyScalar(0.5), yaw })
      // Divide long concourses into bays to keep window scale consistent.
      const bays = Math.ceil(length / 72)
      const mesh = new T.InstancedMesh(box, wall, bays)
      for (let i = 0; i < bays; i++) {
        const center = f.at(d + length * ((i + 0.5) / bays - 0.5), r)
        center.y = p.y
        mesh.setMatrixAt(
          i,
          new T.Matrix4()
            .makeRotationY(yaw)
            .scale(new T.Vector3(width, size.y, length / bays))
            .setPosition(center),
        )
      }
      mesh.castShadow = mesh.receiveShadow = true
      const cap = new T.Mesh(box, roof)
      cap.position.set(p.x, top + 0.45, p.z)
      cap.rotation.y = yaw
      cap.scale.set(width + 3, 0.95, length + 3)
      group.add(mesh, cap)
    }
  }
  return group
}

export function frenchAirports(park: ReturnType<typeof airportTraffic>['park']) {
  const group = new T.Group()
  const wall = facade()
  const roof = new T.MeshStandardMaterial({ color: 0x606267 })
  const paint = pavement({ color: 0xfac64d })
  const concrete = pavement({ color: 0x8b8987 })
  const lamp = new T.MeshBasicMaterial({ color: 0xfff6cd })
  for (const f of [J, B]) {
    const zone = new T.Group()
    group.add(zone)
    function block(
      d: number,
      r: number,
      w: number,
      h: number,
      l: number,
      material: T.Material | T.Material[],
      up = 0,
      solid = false,
    ) {
      const obj = new T.Mesh(new T.BoxGeometry(w, h, l), material)
      obj.position.copy(f.at(d, r, up + h / 2))
      obj.rotation.y = -f.course * rad
      obj.castShadow = h > 1
      obj.receiveShadow = true
      zone.add(obj)
      if (solid)
        obstacles.push({ p: obj.position, size: new T.Vector3(w / 2, h / 2, l / 2), yaw: obj.rotation.y })
      return obj
    }
    const strips = new T.PlaneGeometry(f.width, f.length, 1, Math.ceil(f.length / 3)).rotateX(-Math.PI / 2)
    const attr = strips.attributes.position
    for (let i = 0; i < attr.count; i++)
      attr.setY(i, f.elevation(f.length / 2 - attr.getZ(i)) - f.base + runwaySurface)
    strips.computeVertexNormals()
    const road = new T.Mesh(
      strips,
      pavement({
        map: runwayTexture(f),
        roughness: 0.86,
        polygonOffset: true,
        polygonOffsetFactor: -1,
        polygonOffsetUnits: -3,
      }),
    )
    road.position.copy(f.at(f.length / 2))
    road.position.y = f.base
    road.rotation.y = -f.course * rad
    road.receiveShadow = true
    zone.add(road)
    const lights: T.BufferGeometry[] = []
    const exits = startsAt(f, 'Taxiway')
    for (let d = 3; d < f.length; d += f.alpine ? 22 : 45)
      for (const sign of [-1, 1]) {
        if (exits.some((s) => Math.sign(s.r) === sign && Math.abs(d - s.d) < 12)) continue
        const p = f.at(d, sign * (f.width * 0.5 + 0.6), 0.42)
        lights.push(new T.SphereGeometry(0.29, 6, 5).translate(p.x, p.y, p.z))
      }
    zone.add(new T.Mesh(mergeGeometries(lights), lamp))
    lights.forEach((g) => g.dispose())
    const terminal = (d: number, r: number, w: number, l: number, h: number, alt = 0) => {
      block(d, r, w, h, l, [wall, wall, roof, roof, wall, wall], alt, true)
      block(d, r, w + 1, 0.57, l + 1, roof, h + alt)
    }
    const tower = (d: number, r: number) => {
      terminal(d, r, 7, 7, 16)
      terminal(d, r, 12, 12, 5, 16)
      block(d, r, 13, 0.8, 13, roof, 21)
      block(d, r, 0.3, 6, 0.3, roof, 21)
    }
    if (f.alpine) {
      block(489, 0, 148, 0.11, 121, concrete)
      terminal(507, -72, 16, 52, 7)
      terminal(491, 76, 16, 37, 6)
      tower(439, -68)
      // Keep both stand exits clear all the way to the runway.
      for (const { d, r } of exits) {
        const sign = Math.sign(r)
        block(d, (r + (sign * f.width) / 2) / 2, Math.abs(r) - f.width / 2, 0.015, 0.36, paint, 0.12)
        block(d + 28, r, 0.36, 0.015, 56, paint, 0.12)
        block(d + 48, r, 9, 0.015, 0.48, paint, 0.12)
        park('172', f, 495, sign * 58, sign * 0.75)
        park('172', f, 541, sign * 58, -sign * 0.85)
      }
      for (let j = 0; j < 5; j++) {
        const d = 415 - j * 45,
          r = -115 - j * 9,
          p = f.at(d, r)
        terminal(d, r, 23, 31, 9, height(p.x, p.z) - p.y - 3)
      }
    } else {
      block(788, -234.75, 150.5, 0.09, 743, concrete)
      block(916, -148, 23, 0.09, 1640, concrete)
      for (const d of [113, 710, 1723]) {
        block(d, -80, 143, 0.085, 23, concrete)
        block(d, -80, 142, 0.02, 0.55, paint, 0.096)
        for (const r of [-58, -57]) block(d, r, 0.35, 0.02, 23, paint, 0.096)
      }
      block(916, -148, 0.54, 0.025, 1621, paint, 0.096)
      for (let j = 0; j < 9; j++) {
        const d = 480 + j * 78
        block(d, -220, 144, 0.025, 0.52, paint, 0.101)
        block(d, -258, 0.52, 0.025, 11, paint, 0.101)
        if (j % 3 === 0) park('330', f, d, -258, -1.5)
        if (j % 3 === 1) park('172', f, d, -258, -1.07)
      }
      terminal(848, -326, 42, 227, 11)
      for (let i = 0; i < 4; i++) terminal(491 + i * 63, -325, 37, 57, 13)
      tower(1020, -299)
      for (let i = 0; i < 5; i++) terminal(1190 + i * 89, -259, 45, 61, 12)
    }
  }
  return group
}
