import * as T from 'three'
import { flightPath } from './exteriorHud'
import type { Flight } from './flight'
import { formatHeading } from './world'

type Ink = CanvasRenderingContext2D
const fontSize = (el: Element) => parseFloat(getComputedStyle(el).fontSize)
const outline = (el: Element) => new Path2D(el.querySelector('path')!.getAttribute('d')!)

// Use small transparent textures for the three scales and the flight-path symbol.
// A stencil test clips them against the actual deformed aircraft (including its
// landing gear) without a second aircraft draw or reading any pixels back.
export function exteriorInstruments(panel: HTMLElement, redraw: () => void) {
  const scene = new T.Scene()
  const camera = new T.OrthographicCamera(0, 1, 0, -1, 0, 2)
  const quad = new T.PlaneGeometry(1, 1)
  const get = (selector: string) => panel.querySelector<HTMLElement>(selector)!
  const observer = new ResizeObserver(resize)
  const color = getComputedStyle(get('.ias')).color

  function instrument() {
    const c = document.createElement('canvas').getContext('2d')!
    const map = new T.CanvasTexture(c.canvas)
    map.generateMipmaps = false
    map.minFilter = T.LinearFilter
    const material = new T.MeshBasicMaterial({
      color,
      map,
      transparent: true,
      depthWrite: false,
      depthTest: false,
      stencilWrite: true,
      stencilFunc: T.EqualStencilFunc,
      stencilRef: 0,
      stencilFuncMask: 1, // Ignore the ocean's land mask.
    })
    const mesh = new T.Mesh(quad, material)
    scene.add(mesh)
    function place(x: number, y: number, w: number, h: number) {
      mesh.position.set(Math.round(x), -Math.round(y), -1)
      mesh.scale.set(Math.ceil(w), Math.ceil(h), 1)
      // WebGL texture storage is immutable. Reallocate when the screen rotates.
      if (c.canvas.width !== 2 * mesh.scale.x || c.canvas.height !== 2 * mesh.scale.y) map.dispose()
      c.canvas.width = 2 * mesh.scale.x
      c.canvas.height = 2 * mesh.scale.y
      c.setTransform(2, 0, 0, 2, mesh.scale.x, mesh.scale.y)
      c.fillStyle = c.strokeStyle = '#fff'
      c.textBaseline = 'middle'
      c.textAlign = 'center'
      c.lineWidth = 1.6
      map.needsUpdate = true
    }
    function paint(draw: (c: Ink) => void) {
      c.clearRect(-mesh.scale.x / 2, -mesh.scale.y / 2, mesh.scale.x, mesh.scale.y)
      c.save()
      draw(c)
      c.restore()
      map.needsUpdate = true
    }
    return {
      place,
      paint,
      mesh,
      dispose: () => {
        map.dispose()
        material.dispose()
      },
    }
  }
  const left = instrument(),
    right = instrument(),
    compass = instrument(),
    bird = instrument()
  const pointer = outline(get('.ias .tape-value'))
  const heading = outline(get('.hdg'))
  const marker = outline(get('.flight-path'))
  const tapes = [get('.ias'), get('.alt')]
  const scale = get('.compass')
  let w = 0,
    half = 0,
    h = 0,
    size = 0,
    label = 0,
    ruler = 0,
    strip = 0,
    headingWidth = 0,
    headingHeight = 0
  let speedKey = '',
    heightKey = '',
    headingKey = NaN
  function resize() {
    const value = get('.ias .tape-value')
    h = value.offsetHeight
    w = tapes[0].offsetWidth
    half = (tapes[0].offsetHeight - h) / 2
    size = fontSize(value)
    label = fontSize(scale)
    for (const [i, el] of tapes.entries()) {
      const rect = el.getBoundingClientRect()
      const dial = i ? right : left
      dial.place(rect.left + rect.width / 2, rect.top + rect.height / 2, w + 4, rect.height + h + 4)
    }
    const rect = scale.getBoundingClientRect()
    strip = get('.strip').offsetHeight
    ruler = rect.width
    headingWidth = get('.hdg').offsetWidth
    headingHeight = get('.hdg').offsetHeight
    compass.place(rect.left + rect.width / 2, rect.top + strip, ruler + 4, 90)
    const span = get('.flight-path').getBoundingClientRect().width
    bird.place(0, 0, span + 2, (span * 32) / 56 + 2)
    bird.paint((c) => {
      c.scale(span / 56, span / 56)
      c.lineWidth = 2.6
      c.lineCap = 'round'
      c.stroke(marker)
    })
    speedKey = heightKey = ''
    headingKey = NaN
    redraw()
  }
  for (const el of [panel, ...tapes, scale, get('.hdg'), get('.tape-value'), get('.flight-path')])
    observer.observe(el)
  resize()

  function tape(c: Ink, alt: boolean, value: number, speed: number, crashed: boolean) {
    // Both scales have their pointer at y = 0. Only the graduations scroll.
    const sign = alt ? 1 : -1
    const at = -sign * (w / 2 - 1)
    const unit = value / (alt ? 50 : 5)
    const step = Math.max(half * 0.132, 13)
    c.beginPath()
    c.moveTo(at + sign * w * 0.7, -half)
    c.lineTo(at, -half)
    c.lineTo(at, half)
    c.lineTo(at + sign * w * 0.7, half)
    c.stroke()
    c.font = '600 ' + Math.round(Math.max(12, size * 0.67)) + 'px Inter, sans-serif'
    c.textAlign = alt ? 'left' : 'right'
    for (let i = Math.max(0, Math.floor(unit) - 8); i <= unit + 8; i++) {
      const y = (unit - i) * step
      const room = Math.min(half - Math.abs(y) - 4, Math.abs(y) - h / 2 - 7)
      if (room <= 0) continue
      c.globalAlpha = Math.min(1, room / 10)
      c.fillRect(at, y - 0.75, sign * (i % 2 ? 8 : 16), 1.5)
      if (!(i % 2)) c.fillText(String(i * (alt ? 50 : 5)), at + sign * 22, y, w - 24)
    }
    c.globalAlpha = 1
    c.save()
    c.scale((-sign * w) / 116, h / 40)
    c.translate(-58, -20)
    c.stroke(pointer)
    c.restore()
    c.textAlign = 'center'
    c.font = '650 ' + Math.max(9, size * 0.48) + 'px Inter, sans-serif'
    c.fillText(alt ? 'ALT' : 'SPD', sign * w * 0.34, 1)
    c.font = '600 ' + size + 'px Inter, sans-serif'
    c.fillText(alt && crashed ? '—' : String(Math.round(value)), -sign * w * 0.07, 1, w * 0.61)
    c.font = '600 ' + size * 0.8 + 'px Inter, sans-serif'
    c.fillText((alt ? 'VS ' : 'GS ') + (alt && speed > 0 ? '+' : '') + speed, 0, half + h / 2, w)
  }

  function bearing(c: Ink, hdg: number) {
    if (strip) {
      c.fillRect(-ruler / 2, -1.5, ruler, 1.5)
      for (let i = Math.ceil(hdg / 5) - 10; i <= hdg / 5 + 10; i++) {
        const x = (i * 5 - hdg) * ruler * 0.0097
        const v = (i * 5 + 360) % 360
        c.globalAlpha = Math.min(1, (ruler / 2 - Math.abs(x)) / (ruler * 0.18))
        c.fillRect(x - 0.5, 0, 1, v % 15 ? -8 : -13)
        if (v % 15) continue
        c.font = v % 45 ? '600 ' + label + 'px Inter, sans-serif' : '700 ' + (label + 1) + 'px Inter, sans-serif'
        c.fillText(
          v % 45 ? formatHeading(v) : ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'][v / 45],
          x,
          -strip + 10,
        )
      }
      c.globalAlpha = 1
    }
    c.save()
    c.scale(headingWidth / 82, headingHeight / 40)
    c.translate(-41, 0)
    c.stroke(heading)
    c.restore()
    c.font = '600 ' + Math.round(headingHeight * 0.47) + 'px Inter, sans-serif'
    c.fillText(formatHeading(hdg) + '°', 0, headingHeight * 0.61)
  }

  function draw(f: Flight, view: T.PerspectiveCamera, width: number, height: number, gl: T.WebGLRenderer) {
    // Scrolling a scale by less than a fraction of a pixel can wait.
    // Each texture only needs uploading when its own readings change.
    const speed = Math.round(f.ias * 10) + '/' + f.groundSpeedKt + '/' + Math.round(f.ias)
    const altitude = Math.round(f.wheelHeightFt) + '/' + f.verticalSpeedFpm + '/' + f.crashed
    if (speedKey !== speed) {
      speedKey = speed
      left.paint((c) => tape(c, false, f.ias, f.groundSpeedKt, f.crashed))
    }
    if (heightKey !== altitude) {
      heightKey = altitude
      right.paint((c) => tape(c, true, f.wheelHeightFt, f.verticalSpeedFpm, f.crashed))
    }
    if (headingKey !== Math.floor(f.hdg * 20)) {
      headingKey = Math.floor(f.hdg * 20)
      compass.paint((c) => bearing(c, f.hdg))
    }
    const point = flightPath(f, view)
    bird.mesh.visible = !!point
    if (point) bird.mesh.position.set(((point.x + 1) * width) / 2, ((point.y - 1) * height) / 2, -1)
    if (camera.right !== width || camera.bottom !== -height) {
      camera.right = width
      camera.bottom = -height
      camera.updateProjectionMatrix()
    }
    const clear = gl.autoClear
    gl.autoClear = false
    try {
      gl.render(scene, camera)
    } finally {
      gl.autoClear = clear
    }
  }
  return {
    draw,
    dispose() {
      observer.disconnect()
      for (const item of [left, right, compass, bird]) item.dispose()
      quad.dispose()
    },
  }
}
