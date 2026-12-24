import { chromium } from 'playwright'
import { strict as assert } from 'node:assert'
import { createServer } from 'vite'
// Exercise the complete fleet with a simulated signed-in session.
const server = process.env.TEST_URL
  ? undefined
  : await createServer({
      define: { 'import.meta.env.VITE_GAME_API_ORIGIN': JSON.stringify('http://localhost:9080') },
      server: { host: 'localhost', port: 4368 },
    })
await server?.listen()
const browser = await chromium.launch({
  channel: process.env.CHROME_CHANNEL || 'chrome',
  headless: true,
  args: ['--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'],
})
try {
  const page = await browser.newPage({ viewport: { width: 1280, height: 760 } })
  const errors = []
  const assets = []
  const maps = []
  page.on('request', (request) => {
    const path = new URL(request.url()).pathname
    const file = path.split('/').pop()
    if (['alps.bin', 'land.bin', 'engadin.bin', 'samedan.bin', 'canaries.bin', 'sky.jpg'].includes(file)) maps.push(file)
    const match = path.match(/\/(zezna172|ambus330|ambus380|ambaing747|ambaing757|ambaing777|ambaing787|ambarer175|ambus320|ambadough10)\.(bin|json)$/)
    if (match) assets.push(match[0])
  })
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text())
  })
  page.on('pageerror', (e) => errors.push(e.message))
  page.setDefaultTimeout(20000)
  await page.emulateMedia({ reducedMotion: 'reduce' })
  const game = process.env.TEST_URL || server.resolvedUrls.local[0]
  let player = { id: 'test', displayName: 'Test pilot' }
  await page.route('**/v1/flight/stats', (route) =>
    route.fulfill({
      headers: {
        'Access-Control-Allow-Origin': new URL(game).origin,
        'Access-Control-Allow-Credentials': 'true',
        'Access-Control-Allow-Headers': 'X-Game-Request, Content-Type',
      },
      json: route.request().postDataJSON(),
    }),
  )
  await page.route('**/v1/me', (route) =>
    route.fulfill({
      headers: {
        'Access-Control-Allow-Origin': new URL(game).origin,
        'Access-Control-Allow-Credentials': 'true',
      },
      json: { player },
    }),
  )
  await page.goto(game)
  const click = async (s) => page.locator(s).click()
  const press = async (k) => page.keyboard.press(k)
  const wait = async (s) => page.locator(s).waitFor({ state: 'visible' })
  const holdBinary = async (name) => {
    let resume
    const pending = new Promise((resolve) => {
      resume = resolve
    })
    await page.route(
      new RegExp('/' + name + '\\.bin(\\?|$)'),
      async (route) => {
        await pending
        await route.continue()
      },
      { times: 1 },
    )
    return resume
  }
  const fly = async (mode) => {
    await page.getByRole('button', { name: mode, exact: true }).click()
    await wait('.menu-back')
    assert.equal(await page.locator('dialog').count(), 0)
    assert.equal(await page.locator('.scenery [aria-pressed]').count(), 0)
  }
  const pick = async (step, title) => {
    await page
      .locator('.menu-' + step + ' .departure-bar')
      .getByRole('button', { name: title, exact: true })
      .click()
  }
  const back = async (...steps) => {
    for (const step of steps) {
      await click('.menu-back')
      await wait('.menu-' + step + ' .menu-page:not(.leaving)')
    }
  }
  const route = async (from, takeoff, to, landing) => {
    await pick('normal', from)
    await pick('takeoff', 'Runway ' + takeoff)
    await pick('destination', to)
    await pick('landing', 'Runway ' + landing)
    await wait('.menu-route .departure-bar .menu-action')
    assert.equal(await page.locator('.route-panel, .free-options, dialog').count(), 0)
  }
  const freeFlight = async (airport) => {
    await fly('Free flight')
    await pick('free', airport)
    await wait('.menu-free-kind .flight-options')
  }
  const freeSpot = async (kind, spot) => {
    await pick('free-kind', kind)
    await pick('free-spot', spot)
    await wait('.menu-free-ready .free-summary')
  }
  const startClear = async () => {
    await wait('.free-summary button:has-text("Clear runway")')
    await click('.free-summary .menu-action:has-text("Start flight")')
  }
  const setTime = async (preset, expected) => {
    await click('.time-button')
    await click(`.time-presets button:has-text("${preset}")`)
    const slider = page.getByRole('slider', { name: 'Time of day' })
    assert.equal(await slider.getAttribute('aria-valuetext'), expected)
    await click('.time-done')
    await wait(`.time-button:has-text("${expected}")`)
  }
  const density = page.getByRole('slider', { name: 'Cloud density' })
  const base = page.getByRole('slider', { name: 'Minimum altitude' })
  const top = page.getByRole('slider', { name: 'Maximum altitude' })
  const checkClouds = async (percent, low, high) => {
    await wait('.panel.weather')
    assert.deepEqual(await Promise.all([density, base, top].map((s) => s.inputValue())), [
      String(percent),
      String(low),
      String(high),
    ])
  }
  const pauseMenu = page.getByRole('button', { name: 'Pause menu', exact: true })
  const openPause = async () => {
    await pauseMenu.click()
    await wait('.panel.pause')
    assert.equal(await page.locator('.panel.pause .circle-button').count(), 0)
    assert.equal(await page.locator('.pause button:has-text("Choose a flight")').count(), 0)
  }
  const confirmation = (name) => page.getByRole('alertdialog', { name, exact: true })
  const confirm = async (name) => {
    const dialog = confirmation(name)
    await dialog.getByRole('button', { name: 'OK' }).click()
    await dialog.waitFor({ state: 'hidden' })
  }
  const resetFlight = async () => {
    await press('r')
    await confirm('Reset flight?')
  }
  const endFlight = async () => {
    await click('.pause .option:has-text("End Flight")')
    await confirm('End flight?')
  }
  const chooseScenario = async (title) => {
    await openPause()
    await endFlight()
    await fly('Scenarios')
    await click(`.menu-choices button:has-text("${title}")`)
    await click('.menu-action:has-text("Start flight")')
  }
  const chooseApproach = async (airport, runway) => {
    await openPause()
    await endFlight()
    await freeFlight(airport)
    await freeSpot('Final approach', 'Runway ' + runway)
    await startClear()
  }
  const launchRunway36 = async () => {
    await endFlight()
    await freeFlight('Chambéry')
    await freeSpot('Runway', 'Runway 36')
    await startClear()
  }
  const pressNumberKeys = async () => {
    for (const digit of '12345') await press(digit)
  }
  const cycleCamera = page.getByRole('button', { name: 'Cycle camera' })
  const flapButton = page.locator('.systems .flap-control button')
  const flapSlider = page.getByRole('slider', { name: 'Flaps', exact: true })
  const reverse = page.locator('.throttle .reverse-zone')
  const checkFlaps = async (angle) => {
    await wait(`.flap-control button:has-text("${angle}°")`)
    assert.equal(await flapButton.getAttribute('aria-expanded'), 'false')
    assert.equal(await flapSlider.count(), 0)
  }
  const waitForGear = (state) => wait(`[aria-label="Landing gear ${state}"]`)
  const noJetControls = async () =>
    assert.equal(await page.locator('.landing-gear, .speed-brakes, .reverse-zone').count(), 0)
  const checkSoundPosition = async () => {
    const pause = await pauseMenu.boundingBox()
    const camera = await cycleCamera.boundingBox()
    const sound = await page.locator('.flightTools .soundButton').boundingBox()
    assert.ok(Math.abs(sound.y - pause.y) < 1)
    assert.ok(Math.abs(page.viewportSize().width - sound.x - sound.width - pause.x) < 1)
    assert.ok(camera.x + camera.width < page.viewportSize().width / 2)
  }
  const power = page.getByRole('slider', { name: 'Throttle', exact: true })
  const waitForThrottle = (percent) =>
    wait(`.throttle[aria-valuenow="${percent}"] .thumb:text-is("${percent}%")`)
  const waitForPower = (percent) =>
    page.waitForFunction((min) => Number(document.querySelector('.throttle')?.ariaValueNow) > min, percent)
  const waitForView = (view) => wait(`[aria-label="Cycle camera"][title^="${view} view"]`)
  const checkFlightTime = async (expected) => {
    await wait('.instruments')
    assert.equal(await page.locator('.flight-clock, .instruments time').count(), 0)
    if (server) {
      const start = await page.evaluate(async () => (await import('/src/sim.ts')).sim.startMinutes)
      assert.equal(start, expected)
    }
  }
  const cameraState = () =>
    page.evaluate(async () => {
      await new Promise(requestAnimationFrame)
      const { sim } = await import('/src/sim.ts')
      return { angle: sim.angle, elevation: sim.elevation, zoom: Math.round(sim.zoom * 100) / 100 }
    })
  const instrumentPositions = () =>
    page
      .locator('.aircraft-hud > :is(.compass, .tape)')
      .evaluateAll((scales) => scales.map((scale) => scale.getBoundingClientRect().toJSON()))
  const checkFlightButtons = async (count = 6) => {
    const buttons = page.locator('.flightTools button, .systems button')
    assert.equal(await buttons.count(), count)
    assert.ok(
      await buttons.evaluateAll((controls) =>
        controls.every((button) => {
          const style = getComputedStyle(button)
          return (
            style.backgroundImage === 'none' &&
            style.boxShadow === 'none' &&
            style.backgroundColor !== 'rgba(0, 0, 0, 0)' &&
            (button.disabled || style.color === 'rgb(255, 255, 255)') &&
            getComputedStyle(button, '::after').content === 'none'
          )
        }),
      ),
    )
  }
  const checkMap = async (label) => {
    await waitForView('Map')
    await wait(`.flight-map [aria-label="${label}"]`)
    assert.deepEqual(await page.locator('.flight-map').boundingBox(), { x: 0, y: 0, ...page.viewportSize() })
    assert.ok(await page.locator('.flight-map').evaluate((map) => map.scrollHeight === map.clientHeight))
    assert.equal(await page.locator('.panel, .instruments[inert], .flight-map > :not(svg)').count(), 0)
    assert.equal(await page.locator('.compass, .tape').count(), 3)
  }
  const openMap = async (label) => {
    await waitForView('Chase')
    await press('m')
    await checkMap(label)
  }
  const waitForMotion = async () => {
    // The Ambus 330 can hold both ground speed and vertical speed in a bank.
    // Wait for the flight to launch, then include the changing ground clearance.
    await wait('.alt .tape-value span')
    const first = await page.locator('.tape .readout span').allTextContents()
    await page.waitForFunction((initial) => {
      const readings = document.querySelectorAll('.tape .readout span')
      return readings.length === 4 && initial.some((value, i) => readings[i].textContent !== value)
    }, first)
  }
  await wait('.menu-mode')
  assert.equal(await page.locator('.flightTools, .panel').count(), 0)
  // Crop to the 3D view so the menu entrance and hover effects can't trigger a pass.
  const previewMoves = async () => {
    const frame = () => page.screenshot({ clip: { x: 640, y: 200, width: 480, height: 300 } })
    const first = await frame()
    await page.waitForTimeout(400)
    return !first.equals(await frame())
  }
  // Let the initial WebGL frame reach the compositor before sampling the still preview.
  await page.waitForFunction(() => document.querySelector('.game canvas')?.width === 1280)
  await page.locator('.menu-poster').waitFor({ state: 'hidden' })
  await wait('.fleet [aria-pressed=true]:has-text("Zezna 172")')
  assert.deepEqual(assets.slice().sort(), ['/zezna172.bin', '/zezna172.json'])
  assert.deepEqual(maps, [], 'The procedural sky should not request a panorama')
  // SwiftShader can present the first scene several browser frames after the poster disappears.
  const deadline = Date.now() + 10000
  while (await previewMoves()) assert(Date.now() < deadline, 'preview did not settle with reduced motion')
  assert.equal(await previewMoves(), false)
  await page.emulateMedia({ reducedMotion: 'no-preference' })
  assert.equal(await previewMoves(), true)
  await press('Space')
  await pressNumberKeys()
  await wait('.menu-mode')
  assert.equal(await page.locator('.flight-modes button').count(), 3)
  await fly('Normal flight')
  assert.equal(await page.locator('.scenery button').count(), 4)
  const fleetNames = await page.locator('.fleet button strong').allTextContents()
  assert.equal(fleetNames.length, 10)
  assert.deepEqual(fleetNames, [...fleetNames].sort((a, b) => b.localeCompare(a, 'en', { numeric: true })))
  // Only the aircraft itself should cover the flat tile.
  for (const image of await page.locator('.fleet img').all()) {
    const cutout = await image.evaluate(async (img) => {
      await img.decode()
      const canvas = document.createElement('canvas')
      canvas.width = img.naturalWidth
      canvas.height = img.naturalHeight
      const ctx = canvas.getContext('2d')
      ctx.drawImage(img, 0, 0)
      const { data } = ctx.getImageData(0, 0, canvas.width, canvas.height)
      const corners = [0, canvas.width - 1, canvas.width * (canvas.height - 1), data.length / 4 - 1]
      return corners.every((i) => data[4 * i + 3] === 0) && data.some((v, i) => i % 4 === 3 && v === 255)
    })
    assert(cutout, `Expected aircraft on a transparent background in ${await image.getAttribute('src')}`)
  }
  const checkDock = async () => {
    const fleet = await page.locator('.fleet').boundingBox()
    assert(Math.abs(fleet.y + fleet.height - page.viewportSize().height) < 1)
    // The bounds include the two projecting corners of the skewed strip.
    const [previous, next] = await page.locator('.fleet-row .fleet-arrow').all()
    const left = await previous.boundingBox()
    const right = await next.boundingBox()
    assert(fleet.x >= left.x + left.width - 1 && fleet.x + fleet.width <= right.x + 1)
    assert(await page.locator('.fleet').evaluate((row) => {
      const skew = new DOMMatrix(getComputedStyle(row).transform).c
      const visible = [...row.children].filter((tile) => {
        const x = tile.offsetLeft - row.scrollLeft
        return x < row.clientWidth - 1 && x + tile.offsetWidth > 1
      })
      return skew > 0 && visible.length > 0 && visible.every((tile) => {
        const x = tile.offsetLeft - row.scrollLeft
        return x >= -1 && x + tile.offsetWidth <= row.clientWidth + 1
      })
    }), 'Each visible parallelogram should fit fully between the arrows')
    assert(
      await page.locator('.menu, .menu *').evaluateAll((nodes) =>
        nodes.every((el) => {
          const style = getComputedStyle(el)
          return style.boxShadow === 'none' && style.textShadow === 'none' && !style.filter.includes('drop-shadow')
        }),
      ),
    )
    for (const tile of await page.locator('.fleet button').all()) {
      const image = await tile.locator('img').boundingBox()
      const name = await tile.locator('strong').boundingBox()
      assert(name.y + name.height <= image.y + 1 && image.height > 0)
      assert.equal(await tile.evaluate((el) => getComputedStyle(el).borderRadius), '0px')
    }
    return fleet
  }
  const checkRoute = async (title) => {
    await click('.route-map')
    await wait(`.map-view .chart-data:has-text("${title}")`)
    if (title.includes('LSZS')) await wait('.route-chart text:has-text("END")')
    await press('Escape')
    await page.locator('.map-view').waitFor({ state: 'hidden' })
    await wait('.menu-route .route-summary')
  }
  const before = await checkDock()
  const menu = page.getByRole('button', { name: 'Menu', exact: true })
  await page.evaluate(() => {
    window.gridAnimations = []
    document.addEventListener('animationstart', (event) => {
      if (event.target.matches('.options-grid > button')) window.gridAnimations.push(event.animationName)
    })
  })
  await menu.click()
  await page.waitForFunction(() => window.gridAnimations.includes('menu-rise'))
  await press('Escape')
  await wait('.menu-normal .airports')
  assert.equal(await menu.getAttribute('aria-expanded'), 'false')
  await menu.click()
  await page.locator('.preview-space .options-grid').waitFor()
  await wait('.options-grid:focus')
  assert.equal(await page.locator('.overlay').count(), 0)
  await menu.click()
  assert.equal(await menu.getAttribute('aria-expanded'), 'false')
  assert.equal(await page.locator('.menu-action').count(), 0)
  assert(
    await page
      .locator('.airports button')
      .evaluateAll((tiles) => tiles.every((tile) => !getComputedStyle(tile).filter.includes('grayscale'))),
  )
  assert.deepEqual(maps, [], 'Browsing airports must not request a region')
  const checkLoading = async (label) => {
    const status = page.locator('.loading-pack')
    await status.locator('progress[aria-label="' + label + '"]').waitFor()
    assert.equal((await status.innerText()).trim(), 'LOADING')
    assert.equal(await status.locator('img, svg').count(), 0)
  }
  const releaseFrance = await holdBinary('alps')
  await pick('normal', 'Chambéry')
  await wait('.menu-takeoff .positions')
  await checkLoading('French Alps')
  assert.equal(await previewMoves(), true, 'menu should keep flying while scenery loads')
  assert.equal(await page.locator('.airports, .menu-action').count(), 0)
  await back('normal')
  assert.equal(await page.locator('.loading-pack').count(), 0)
  await route('Courchevel', '04', 'Chambéry', '18')
  await checkLoading('French Alps')
  releaseFrance()
  const releaseAmbus = await holdBinary('ambus330')
  await click('.fleet button:has-text("Ambus 330")')
  await wait('.menu-action:disabled:has-text("Loading")')
  await checkLoading('Ambus 330')
  await wait('.fleet button[aria-pressed=true][aria-busy=true] .menu-spinner')
  assert.equal(await previewMoves(), true, 'the previous aircraft should keep flying during a model swap')
  releaseAmbus()
  await wait('.route-warning:has-text("Short runway")')
  await wait('.menu-action:has-text("Start flight")')
  assert.deepEqual(assets.slice().sort(), [
    '/ambus330.bin',
    '/ambus330.json',
    '/zezna172.bin',
    '/zezna172.json',
  ])
  assert.deepEqual(maps.slice().sort(), ['alps.bin', 'land.bin'])
  assert.deepEqual(await checkDock(), before)
  assert.equal(await page.locator('[aria-label="Aircraft"]').count(), 1)
  await wait('.fleet [aria-pressed=true]:has-text("Ambus 330")')
  await click('.fleet button:has-text("Zezna 172")')
  await wait('.fleet [aria-pressed=true]:has-text("Zezna 172")')
  assert.equal(await previewMoves(), true)
  console.log('Fixed aircraft strip, live previews and reduced motion passed')
  await back('landing', 'destination', 'takeoff', 'normal')
  await route('Chambéry', '36', 'Chambéry', '36')
  await checkRoute('LFLB 36 → LFLB 36')
  await back('landing')
  await pick('landing', 'Runway 18')
  await checkRoute('LFLB 36 → LFLB 18')
  await back('landing', 'destination', 'takeoff', 'normal')
  await route('Courchevel', '04', 'Chambéry', '18')
  await checkRoute('LFLJ 04 → LFLB 18')
  await back('landing', 'destination')
  const releaseSwiss = await holdBinary('engadin')
  await pick('destination', 'Samedan')
  await pick('landing', 'Runway 03')
  await wait('.menu-route .menu-action:disabled:has-text("Loading")')
  await checkLoading('Swiss Alps')
  await click('.route-map')
  await wait('.map-view .chart-data:has-text("LFLJ 04 → LSZS 03")')
  await checkLoading('Swiss Alps')
  await back('route')
  releaseSwiss()
  await wait('.menu-route .menu-action:has-text("Start flight")')
  await checkRoute('LFLJ 04 → LSZS 03')
  await back('landing', 'destination', 'takeoff', 'normal', 'mode')
  await fly('Scenarios')
  const scenarios = page.locator('.menu-choices button')
  assert.equal(await scenarios.count(), 4)
  assert.ok(
    await scenarios.evaluateAll((buttons) =>
      buttons.every((button) => !button.querySelector('svg') && getComputedStyle(button).filter === 'none'),
    ),
  )
  await scenarios.nth(1).focus()
  await press('ArrowRight')
  await wait('.menu-choices button:focus:has-text("Engadin valley")')
  await press('Escape')
  await fly('Normal flight')
  await route('Courchevel', '04', 'Samedan', '03')
  await checkRoute('LFLJ 04 → LSZS 03')
  await click('.weather-button')
  await checkClouds(50, 3000, 5000)
  await page.locator('.menu-tools').waitFor({ state: 'hidden' })
  assert.ok(await page.locator('.departure-bar').isHidden())
  assert.equal(await page.locator('.hud').evaluate((hud) => hud.scrollTop), 0)
  assert.equal(await page.locator('.weather .circle-button').count(), 0)
  await base.press('End')
  await checkClouds(50, 11900, 12000)
  await top.press('Home')
  await checkClouds(50, 0, 100)
  await top.fill('4000')
  await density.press('Home')
  await click('.weather [aria-label="Close"]')
  await page.locator('.panel.weather').waitFor({ state: 'detached' })
  await wait('.weather-button:has-text("0%")')
  assert.deepEqual(await checkDock(), before)
  await click('.weather-button')
  await checkClouds(0, 0, 4000)
  await density.press('End')
  await checkClouds(100, 0, 4000)
  await click('.weather [aria-label="Restore defaults"]')
  await checkClouds(50, 3000, 5000)
  await press('Escape')
  await wait('.weather-button:has-text("50%")')
  await setTime('Sunrise', '06:30')
  await click('.route-summary .menu-action:has-text("Start flight")')
  await checkFlightTime(6 * 60 + 30)
  await wait('.hdg:has-text("045°")')
  await wait('.status:has-text("Parking brake")')
  assert.doesNotMatch(await page.locator('.hud').innerText(), /km left|gate \d/i)
  await resetFlight()
  await openMap('Courchevel taxi map')
  await openPause()
  await click('.pause .option:has-text("Settings")')
  await page.getByRole('dialog', { name: 'Flight settings' }).waitFor()
  await wait('.settings .setting:has-text("Hide instruments")')
  await wait('.settings .setting:has-text("Impact camera shake")')
  assert.doesNotMatch(await page.locator('.settings').innerText(), /Weather|Credits|Downloads|Privacy policy/i)
  await click('.settings .setting:has-text("Hide instruments")')
  await click('.settings .setting:has-text("Show instruments")')
  await press('Escape')
  await wait('.pause [data-page="settings"]:focus')
  await click('.pause .option:has-text("End Flight")')
  await confirmation('End flight?').getByRole('button', { name: 'Cancel' }).click()
  await wait('.pause [data-page="end"]:focus')
  await press('Escape')
  await wait('.flight-map')
  await press('m')
  await waitForView('Chase')
  await openPause()
  await endFlight()
  await freeFlight('Chambéry')
  await freeSpot('Final approach', 'Runway 18')
  await pick('free-ready', 'Airport map')
  await wait('.chart-spot[aria-pressed=true]')
  assert(await page.locator('.chart-spot').evaluateAll((spots) =>
    spots.every((el) => getComputedStyle(el).backgroundImage === 'none' && el.offsetWidth === 44),
  ))
  await click('[aria-label="Select Runway 36 on map"]')
  await wait('.free-summary button:has-text("Runway 36")')
  const obstacle = async (name) => {
    await pick('free-ready', 'Runway obstacle')
    await wait('.menu-obstacle .obstacle-row')
    assert.deepEqual(await page.locator('.obstacle-row button strong').allTextContents(), [
      'Clear runway',
      ...fleetNames,
    ])
    await pick('obstacle', name)
    await wait('.free-summary button:has-text("' + name + '")')
  }
  // The obstacle reuses the verified jet downloaded from the fleet tile.
  await obstacle('Ambus 330')
  await wait('.free-summary .menu-action:has-text("Start flight")')
  assert.deepEqual(assets.slice().sort(), [
    '/ambus330.bin',
    '/ambus330.json',
    '/zezna172.bin',
    '/zezna172.json',
  ])
  await wait('.fleet [aria-pressed=true]:has-text("Zezna 172")')
  await pick('free-ready', 'Airport map')
  await wait('.chart-obstacle')
  await back('free-ready')
  await obstacle('Ambaing 757')
  await wait('.free-summary .menu-action:has-text("Start flight")')
  assert.deepEqual(
    assets.filter((p) => p.startsWith('/ambaing757')).sort(),
    ['/ambaing757.bin', '/ambaing757.json'],
  )
  await obstacle('Ambaing 747')
  await wait('.free-summary .menu-action:has-text("Start flight")')
  assert.deepEqual(
    assets.filter((p) => p.startsWith('/ambaing747')).sort(),
    ['/ambaing747.bin', '/ambaing747.json'],
  )
  await obstacle('Ambus 380')
  await wait('.free-summary .menu-action:has-text("Start flight")')
  assert.deepEqual(
    assets.filter((p) => p.startsWith('/ambus380')).sort(),
    ['/ambus380.bin', '/ambus380.json'],
  )
  await obstacle('Zezna 172')
  await wait('.free-summary button:has-text("Runway 36")')
  await obstacle('Clear runway')
  await pick('free-ready', 'Airport map')
  await wait('.airport-chart')
  assert.equal(await page.locator('.chart-obstacle').count(), 0)
  await back('free-ready')
  await obstacle('Ambus 330')
  await setTime('Sunset', '17:30')
  await wait('.free-summary button:has-text("Ambus 330")')
  await click('.free-summary .menu-action:has-text("Start flight")')
  await checkFlightTime(17 * 60 + 30)
  await wait('.hdg:has-text("357°")')
  await wait('.alt .tape-speed span:has-text("-")')
  await checkFlaps(30)
  await openPause()
  await endFlight()
  await click('.fleet button:has-text("Ambaing 757")')
  await fly('Scenarios')
  await click('.menu-choices button:has-text("Alpine flight")')
  await click('.menu-action:has-text("Start flight")')
  await waitForMotion()
  await press('i')
  await waitForView('Cockpit')
  await openPause()
  await wait('.pause header:has-text("Ambaing 757")')
  await endFlight()
  await click('.fleet button:has-text("Ambaing 747")')
  await fly('Scenarios')
  await click('.menu-choices button:has-text("Alpine flight")')
  await click('.menu-action:has-text("Start flight")')
  await waitForMotion()
  await press('k')
  await wait('.panel.controls:has-text("Trim down / up")')
  assert.equal(await page.locator('.panel.controls:has-text("trims automatically")').count(), 0)
  await press('Escape')
  await page.keyboard.down('BracketRight')
  await wait('.status:has-text("Pitch trim")')
  await page.keyboard.up('BracketRight')
  await press('i')
  await waitForView('Cockpit')
  await press('i')
  await waitForView('Chase')
  await resetFlight()
  await openPause()
  await wait('.pause header:has-text("Ambaing 747")')
  await endFlight()
  await click('.fleet button:has-text("Ambus 380")')
  await freeFlight('Chambéry')
  await freeSpot('Final approach', 'Runway 36')
  await startClear()
  await waitForMotion()
  await press('i')
  await waitForView('Cockpit')
  await checkFlaps(35)
  await press('g')
  await openPause()
  await wait('.pause header:has-text("Ambus 380")')
  await endFlight()
  await click('.fleet button:has-text("Zezna 172")')
  console.log('Normal flight routes, Free flight runway approach and jet cockpits passed')
  await freeFlight('Chambéry')
  await freeSpot('Runway', 'Runway 36')
  await pick('free-ready', 'Airport map')
  await click('[aria-label="Select Runway 18 on map"]')
  await pick('free-ready', 'Airport map')
  await wait('.chart-data:has-text("177°")')
  await back('free-ready', 'free-spot', 'free-kind', 'free', 'mode')
  await freeFlight('Courchevel')
  await freeSpot('Runway', 'Runway 22')
  await back('free-spot', 'free-kind')
  await freeSpot('Parking', 'Stand 02')
  await pick('free-ready', 'Airport map')
  await click('[aria-label="Select Stand 01 on map"]')
  await wait('.free-summary button:has-text("Stand 01")')
  await startClear()
  await wait('.status:has-text("Parking brake")')
  const notice = page.locator('.status')
  const dismiss = page.getByRole('button', { name: 'Dismiss notification' })
  assert.equal(await notice.locator('strong').innerText(), 'Zezna 172')
  assert.equal(await notice.locator('.circle-button').count(), 0)
  await dismiss.click()
  await notice.waitFor({ state: 'hidden' })
  await press('g')
  await wait('.status:has-text("Fixed landing gear")')
  await dismiss.click()
  await notice.waitFor({ state: 'hidden' })
  await resetFlight()
  await wait('.status:has-text("Parking brake")')
  await checkFlaps(0)
  await noJetControls()
  assert.equal(await page.locator('.systems button').count(), 1)
  assert.equal(await page.locator('.systems .thr, .systems [aria-label=Throttle], .joystick, .wheelBrake').count(), 0)
  assert.equal(await power.getAttribute('aria-orientation'), 'vertical')
  assert.equal(await power.locator('.thumb').innerText(), '0%')
  assert.equal(await power.getAttribute('aria-valuenow'), '0')
  await pressNumberKeys()
  await wait('.hdg:has-text("045°")')
  assert.equal(await page.locator('.minimap, .flight-map').count(), 0)
  assert.equal(await pauseMenu.innerText(), '')
  assert.equal(await page.locator('.aircraft, .dock, .supplement, .radioAlt').count(), 0)
  assert.deepEqual(
    await page
      .locator('.flightTools button')
      .evaluateAll((buttons) => buttons.map((button) => button.getAttribute('aria-label') || button.title)),
    ['Pause menu', 'Cycle camera', 'Enable sound'],
  )
  const tools = await page.locator('.flightTools').boundingBox()
  assert.ok(tools.x < 50 && tools.y < 50)
  await checkSoundPosition()
  assert.deepEqual(await page.locator('.ias .readout small').allTextContents(), ['SPD', 'GS'])
  assert.deepEqual(await page.locator('.alt .readout small').allTextContents(), ['ALT', 'VS'])
  const outlines = await page.locator('.tape-value svg path, .hdg svg path').evaluateAll((paths) =>
    paths.map((path) => {
      const style = getComputedStyle(path)
      return [style.fill, style.stroke]
    }),
  )
  assert.deepEqual(outlines, Array(3).fill(['none', 'rgb(113, 255, 151)']))
  assert.equal(await page.locator('.tape-speed svg').count(), 0)
  assert.ok(
    await page.locator('.compass, .hdg, .tape, .readout, .readout small').evaluateAll((elements) =>
      elements.every((element) => {
        const style = getComputedStyle(element)
        return (
          style.color === 'rgb(113, 255, 151)' &&
          style.backgroundColor === 'rgba(0, 0, 0, 0)' &&
          style.textShadow === 'none' &&
          style.boxShadow === 'none' &&
          style.filter === 'none'
        )
      }),
    ),
  )
  assert.deepEqual(await page.locator('.tape-speed span').allTextContents(), ['0', '0'])
  assert.equal(await page.locator('.alt .tape-value span').innerText(), '0')
  assert.equal(await page.locator('.hud [title="Settings"]').count(), 0)
  assert.equal(await cycleCamera.innerText(), '')
  const cameraBox = await cycleCamera.boundingBox()
  assert.equal(cameraBox.width, cameraBox.height)
  assert.equal(await page.getByRole('button', { name: 'Toggle map' }).count(), 0)
  // Drag out of Chase and make sure the map shortcut preserves the custom orbit.
  await waitForView('Chase')
  const fixedScales = await instrumentPositions()
  assert.equal(fixedScales.length, 3)
  // A right-button glance returns to the pilot's zoom. Left drag stays in Orbit.
  await page.mouse.move(700, 360)
  await page.mouse.wheel(0, 250)
  await page.mouse.down({ button: 'right' })
  await page.mouse.move(550, 390, { steps: 3 })
  await waitForView('Orbit')
  await page.mouse.up({ button: 'right' })
  await waitForView('Chase')
  if (server) assert.deepEqual(await cameraState(), { angle: 0, elevation: 0.165, zoom: 1.22 })
  await page.mouse.dblclick(550, 390)
  if (server) assert.equal((await cameraState()).zoom, 1)
  await page.mouse.move(780, 390)
  await page.mouse.down()
  await page.mouse.move(690, 420, { steps: 3 })
  await page.mouse.up()
  await waitForView('Orbit')
  const orbit = server && (await cameraState())
  if (server) assert.ok(orbit.angle > 0.5)
  assert.deepEqual(await instrumentPositions(), fixedScales)
  await press('m')
  await checkMap('Courchevel taxi map')
  await press('m')
  await waitForView('Orbit')
  if (server) assert.deepEqual(await cameraState(), orbit)
  for (const view of ['Chase', 'Cockpit', 'Wing', 'Flyby', 'Map', 'Orbit']) {
    await cycleCamera.click()
    await waitForView(view)
    await noJetControls()
    if (view !== 'Map' && view !== 'Cockpit') assert.deepEqual(await instrumentPositions(), fixedScales)
    await checkSoundPosition()
    assert.ok(await power.isVisible())
    assert.ok(await flapButton.isVisible())
    if (view === 'Chase' && server) assert.deepEqual(await cameraState(), { angle: 0, elevation: 0.165, zoom: 1 })
    if (view === 'Orbit' && server) assert.ok((await cameraState()).angle > 0.5)
    if (view === 'Map') {
      await checkMap('Courchevel taxi map')
      await page.mouse.move(750, 300)
      await page.mouse.down()
      await page.mouse.move(450, 200, { steps: 3 })
      await page.mouse.up()
      await page.mouse.wheel(0, 400)
      await waitForView('Map')
      await press('h')
      await wait('.flight-map .map-aircraft')
      await wait('[title="Show instruments"]')
      await press('h')
      await waitForView('Map')
    } else assert.equal(await page.locator('.flight-map, .minimap').count(), 0)
    if (view === 'Cockpit') {
      await wait('.cockpit')
      assert.equal(await page.locator('.tape, .compass, .cockpit.jet').count(), 0)
      const glass = page.locator('.windshield-display')
      await page.waitForFunction(() => document.querySelector('.windshield-display')?.style.transform)
      const start = await glass.boundingBox()
      await page.mouse.move(850, 410)
      await page.mouse.down()
      // Keep both sides of the windshield in front of the camera for the bounds check.
      await page.mouse.move(710, 310, { steps: 3 })
      await page.mouse.up()
      await page.mouse.wheel(0, -340)
      await page.waitForFunction(
        (x) => document.querySelector('.windshield-display').getBoundingClientRect().x > x + 100,
        start.x,
      )
      if (server) {
        const moved = await cameraState()
        assert.ok(moved.angle > 0 && moved.elevation > 0 && moved.zoom < 1)
      }
      assert.equal(await page.locator('.flightTools button').count(), 3)
      await page.mouse.dblclick(640, 380)
      await waitForView('Cockpit')
      await page.waitForFunction(
        (x) => Math.abs(document.querySelector('.windshield-display').getBoundingClientRect().x - x) < 1,
        start.x,
      )
      if (server) assert.deepEqual(await cameraState(), { angle: 0, elevation: 0, zoom: 1 })
    }
  }
  assert.equal(await page.locator('.viewPicker, .panel').count(), 0)
  await openPause()
  await wait('.pause header:has-text("Zezna 172")')
  await click('.pause .option:has-text("Help")')
  await page.getByRole('dialog', { name: 'Help' }).waitFor()
  await press('Escape')
  await wait('.panel.pause')
  await click('.pause .option:has-text("Resume flight")')
  await resetFlight()
  await wait('.hdg:has-text("045°")')
  await openPause()
  await wait('.pause .option:has-text("Resume flight")')
  assert.deepEqual(await page.locator('.pause .option').allInnerTexts(), [
    'Resume flight',
    'Instant replay',
    'Reset flight',
    'Help',
    'Settings',
    'End Flight',
  ])
  await pressNumberKeys()
  await wait('.panel.pause')
  await wait('.hdg:has-text("045°")')
  await endFlight()
  await freeFlight('Courchevel')
  await freeSpot('Taxiway', 'Taxiway B')
  await startClear()
  await wait('.hdg:has-text("135°")')
  await wait('.status:has-text("Parking brake")')
  assert.equal(await pauseMenu.innerText(), '')
  await page.keyboard.down('w')
  await openMap('Courchevel taxi map')
  await waitForPower(10)
  await page.keyboard.up('w')
  await page.locator('.status:has-text("Parking brake")').waitFor({ state: 'hidden' })
  const thumb = power.locator('.thumb')
  const raised = await thumb.boundingBox()
  await page.keyboard.down('s')
  await waitForThrottle(0)
  await page.keyboard.up('s')
  const idle = await thumb.boundingBox()
  assert.ok(idle.y > raised.y)
  const track = await power.boundingBox()
  assert.ok(track.x > page.viewportSize().width / 2 && track.height > track.width)
  await page.mouse.move(idle.x + idle.width / 2, idle.y + idle.height / 2)
  await page.mouse.down()
  await page.mouse.move(track.x + track.width / 2, track.y + track.height / 2)
  await page.mouse.up()
  await waitForThrottle(50)
  await press('r')
  await confirmation('Reset flight?').getByRole('button', { name: 'Cancel' }).waitFor()
  await press('r')
  await press('Escape')
  await waitForThrottle(50)
  await resetFlight()
  await waitForThrottle(0)
  await press('p')
  await endFlight()
  await freeFlight('Courchevel')
  await press('Escape')
  await wait('.menu-free .airports')
  await press('Escape')
  await wait('.menu-mode')
  assert.equal(await page.locator('.scenery [aria-pressed=true]').count(), 0)
  await wait('.fleet [aria-pressed=true]:has-text("Zezna 172")')
  await menu.click()
  await click('#game-options [title="Help"]')
  await page.getByRole('region', { name: 'Help' }).waitFor()
  await press('Escape')
  await wait('#game-options [title="Help"]:focus')
  await click('#game-options [title="Settings"]')
  await wait('.menu-screen.settings')
  assert.equal(await page.locator('.overlay').count(), 0)
  assert.doesNotMatch(await page.locator('.settings').innerText(), /Weather|Impact camera shake|Hide instruments/)
  assert.equal(await page.locator('.controlMode').count(), 0)
  await press('Escape')
  await freeFlight('Chambéry')
  assert.equal(await menu.getAttribute('aria-expanded'), 'false')
  await freeSpot('Runway', 'Runway 36')
  await startClear()
  await openMap('Chambéry taxi map')
  await press('m')
  assert.equal(await pauseMenu.innerText(), '')
  assert.equal(await page.locator('.alt .tape-value span').innerText(), '0')
  await noJetControls()
  await press('g')
  await resetFlight()
  assert.equal(await pauseMenu.innerText(), '')
  await noJetControls()
  await checkFlaps(10)
  await flapButton.click()
  await wait('.flap-slider [aria-valuetext="10°"]')
  assert.equal(await flapSlider.getAttribute('aria-orientation'), 'horizontal')
  await flapSlider.press('End')
  assert.equal(await flapSlider.getAttribute('aria-valuetext'), '30°')
  await flapSlider.blur()
  await press('v')
  assert.equal(await flapSlider.getAttribute('aria-valuetext'), '20°')
  await press('Escape')
  await checkFlaps(20)
  assert.equal(await page.locator('.panel.pause').count(), 0)
  await chooseScenario('Alpine flight')
  await openMap('Moving map of the French Alps')
  const marker = await page.locator('.map-aircraft').evaluate((g) => {
    const { e, f } = g.getScreenCTM()
    return { x: Math.round(e), y: Math.round(f) }
  })
  assert.deepEqual(marker, { x: page.viewportSize().width / 2, y: page.viewportSize().height / 2 })
  const position = await page.locator('.flight-map image').getAttribute('x')
  await waitForMotion()
  await page.waitForFunction(
    (x) => document.querySelector('.flight-map image').getAttribute('x') !== x,
    position,
  )
  assert.ok(Number(await page.locator('.alt .tape-value span').innerText()) > 0)
  await press('p')
  const timeline = page.getByRole('slider', { name: 'Replay timeline' })
  const frozen = await page.locator('.flight-map image').getAttribute('x')
  const readStats = () => page.evaluate(() => localStorage.getItem('flight-stats-v1:test'))
  const beforeReplay = await readStats()
  assert.ok(beforeReplay)
  await click('.pause .option:has-text("Instant replay")')
  await timeline.waitFor()
  await press('Home')
  await wait('[aria-label="Play replay"]')
  assert.equal(await timeline.inputValue(), '0')
  assert.notEqual(await page.locator('.flight-map image').getAttribute('x'), frozen)
  assert.equal(await page.locator('.flight-inputs, .systems, .panel').count(), 0)
  await press('r')
  await press('m')
  await waitForView('Chase')
  const rail = await timeline.boundingBox()
  await page.mouse.move(rail.x + 9, rail.y + 20)
  await page.mouse.down()
  await page.mouse.move(rail.x + rail.width / 2, rail.y + 20, { steps: 3 })
  await page.mouse.up()
  const fraction = async () => Number(await timeline.inputValue()) / Number(await timeline.getAttribute('max'))
  assert.ok(Math.abs(await fraction() - 0.5) < 0.02)
  await click('.replay-speed')
  await wait('[aria-label="Playback speed 0.5×"]')
  await press('End')
  await wait('[aria-label="Play again"]')
  await press('Space')
  await wait('[aria-label="Pause replay"]')
  await press('Escape')
  await wait('.panel.pause')
  await waitForView('Map')
  assert.equal(await page.locator('.flight-map image').getAttribute('x'), frozen)
  assert.equal(await readStats(), beforeReplay)
  console.log('Instant replay, scrubbing, speed, camera and frozen live map passed')
  await endFlight()
  await click('.fleet button:has-text("Ambus 330")')
  await fly('Scenarios')
  await click('.menu-choices button:has-text("Alpine flight")')
  await setTime('Night', '19:30')
  await click('.time-button')
  await page.selectOption('[aria-label="Hour"]', '23')
  await page.selectOption('[aria-label="Minute"]', '59')
  await press('Escape')
  await wait('.time-button:has-text("23:59")')
  await click('.menu-action:has-text("Start flight")')
  await checkFlightTime(23 * 60 + 59)
  if (server) {
    const reading = await page.evaluate(async () => (await import('/src/sim.ts')).sim.localTime)
    await page.waitForFunction(async (initial) => (await import('/src/sim.ts')).sim.localTime > initial, reading)
  }
  await resetFlight()
  await checkFlightTime(23 * 60 + 59)
  await waitForMotion()
  await press('i')
  await waitForView('Cockpit')
  await wait('.cockpit.jet')
  await waitForGear('up')
  await checkFlightButtons()
  assert.ok(await reverse.isVisible())
  await page.keyboard.down('t')
  await wait('.status:has-text("Reverse requires touchdown")')
  await waitForThrottle(30)
  await page.keyboard.up('t')
  assert.equal(await page.locator('.landing-gear svg').count(), 1)
  await click('.cockpit [title="Landing gear · G"]')
  await waitForGear('extending')
  await press('g')
  await waitForGear('up')
  // Sample the rendered night sky, away from the controls and scenery.
  // The jet windshield and heading scale stay in place during drag and scroll.
  const headingInk = async () => {
    const clip = { x: 540, y: 130, width: 200, height: 90 }
    const png = await page.screenshot({ clip })
    return page.evaluate(async (src) => {
      const image = new Image()
      image.src = src
      await image.decode()
      const c = document.createElement('canvas').getContext('2d')
      c.drawImage(image, 0, 0)
      const { data } = c.getImageData(0, 0, image.width, image.height)
      let count = 0
      for (let i = 0; i < data.length; i += 4)
        if (data[i + 1] > 165 && data[i + 1] > data[i] + 55 && data[i + 1] > data[i + 2] + 40) count++
      return count
    }, 'data:image/png;base64,' + png.toString('base64'))
  }
  assert.ok((await headingInk()) > 100)
  await page.mouse.move(930, 400)
  await page.mouse.down()
  await page.mouse.move(420, 300, { steps: 3 })
  await page.mouse.up()
  await page.mouse.wheel(0, -340)
  await wait('.cockpit .throttle')
  assert.equal(await page.locator('[title="Recenter cockpit view"]').count(), 0)
  if (server) assert.deepEqual(await cameraState(), { angle: 0, elevation: 0, zoom: 1 })
  assert.ok((await headingInk()) > 100)
  await press('h')
  await wait('[title="Show instruments"]')
  assert.ok((await headingInk()) < 20)
  await press('h')
  await press('k')
  await wait('.panel.controls:has-text("trims automatically")')
  await press('Escape')
  await press('i')
  await openPause()
  await endFlight()
  await click('.fleet button:has-text("Ambus 330")')
  await fly('Scenarios')
  assert.equal(await page.locator('.menu-choices button').count(), 4)
  await click('.menu-choices button:has-text("Alpine flight")')
  await click('.menu-action:has-text("Start flight")')
  await waitForMotion()
  await waitForView('Chase')
  await waitForGear('up')
  await page.waitForFunction(() => document.querySelector('.game canvas')?.width >= 1280)
  await openPause()
  await wait('.pause header:has-text("Ambus 330")')
  await click('.pause .option:has-text("Resume flight")')
  await page.locator('.panel.pause').waitFor({ state: 'hidden' })
  await openPause()
  await launchRunway36()
  await waitForView('Chase')
  await press('c')
  await waitForView('Cockpit')
  await wait('.cockpit.jet')
  await waitForGear('down')
  await checkFlightButtons()
  await checkFlaps(15)
  await page.keyboard.down('t')
  await wait('.throttle .thumb:has-text("REV")')
  await page.keyboard.up('t')
  await waitForThrottle(0)
  await page.keyboard.down('t')
  await press('p')
  await wait('.panel.pause')
  await page.keyboard.up('t')
  await press('p')
  await waitForThrottle(0)
  assert.ok(await power.isVisible())
  await resetFlight()
  await waitForView('Cockpit')
  await press('i')
  await waitForView('Chase')
  await press('i')
  await waitForView('Cockpit')
  await press('c')
  await waitForView('Wing')
  await click('[title="Enable sound"]')
  await wait('[title="Mute sound"]')
  await checkSoundPosition()
  await openPause()
  await click('.pause .option:has-text("Settings")')
  await wait('.panel.settings')
  await page.selectOption('select', '0.7')
  await press('Escape')
  await wait('.panel.pause')
  await press('Escape')
  await page.waitForFunction(() => document.querySelector('.game canvas')?.width === 896)
  await press('i')
  await waitForView('Cockpit')
  await wait('.windshield-display')
  assert.ok(await page.locator('.windshield-display').evaluate((c) => c.width >= c.clientWidth))
  await press('c')
  await waitForView('Wing')
  await press('k')
  await wait('.panel.controls')
  await press('Escape')
  await press('m')
  await checkMap('Chambéry taxi map')
  await press('m')
  await waitForView('Wing')
  await chooseScenario('Alpine flight')
  await waitForView('Chase')
  await press('g')
  await press('f')
  await waitForGear('extending')
  await page.keyboard.down('w')
  await waitForPower(40)
  await page.keyboard.up('w')
  await press('p')
  await wait('.panel.pause')
  await press('p')
  await openPause()
  await click('.pause .option:has-text("Reset flight")')
  await wait('.flight-confirm button:focus:has-text("Cancel")')
  await press('Escape')
  await wait('.pause [data-page="reset"]:focus')
  await click('.pause .option:has-text("Reset flight")')
  await confirm('Reset flight?')
  await waitForGear('up')
  await waitForMotion()
  await chooseApproach('Chambéry', '18')
  await wait('.hdg:has-text("177°")')
  await waitForGear('down')
  await wait('.alt .tape-speed span:has-text("-")')
  await chooseApproach('Courchevel', '22')
  await wait('.hdg:has-text("225°")')
  await chooseApproach('Samedan', '03')
  await wait('.hdg:has-text("027°")')
  await openMap('Moving map of the Engadin')
  await openPause()
  await endFlight()
  await freeFlight('Samedan')
  await freeSpot('Runway', 'Runway 21')
  await startClear()
  await openMap('Samedan taxi map')
  await wait('.hdg:has-text("207°")')
  await resetFlight()
  await wait('.status:has-text("Parking brake")')
  await chooseScenario('Engadin valley')
  await openMap('Moving map of the Engadin')
  await waitForMotion()
  console.log('Samedan approach, map, runway restart and valley flight passed')
  await chooseScenario('Water landing')
  await wait('.hdg:has-text("177°")')
  await waitForGear('up')
  await openPause()
  await click('.pause .option:has-text("Settings")')
  await page.selectOption('select', '1')
  await click('.settings [aria-label="Back"]')
  await wait('.panel.pause')
  await page.waitForFunction(() => document.querySelector('.game canvas')?.width === 1280)
  await click('.pause .option:has-text("Resume flight")')
  await resetFlight()
  await waitForMotion()
  await page.setViewportSize({ width: 320, height: 568 })
  assert.equal(await page.locator('.rotate-notice').count(), 0, 'Narrow desktop windows stay playable')
  const compactBar = await page.locator('.systems').boundingBox()
  assert.ok(compactBar.height <= 60 && compactBar.width <= 320)
  assert.ok(Math.abs(compactBar.x + compactBar.width / 2 - 160) < 1)
  assert.equal(await page.locator('.systems button').count(), 3)
  const checkSliders = async () => {
    const throttle = await power.boundingBox()
    const rev = await reverse.boundingBox()
    const button = await flapButton.boundingBox()
    assert.ok(Math.abs(rev.x - throttle.x) < 1 && Math.abs(rev.width - throttle.width) < 1)
    assert.ok(Math.abs(rev.y + rev.height - throttle.y - throttle.height) < 1)
    assert.equal(await reverse.innerText(), '')
    assert.ok(Math.abs(rev.y - button.y) < 1 && rev.height >= 44)
    await flapButton.click()
    const flaps = await flapSlider.boundingBox()
    assert.ok(flaps.width > flaps.height && flaps.height >= 44)
    assert.ok(flaps.x >= 0 && flaps.x + flaps.width < throttle.x)
    assert.ok(flaps.y + flaps.height < button.y)
    if (await page.locator('.joystick').count()) {
      const readings = await page.locator('.tape-speed').evaluateAll((items) =>
        items.map((item) => item.getBoundingClientRect().toJSON()),
      )
      for (const { right, left, bottom } of readings)
        assert.ok(bottom <= flaps.y || right <= flaps.x || left >= flaps.x + flaps.width)
    }
    await flapButton.click()
    assert.ok(await flapSlider.isHidden())
    return flaps
  }
  await checkSliders()
  assert.equal(await page.locator('.level').count(), 0)
  await page.setViewportSize({ width: 844, height: 390 })
  await openPause()
  assert.ok(await page.locator('.panel.pause').evaluate((panel) => panel.scrollHeight <= panel.clientHeight))
  assert.equal(await page.locator('.joystick, .wheelBrake').count(), 0)
  const cdp = await page.context().newCDPSession(page)
  await cdp.send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 })
  await launchRunway36()
  await wait('.joystick')
  await checkFlightButtons(7)
  assert.equal(await page.locator('.thr').count(), 0)
  const center = async (selector, id) => {
    const { x, y, width, height } = await page.locator(selector).boundingBox()
    return { x: x + width / 2, y: y + height / 2, id }
  }
  const touch = (type, ...touchPoints) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints })
  const slider = await checkSliders()
  await touch('touchStart', await center('.flap-control button', 1))
  await touch('touchEnd')
  await wait('.flap-slider input')
  await page.waitForFunction(() =>
    getComputedStyle(document.querySelector('.flap-control button')).backgroundColor ===
    getComputedStyle(document.querySelector('.flap-slider .slider-fill')).backgroundColor,
  )
  const selectedStyle = await flapButton.evaluate((el) => {
    const style = getComputedStyle(el)
    return [style.backgroundColor, style.color]
  })
  assert.match(selectedStyle[0], /^rgba\(/)
  assert.equal(await page.locator('.flap-slider .slider-fill').evaluate((el) => getComputedStyle(el).backgroundColor), selectedStyle[0])
  assert.ok(await page.locator('.flap-control *').evaluateAll((items) =>
    items.every((el) => getComputedStyle(el).boxShadow === 'none' && getComputedStyle(el).textShadow === 'none'),
  ))
  await touch('touchStart', await center('.flap-slider input', 1))
  await touch('touchMove', { x: slider.x + 4, y: slider.y + slider.height / 2, id: 1 })
  await touch('touchEnd')
  await wait('.flap-slider [aria-valuetext="0°"]')
  const speedBrake = await center('.speed-brakes', 1)
  await touch('touchStart', speedBrake)
  await touch('touchEnd')
  await checkFlaps(0)
  await wait('.speed-brakes[aria-pressed=true]')
  await page.waitForFunction(([bg, text]) => {
    const style = getComputedStyle(document.querySelector('.speed-brakes'))
    return style.backgroundColor === bg && style.color === text
  }, selectedStyle)
  await press('x')
  await wait('.speed-brakes[aria-pressed=false]')
  const stick = await center('.joystick', 1)
  const knob = await center('.throttle .thumb', 2)
  const brake = await center('.wheelBrake', 3)
  const rev = await center('.reverse-zone', 2)
  // A press in the lower section does nothing, even when held.
  await touch('touchStart', rev)
  await page.waitForTimeout(250)
  assert.equal(await power.locator('.thumb').innerText(), '0%')
  assert.deepEqual(await center('.throttle .thumb', 2), knob)
  await touch('touchEnd')
  await touch('touchStart', knob, brake)
  await touch('touchMove', { ...knob, y: (knob.y + rev.y) / 2 }, brake)
  await page.waitForFunction((y) => document.querySelector('.throttle .thumb').getBoundingClientRect().top > y, knob.y)
  assert.equal(await power.locator('.thumb').innerText(), '0%')
  await touch('touchMove', rev, brake)
  await wait('.throttle .thumb:has-text("REV")')
  assert.ok((await center('.throttle .thumb')).y >= rev.y)
  await wait('.wheelBrake[aria-pressed=true]')
  await touch('touchMove', knob, brake)
  await waitForThrottle(0)
  await touch('touchMove', rev, brake)
  await wait('.throttle .thumb:has-text("REV")')
  await touch('touchCancel')
  await waitForThrottle(0)
  await wait('.wheelBrake[aria-pressed=false]')
  await touch('touchStart', knob)
  await touch('touchMove', rev)
  await wait('.throttle .thumb:has-text("REV")')
  await touch('touchEnd')
  await waitForThrottle(0)
  await page.waitForFunction((y) => {
    const box = document.querySelector('.throttle .thumb').getBoundingClientRect()
    return Math.abs(box.y + box.height / 2 - y) < 1
  }, knob.y)
  const steer = { ...knob, x: knob.x - 50, y: knob.y + 2 }
  const roll = { ...stick, x: stick.x + 26, y: stick.y - 20 }
  await cycleCamera.click()
  await waitForView('Cockpit')
  await checkSliders()
  const look = { x: 410, y: 140, id: 4 }
  const pilotStick = await center('.cockpit .joystick', 1)
  await touch('touchStart', pilotStick, look)
  await touch('touchMove', { ...pilotStick, x: pilotStick.x + 26 }, { ...look, x: 270, y: 90 })
  await wait('.joystick[data-centered=false]')
  await touch('touchEnd')
  await waitForView('Cockpit')
  if (server) assert.deepEqual(await cameraState(), { angle: 0, elevation: 0, zoom: 1 })
  const pinch = (type, radius) =>
    touch(type, { ...look, x: look.x - radius }, { ...look, x: look.x + radius, id: 5 })
  for (const view of ['Cockpit', 'Wing', 'Flyby', 'Map', 'Orbit']) {
    await waitForView(view)
    const initial = server && (await cameraState())
    await pinch('touchStart', 60)
    await pinch('touchMove', 100)
    if (view === 'Map' || view === 'Cockpit') {
      await touch('touchEnd')
      if (view === 'Map') await checkMap('Chambéry taxi map')
      if (server) assert.deepEqual(await cameraState(), initial)
      await cycleCamera.click()
      continue
    }
    if (server) assert.deepEqual(await cameraState(), { ...initial, zoom: 0.6 })
    await pinch('touchMove', 50)
    await touch(view === 'Orbit' ? 'touchCancel' : 'touchEnd')
    if (server) assert.deepEqual(await cameraState(), { ...initial, zoom: 1.2 })
    await waitForView(view)
    await cycleCamera.click()
  }
  await press('j')
  await timeline.waitFor()
  assert.equal(await page.locator('.flight-inputs, .wheelBrake').count(), 0)
  const scrub = await center('.replay-track input', 1)
  const width = (await timeline.boundingBox()).width
  await touch('touchStart', scrub)
  await touch('touchMove', { ...scrub, x: scrub.x - width / 4 })
  await touch('touchEnd')
  assert.ok(Math.abs(await fraction() - 0.25) < 0.04)
  await wait('[aria-label="Play replay"]')
  await click('.replay button:has-text("Exit replay")')
  await click('.pause .option:has-text("Resume flight")')
  await wait('.joystick')
  await openMap('Chambéry taxi map')
  assert.deepEqual(await center('.throttle .thumb', 2), knob)
  assert.ok(await page.locator('.landing-gear').isVisible())
  const mapStick = await page.locator('.joystick').boundingBox()
  assert.ok(mapStick.x + mapStick.width < (await page.locator('.ias').boundingBox()).x)
  const mapAltitude = await page.locator('.alt').boundingBox()
  assert.ok(mapAltitude.x + mapAltitude.width < (await power.boundingBox()).x)
  await touch('touchStart', stick, knob, brake)
  await touch('touchMove', roll, steer, brake)
  await wait('.wheelBrake[aria-pressed=true]')
  // Holding a control still counts as input, even with stationary fingers.
  await page.waitForTimeout(3200)
  assert.ok(await page.locator('.wheelBrake').isVisible())
  await wait('.throttle[data-centered=false][aria-valuenow="0"]')
  await wait('.status:has-text("Parking brake")')
  const displaced = await center('.joystick .thumb')
  assert.ok(displaced.x > stick.x + 15 && displaced.y < stick.y - 10)
  const fullLeft = await page.locator('.throttle .thumb').boundingBox()
  assert.ok(fullLeft.x + fullLeft.width / 2 < knob.x - 15)
  assert.ok(fullLeft.x > mapAltitude.x + mapAltitude.width)
  const half = await center('.throttle-range', 2)
  await touch('touchMove', roll, { ...half, x: page.viewportSize().width - 1 }, brake)
  await waitForThrottle(50)
  const fullRight = await page.locator('.throttle .thumb').boundingBox()
  const gap = page.viewportSize().width - fullRight.x - fullRight.width
  assert.ok(gap >= 0 && gap < 6, 'Full right rudder stays on screen')
  await touch('touchEnd')
  await wait('.wheelBrake[aria-pressed=false]')
  await wait('.joystick[data-centered=true]')
  await wait('.throttle[data-centered=true][aria-valuenow="50"]')
  await waitForView('Map')
  await cycleCamera.click()
  await waitForView('Orbit')
  await touch('touchStart', stick, half, brake)
  await touch('touchMove', roll, { ...half, x: half.x - 40 }, brake)
  await wait('.joystick[data-centered=false]')
  await touch('touchCancel')
  await wait('.wheelBrake[aria-pressed=false]')
  await wait('.throttle[data-centered=true][aria-valuenow="50"]')
  await wait('.joystick[data-centered=true]')
  await touch('touchStart', stick, half)
  await touch('touchMove', roll, { ...half, x: half.x - 40 })
  await wait('.joystick[data-centered=false]')
  await page.setViewportSize({ width: 390, height: 844 })
  await wait('.rotate-notice')
  await touch('touchEnd')
  await press('p')
  // Portrait hides the game immediately, even during the pause menu's delayed entrance.
  await page.locator('.game[inert] .panel.pause').waitFor({ state: 'attached' })
  assert.equal(await page.locator('.joystick, .throttle').count(), 0)
  await page.setViewportSize({ width: 844, height: 390 })
  await click('.pause .option:has-text("Resume flight")')
  await wait('.joystick[data-centered=true]')
  await wait('.throttle[data-centered=true][aria-valuenow="50"]')
  const throttle = await center('.throttle-range', 1)
  await touch('touchStart', throttle)
  await touch('touchMove', { ...throttle, y: throttle.y - 150 })
  await waitForThrottle(100)
  await touch('touchMove', { ...throttle, y: throttle.y + 150 })
  await touch('touchEnd')
  await waitForThrottle(0)
  await resetFlight()
  await wait('.status:has-text("Parking brake")')
  for (const [width, height, side = 0, top = 0, bottom = 0] of [
    [480, 320],
    [568, 320],
    [640, 360],
    [667, 375],
    [844, 390, 47, 0, 21],
    [1032, 467],
    [1024, 768],
  ]) {
    await page.setViewportSize({ width, height })
    await cdp.send('Emulation.setSafeAreaInsetsOverride', {
      insets: { left: side, right: side, top, bottom },
    })
    // Wait for the camera and HUD to receive the resized safe area.
    await page.waitForFunction(({ width, side }) => {
      const speed = document.querySelector('.ias').getBoundingClientRect()
      const stick = document.querySelector('.joystick').getBoundingClientRect()
      const safe = document.querySelector('.instruments').getBoundingClientRect()
      return safe.left === side && safe.right === width - side && speed.left > stick.right
    }, { width, side })
    const box = (selector) => page.locator(selector).boundingBox()
    const left = await box('.joystick')
    const right = await box('.throttle')
    const flaps = await checkSliders()
    const bar = await box('.systems')
    const card = await notice.boundingBox()
    const close = await dismiss.boundingBox()
    assert.ok(close.width >= 44 && close.height >= 44)
    assert.ok(card.x >= side && card.x + card.width <= width - side)
    assert.ok(card.y + card.height <= bar.y || card.x + card.width < bar.x)
    assert.ok(left.y + left.height <= card.y || left.x + left.width < card.x)
    assert.ok(right.y + right.height <= card.y || right.x > card.x + card.width)
    assert.ok(left.x + left.width < flaps.x)
    assert.ok(left.x >= side && left.x + left.width < width / 2)
    assert.ok(right.x > width / 2 && right.x + right.width <= width - side && right.height > right.width)
    const leftGap = left.x - side
    const rightGap = width - side - right.x - right.width
    assert.ok(leftGap <= 20 && Math.abs(leftGap - rightGap) < 1)
    assert.ok(bar.x >= side && bar.x + bar.width <= width - side && bar.y + bar.height <= height - bottom)
    const tools = await box('.flightTools')
    await checkSoundPosition()
    assert.equal(await page.locator('.minimap, .flight-map').count(), 0)
    assert.ok(tools.y >= top && left.y > tools.y + tools.height)
    assert.ok(left.y + left.height < bar.y && right.y + right.height <= height - bottom)
    const circles = await page.locator('.flightTools button, .systems button').evaluateAll((buttons) =>
      buttons.every((button) => {
        const style = getComputedStyle(button)
        return (
          button.offsetWidth === button.offsetHeight &&
          button.offsetWidth >= 44 &&
          parseFloat(style.borderRadius) >= button.offsetWidth / 2 &&
          style.borderWidth === '0px'
        )
      }),
    )
    assert.ok(circles)
    for (const scale of ['.ias', '.alt']) {
      const tape = await box(scale)
      const readout = await box(scale + ' .tape-value')
      const speed = await box(scale + ' .tape-speed')
      // The scales extend beside the controls, starting below the flight tools.
      assert.ok(tape.y > tools.y + tools.height && tape.height >= (height - top - bottom) / 2)
      assert.ok(scale === '.ias' ? left.x + left.width < tape.x : tape.x + tape.width < right.x)
      assert.ok(readout.y + readout.height < speed.y && speed.y + speed.height <= height - bottom)
      // Fractional translations can round opposite edges to different subpixels.
      assert.ok(Math.abs(speed.height - readout.height) < 0.01)
      assert.ok(speed.x >= side && speed.x + speed.width <= width - side)
    }
  }
  const wakeAt = await center('.throttle', 1)
  const speedX = (await center('.ias')).x
  const altitudeX = (await center('.alt')).x
  await page.locator('.throttle').waitFor({ state: 'hidden' })
  assert.ok(await page.locator('.joystick').isHidden())
  assert.ok(await flapSlider.isHidden())
  assert.ok(await page.locator('.systems').isHidden())
  assert.ok(await page.locator('.flightTools').isVisible())
  assert.ok(await page.locator('.alt').isVisible())
  assert.ok(Math.abs((await center('.ias')).x - speedX) < 1)
  assert.ok(Math.abs((await center('.alt')).x - altitudeX) < 1)
  assert.ok(await notice.isVisible())
  await touch('touchStart', wakeAt)
  await touch('touchEnd')
  await waitForThrottle(0)
  await wait('.joystick')
  await wait('.systems')
  await touch('touchStart', await center('.status button', 1))
  await touch('touchEnd')
  await notice.waitFor({ state: 'hidden' })
  console.log(
    'Touch controls passed for simultaneous steering, throttle, stick and braking, cancellation and rotation',
  )
  // Simulate a phone that requires permission, then drive the real motion listener.
  await page.evaluate(() => {
    let requests = 0
    DeviceMotionEvent.requestPermission = async () => (++requests === 1 ? 'denied' : 'granted')
    window.setGravity = (x, y, z) => {
      clearInterval(window.motionTimer)
      if (x === undefined) return
      const send = () =>
        window.dispatchEvent(
          new DeviceMotionEvent('devicemotion', { accelerationIncludingGravity: { x, y, z } }),
        )
      send()
      window.motionTimer = setInterval(send, 30)
    }
  })
  const tilt = '.controlMode button:has-text("Tilt")'
  const joystick = '.controlMode button:has-text("Joystick")'
  const gravity = (...values) => page.evaluate((v) => window.setGravity(...v), values)
  const resume = async () => {
    await click('.settings [aria-label="Back"]')
    await click('.pause .option:has-text("Resume flight")')
    await wait('.throttle')
  }
  const throttlePosition = await center('.throttle')
  await openPause()
  await click('.pause .option:has-text("Settings")')
  await wait(joystick + '[aria-pressed=true]')
  await click(tilt)
  await wait('.tiltHint:has-text("denied")')
  await wait(joystick + '[aria-pressed=true]')
  await click(tilt)
  await wait('.tiltHint:has-text("No motion")')
  await wait(joystick + '[aria-pressed=true]')
  await gravity(0, 4, 9)
  await click(tilt)
  await wait('.tiltHint:has-text("Hold")')
  await wait(tilt + '[aria-pressed=true]')
  await resume()
  assert.equal(await page.locator('.joystick').count(), 0)
  assert.deepEqual(await center('.throttle'), throttlePosition)
  await wait('.wheelBrake')
  await gravity(-4, 7, 6)
  await resetFlight()
  await waitForThrottle(0)
  assert.equal(await page.locator('.joystick').count(), 0)
  await openPause()
  await click('.pause .option:has-text("Resume flight")')
  await wait('.throttle')
  assert.equal(await page.locator('.joystick').count(), 0)
  await gravity()
  await wait('.joystick[data-centered=true]')
  await openPause()
  await click('.pause .option:has-text("Settings")')
  await wait(joystick + '[aria-pressed=true]')
  await gravity(0, 0, 9.8)
  await click(tilt)
  await wait('.tiltHint:has-text("Hold")')
  await click(joystick)
  await wait(joystick + '[aria-pressed=true]')
  await resume()
  await gravity(-4, 4, 8)
  await wait('.joystick[data-centered=true]')
  await gravity()
  console.log('Accelerometer permission, joystick visibility, mode switching and sensor loss passed')
  await openPause()
  await endFlight()
  await fly('Normal flight')
  await pick('normal', 'Canary Islands')
  await wait('.island-list')
  assert.equal(await page.locator('.island-list button').count(), 9)
  // The original photo crops included solid black or white rectangles
  // offshore. Check the complete files, including edges hidden on desktop.
  const blankEdges = await page.locator('.island-list img').evaluateAll(async (images) => {
    const canvas = document.createElement('canvas')
    canvas.width = 64
    canvas.height = 32
    const ctx = canvas.getContext('2d', { willReadFrequently: true })
    await Promise.all(images.map((img) => img.decode()))
    return images.filter((img) => {
      ctx.drawImage(img, 0, 0, 64, 32)
      const { data } = ctx.getImageData(0, 0, 64, 32)
      let blank = 0
      for (let i = 0; i < data.length; i += 4) {
        const rgb = data[i] + data[i + 1] + data[i + 2]
        if (rgb < 12 || rgb > 753) blank++
      }
      return blank > 64
    }).map((img) => img.src)
  })
  assert.deepEqual(blankEdges, [])
  assert.ok(!maps.includes('canaries.bin'), 'Browsing islands must not download scenery')
  await pick('canary-airports', 'Tenerife North · Los Rodeos')
  await pick('takeoff', 'Runway 12')
  await pick('destination', 'Canary Islands')
  await pick('canary-airports', 'Gran Canaria · Las Palmas')
  await pick('landing', 'Runway 21L')
  await checkRoute('GCXO 12 → GCLP 21L')
  await click('.route-summary .menu-action:has-text("Start flight")')
  await openMap('Tenerife North taxi map')
  await chooseScenario('Canary Islands')
  await waitForMotion()
  if (server) {
    // At this angle the Atlantic previously covered both runways at Gando.
    const { runway, ocean } = await page.evaluate(async () => {
      const { sim } = await import('/src/sim.ts')
      const { granCanaria, rad } = await import('/src/world.ts')
      const { angle, elevation, running, clouds, drawHud, startMinutes } = sim
      const position = sim.f.p.clone()
      sim.running = false
      sim.clouds = { ...clouds, density: 0 }
      sim.startMinutes = 14 * 60 + 30
      sim.f.p.set(49500, 4200, 297000)
      sim.angle = (sim.f.hdg - 224) * rad
      sim.elevation = 0.36
      try {
        return await new Promise((resolve) => {
          sim.drawHud = (camera, _w, _h, renderer) => {
            // Read before the HUD. The airport and nearby ocean should be
            // distinct even when the runway is many kilometres away.
            const gl = renderer.getContext()
            function blue(point) {
              point.project(camera)
              const x = Math.floor(((point.x + 1) * gl.drawingBufferWidth) / 2)
              const y = Math.floor(((point.y + 1) * gl.drawingBufferHeight) / 2)
              if (x < 2 || x + 2 >= gl.drawingBufferWidth || y < 2 || y + 2 >= gl.drawingBufferHeight)
                return NaN
              const pixels = new Uint8Array(5 * 5 * 4)
              gl.readPixels(x - 2, y - 2, 5, 5, gl.RGBA, gl.UNSIGNED_BYTE, pixels)
              let sum = 0
              for (let i = 0; i < pixels.length; i += 4) sum += pixels[i + 2] - pixels[i]
              return sum / 25
            }
            resolve({ runway: blue(granCanaria.at(1600)), ocean: blue(granCanaria.at(1600, 2600).setY(0)) })
          }
          sim.redraw()
        })
      } finally {
        sim.f.p.copy(position)
        Object.assign(sim, { angle, elevation, running, clouds, drawHud, startMinutes })
        sim.redraw()
      }
    })
    assert(Number.isFinite(ocean + runway), 'Both shoreline samples must be in view')
    assert(ocean > 45 && runway < ocean - 14, `Flooded airport, blue contrast ${runway} vs ${ocean}`)
  }
  await openMap('Moving map of the Canary Islands')
  assert.equal(await page.locator('.flight-map text:has-text("END")').count(), 0)
  console.log('Island picker, inter-island route, taxi chart and Atlantic flight passed')
  // Simulate a session ending elsewhere while a restricted flight is being planned.
  await openPause()
  await endFlight()
  await fly('Normal flight')
  await route('Chambéry', '36', 'Chambéry', '18')
  await click('.fleet button:has-text("Ambus 330")')
  await wait('.route-summary .menu-action:has-text("Start flight")')
  player = null
  await click('.route-summary .menu-action')
  await wait('.fleet [aria-pressed=true]:has-text("Zezna 172")')
  const guestProfile = page.getByRole('region', { name: 'Player profile' })
  await guestProfile.getByText('Guest pilot', { exact: true }).waitFor()
  await guestProfile.getByRole('button', { name: 'Close' }).click()
  await wait('.flight-modes')
  assert.equal(await page.locator('.menu-action, .flightTools').count(), 0)
  await fly('Normal flight')
  await pick('normal', 'Samedan')
  await pick('takeoff', 'Runway 21')
  await pick('landing', 'Runway 21')
  await click('.route-summary .menu-action:has-text("Start flight")')
  await openMap('Samedan taxi map')
  await wait('.wheelBrake')
  await noJetControls()
  await checkFlaps(10)
  assert.equal(await page.locator('.systems button').count(), 2)
  await resetFlight()
  await openPause()
  await wait('.pause header:has-text("Zezna 172")')
  await endFlight()
  await freeFlight('Samedan')
  await freeSpot('Final approach', 'Runway 03')
  await startClear()
  await openMap('Moving map of the Engadin')
  assert.equal(await page.locator('.wheelBrake').count(), 0)
  await noJetControls()
  await checkFlaps(30)
  assert.equal(await page.locator('.systems button').count(), 1)
  console.log('Expired session, guest circuit, restart and guest Free flight passed')
  assert.equal(assets.length, 10, 'Each aircraft file should only be fetched once')
  assert.deepEqual(maps.slice().sort(), ['alps.bin', 'canaries.bin', 'engadin.bin', 'land.bin', 'samedan.bin'])
  assert.deepEqual(errors, [])
  console.log(
    'Browser smoke test passed for main menu startup, immediate flight and resets, all aircraft, menu-based flight selection, ignored number keys, maps, camera cycling, sound, resolution, keyboard controls, gear, throttle, pause menu and settings',
  )
} finally {
  await browser.close()
  await server?.close()
}
