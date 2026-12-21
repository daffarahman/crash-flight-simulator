import { strict as assert } from 'node:assert'
import { readFileSync } from 'node:fs'
import { chromium } from 'playwright'
import { preview } from 'vite'

// Run against the production bundle. Serve a real update and failed responses
// without changing dist or routing around the browser's service worker.
let revision = false
let fail = true
const seen = new Map()
const server = await preview({
  preview: { host: '127.0.0.1', port: 4356 },
  plugins: [
    {
      name: 'simulate-network',
      enforce: 'pre',
      configurePreviewServer(server) {
        server.middlewares.use((req, res, next) => {
          const file = req.url.split('?')[0]
          seen.set(file, 1 + (seen.get(file) || 0))
          // Mirror Cloudflare Workers Static Assets' clean HTML URLs.
          if (file === '/index.html') {
            res.writeHead(307, { Location: '/' })
            return res.end()
          }
          if (revision && file === '/sw.js') {
            res.setHeader('Content-Type', 'text/javascript')
            return res.end(readFileSync('dist/sw.js', 'utf8').replace('flight-shell-', 'flight-shell-test-'))
          }
          if (fail && file === '/land.bin') {
            res.writeHead(404)
            return res.end('Missing')
          }
          next()
        })
      },
    },
  ],
})
let context
try {
  context = await chromium.launchPersistentContext('', {
    channel: process.env.CHROME_CHANNEL || 'chrome',
    headless: true,
    args: ['--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'],
    viewport: { width: 390, height: 844 },
    hasTouch: true,
    isMobile: true,
    reducedMotion: 'reduce',
  })
  const page = await context.newPage()
  await page.addInitScript(() => {
    window.activeLocks = 0
    Object.defineProperty(navigator, 'wakeLock', {
      value: {
        async request(kind) {
          if (kind === 'screen') window.activeLocks++
          return {
            async release() {
              window.activeLocks--
            },
          }
        },
      },
    })
  })
  const errors = []
  page.on('pageerror', (error) => errors.push(error.message))
  page.setDefaultTimeout(45000)
  const wait = (selector) => page.locator(selector).first().waitFor()
  const click = (selector) => page.locator(selector).first().click()
  const close = () => click('.panel [aria-label="Close"]')
  const shot = async (name) => {
    if (process.env.PWA_SHOTS)
      await page.screenshot({ path: '.cache/pwa-' + name + '.jpg', type: 'jpeg', quality: 85 })
  }
  const url = server.resolvedUrls.local[0]
  await page.goto(url)
  await wait('.menu-mode')
  await page.evaluate(() => navigator.serviceWorker.ready)
  assert.equal(
    await page.evaluate(async () => (await caches.match('/'))?.redirected),
    false,
    'Offline navigation must use the direct homepage response',
  )
  assert.equal(seen.get('/index.html') || 0, 0)
  const cdp = await context.newCDPSession(page)
  // Chrome can emulate failed requests separately from navigator.onLine.
  async function network(offline) {
    await context.setOffline(offline)
    await cdp.send('Network.overrideNetworkState', {
      offline,
      latency: 0,
      downloadThroughput: -1,
      uploadThroughput: -1,
    })
    if (offline) {
      const unreachable = await page.evaluate(() =>
        fetch('/network-probe', { cache: 'no-store' }).then(
          () => false,
          () => true,
        ),
      )
      assert(unreachable, 'browser must be disconnected from the server')
    }
  }
  const manifest = await cdp.send('Page.getAppManifest')
  assert.equal(manifest.errors.filter((e) => e.critical).length, 0)
  assert.equal(JSON.parse(manifest.data).display, 'standalone')
  assert.deepEqual((await cdp.send('Page.getInstallabilityErrors')).installabilityErrors, [])
  await wait('.pack-status:has-text("Retry scenery")')
  assert.match(await page.locator('.pack-status').innerText(), /404/)
  assert.equal(await page.locator('.game canvas').count(), 0)
  await shot('retry')
  await click('.fleet button:has-text("Cessna")')
  await click('.flight-modes button:has-text("Free Flight")')
  await click('.scenery button:has-text("Samedan")')
  await click('.flight-options button:has-text("Runway")')
  await click('.positions [aria-label="Runway 21"]')
  fail = false
  await click('.menu-action:has-text("Retry scenery")')
  await wait('.game canvas')
  await wait('.menu-action:has-text("Start flight")')
  await wait('.menu-free-ready')
  assert.equal(seen.get('/land.bin'), 2)
  for (const ext of ['json', 'bin']) {
    assert.equal(seen.get('/172.' + ext), 1)
    for (const jet of ['707', '320']) assert(!seen.has('/' + jet + '.' + ext))
  }
  assert.equal(seen.get('/engadin.bin'), 1)
  const alps = await page.evaluate(
    () =>
      performance
        .getEntriesByType('resource')
        .find((r) => new URL(r.name).pathname === '/alps.bin' && r.decodedBodySize > 0)?.encodedBodySize,
  )
  assert(alps > 0 && alps < 13000000, 'expected Brotli transfer, got ' + alps)
  console.log('Manifest, missing file, retry, early setup, versioned downloads and Brotli passed')
  await click('.menu-back')
  await wait('.fleet [aria-pressed=true]:has-text("Cessna")')
  await click('[title="Settings"]')
  await page.selectOption('select', 'auto')
  await click('.setting:has-text("Battery saver")')
  await click('.setting:has-text("Impact camera shake")')
  await shot('settings')
  await close()
  await click('[title="Downloads"]')
  await wait('.offline-summary:has-text("Ready for offline flight")')
  await wait('[aria-label="Remove Cessna 172"]')
  await shot('downloads')
  await wait('[aria-label="Remove Swiss Alps"]')
  await close()
  await network(true)
  await page.reload()
  await wait('.game canvas')
  await wait('.pack-status:has-text("Offline")')
  await shot('offline')
  await click('[title="Settings"]')
  await wait('.setting:has-text("Battery saver"):has-text("On")')
  await wait('.setting:has-text("Impact camera shake"):has-text("Off")')
  await close()
  await wait('.fleet [aria-pressed=true]:has-text("Cessna")')
  await click('.flight-modes button:has-text("Scenarios")')
  assert.equal(await page.locator('dialog').count(), 0)
  await click('.menu-choices [aria-pressed=true]:has-text("Engadin valley")')
  await click('.menu-action:has-text("Start flight")')
  await wait('[aria-label="Moving map of the Engadin"]')
  await wait('.joystick')
  await page.waitForFunction(() => window.activeLocks === 1)
  await page.evaluate(() => window.dispatchEvent(new Event('pagehide')))
  await wait('.panel.pause')
  await page.waitForFunction(() => window.activeLocks === 0)
  await click('.option:has-text("Resume flight")')
  await wait('.joystick')
  assert.equal(seen.get('/engadin.bin'), 1)
  console.log('Cold offline launch, preferences, touch controls and Swiss flight passed')
  revision = true
  await network(false)
  await page.evaluate(async () => {
    const registration = await navigator.serviceWorker.ready
    await registration.update()
  })
  await page.waitForFunction(async () => !!(await navigator.serviceWorker.ready).waiting)
  assert.equal(await page.getByText('Update game').count(), 0)
  await page.evaluate(() => {
    const gl = document.querySelector('.game canvas').getContext('webgl2')
    window.testLoss = gl.getExtension('WEBGL_lose_context')
    window.testLoss.loseContext()
  })
  await wait('.graphics-error')
  await page.waitForFunction(() => window.activeLocks === 0)
  await page.evaluate(() => window.testLoss.restoreContext())
  await page.locator('.graphics-error').waitFor({ state: 'hidden' })
  await wait('.panel.pause')
  await click('.option:has-text("Resume flight")')
  await wait('.joystick')
  await page.evaluate(() => window.dispatchEvent(new Event('blur')))
  await click('.option:has-text("Main menu")')
  await wait('.pack-status:has-text("Update game")')
  // A file can have the expected length and still contain invalid bytes.
  await page.evaluate(async () => {
    const cache = await caches.open('flight-assets')
    const file = (await cache.keys()).find((key) => key.url.includes('/land.bin?'))
    const original = await (await cache.match(file)).arrayBuffer()
    new Uint8Array(original)[0] ^= 1
    await cache.put(file, new Response(original))
  })
  await Promise.all([page.waitForEvent('load'), click('.pack-status')])
  await wait('.game canvas')
  assert.equal(seen.get('/alps.bin'), 1)
  assert.equal(seen.get('/land.bin'), 3)
  await click('[title="Downloads"]')
  await wait('.offline-summary:has-text("Ready for offline flight")')
  await click('[aria-label="Remove Cessna 172"]')
  await click('.pack-buttons button:text-is("Remove")')
  await wait('[aria-label="Download Cessna 172"]')
  await wait('.offline-summary:has-text("Offline setup")')
  await page.reload()
  await wait('.pack-status:has-text("Cessna 172"):has-text("Download")')
  assert.equal(seen.get('/172.bin'), 1)
  await click('.pack-status')
  await page.locator('.menu-poster').waitFor({ state: 'hidden' })
  assert.equal(seen.get('/172.bin'), 2)
  assert.equal(seen.get('/alps.bin'), 1)
  assert.equal(seen.get('/engadin.bin'), 1)
  await click('[title="Downloads"]')
  await wait('.offline-summary:has-text("Ready for offline flight")')
  await click('[aria-label="Remove Swiss Alps"]')
  await click('.pack-buttons button:text-is("Remove")')
  await wait('[aria-label="Download Swiss Alps"]')
  await wait('.offline-summary:has-text("Offline setup")')
  assert(
    !(await page.evaluate(async () =>
      (await (await caches.open('flight-assets')).keys()).some((k) => k.url.includes('engadin.bin')),
    )),
  )
  await close()
  console.log(
    'Context recovery, menu update, cache reuse, integrity repair and independent pack removal passed',
  )
  if (process.env.PWA_SHOTS) {
    for (const [width, height] of [
      [1440, 900],
      [1024, 768],
      [820, 1180],
      [768, 1024],
      [390, 844],
      [320, 568],
      [844, 390],
    ]) {
      await page.setViewportSize({ width, height })
      await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))))
      await shot(width)
      assert(await page.locator('.menu').evaluate((m) => m.scrollWidth <= m.clientWidth))
    }
  }
  await network(true)
  await page.reload()
  await wait('.game canvas')
  await click('.flight-modes button:has-text("Normal Flight")')
  await wait('[aria-label="Departure"] button:first-child img')
  assert(
    await page
      .locator('.hangar-row img')
      .evaluateAll((images) => images.length === 6 && images.every((image) => image.naturalWidth > 0)),
  )
  assert.equal(await page.locator('.fleet button:disabled, .scenery button:disabled').count(), 4)
  assert.equal(await page.locator('.scenery [aria-pressed=true]').count(), 0)
  await wait('.fleet [aria-pressed=true]:has-text("Cessna 172")')
  await click('.menu-back')
  await click('.flight-modes button:has-text("Scenarios")')
  await wait('.menu-choices')
  assert.equal(await page.locator('.menu-choices button').count(), 1)
  await click('.menu-choices [aria-pressed=true]:has-text("Engadin valley")')
  await wait('.menu-action:disabled:has-text("Offline")')
  await page.addInitScript(() => {
    const getContext = HTMLCanvasElement.prototype.getContext
    HTMLCanvasElement.prototype.getContext = function (kind, ...options) {
      return kind === 'webgl2' ? null : getContext.call(this, kind, ...options)
    }
  })
  await page.reload()
  await wait('.graphics-error:has-text("WebGL 2 is unavailable")')
  assert.deepEqual(errors, [])
  console.log(
    'Offline guest limits, missing Swiss map, wake lock, background pause and WebGL fallback passed',
  )
} finally {
  await context?.close()
  await server.close()
}
