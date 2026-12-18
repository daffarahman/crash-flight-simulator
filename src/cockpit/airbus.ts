import * as T from 'three'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'
import type { Flight } from '../flight'
import { airbusPanel } from './airbusPanel'

export function airbus() {
  const root = new T.Group()
  const panel = airbusPanel()
  const paint = (color: number, shininess = 18) =>
    new T.MeshPhongMaterial({ color, shininess, specular: 0x252930 })
  const rubber = paint(0x11161c, 6)
  const graphite = paint(0x242831)
  const red = paint(0xdc2929, 46)
  const relay = paint(0xbcc1b9)
  function solid(
    parent: T.Group,
    geo: T.BufferGeometry,
    material: T.Material,
    x: number,
    y: number,
    z: number,
  ) {
    const mesh = new T.Mesh(geo, material)
    mesh.position.set(x, y, z)
    parent.add(mesh)
    return mesh
  }
  const box = (x: number, y: number, z: number, r = 0.005) => new RoundedBoxGeometry(x, y, z, 2, r)
  const sidesticks = [-1, 1].map((side) => {
    const x = side * 1.114,
      z = -14.035
    const base = new T.Group()
    base.position.set(x, 0.135, z)
    root.add(base)
    // The rubber boot sits directly on the sloped ledge in the GLB.
    const boot = new T.Group()
    boot.rotation.x = -0.26
    base.add(boot)
    for (let i = 0; i < 5; i++) {
      const r = 0.081 - i * 0.01
      solid(boot, new T.CylinderGeometry(r - 0.006, r, 0.014, 24), rubber, 0, 0.006 + i * 0.011, 0)
    }
    const stick = new T.Group()
    stick.name = side < 0 ? 'Captain sidestick' : 'First officer sidestick'
    base.add(stick)
    stick.position.y = 0.048
    // Tapered, slightly forward-canted grip, palm shelf and thumb switch.
    const profile = [
      [0.03, 0],
      [0.028, 0.044],
      [0.038, 0.06],
      [0.039, 0.068],
      [0.026, 0.076],
      [0.023, 0.107],
      [0.024, 0.14],
      [0.03, 0.16],
      [0.024, 0.17],
      [0, 0.174],
    ]
    const handle = new T.LatheGeometry(
      profile.map(([r, h]) => new T.Vector2(r, h)),
      24,
    )
    const pos = handle.attributes.position
    for (let i = 0; i < pos.count; i++) pos.setZ(i, pos.getZ(i) * 1.13 - 0.19 * pos.getY(i))
    handle.computeVertexNormals()
    solid(stick, handle, graphite, 0, 0, 0)
    solid(stick, box(0.075, 0.064, 0.068, 0.016), graphite, -side * 0.008, 0.174, -0.026).rotation.z =
      side * 0.14
    solid(stick, box(0.027, 0.042, 0.019), rubber, 0, 0.147, -0.061).rotation.x = -0.26
    solid(
      stick,
      new T.CylinderGeometry(0.016, 0.016, 0.013, 20),
      rubber,
      -side * 0.02,
      0.181,
      0.009,
    ).rotation.x = Math.PI / 2
    solid(
      stick,
      new T.CylinderGeometry(0.012, 0.013, 0.011, 20),
      red,
      -side * 0.02,
      0.181,
      0.018,
    ).rotation.x = Math.PI / 2
    solid(stick, box(0.016, 0.014, 0.015), relay, side * 0.01, 0.18, 0.008)
    return stick
  })

  function controls(f: Flight) {
    // Only the flying pilot's sidestick moves. The two grips are independent.
    sidesticks[0].rotation.set(0.28 * f.pitchInput, 0, -0.34 * f.rollInput)
  }
  return { root, panel, controls }
}
