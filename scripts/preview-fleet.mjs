// Render the fleet cutouts directly from the flight meshes and shaders.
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
  const previews = await page.evaluate(async (selection) => {
    const T = await import('/node_modules/three/build/three.module.js')
    const { makePlane, parseParts } = await import('/src/plane.ts')
    const { aircraftFile } = await import('/src/aircraft.ts')
    const { Flight } = await import('/src/flight.ts')
    const { setDaylight, daylight } = await import('/src/daylight.ts')
    setDaylight(550)
    daylight.keyDir.value.set(0.48, 0.64, -0.59).normalize()
    const renderer = new T.WebGLRenderer({ antialias: true, alpha: true })
    const canvas = document.createElement('canvas')
    // Orthographic bounds in metres, leaving a little clearance at each wingtip.
    const bounds = {
      175: [-16.7, 12.1, 6.7, -7.2],
      320: [-20, 14.1, 8.2, -8.6],
      777: [-33, 23, 13, -14.4],
      787: [-34, 22.4, 12.6, -14.8],
      10: [-29, 21, 12.2, -12.7],
      172: [-5.2, 4.8, 2.9, -3.2],
      330: [-33, 18.5, 11, -11.5],
      380: [-46.7, 21.2, 12, -18.3],
      757: [-22.8, 16, 8.95, -9.25],
      747: [-37.5, 21.5, 13, -14.5],
    }
    const images = {}
    for (const [model, [left, right, top, bottom]] of Object.entries(bounds)) {
      if (selection.length && !selection.includes(model)) continue
      const data = parseParts(
        await (await fetch('/' + aircraftFile(model) + '.json')).json(),
        await (await fetch('/' + aircraftFile(model) + '.bin')).arrayBuffer(),
      )
      const plane = makePlane(data, model)
      const scene = new T.Scene()
      scene.add(plane.group)
      plane.update(new Flight(model))
      const camera = new T.OrthographicCamera(left, right, top, bottom, 1, 300)
      // Look over the shoulder of the aircraft, higher for the high-wing trainer.
      camera.position.set(70, model === '172' ? 77 : 49, 85)
      camera.lookAt(0, 0, 0)
      canvas.width = 600
      canvas.height = Math.round((canvas.width * (top - bottom)) / (right - left))
      renderer.setSize(canvas.width * 3, canvas.height * 3)
      renderer.render(scene, camera)
      const ctx = canvas.getContext('2d')
      ctx.imageSmoothingQuality = 'high'
      ctx.drawImage(renderer.domElement, 0, 0, canvas.width, canvas.height)
      images[aircraftFile(model)] = canvas.toDataURL()
    }
    return images
  }, process.argv.slice(2))
  for (const [model, png] of Object.entries(previews))
    writeFileSync('public/preview-' + model + '.png', Buffer.from(png.split(',')[1], 'base64'))
} finally {
  await browser.close()
  await server.close()
}
