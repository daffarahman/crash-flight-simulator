// Render the fleet cutout directly from the flight mesh and shader.
import { writeFileSync } from 'node:fs'
import { chromium } from 'playwright'
import { createServer } from 'vite'

const server = await createServer({ server: { host: '127.0.0.1', port: 4386 } })
await server.listen()
const browser = await chromium.launch({
  channel: process.env.CHROME_CHANNEL || 'chrome',
  args: ['--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'],
})
try {
  const page = await browser.newPage()
  await page.route('**/render.html', (route) =>
    route.fulfill({ contentType: 'text/html', body: '<body></body>' }),
  )
  await page.goto(server.resolvedUrls.local[0] + 'render.html')
  page.on('console', (m) => {
    if (m.type() === 'error') console.error(m.text())
  })
  const png = await page.evaluate(async () => {
    const T = await import('/node_modules/three/build/three.module.js')
    const { makePlane, parseParts } = await import('/src/plane.ts')
    const { Flight } = await import('/src/flight.ts')
    const { setDaylight, daylight } = await import('/src/daylight.ts')
    const data = parseParts(
      await (await fetch('/747.json')).json(),
      await (await fetch('/747.bin')).arrayBuffer(),
    )
    const plane = makePlane(data, '747')
    const flight = new Flight('747')
    const scene = new T.Scene()
    scene.add(plane.group)
    setDaylight(550)
    daylight.keyDir.value.set(0.38, 0.88, -0.29).normalize()
    const renderer = new T.WebGLRenderer({ antialias: true, alpha: true })
    const width = 816,
      height = 300
    renderer.setSize(width * 3, height * 3)
    const camera = new T.OrthographicCamera(-37.4, 37.4, 13.75, -13.75, 1, 300)
    camera.position.set(78, 12, -62)
    camera.lookAt(0, 4.7, 2)
    plane.update(flight)
    renderer.render(scene, camera)
    const canvas = document.createElement('canvas')
    canvas.width = width
    canvas.height = height
    const ctx = canvas.getContext('2d')
    ctx.imageSmoothingQuality = 'high'
    ctx.drawImage(renderer.domElement, 0, 0, width, height)
    return canvas.toDataURL()
  })
  writeFileSync('public/preview-747.png', Buffer.from(png.split(',')[1], 'base64'))
} finally {
  await browser.close()
  await server.close()
}
