import { strict as assert } from 'node:assert'
import { readFileSync } from 'node:fs'
import { chromium } from 'playwright'
import { preview } from 'vite'

// Run against the production bundle. Serve a real update and failed responses
// without changing dist or routing around the browser's service worker.
let revision = 0
let failCheck = false
let failInstall = false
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
          if ((failCheck && file === '/sw.js') || (failInstall && file === '/credits.txt')) {
            res.writeHead(503)
            return res.end('Unavailable')
          }
          if (revision && file === '/sw.js') {
            res.setHeader('Content-Type', 'text/javascript')
            return res.end(
              readFileSync('dist/sw.js', 'utf8').replace(
                'flight-shell-',
                'flight-shell-test-' + revision + '-',
              ),
            )
          }
          if (fail && file === '/samedan.bin') {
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
    const settingsKey = 'flight-settings-v1'
    if (!localStorage.getItem(settingsKey))
      localStorage.setItem(settingsKey, JSON.stringify({ model: 'retired', volume: 0.39 }))
    window.orientationRequests = []
    screen.orientation.lock = async (mode) => {
      window.orientationRequests.push(mode)
      if (!document.fullscreenElement) throw new DOMException('Fullscreen required', 'SecurityError')
    }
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
  const close = () => click('.menu-screen [aria-label="Close"], .panel [aria-label="Close"]')
  const menu = page.getByRole('button', { name: 'Menu', exact: true })
  const openMenuItem = async (title) => {
    await menu.click()
    await page.getByTitle(title, { exact: true }).click()
  }
  const check = page.getByRole('button', { name: 'Check for updates', exact: true })
  const shot = async (name) => {
    if (process.env.PWA_SHOTS)
      await page.screenshot({ path: '.cache/pwa-' + name + '.jpg', type: 'jpeg', quality: 85 })
  }
  const url = server.resolvedUrls.local[0]
  await page.goto(url)
  await wait('.rotate-notice')
  const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('flight-settings-v1')))
  assert.equal(saved.model, '172')
  assert.equal(saved.volume, 0.39)
  await shot('rotate')
  assert.equal(await page.getByRole('button', { name: 'Free flight' }).count(), 0)
  assert.deepEqual(await page.evaluate(() => window.orientationRequests), ['landscape'])
  await click('.rotate-notice button')
  await page.waitForFunction(() => window.orientationRequests.length === 2)
  assert.deepEqual(await page.evaluate(() => window.orientationRequests), ['landscape', 'landscape'])
  await page.setViewportSize({ width: 844, height: 390 })
  await page.evaluate(() => document.exitFullscreen())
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
  const app = JSON.parse(manifest.data)
  assert.equal(app.name, 'Crash Flight Sim')
  assert.equal(app.short_name, app.name)
  assert.equal(await page.title(), app.name)
  for (const key of ['application-name', 'apple-mobile-web-app-title']) {
    assert.equal(await page.locator(`meta[name="${key}"]`).getAttribute('content'), app.name)
  }
  assert.equal(app.display, 'standalone')
  assert.equal(app.orientation, 'landscape')
  assert.deepEqual((await cdp.send('Page.getInstallabilityErrors')).installabilityErrors, [])
  await wait('.game canvas')
  await page.locator('.menu-poster').waitFor({ state: 'hidden' })
  // A built game on loopback must still start as a guest without a backend.
  assert.equal(await page.locator('.fleet .locked').count(), 9)
  await openMenuItem('Profile')
  await wait('.account-profile:has-text("Guest pilot")')
  assert.equal(await page.locator('.google-login').count(), 0)
  await close()
  await shot('light-preview')
  for (const file of ['/preview-valley.bin', '/preview-valley.webp']) {
    assert(await page.evaluate(async (path) => !!(await caches.match(path)), file), file)
  }
  const savedFiles = () =>
    page.evaluate(async () =>
      (await (await caches.open('flight-assets')).keys()).map((r) => new URL(r.url).pathname).sort(),
    )
  assert.deepEqual(await savedFiles(), ['/zezna172.bin', '/zezna172.json'])
  await click('.fleet button:has-text("Zezna")')
  await click('.flight-modes button:has-text("Free flight")')
  assert(!seen.has('/engadin.bin') && !seen.has('/alps.bin') && !seen.has('/canaries.bin'))
  await click('.scenery button:has-text("Samedan")')
  await wait('.pack-status:has-text("Retry scenery")')
  assert.match(await page.locator('.pack-status').innerText(), /404/)
  await shot('retry')
  await click('.flight-options button:has-text("Runway")')
  await click('.positions [aria-label="Runway 21"]')
  fail = false
  await click('.menu-action:has-text("Retry scenery")')
  await wait('.game canvas')
  await wait('.menu-action:has-text("Start flight")')
  await wait('.menu-free-ready')
  assert.equal(seen.get('/samedan.bin'), 2)
  assert.deepEqual(await savedFiles(), [
    '/engadin.bin',
    '/engadin.jpg',
    '/lszs-north.jpg',
    '/lszs-south.jpg',
    '/lszs.jpg',
    '/samedan.bin',
    '/upperEngadin.jpg',
    '/zezna172.bin',
    '/zezna172.json',
  ])
  for (const ext of ['json', 'bin']) {
    assert.equal(seen.get('/zezna172.' + ext), 1)
    assert(!seen.has('/ambus330.' + ext))
    assert(!seen.has('/ambus380.' + ext))
    assert(!seen.has('/ambaing747.' + ext))
    assert(!seen.has('/ambaing757.' + ext))
    for (const file of ['ambadough10', 'ambus320', 'ambarer175', 'ambaing777', 'ambaing787'])
      assert(!seen.has('/' + file + '.' + ext))
  }
  assert.equal(seen.get('/engadin.bin'), 1)
  const compressed = await page.evaluate(
    () =>
      performance
        .getEntriesByType('resource')
        .find((r) => new URL(r.name).pathname === '/engadin.bin' && r.decodedBodySize > 0)?.encodedBodySize,
  )
  assert(compressed > 0 && compressed < 6500000, 'expected Brotli transfer, got ' + compressed)
  console.log('Manifest, missing file, retry, early setup, versioned downloads and Brotli passed')
  await wait('.fleet [aria-pressed=true]:has-text("Zezna")')
  await openMenuItem('Settings')
  await page.getByRole('combobox', { name: 'Render quality' }).selectOption('auto')
  await click('.setting:has-text("Battery saver")')
  assert.equal(await page.locator('.controlMode').count(), 0)
  assert.doesNotMatch(await page.locator('.settings').innerText(), /Weather|Impact camera shake|Hide instruments/)
  await shot('settings')
  await close()
  await click('.weather-button')
  await page.getByRole('slider', { name: 'Cloud density' }).fill('85')
  await page.getByRole('slider', { name: 'Minimum altitude' }).fill('1000')
  await page.getByRole('slider', { name: 'Maximum altitude' }).fill('2800')
  await close()
  await click('.menu-back')
  await openMenuItem('Downloads')
  await wait('.offline-summary:has-text("Ready for offline flight")')
  await wait('[aria-label="Remove Zezna 172"]')
  await wait('[aria-label="Download French Alps"]')
  assert.equal(await page.locator('.pack:has-text("Shared sky")').count(), 0)
  await shot('downloads')
  await wait('[aria-label="Remove Swiss Alps"]')
  await close()
  await network(true)
  // A phone that requires a gesture must not request motion access during setup.
  await page.addInitScript(() => {
    window.motionRequests = 0
    const query = navigator.permissions.query.bind(navigator.permissions)
    navigator.permissions.query = (permission) =>
      permission.name === 'accelerometer' ? Promise.resolve({ state: 'prompt' }) : query(permission)
    DeviceMotionEvent.requestPermission = async () => {
      window.motionRequests++
      return 'denied'
    }
  })
  await page.reload()
  await wait('.game canvas')
  await wait('.pack-status:has-text("Offline")')
  await shot('offline')
  await menu.tap()
  await wait('#update-status:has-text("Reconnect")')
  assert.ok(await check.isDisabled())
  await click('[title="Settings"]')
  await wait('.setting:has-text("Battery saver"):has-text("On")')
  assert.equal(await page.getByRole('combobox', { name: 'Render quality' }).inputValue(), 'auto')
  await close()
  await openMenuItem('Credits')
  await wait('.credits a[href="/credits.txt"]')
  assert.equal(await page.locator('.credits article').count(), 13)
  await page.locator('.credits img').evaluateAll((images) => Promise.all(images.map((img) => img.decode())))
  const notices = await page.evaluate(async () => (await fetch('/credits.txt')).text())
  for (const url of await page.locator('.credits article a').evaluateAll((links) => links.map((a) => a.href)))
    assert.ok(notices.includes(url), 'Missing source in offline credits: ' + url)
  await close()
  await wait('.fleet [aria-pressed=true]:has-text("Zezna")')
  await click('.flight-modes button:has-text("Scenarios")')
  assert.equal(await page.locator('dialog').count(), 0)
  await click('.menu-choices button:has-text("Engadin valley")')
  await click('.weather-button:has-text("85%")')
  assert.equal(await page.getByRole('slider', { name: 'Minimum altitude' }).inputValue(), '1000')
  assert.equal(await page.getByRole('slider', { name: 'Maximum altitude' }).inputValue(), '2800')
  await close()
  assert.equal(await page.locator('.control-prompt').count(), 0)
  await click('.menu-action:has-text("Start flight")')
  const prompt = page.getByRole('dialog', { name: 'Which control mode you prefer?' })
  await prompt.waitFor()
  await shot('controls')
  const tilt = prompt.getByRole('button', { name: 'Tilt' })
  const joystick = prompt.getByRole('button', { name: 'Joystick' })
  const left = await tilt.boundingBox()
  const right = await joystick.boundingBox()
  assert.ok(left.y === right.y && left.x + left.width < right.x && Math.abs(left.width - right.width) < 1)
  assert.equal(await prompt.locator('button svg').count(), 2)
  await page.keyboard.press('Space')
  assert.equal(await page.locator('.joystick, .throttle, .flightTools').count(), 0)
  assert.deepEqual(await page.evaluate(() => [window.motionRequests, window.activeLocks]), [0, 0])
  await tilt.tap()
  await wait('.control-prompt [role=status]:has-text("denied")')
  assert.equal(await page.evaluate(() => window.motionRequests), 1)
  await joystick.tap()
  await prompt.waitFor({ state: 'hidden' })
  await wait('.joystick')
  await page.keyboard.press('m')
  await wait('[aria-label="Moving map of the Engadin"]')
  await wait('.joystick')
  await page.waitForFunction(() => window.activeLocks === 1)
  await page.evaluate(() => window.dispatchEvent(new Event('pagehide')))
  await wait('.panel.pause')
  await page.waitForFunction(() => window.activeLocks === 0)
  await click('.pause .option:has-text("Settings")')
  await wait('.controlMode')
  await wait('.setting:has-text("Battery saver"):has-text("On")')
  await click('.setting:has-text("Impact camera shake")')
  await wait('.setting:has-text("Impact camera shake"):has-text("Off")')
  assert.equal(await page.evaluate(() => JSON.parse(localStorage.getItem('flight-settings-v1')).shake), false)
  await click('.settings [aria-label="Back"]')
  await click('.option:has-text("Resume flight")')
  await wait('.joystick')
  await wait('[aria-label="Moving map of the Engadin"]')
  await page.keyboard.press('m')
  await wait('[aria-label="Cycle camera"][title^="Chase view"]')
  assert.equal(seen.get('/engadin.bin'), 1)
  console.log('Cold offline launch, preferences, touch controls and Swiss flight passed')
  revision = 1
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
  // Rebuilding the WebGL scene can outlast the three-second touch idle timer.
  // Wait for the recovered flight, then wake its controls the same way a player does.
  await page.locator('.joystick').waitFor({ state: 'attached' })
  const viewport = page.viewportSize()
  await page.touchscreen.tap(viewport.width / 2, viewport.height / 2)
  await wait('.joystick')
  await page.evaluate(() => window.dispatchEvent(new Event('blur')))
  await click('.option:has-text("End Flight")')
  await page.getByRole('alertdialog', { name: 'End flight?' }).getByRole('button', { name: 'OK' }).tap()
  await wait('.pack-status:has-text("Update game")')
  // A file can have the expected length and still contain invalid bytes.
  await page.evaluate(async () => {
    const cache = await caches.open('flight-assets')
    await cache.put('/retired.bin', new Response('obsolete aircraft'))
    // Simulate a verified starter pack saved before the aircraft rename.
    const mesh = (await cache.keys()).find((key) => key.url.includes('/zezna172.bin?'))
    await cache.put(mesh.url.replace('zezna172.bin', '172.bin'), await cache.match(mesh))
    await cache.delete(mesh)
    const file = (await cache.keys()).find((key) => key.url.includes('/zezna172.json?'))
    const original = await (await cache.match(file)).arrayBuffer()
    new Uint8Array(original)[0] ^= 1
    await cache.put(file, new Response(original))
  })
  await Promise.all([page.waitForEvent('load'), click('.pack-status')])
  await wait('.game canvas')
  await page.locator('.menu-poster').waitFor({ state: 'hidden' })
  assert.equal(seen.get('/zezna172.json'), 2)
  assert.equal(seen.get('/zezna172.bin'), 1, 'A renamed mesh with the same hash should stay offline')
  assert(!(await savedFiles()).includes('/172.bin'))
  assert(!(await savedFiles()).includes('/retired.bin'), 'An update must remove retired packs')
  assert(!seen.has('/alps.bin') && !seen.has('/land.bin'))
  await menu.tap()
  await wait('[aria-label="Check for updates"]:enabled')
  const checks = seen.get('/sw.js')
  failCheck = true
  await check.tap()
  await wait('#update-status:has-text("Check failed")')
  failCheck = false
  await check.tap()
  await wait('#update-status:has-text("up to date")')
  assert.ok(seen.get('/sw.js') >= checks + 2)
  await shot('current')
  revision = 2
  // A new worker with an incomplete cache must never offer a reload.
  failInstall = true
  await check.tap()
  await wait('#update-status:has-text("Check failed")')
  assert.equal(await page.getByRole('button', { name: 'Update game' }).count(), 0)
  failInstall = false
  await check.tap()
  await wait('#update-status:has-text("Reload to apply")')
  assert.ok(await page.evaluate(async () => !!(await navigator.serviceWorker.ready).waiting))
  await shot('update')
  await Promise.all([page.waitForEvent('load'), click('#game-options [aria-label="Update game"]')])
  await wait('.game canvas')
  assert.ok(
    await page.evaluate(async () =>
      (await caches.keys()).some((key) => key.startsWith('flight-shell-test-2-')),
    ),
  )
  console.log('Manual update failure, retry, current version and opt-in reload passed')
  await openMenuItem('Downloads')
  await wait('.offline-summary:has-text("Ready for offline flight")')
  await click('[aria-label="Remove Zezna 172"]')
  await click('.pack-buttons button:text-is("Remove")')
  await wait('[aria-label="Download Zezna 172"]')
  await wait('.offline-summary:has-text("Offline setup")')
  await page.reload()
  await wait('.pack-status:has-text("Zezna 172"):has-text("Download")')
  assert.equal(seen.get('/zezna172.bin'), 1)
  await click('.pack-status')
  await page.locator('.menu-poster').waitFor({ state: 'hidden' })
  assert.equal(seen.get('/zezna172.bin'), 2)
  assert(!seen.has('/alps.bin'))
  assert.equal(seen.get('/engadin.bin'), 1)
  await openMenuItem('Downloads')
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
  await openMenuItem('Profile')
  await wait('.stats-status:has-text("Saved on this device")')
  await wait('.favorite-plane:has-text("Zezna 172")')
  await page.locator('.favorite-plane img').evaluate((img) => img.decode())
  await close()
  await click('.flight-modes button:has-text("Normal flight")')
  await wait('[aria-label="Departure"] button:first-child img')
  assert(
    await page
      .locator('.hangar-row img')
      .evaluateAll((images) => images.length === 14 && images.every((image) => image.naturalWidth > 0)),
  )
  assert.equal(await page.locator('.fleet button:disabled').count(), 9)
  assert.equal(await page.locator('.scenery button:disabled').count(), 2)
  assert.equal(await page.locator('.scenery [aria-pressed=true]').count(), 0)
  await wait('.fleet [aria-pressed=true]:has-text("Zezna 172")')
  await click('.menu-back')
  await click('.flight-modes button:has-text("Scenarios")')
  await wait('.menu-choices')
  assert.equal(await page.locator('.menu-choices button').count(), 1)
  await click('.menu-choices button:has-text("Engadin valley")')
  await wait('.menu-action:disabled:has-text("Offline")')
  await wait('.pack-status:has-text("Swiss Alps"):has-text("Reconnect to download")')
  assert(!seen.has('/alps.bin') && !seen.has('/land.bin') && !seen.has('/region.jpg'))
  await network(false)
  await wait('.menu-action:has-text("Start flight")')
  assert.equal(seen.get('/engadin.bin'), 2)
  assert(!seen.has('/alps.bin'))
  const swissFiles = await savedFiles()
  await openMenuItem('Downloads')
  await wait('.offline-summary:has-text("Ready for offline flight")')
  await click('[aria-label="Download French Alps"]')
  await wait('[aria-label="Remove French Alps"]')
  assert.equal(seen.get('/alps.bin'), 1)
  await click('[aria-label="Remove French Alps"]')
  await click('.pack-buttons button:text-is("Remove")')
  await wait('[aria-label="Download French Alps"]')
  await wait('.offline-summary:has-text("Ready for offline flight")')
  assert.deepEqual(await savedFiles(), swissFiles)
  assert(!seen.has('/canaries.bin'))
  await click('[aria-label="Download Canary Islands"]')
  await wait('[aria-label="Remove Canary Islands"]')
  assert.equal(seen.get('/canaries.bin'), 1)
  const islandFiles = await savedFiles()
  for (const file of ['/canaries.jpg', '/tenerife.jpg', '/gclp-1.jpg', '/gcxo-0.jpg'])
    assert(islandFiles.includes(file), file)
  await click('[aria-label="Remove Canary Islands"]')
  await click('.pack-buttons button:text-is("Remove")')
  await wait('[aria-label="Download Canary Islands"]')
  assert.deepEqual(await savedFiles(), swissFiles)
  console.log('Reconnection and independent French and Canary Islands map save and removal passed')
  await network(true)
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
