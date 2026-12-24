import { strict as assert } from 'node:assert'
import { chromium } from 'playwright'
import { createServer } from 'vite'

async function openMenuItem(page, title) {
  await page.getByRole('button', { name: 'Menu', exact: true }).click()
  await page.getByTitle(title, { exact: true }).click()
}

// Exercise the real menu without access to Google, a player account or Turso.
const api = 'http://localhost:9080'
const server = await createServer({
  define: { 'import.meta.env.VITE_GAME_API_ORIGIN': JSON.stringify(api) },
  server: { host: 'localhost', port: 4367 },
})
await server.listen()
let browser
try {
  browser = await chromium.launch({
    channel: process.env.CHROME_CHANNEL || 'chrome',
    args: ['--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'],
  })
  await testLocalPilot(browser)
  const game = server.resolvedUrls.local[0]
  const page = await browser.newPage({ viewport: { width: 1366, height: 768 } })
  page.setDefaultTimeout(45000)
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.addInitScript(() => {
    if (!localStorage.getItem('flight-settings-v1'))
      localStorage.setItem('flight-settings-v1', JSON.stringify({ model: '330' }))
  })
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  const jetRequests = []
  page.on('request', (request) => {
    const path = new URL(request.url()).pathname
    if (/^\/(ambus330|ambus380|ambaing747|ambaing757|ambaing777|ambaing787|ambarer175|ambus320|ambadough10)\.(bin|json)$/.test(path)) jetRequests.push(path)
  })
  // Use a real browser cookie so losing credentials on a cross-origin fetch
  // or relying on in-memory player state after a reload will fail this test.
  const cookieName = 'test-flight-session'
  const sessionCookies = async () =>
    (await page.context().cookies(api + '/v1/me')).filter((c) => c.name === cookieName)
  let sessionActive = false
  let fail = false
  let failStats = false
  const uploads = []
  const calls = []
  await page.route(api + '/**', async (route) => {
    const req = route.request()
    const path = new URL(req.url()).pathname
    const headers = {
      'Access-Control-Allow-Origin': new URL(game).origin,
      'Access-Control-Allow-Credentials': 'true',
      'Access-Control-Allow-Methods': 'GET, POST',
      'Access-Control-Allow-Headers': 'X-Game-Request, Content-Type',
    }
    if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers })
    calls.push(path)
    if (req.method() === 'POST') assert.equal(req.headers()['x-game-request'], '1')
    if (fail) return route.fulfill({ status: 503, headers })
    if (path === '/v1/auth/google')
      return route.fulfill({ headers, json: { url: 'https://accounts.google.com/test-sign-in' } })
    const hasCookie = (await req.headerValue('cookie'))?.includes(cookieName + '=signed-in')
    if (path === '/v1/flight/stats') {
      assert.ok(sessionActive && hasCookie, 'stats must include the session cookie')
      const { playerId, deviceId, stats } = req.postDataJSON()
      assert.equal(playerId, 'test-1')
      assert.match(deviceId, /^[0-9a-f-]{36}$/)
      assert.equal(stats.flights['757'], 0)
      uploads.push(structuredClone(stats))
      if (failStats) return route.fulfill({ status: 503, headers })
      // Another device already has 26 hours and four flights in the 747.
      stats.flightMs += 26 * 3600000 + 62000
      stats.flights['747'] += 4
      stats.crashes += 3
      stats.planesHit += 2
      return route.fulfill({ headers, json: { playerId, stats } })
    }
    if (path === '/v1/auth/logout') {
      assert.ok(sessionActive && hasCookie, 'logout must include the session cookie')
      sessionActive = false
      return route.fulfill({
        status: 204,
        headers: { ...headers, 'Set-Cookie': cookieName + '=; Max-Age=0; Path=/v1; HttpOnly; SameSite=Lax' },
      })
    }
    assert.equal(path, '/v1/me')
    const player = sessionActive && hasCookie ? { id: 'test-1', displayName: 'Sasha' } : null
    return route.fulfill({ headers, json: { player } })
  })
  await page.route('https://accounts.google.com/**', async (route) => {
    sessionActive = true
    await page.context().addCookies([
      {
        name: cookieName,
        value: 'signed-in',
        domain: 'localhost',
        path: '/v1',
        httpOnly: true,
        sameSite: 'Lax',
        expires: Math.floor(Date.now() / 1000) + 3600,
      },
    ])
    return route.fulfill({ status: 302, headers: { location: game + '#account=connected' } })
  })
  await Promise.all([page.waitForResponse(api + '/v1/me'), page.goto(game)])
  const account = () => openMenuItem(page, 'Profile')
  const profile = page.getByRole('region', { name: 'Player profile' })
  const button = (name) => profile.getByRole('button', { name, exact: true })
  const menu = page.getByRole('button', { name: 'Menu', exact: true })
  await menu.waitFor()
  assert.ok(calls.includes('/v1/me'))
  const guest = async () => {
    await page.locator('.flight-modes').waitFor()
    await page.locator('.fleet [aria-pressed=true]:has-text("Zezna 172")').waitFor()
    assert.equal(await page.locator('.fleet .locked').count(), 9)
    assert.equal(await page.locator('.scenery [aria-pressed=true], .menu-action').count(), 0)
  }
  const mode = async (name) => {
    await page.getByRole('button', { name, exact: true }).click()
    await page.locator('.menu-back').waitFor()
    assert.equal(await page.locator('dialog').count(), 0)
  }
  const samedan = page.locator('.scenery button:has-text("Samedan")')
  const back = async (...steps) => {
    for (const step of steps) {
      await page.locator('.menu-back').click()
      await page.locator('.menu-' + step + ' .menu-page:not(.leaving)').waitFor()
    }
  }
  const circuit = async () => {
    await samedan.evaluate((tile) => {
      // Reduced-motion animationstart events from opening the airport page
      // can still be queued after animation.finished. Count from the click.
      window.menuAnimations = []
      tile.addEventListener(
        'click',
        () => {
          document.addEventListener('animationstart', function track(event) {
            if (!event.target.matches('.menu-page')) return
            window.menuAnimations.push(event.animationName)
            if (window.menuAnimations.length === 6) document.removeEventListener('animationstart', track)
          })
        },
        { once: true },
      )
    })
    await samedan.click()
    await page.locator('.menu-takeoff [aria-label="Runway 21"]').click()
    await page.locator('.menu-landing [aria-label="Runway 03"]').click()
    await page.locator('.departure-bar .route-summary:has-text("LSZS 21 → LSZS 03") .menu-action').waitFor()
    await page.waitForFunction(() => window.menuAnimations.length === 6)
    assert.deepEqual(
      await page.evaluate(() => window.menuAnimations),
      Array(3).fill(['menu-up', 'menu-down']).flat(),
    )
    assert.equal(await page.locator('[aria-label="Destination"] button').count(), 0)
  }
  await guest()
  for (const [width, height] of [
    [1366, 768],
    [1110, 740],
    [844, 390],
    [640, 360],
    [568, 320],
    [390, 844],
    [320, 650],
  ]) {
    await page.setViewportSize({ width, height })
    const icons = await page.locator('.menu-shortcut').evaluateAll((nodes) =>
      nodes.map((b) => {
        const rect = b.getBoundingClientRect()
        return {
          left: rect.left,
          right: rect.right,
          outlined: parseFloat(getComputedStyle(b).borderTopWidth) >= 1,
          hit: b.contains(document.elementFromPoint(rect.x + rect.width / 2, rect.y + rect.height / 2)),
        }
      }),
    )
    assert.equal(icons.length, 2)
    assert.equal(await page.locator('.menu-tools button:visible').count(), 14)
    assert.ok(
      icons.every((i) => i.hit && i.outlined && i.left >= -0.5 && i.right <= width + 0.5),
      'menu clipped at ' + width,
    )
    if (process.env.ACCOUNT_SHOTS) {
      await page.screenshot({ path: '.cache/guest-home-' + width + '.png' })
      await mode('Normal flight')
      await circuit()
      await page.waitForTimeout(220)
      await page.screenshot({ path: '.cache/guest-route-' + width + '.png' })
      await back('landing', 'takeoff', 'normal', 'mode')
    }
    await menu.click()
    await page.getByRole('button', { name: 'Profile · Sign in', exact: true }).waitFor()
    assert.equal(await page.locator('#game-options button:visible').count(), 7)
    assert.equal(await page.locator('#game-options').evaluate((el) => el.getAnimations({ subtree: true }).length), 0)
    assert.ok(
      await page.locator('#game-options').evaluate((list) => {
        const box = list.getBoundingClientRect()
        const preview = list.closest('.preview-space').getBoundingClientRect()
        return (
          box.top === preview.top && box.bottom === preview.bottom &&
          box.width === preview.width && getComputedStyle(list).display === 'grid' &&
          [...list.querySelectorAll('button')].every((b) => {
            const rect = b.getBoundingClientRect()
            return rect.height >= 44 && b.contains(document.elementFromPoint(rect.x + rect.width / 2, rect.y + rect.height / 2))
          }) &&
          list.scrollHeight <= list.clientHeight &&
          list.scrollWidth <= list.clientWidth &&
          box.top >= 0 &&
          box.left >= 0 &&
          box.right <= innerWidth &&
          box.bottom <= innerHeight
        )
      }),
      'open menu clipped at ' + width,
    )
    assert.ok(await page.getByRole('button', { name: 'Check for updates' }).isDisabled())
    if (process.env.ACCOUNT_SHOTS) await page.screenshot({ path: '.cache/options-' + width + '.png' })
    await page.keyboard.press('Escape')
    assert.equal(await menu.getAttribute('aria-expanded'), 'false')
    assert.ok(await menu.evaluate((button) => button === document.activeElement))
    await account()
    const stats = profile.getByRole('region', { name: 'Player stats' })
    await stats.getByText('No flights yet').waitFor()
    const guestHeader = profile.locator('.account-profile')
    assert.equal(await guestHeader.innerText(), 'Guest pilot')
    assert.equal(await guestHeader.evaluate((el) => getComputedStyle(el).borderBottomWidth), '0px')
    assert.equal(
      await profile.locator('.account-profile + p').innerText(),
      'Log in to get access to more aircraft and scenery!',
    )
    assert.equal(await button('Continue as guest').count(), 0)
    assert.deepEqual(await stats.locator('dd').allTextContents(), ['No flights yet', '00:00:00', '0', '0'])
    assert.ok(
      await profile.evaluate((el) => el.scrollWidth <= el.clientWidth && el.scrollHeight <= el.clientHeight),
      'profile clipped at ' + width,
    )
    if (process.env.PROFILE_SHOTS) await page.screenshot({ path: '.cache/profile-guest-' + width + '.png' })
    await page.keyboard.press('Escape')
    await page.locator('#game-options [title="Profile"]:focus').waitFor()
    await page.getByTitle('Credits').click()
    const credits = page.getByRole('region', { name: 'Credits' })
    await credits.waitFor()
    assert.ok(await credits.evaluate((el) => el.scrollWidth <= el.clientWidth), 'credits clipped at ' + width)
    if (process.env.ACCOUNT_SHOTS) await page.screenshot({ path: '.cache/credits-' + width + '.png' })
    await credits.getByRole('button', { name: 'Close' }).click()
    assert.equal(await menu.getAttribute('aria-expanded'), 'false')
    assert.ok(await menu.evaluate((button) => button === document.activeElement))
  }
  await page.keyboard.press('Enter')
  await page.keyboard.press('Tab')
  await page.keyboard.press('Tab')
  await page.keyboard.press('Enter')
  const settings = page.getByRole('region', { name: 'Settings' })
  await settings.waitFor()
  assert.equal(await page.locator('.overlay').count(), 0)
  await settings.getByRole('button', { name: 'Back' }).click()
  await page.locator('#game-options [title="Settings"]:focus').waitFor()
  await page.getByRole('button', { name: 'Credits' }).click()
  const credits = page.getByRole('region', { name: 'Credits' })
  for (const [name, author] of [
    ['Ambus 330', 'Dave Love SketchFab'],
    ['Ambus 380', 'Brout'],
    ['Ambaing 747', 'LB&SCR E2'],
    ['Ambaing 757', '1883'],
    ['Ambus 320','1883'],
    ['Ambaing 777','1883'],
    ['Ambaing 787','brun.donizet'],
    ['Ambarer 175','car66254'],
    ['Ambadough 10','manilov.ap'],
    ['Zezna 172', 'Meee'],
  ]) {
    const entry = credits.getByRole('article').filter({ hasText: name })
    assert.ok((await entry.innerText()).includes(author))
    assert.equal(await entry.locator('a[href^="https://sketchfab.com/3d-models/"]').count(), 1)
    assert.equal(
      await entry.getByRole('link', { name: 'CC BY 4.0' }).getAttribute('href'),
      'https://creativecommons.org/licenses/by/4.0/',
    )
  }
  for (const [name, terms] of [
    ['Swiss Alps', ['Open data terms', 'Sentinel terms', 'Data terms']],
    ['French Alps', ['Open Licence 2.0', 'Data terms']],
    ['Canary Islands', ['CC BY 4.0', 'Sentinel terms', 'GLO-30 license']],
  ]) {
    const entry = credits.getByRole('article').filter({ hasText: name })
    for (const term of terms) assert.equal(await entry.getByRole('link', { name: term, exact: true }).count(), 1)
  }
  assert.equal(
    await credits.getByRole('link', { name: 'Full credits and sources' }).getAttribute('href'),
    '/credits.txt',
  )
  await credits.getByRole('button', { name: 'Back' }).click()
  await page.locator('#game-options [title="Credits"]:focus').waitFor()
  await page.keyboard.press('Escape')
  assert.ok(await menu.evaluate((button) => button === document.activeElement))
  await page.locator('.fleet button:has-text("Ambus 330")').click()
  await button('Sign in with Google').waitFor()
  assert.deepEqual(jetRequests, [], 'A locked tile or remembered jet must not fetch assets as a guest')
  assert.equal(await profile.getByRole('link', { name: 'Privacy policy' }).getAttribute('href'), '/privacy/')
  if (process.env.ACCOUNT_SHOTS) await page.screenshot({ path: '.cache/account-guest.png' })
  await button('Close').click()
  await profile.waitFor({ state: 'hidden' })
  await page.setViewportSize({ width: 1280, height: 760 })
  await guest()
  await mode('Normal flight')
  assert.equal(await page.locator('.scenery .locked').count(), 2)
  if (process.env.ACCOUNT_SHOTS)
    await page.screenshot({ path: '.cache/guest-airports.png', animations: 'disabled' })
  assert.ok(
    await page
      .locator('.airports button')
      .evaluateAll((tiles) =>
        tiles.every(
          (tile) => getComputedStyle(tile).filter.includes('grayscale') === tile.classList.contains('locked'),
        ),
      ),
  )
  await circuit()
  await page.keyboard.press('Escape')
  await page.locator('.menu-landing').waitFor()
  await back('takeoff', 'normal', 'mode')
  await guest()
  await mode('Free flight')
  await samedan.click()
  await page.locator('.flight-options button:has-text("Runway")').click()
  await page.locator('.menu-free-spot [aria-label="Runway 21"]').click()
  await page.locator('.free-summary [aria-label="Runway obstacle"]').click()
  await page.locator('.menu-obstacle').waitFor()
  assert.equal(await page.locator('.flight-options button').count(), 2)
  await back('free-ready', 'free-spot', 'free-kind', 'free', 'mode')
  await mode('Scenarios')
  assert.equal(await page.locator('.menu-choices button').count(), 1)
  await page.locator('.menu-choices button:has-text("Engadin valley")').click()
  await page.locator('.menu-scenario-ready .menu-action').waitFor()
  await back('scenarios', 'mode')
  await mode('Normal flight')
  await page.locator('.scenery button:has-text("Courchevel")').click()
  await button('Sign in with Google').click()
  await profile.getByText('Sasha').waitFor()
  assert.equal(
    await profile.locator('.account-profile').evaluate((el) => getComputedStyle(el).borderBottomWidth),
    '0px',
  )
  assert.equal(await button('Sign out').evaluate((el) => getComputedStyle(el).justifyContent), 'center')
  assert.equal(new URL(page.url()).hash, '')
  if (process.env.ACCOUNT_SHOTS) await page.screenshot({ path: '.cache/account-connected.png' })
  await button('Close').click()
  assert.equal((await sessionCookies()).length, 1)
  failStats = true
  await account()
  const stats = profile.getByRole('region', { name: 'Player stats' })
  await stats.getByText(/Sync failed/).waitFor()
  failStats = false
  await stats.getByRole('button', { name: 'Retry' }).click()
  await stats.getByText('Synced across devices').waitFor()
  assert.deepEqual(await stats.locator('dd').allTextContents(), ['Ambaing 747', '26:01:02', '3', '2'])
  if (process.env.PROFILE_SHOTS) {
    await stats.locator('img').evaluate((img) => img.decode())
    for (const [width, height] of [[1280, 760], [844, 390], [568, 320], [320, 650], [390, 844]]) {
      await page.setViewportSize({ width, height })
      await page.screenshot({ path: '.cache/profile-' + width + '.png' })
    }
    await page.setViewportSize({ width: 1280, height: 760 })
  }
  await button('Close').click()
  await account()
  await stats.getByText('Synced across devices').waitFor()
  assert.ok(
    uploads.every((snapshot) => snapshot.flightMs === 0 && snapshot.flights['747'] === 0),
    'never send another device’s counters back as local flights',
  )
  await button('Close').click()
  const downloads = () => openMenuItem(page, 'Downloads')
  const closeDownloads = () => page.locator('.menu-screen.downloads [aria-label="Close"]').click()
  const savedJet = (name) => page.getByRole('button', { name: 'Remove ' + name })
  const ambus = page.locator('.fleet button:has-text("Ambus 330")')
  const trainer = page.locator('.fleet button:has-text("Zezna")')
  await downloads()
  await savedJet('Ambus 330').waitFor()
  assert.deepEqual(jetRequests.slice().sort(), ['/ambus330.bin', '/ambus330.json'])
  await closeDownloads()
  await Promise.all([page.waitForResponse(api + '/v1/me'), page.reload()])
  await page.locator('.fleet [aria-pressed=true]:has-text("Ambus 330")').waitFor()
  await page.locator('.menu-poster').waitFor({ state: 'hidden' })
  assert.equal(jetRequests.length, 2, 'Restoring the remembered aircraft must reuse both verified files')
  await downloads()
  await savedJet('Ambus 330').click()
  await page.locator('.pack-buttons button:text-is("Remove")').click()
  await page.locator('[aria-label="Download Ambus 330"]').waitFor()
  await Promise.all([page.waitForResponse(api + '/v1/me'), page.reload()])
  await page.locator('.fleet [aria-pressed=true]:has-text("Zezna")').waitFor()
  // Fail one half of the pack. Delay the retry while switching aircraft.
  let release
  const held = new Promise((resolve) => {
    release = resolve
  })
  await page.route(/\/ambus330\.bin\?/, async (route) => {
    if (jetRequests.filter((path) => path === '/ambus330.bin').length === 2)
      return route.fulfill({ status: 503 })
    await held
    await route.continue()
  })
  await ambus.click()
  await page.locator('.pack-status:has-text("Retry aircraft"):has-text("503")').click()
  await page.locator('.pack-status progress[aria-label="Ambus 330"]').waitFor()
  await ambus.click()
  await trainer.click()
  release()
  await downloads()
  await savedJet('Ambus 330').waitFor()
  assert.equal(jetRequests.filter((path) => path === '/ambus330.json').length, 2)
  assert.equal(jetRequests.filter((path) => path === '/ambus330.bin').length, 3)
  await closeDownloads()
  assert.equal(await trainer.getAttribute('aria-pressed'), 'true')
  await ambus.click()
  await downloads()
  await savedJet('Ambus 330').click()
  await page.locator('.pack-buttons button:text-is("Remove")').click()
  await page.locator('[aria-label="Download Ambus 330"]').waitFor()
  await savedJet('Zezna 172').waitFor()
  await Promise.all([page.waitForResponse(api + '/v1/me'), page.reload()])
  await page.locator('.fleet [aria-pressed=true]:has-text("Zezna")').waitFor()
  await downloads()
  await page.locator('[aria-label="Download Ambus 330"]').click()
  await savedJet('Ambus 330').waitFor()
  await closeDownloads()
  await page.locator('.fleet [aria-pressed=true]:has-text("Zezna")').waitFor()
  await ambus.click()
  await page.locator('.fleet [aria-pressed=true]:not([aria-busy=true]):has-text("Ambus 330")').waitFor()
  assert.equal(jetRequests.length, 7, 'Selecting a manually saved jet should reuse the download')
  await page.locator('.fleet button:has-text("Ambaing 747")').click()
  await page.locator('.fleet [aria-pressed=true]:not([aria-busy=true]):has-text("Ambaing 747")').waitFor()
  await downloads()
  await savedJet('Ambaing 747').waitFor()
  await savedJet('Ambus 330').waitFor()
  await closeDownloads()
  await Promise.all([page.waitForResponse(api + '/v1/me'), page.reload()])
  await page.locator('.fleet [aria-pressed=true]:has-text("Ambaing 747")').waitFor()
  await page.locator('.menu-poster').waitFor({ state: 'hidden' })
  assert.deepEqual(
    jetRequests.filter((p) => p.startsWith('/ambaing747')).sort(),
    ['/ambaing747.bin', '/ambaing747.json'],
  )
  await ambus.click()
  console.log('Aircraft selection, cache reuse, retry, rapid switching and individual saves passed')
  await account()
  await profile.getByText('Sasha').waitFor()
  await button('Close').click()
  assert.equal(await page.locator('.scenery [aria-pressed=true], .locked').count(), 0)
  await page.setViewportSize({ width: 390, height: 844 })
  await mode('Scenarios')
  const strip = page.locator('.menu-choices')
  await strip.evaluate(async (node) => {
    await Promise.all(
      node
        .closest('nav')
        .getAnimations()
        .map((animation) => animation.finished),
    )
  })
  const { x, y, width, height } = await strip.boundingBox()
  await page.mouse.move(x + width * 0.7, y + height / 2)
  await page.mouse.down()
  await page.mouse.move(x + width * 0.3, y + height / 2, { steps: 6 })
  await page.mouse.up()
  await strip.locator('button:focus:has-text("Engadin valley")').waitFor()
  assert.equal(await page.locator('.menu-action').count(), 0)
  await page.getByRole('button', { name: 'Next scenario' }).click()
  await strip.locator('button:focus:has-text("Canary Islands")').waitFor()
  await page.getByRole('button', { name: 'Next scenario' }).click()
  await strip.locator('button:focus:has-text("Alpine flight")').waitFor()
  await page.keyboard.press('ArrowRight')
  await strip.locator('button:focus:has-text("Water landing")').waitFor()
  await page.keyboard.press('ArrowRight')
  await page.keyboard.press('ArrowLeft')
  await strip.locator('button:focus:has-text("Water landing")').click()
  await page.locator('.menu-scenario-ready .flight-info:has-text("Water landing")').waitFor()
  await back('scenarios', 'mode')
  await page.setViewportSize({ width: 1280, height: 760 })
  await mode('Normal flight')
  await page.locator('.scenery button:has-text("Courchevel")').click()
  await page.locator('.menu-takeoff [aria-label="Runway 04"]').click()
  await page.locator('.menu-destination').waitFor()
  assert.equal(await page.locator('[aria-label="Destination"] button').count(), 4)
  await page.locator('.fleet button:has-text("Ambus 330")').click()
  await account()
  await button('Sign out').click()
  await button('Sign in with Google').waitFor()
  assert.ok(calls.includes('/v1/auth/logout'))
  assert.equal((await sessionCookies()).length, 0)
  await button('Close').click()
  await guest()
  await Promise.all([page.waitForResponse(api + '/v1/me'), page.reload()])
  await guest()
  await account()
  await button('Sign in with Google').waitFor()
  await button('Close').click()
  await page.locator('.menu-shortcut[title="Enable sound"]').click()
  assert.equal(await page.getByRole('button', { name: 'Sound' }).getAttribute('aria-pressed'), 'true')
  assert.equal(await page.evaluate(() => JSON.parse(localStorage.getItem('flight-settings-v1')).model), '330')
  fail = true
  await account()
  await button('Retry').waitFor()
  fail = false
  await button('Retry').click()
  await button('Sign in with Google').waitFor()
  await page.context().setOffline(true)
  await profile.getByText('Offline', { exact: true }).waitFor()
  await button('Close').click()
  await page.context().setOffline(false)
  // A success fragment alone must never grant access.
  await page.goto(game + '#account=connected')
  await page.reload()
  await profile.getByText('Could not finish sign-in.', { exact: false }).waitFor()
  await button('Close').click()
  await guest()
  await page.goto(game + '#account=cancelled')
  await page.reload()
  await profile.getByText('Google sign-in cancelled.').waitFor()
  assert.deepEqual(errors, [])
  console.log(
    'Account menu, guest access, redirect, session reload, logout, retry, cancellation and offline checks passed.',
  )
} finally {
  await browser?.close()
  await server.close()
}

