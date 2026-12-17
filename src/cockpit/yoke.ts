import * as T from 'three'
import { label, rect } from './panel'

// One continuous wheel, with the two grips swept back toward the pilot.
// Draw the right half in millimetres and mirror it across the column.
function wheelGeometry() {
  const half = new T.Path()
  half.moveTo(0, 44)
  half.lineTo(36, 44)
  half.quadraticCurveTo(51, 44, 53, 27)
  half.bezierCurveTo(58, -5, 92, -54, 129, -54)
  half.quadraticCurveTo(162, -54, 168, -11)
  half.lineTo(174, 70)
  half.quadraticCurveTo(173, 82, 161, 85)
  half.quadraticCurveTo(157, 100, 176, 101)
  half.lineTo(191, 101)
  half.quadraticCurveTo(202, 101, 201, 84)
  half.lineTo(195, -9)
  half.bezierCurveTo(192, -55, 171, -81, 129, -81)
  half.bezierCurveTo(86, -81, 68, -45, 35, -45)
  half.lineTo(0, -45)
  const points = half.getPoints(4)
  const outline = new T.Shape([
    ...points,
    ...points
      .slice(1, -1)
      .reverse()
      .map((p) => new T.Vector2(-p.x, p.y)),
  ])
  const wheel = new T.ExtrudeGeometry(outline, {
    depth: 22,
    bevelThickness: 9,
    bevelSize: 7,
    bevelSegments: 2,
  })
  const { position, uv } = wheel.attributes
  for (let i = 0; i < position.count; i++) {
    const x = position.getX(i),
      y = position.getY(i)
    const sweep = T.MathUtils.smoothstep(Math.abs(x), 55, 175)
    position.setZ(i, position.getZ(i) - 11 + sweep * (y + 55) * 0.25)
    uv.setXY(i, 0.5 + x / 460, 0.5 + y / 230)
  }
  // Scale the outline to a 38 cm span and preserve the grip depth.
  wheel.scale(0.00092, 0.00092, 0.001)
  wheel.computeVertexNormals()
  return wheel
}

function wheelFinish() {
  const el = document.createElement('canvas')
  el.width = 920
  el.height = 460
  const c = el.getContext('2d')!
  c.scale(2, 2)
  c.translate(230, 115)
  c.textAlign = 'center'
  c.textBaseline = 'middle'
  rect(c, '#1c2024', 0, 0, 460, 230)
  rect(c, '#858582', 0, 0, 80, 68, 10)
  rect(c, '#101317', 0, 0, 77, 65, 9)
  rect(c, '#dbd5bf', 0, -23, 2, 10)
  label(c, '707', 0, 0, 23)
  rect(c, '#aba796', 0, 20, 45, 2)
  const map = new T.CanvasTexture(el)
  map.colorSpace = T.SRGBColorSpace
  return new T.MeshPhongMaterial({ map, specular: 0x27292c, shininess: 28 })
}

export function boeingYokes(root: T.Group, floor: number, front: number, metal: T.Material) {
  const height = 0.275 - floor
  const columnGeometry = new T.CylinderGeometry(0.028, 0.041, height, 12).translate(0, height / 2, 0)
  const geometry = wheelGeometry(),
    finish = wheelFinish()
  const stations = [-0.5, 0.5].map((x) => {
    const column = new T.Mesh(columnGeometry, metal)
    column.position.set(x, floor, front + 0.19)
    const wheel = new T.Mesh(geometry, finish)
    wheel.position.set(0, height, 0.025)
    column.add(wheel)
    root.add(column)
    return { column, wheel }
  })
  // Positive pitch pulls both columns aft. Right roll turns both wheels
  // clockwise as seen from the seats, independently of the plane's bank.
  return (roll: number, pitch: number) => {
    for (const { column, wheel } of stations) {
      column.rotation.x = pitch * 0.09
      wheel.rotation.z = -roll * 1.22
    }
  }
}
