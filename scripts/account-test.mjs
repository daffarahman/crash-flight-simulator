import { strict as assert } from 'node:assert'
import { chromium } from 'playwright'
import { createServer } from 'vite'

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
  const game = server.resolvedUrls.local[0]
  const page = await browser.newPage({ viewport: { width: 1366, height: 768 } })
  page.setDefaultTimeout(45000)
  // Test accounts independently of the large 3D scenery download.
  await page.addInitScript(() => {
    localStorage.setItem('flight-manual-base', '1')
    if (!localStorage.getItem('flight-settings-v1'))
      localStorage.setItem('flight-settings-v1', JSON.stringify({ model: '320' }))
  })
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  // Use a real browser cookie so losing credentials on a cross-origin fetch
  // or relying on in-memory player state after a reload will fail this test.
  const cookieName = 'test-flight-session'
  const sessionCookies = async () =>
    (await page.context().cookies(api + '/v1/me')).filter((c) => c.name === cookieName)
  let sessionActive = false
  let fail = false
  const calls = []
  await page.route(api + '/**', async (route) => {
    const req = route.request()
    const path = new URL(req.url()).pathname
    const headers = {
      'Access-Control-Allow-Origin': new URL(game).origin,
      'Access-Control-Allow-Credentials': 'true',
      'Access-Control-Allow-Methods': 'GET, POST',
      'Access-Control-Allow-Headers': 'X-Game-Request',
    }
    if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers })
    calls.push(path)
    if (req.method() === 'POST') assert.equal(req.headers()['x-game-request'], '1')
    if (fail) return route.fulfill({ status: 503, headers })
    if (path === '/v1/auth/google')
      return route.fulfill({ headers, json: { url: 'https://accounts.google.com/test-sign-in' } })
    const hasCookie = (await req.headerValue('cookie'))?.includes(cookieName + '=signed-in')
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
  const account = page.getByTitle('Account', { exact: true })
  const dialog = page.getByRole('dialog', { name: 'Player account' })
  const button = (name) => dialog.getByRole('button', { name, exact: true })
  await account.waitFor()
  assert.ok(calls.includes('/v1/me'))
  const guest = async () => {
    await page.locator('.flight-modes').waitFor()
    await page.locator('.fleet [aria-pressed=true]:has-text("Cessna 172")').waitFor()
    assert.equal(await page.locator('.fleet .locked').count(), 2)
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
    await samedan.evaluate(async (tile) => {
      await Promise.all(
        tile
          .closest('nav')
          .getAnimations()
          .map((animation) => animation.finished),
      )
      window.menuAnimations = []
      document.addEventListener('animationstart', function track(event) {
        if (!event.target.matches('.menu-page')) return
        window.menuAnimations.push(event.animationName)
        if (window.menuAnimations.length === 6) document.removeEventListener('animationstart', track)
      })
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
    [390, 844],
    [320, 650],
  ]) {
    await page.setViewportSize({ width, height })
    const icons = await page.locator('.menu-files button, .menu-options button').evaluateAll((nodes) =>
      nodes.map((b) => {
        const rect = b.getBoundingClientRect()
        return {
          left: rect.left,
          right: rect.right,
          hit: b.contains(document.elementFromPoint(rect.x + rect.width / 2, rect.y + rect.height / 2)),
        }
      }),
    )
    assert.ok(
      icons.every((i) => i.hit && i.left >= -0.5 && i.right <= width + 0.5),
      'menu clipped at ' + width,
    )
    if (process.env.ACCOUNT_SHOTS) {
      await page.screenshot({ path: '.cache/guest-home-' + width + '.png' })
      await mode('Normal Flight')
      await circuit()
      await page.waitForTimeout(220)
      await page.screenshot({ path: '.cache/guest-route-' + width + '.png' })
      await back('landing', 'takeoff', 'normal', 'mode')
    }
  }
  await page.locator('.fleet button:has-text("Boeing")').click()
  await button('Sign in with Google').waitFor()
  assert.equal(await dialog.getByRole('link', { name: 'Privacy policy' }).getAttribute('href'), '/privacy/')
  if (process.env.ACCOUNT_SHOTS) await page.screenshot({ path: '.cache/account-guest.png' })
  await button('Continue as guest').click()
  await dialog.waitFor({ state: 'hidden' })
  await page.setViewportSize({ width: 1280, height: 760 })
  await guest()
  await mode('Normal Flight')
  assert.equal(await page.locator('.scenery .locked').count(), 2)
  await circuit()
  await page.keyboard.press('Escape')
  await page.locator('.menu-landing').waitFor()
  await back('takeoff', 'normal', 'mode')
  await guest()
  await mode('Free Flight')
  await samedan.click()
  await page.locator('.flight-options button:has-text("Runway")').click()
  await page.locator('.menu-free-spot [aria-label="Runway 21"]').click()
  await page.locator('.free-summary [aria-label="Runway obstacle"]').click()
  await page.locator('.menu-obstacle').waitFor()
  assert.equal(await page.locator('.flight-options button').count(), 2)
  await back('free-ready', 'free-spot', 'free-kind', 'free', 'mode')
  await mode('Scenarios')
  assert.equal(await page.locator('.menu-choices button').count(), 1)
  await page.locator('.menu-choices [aria-pressed=true]:has-text("Engadin valley")').click()
  await page.locator('.menu-scenario-ready .menu-action').waitFor()
  await back('scenarios', 'mode')
  await mode('Normal Flight')
  await page.locator('.scenery button:has-text("Courchevel")').click()
  await button('Sign in with Google').click()
  await dialog.getByText('Sasha').waitFor()
  assert.equal(new URL(page.url()).hash, '')
  if (process.env.ACCOUNT_SHOTS) await page.screenshot({ path: '.cache/account-connected.png' })
  await button('Close').click()
  assert.equal((await sessionCookies()).length, 1)
  await Promise.all([page.waitForResponse(api + '/v1/me'), page.reload()])
  await page.locator('.fleet [aria-pressed=true]:has-text("Airbus")').waitFor()
  await account.click()
  await dialog.getByText('Sasha').waitFor()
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
  await strip.locator('[aria-pressed=true]:has-text("Engadin valley")').waitFor()
  assert.equal(await page.locator('.menu-action').count(), 0)
  await page.keyboard.press('ArrowLeft')
  await strip.locator('[aria-pressed=true]:has-text("Water landing")').click()
  await page.locator('.menu-scenario-ready .flight-info:has-text("Water landing")').waitFor()
  await back('scenarios', 'mode')
  await page.setViewportSize({ width: 1280, height: 760 })
  await mode('Normal Flight')
  await page.locator('.scenery button:has-text("Courchevel")').click()
  await page.locator('.menu-takeoff [aria-label="Runway 04"]').click()
  await page.locator('.menu-destination').waitFor()
  assert.equal(await page.locator('[aria-label="Destination"] button').count(), 3)
  await page.locator('.fleet button:has-text("Boeing")').click()
  await account.click()
  await button('Sign out').click()
  await button('Sign in with Google').waitFor()
  assert.ok(calls.includes('/v1/auth/logout'))
  assert.equal((await sessionCookies()).length, 0)
  await button('Close').click()
  await guest()
  await Promise.all([page.waitForResponse(api + '/v1/me'), page.reload()])
  await guest()
  await account.click()
  await button('Sign in with Google').waitFor()
  await button('Close').click()
  await page.locator('.menu-options button[title="Enable sound"]').click()
  assert.equal(await page.evaluate(() => JSON.parse(localStorage.getItem('flight-settings-v1')).model), '707')
  fail = true
  await account.click()
  await button('Retry').waitFor()
  fail = false
  await button('Retry').click()
  await button('Continue as guest').waitFor()
  await page.context().setOffline(true)
  await dialog.getByText('Offline', { exact: true }).waitFor()
  await button('Close').click()
  await page.context().setOffline(false)
  // A success fragment alone must never grant access.
  await page.goto(game + '#account=connected')
  await page.reload()
  await dialog.getByText('Could not finish sign-in.', { exact: false }).waitFor()
  await button('Continue as guest').click()
  await guest()
  await page.goto(game + '#account=cancelled')
  await page.reload()
  await dialog.getByText('Google sign-in cancelled.').waitFor()
  assert.deepEqual(errors, [])
  console.log(
    'Account menu, guest access, redirect, session reload, logout, retry, cancellation and offline checks passed.',
  )
} finally {
  await browser?.close()
  await server.close()
}