async function testLocalPilot(browser) {
  const local = await createServer({
    define: { 'import.meta.env.VITE_GAME_API_ORIGIN': '""' },
    server: { host: 'localhost', port: 4369 },
  })
  const page = await browser.newPage({ reducedMotion: 'reduce' })
  const errors = []
  page.setDefaultTimeout(45000)
  page.on('pageerror', (error) => errors.push(error.message))
  page.on('request', (req) => {
    const url = new URL(req.url())
    if (url.pathname.startsWith('/v1/') || url.hostname === 'accounts.google.com') errors.push(req.url())
  })
  const click = (name) => page.getByRole('button', { name, exact: true }).click()
  try {
    await local.listen()
    await page.goto(local.resolvedUrls.local[0])
    await page.locator('.menu-mode').waitFor()
    assert.equal(await page.locator('.fleet button:not(.locked)').count(), 10)
    await click('Free flight')
    await page.locator('.airports').waitFor()
    assert.equal(await page.locator('.airports button:not(.locked)').count(), 4)
    await page.locator('.fleet button:has-text("Ambus 330")').click()
    await openMenuItem(page, 'Profile')
    await click('Switch to guest')
    await page.locator('.menu-mode .fleet .locked').first().waitFor()
    await page.reload()
    await page.locator('.fleet [aria-pressed=true]:has-text("Zezna")').waitFor()
    assert.equal(await page.locator('.fleet .locked').count(), 9)
    await click('Normal flight')
    await page.locator('.airports').waitFor()
    assert.equal(await page.locator('.airports .locked').count(), 2)
    await page.locator('.airports button:has-text("Courchevel")').click()
    await click('Switch to local pilot')
    await page.locator('.menu-mode .fleet [aria-pressed=true]:has-text("Ambus 330")').waitFor()
    await click('Scenarios')
    await page.locator('.menu-choices button:has-text("Alpine flight")').click()
    await page.locator('.menu-action:has-text("Start flight")').click()
    await page.getByLabel('Cycle camera').waitFor()
    await page.keyboard.press('m')
    await page.getByLabel('Moving map of the French Alps').waitFor()
    await click('Pause menu')
    await page.locator('.pausedAircraft:has-text("Ambus 330")').waitFor()
    assert.equal(await page.getByRole('button', { name: 'Player stats' }).count(), 0)
    await click('Settings')
    const inFlight = page.getByRole('dialog', { name: 'Flight settings' })
    await inFlight.getByText('Impact camera shake').waitFor()
    assert.equal(await inFlight.getByText('Weather').count(), 0)
    assert.equal(await inFlight.getByText('Credits').count(), 0)
    await click('Back')
    await page.getByRole('dialog', { name: 'Flight paused' }).waitFor()
    await click('End Flight')
    await click('OK')
    await openMenuItem(page, 'Profile')
    await page.locator('.favorite-plane dd:has-text("Ambus 330")').waitFor()
    const saved = await page.locator('.pilot-stats dd').allTextContents()
    // A returning pilot's saved counters predate the fifth aircraft.
    await page.evaluate(() => {
      const key = Object.keys(localStorage).find((key) => key.startsWith('flight-stats-v1:'))
      const data = JSON.parse(localStorage.getItem(key))
      delete data.stats.flights['757']
      localStorage.setItem(key, JSON.stringify(data))
    })
    await page.reload()
    await openMenuItem(page, 'Profile')
    await page.locator('.pilot-stats').waitFor()
    assert.deepEqual(await page.locator('.pilot-stats dd').allTextContents(), saved)
    await click('Close')
    await openMenuItem(page, 'Profile')
    await click('Switch to guest')
    await openMenuItem(page, 'Profile')
    await page.getByText('No flights yet').waitFor()
    assert.deepEqual(errors, [])
    console.log('Local pilot, guest switching, reload and French jet flight without an API passed')
  } finally {
    await page.close()
    await local.close()
  }
}
