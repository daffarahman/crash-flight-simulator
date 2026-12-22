import * as T from 'three'
import { engadinX, height, S } from './world'
import { obstacles } from './structure'
import { windowLights } from './lights'

type Style = 'village' | 'workshop' | 'hangar' | 'terminal'

// Upper half of each texture is the wall, lower half is the roof. Even
// the large hangar doors, glazing, signs and roof seams are just pixels.
function buildingMaterial(style: Style) {
  const canvas = document.createElement('canvas')
  canvas.width = 1024
  canvas.height = 512
  const c = canvas.getContext('2d')!
  const windows = windowLights(canvas.width, canvas.height)
  function rect(color: string, x: number, y: number, w: number, h: number) {
    c.fillStyle = color
    c.fillRect(x, y, w, h)
  }
  const village = style === 'village'
  const hangar = style === 'hangar'
  const terminal = style === 'terminal'
  rect(village ? '#ece1cc' : '#c8c7bf', 0, 0, 1024, 256)
  if (!village) for (let x = 0; x < 1024; x += 6) rect('#282b3729', x, 0, 2, 256)
  rect('#494848', 0, 0, 1024, 13)
  rect('#29323877', 0, 13, 1024, 7)
  rect('#726f6a', 0, 218, 1024, 38)
  const glass = c.createLinearGradient(0, 30, 0, 215)
  glass.addColorStop(0, '#728e9b')
  glass.addColorStop(0.55, '#40545e')
  glass.addColorStop(1, '#243438')
  if (hangar) {
    for (let i = 0; i < 16; i++) {
      const x = 16 + i * 62
      rect('#363d42', x, 45, 62, 191)
      rect(i % 4 ? '#aaaead' : '#909999', x + 3, 50, 58, 179)
      for (let y = 63; y < 225; y += 13) rect('#47505644', x + 3, y, 58, 1)
      c.fillStyle = glass
      c.fillRect(x + 5, 87, 54, 36)
      windows.pane(x + 5, 87, 54, 36)
      rect('#293336', x + 5, 154, 54, 17)
    }
    rect('#9e3429', 0, 30, 1024, 6)
  } else {
    const step = village ? 128 : 64
    for (let y = 34; y < 216; y += 64)
      for (let x = 0; x < 1024; x += step) {
        const w = village ? 52 : 56
        const left = x + (step - w) / 2
        if (village) rect('#635d4e', left - 21, y, w + 42, 44)
        rect('#f4edda', left - 4, y - 3, w + 8, 50)
        c.fillStyle = glass
        c.fillRect(left, y, w, 43)
        if ((!terminal || y !== 98) && !(y === 162 && Math.abs(left - 488) < 70)) {
          windows.pane(left, y, w / 2, 43)
          windows.pane(left + w / 2 + 3, y, w / 2 - 3, 43)
        }
        rect('#e1dccd', left + w / 2, y, 3, 43)
        rect('#302d2988', left - 5, y + 46, w + 10, 4)
      }
    rect('#403d39', 464, 154, 96, 84)
    rect('#6e5e50', 470, 158, 84, 80)
    if (terminal) {
      rect('#263c4a', 0, 88, 1024, 59)
      c.fillStyle = '#ffffff'
      c.font = 'bold 42px Arial'
      c.textAlign = 'center'
      c.fillText('ENGADIN AIRPORT', 512, 133)
      rect('#c52727', 244, 94, 47, 47)
      rect('white', 253, 113, 29, 9)
      rect('white', 263, 103, 9, 29)
    }
  }
  rect(village ? '#686564' : '#929695', 0, 256, 1024, 256)
  if (village) rect('#24222666', 0, 384, 1024, 128)
  for (let x = 0; x < 1024; x += 19) rect('#30303340', x, 256, 2, 256)
  rect('#e5e5e255', 0, 382, 1024, 4)
  const texture = new T.CanvasTexture(canvas)
  texture.colorSpace = T.SRGBColorSpace
  texture.anisotropy = 4
  const material = new T.MeshLambertMaterial({ map: texture })
  windows.apply(material)
  return material
}

export function samedan(boxes: Float32Array) {
  const group = new T.Group()
  const geometry = new T.BoxGeometry()
  const { uv, normal } = geometry.attributes
  for (let i = 0; i < uv.count; i++) uv.setY(i, (normal.getY(i) ? 0 : 0.5) + 0.01 + 0.48 * uv.getY(i))

  const batches = new Map<Style, number[]>()
  for (let i = 0; i < boxes.length; i += 6) {
    const x = engadinX + boxes[i],
      z = boxes[i + 1],
      w = boxes[i + 2]
    const apron = Math.abs(S.across(x, z) + 145) < 40 && Math.abs(S.along(x, z) - 400) < 120
    const style = apron && w > 50 ? 'hangar' : apron && w > 30 ? 'terminal' : w > 32 ? 'workshop' : 'village'
    if (!batches.has(style)) batches.set(style, [])
    batches.get(style)!.push(i)
  }
  const matrix = new T.Matrix4()
  for (const [style, indices] of batches) {
    const material = buildingMaterial(style)
    const mesh = new T.InstancedMesh(geometry, material, indices.length)
    mesh.castShadow = mesh.receiveShadow = true
    indices.forEach((i, index) => {
      const x = engadinX + boxes[i],
        z = boxes[i + 1]
      const w = boxes[i + 2],
        l = boxes[i + 3],
        h = boxes[i + 4],
        yaw = boxes[i + 5]
      const ground = height(x, z)
      // Extend the same box into the hillside on its downhill side.
      let bottom = ground - 1
      for (const a of [-w / 2, w / 2])
        for (const b of [-l / 2, l / 2])
          bottom = Math.min(
            bottom,
            height(x + a * Math.cos(yaw) + b * Math.sin(yaw), z - a * Math.sin(yaw) + b * Math.cos(yaw)) -
              0.5,
          )
      const size = new T.Vector3(w, ground + h - bottom, l)
      const p = new T.Vector3(x, bottom + size.y / 2, z)
      matrix.makeRotationY(yaw).scale(size).setPosition(p)
      mesh.setMatrixAt(index, matrix)
      mesh.setColorAt(index, new T.Color([0xffffff, 0xe4d2c1, 0xcdd3d6, 0xf3eee6][index % 4]))
      obstacles.push({ p, size: size.multiplyScalar(0.5), yaw })
    })
    group.add(mesh)
  }
  return group
}
