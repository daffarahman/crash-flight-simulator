import * as T from 'three'
import type { Flight } from '../flight'

type Context = CanvasRenderingContext2D

export function rect(c: Context, color: string, x: number, y: number, w: number, h: number, r = 1) {
  c.fillStyle = color
  c.beginPath()
  c.roundRect(x - w / 2, y - h / 2, w, h, r)
  c.fill()
}

export function label(
  c: Context,
  s: string,
  x: number,
  y: number,
  size = 5,
  color = '#f5f1de',
  font = 'Arial',
) {
  c.fillStyle = color
  c.font = 'bold ' + size + 'px ' + font
  c.fillText(s, x, y)
}

function canvas(w: number, h: number, scale: number) {
  const el = document.createElement('canvas')
  el.width = w * scale
  el.height = h * scale
  const c = el.getContext('2d', { alpha: false, willReadFrequently: true })!
  c.scale(scale, scale)
  c.translate(w / 2, 0)
  c.textAlign = 'center'
  c.textBaseline = 'middle'
  return c
}

// Artwork is in millimetres from the panel's top centre. Only this one
// texture changes in flight. Bezels, legends and dial scales are baked once.
export class Panel {
  readonly c: Context
  readonly map: T.CanvasTexture
  private live: Context
  private draws: ((c: Context, f: Flight) => void)[] = []
  private last = -1
  constructor(
    public width: number,
    public height: number,
    scale: number,
    paint: string,
  ) {
    const c = (this.c = canvas(width, height, scale))
    this.live = canvas(width, height, scale)
    this.map = new T.CanvasTexture(this.live.canvas)
    this.map.colorSpace = T.SRGBColorSpace
    this.map.anisotropy = 4
    c.fillStyle = paint
    c.fillRect(-width / 2, 0, width, height)
    const fade = c.createLinearGradient(0, 0, 0, height)
    fade.addColorStop(0, '#07090de0')
    fade.addColorStop(0.11, '#12182138')
    fade.addColorStop(0.42, '#14182206')
    fade.addColorStop(0.95, '#0d111967')
    fade.addColorStop(1, '#101419')
    c.fillStyle = fade
    c.fillRect(-width / 2, 0, width, height)
    // Fine painted-metal grain, stable across frames and camera movement.
    const pixels = c.getImageData(0, 0, c.canvas.width, c.canvas.height)
    let seed = 34
    for (let i = 0; i < pixels.data.length; i += 4) {
      seed = Math.imul(seed, 1664525) + 1013904223
      const d = (seed >> 28) * 0.65
      for (let j = i; j < i + 3; j++) pixels.data[j] += d
    }
    c.putImageData(pixels, 0, 0)
  }
  animate(draw: (c: Context, f: Flight) => void) {
    this.draws.push(draw)
  }
  update(f: Flight, hz: number) {
    if (f.elapsed >= this.last && f.elapsed - this.last < 1 / hz) return
    this.last = f.elapsed
    const c = this.live
    c.drawImage(this.c.canvas, -this.width / 2, 0, this.width, this.height)
    for (const draw of this.draws) draw(c, f)
    this.map.needsUpdate = true
  }
  tag(x: number, y: number, w: number, s: string, size = 6, base = '#20252a') {
    rect(this.c, base, x, y, w, size * 1.85, 1.5)
    label(this.c, s, x, y + 0.4, size)
  }
  lamp(x: number, y: number, w: number, s: string, on: (f: Flight) => boolean, color = '#f29e48') {
    this.animate((c, f) => {
      const active = on(f)
      rect(c, '#111519', x, y, w, 17, 2)
      rect(c, active ? color : '#282a2b', x, y, w - 3, 14)
      label(c, s, x, y + 0.4, 6, active ? '#221b17' : '#a4a396')
    })
  }
}
