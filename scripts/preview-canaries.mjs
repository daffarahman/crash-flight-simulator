// Capture the same terrain, terminals and ocean as the playable map.
// Raw aerial photo tiles stop offshore and can include blank borders.
import { writeFileSync } from 'node:fs'
import { chromium } from 'playwright'
import { createServer } from 'vite'

const server = await createServer({ server: { host: '127.0.0.1', port: 4387 } })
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
  const errors = []
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text())
  })
  const previews = await page.evaluate(async () => {
    const T = await import('/node_modules/three/build/three.module.js')
    const { environment, landscape } = await import('/src/terrain.ts')
    const { islandTerminals } = await import('/src/airport.ts')
    const { canaryFields } = await import('/src/world.ts')
    const { islandPhotos, islandKeys, loadCanaries } = await import('/src/canaries.ts')
    const { clouds } = await import('/src/clouds.ts')
    const { water } = await import('/src/water.ts')
    const { setDaylight, daylight } = await import('/src/daylight.ts')

    loadCanaries(await (await fetch('/canaries.bin')).arrayBuffer())
    const photos = {}
    const loader = new T.TextureLoader()
    for (const key of [...Object.keys(islandPhotos), ...islandKeys.flatMap((k) => [k + '-0', k + '-1'])]) {
      photos[key] = await loader.loadAsync('/' + key + '.jpg')
      photos[key].name = key
    }
    const renderer = new T.WebGLRenderer({ antialias: true, stencil: true })
    const scene = new T.Scene()
    const sky = environment()
    const sun = new T.DirectionalLight(0xffecd1, 2)
    const weather = clouds()
    weather.update(0, false, { density: 25, base: 3000, top: 5100 })
    const ground = landscape(photos, weather.uniforms)
    const sea = water(true)
    scene.add(sky, weather.mesh, sun, new T.HemisphereLight(0xd5e6ff, 0x968674, 1.7))
    scene.add(ground.group, islandTerminals(), sea.group)

    const canvas = document.createElement('canvas')
    canvas.width = 720
    canvas.height = 320
    const ctx = canvas.getContext('2d')
    ctx.imageSmoothingQuality = 'high'
    renderer.setSize(canvas.width * 2, canvas.height * 2)
    const camera = new T.PerspectiveCamera(31, canvas.width / canvas.height, 0.34, 49000)
    const images = {}
    function capture(id, eye, target, minutes) {
      setDaylight(minutes, eye)
      sun.position.copy(daylight.keyDir.value)
      camera.position.copy(eye)
      camera.lookAt(target)
      sky.position.copy(eye)
      ground.update(eye)
      sea.update({ elapsed: 0, effects: [] }, camera, 1)
      renderer.render(scene, camera)
      ctx.drawImage(renderer.domElement, 0, 0, canvas.width, canvas.height)
      images[id] = canvas.toDataURL('image/jpeg', 0.91)
    }
    // Eye along the runway, lateral offset, eye height, aim along runway
    // and local solar time. Keep the runway in the middle of wide crops.
    const views = {
      GCLP: [-650, 1280, 600, 1320, 570],
      GCXO: [-950, 1050, 570, 1350, 875],
      GCTS: [3850, 1470, 690, 1720, 565],
      GCFV: [-670, 1510, 630, 1450, 600],
      GCRR: [-640, 940, 495, 1110, 555],
      GCLA: [2740, 900, 530, 1200, 610],
      GCGM: [1890, 690, 305, 780, 665],
      GCHI: [-390, -540, 330, 540, 590],
      GCLB: [-210, 365, 185, 370, 585],
    }
    for (const field of canaryFields) {
      const [d, r, h, aim, minutes] = views[field.id]
      capture(field.id, field.at(d, r, h), field.at(aim), minutes)
    }
    capture('canaries', new T.Vector3(41500, 1500, 287000), new T.Vector3(36300, 0, 293000), 570)
    return images
  })
  if (errors.length) throw new Error(errors.join('\n'))
  for (const [name, jpg] of Object.entries(previews))
    writeFileSync('public/preview-' + name + '.jpg', Buffer.from(jpg.split(',')[1], 'base64'))
} finally {
  await browser.close()
  await server.close()
}
