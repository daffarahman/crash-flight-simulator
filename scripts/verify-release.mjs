import { createHash } from 'node:crypto'
import { brotliDecompressSync } from 'node:zlib'
import { strict as assert } from 'node:assert'
import { readFile, readdir, stat } from 'node:fs/promises'
import { join } from 'node:path'

const dir = process.env.RELEASE_DIR || 'dist'
const header = (await readFile(join(dir, 'web/sw.js'), 'utf8')).split('\n')[0]
const files = JSON.parse(header.split('FILES = ')[1].split(', PACKS = ')[0])
const packs = JSON.parse(header.split('PACKS = ')[1])
assert.ok(files.includes('/index.html') && packs.length > 0)
const live = process.argv.includes('--public')
const cloudflare = process.argv.includes('--cloudflare')
assert.ok(!(cloudflare && live), '--public checks the external storage release only')
if (live) assert.ok(process.env.GAME_ORIGIN, 'GAME_ORIGIN required')
const web = join(dir, 'web')
for (const page of ['about/index.html', 'privacy/index.html']) {
  const html = await readFile(join(web, page), 'utf8')
  assert.match(html, /Made by Dap Games/)
  assert.match(html, /mailto:madebydap@gmail\.com/)
  if (page === 'about/index.html') assert.match(html, /href="\/privacy\/"/)
}
assert.ok((await stat(join(web, 'info.css'))).isFile())
for (const file of files) assert.ok((await stat(join(web, file))).isFile(), file)
for (const file of await readdir(web, { recursive: true })) {
  const entry = await stat(join(web, file))
  if (entry.isFile()) assert.ok(entry.size > 0 && entry.size <= 25 * 1024 ** 2, file)
}

async function download(url) {
  const response = await fetch(url, {
    headers: { Origin: process.env.GAME_ORIGIN, 'Accept-Encoding': 'br' },
    signal: AbortSignal.timeout(60000),
    redirect: 'error',
  })
  assert.equal(response.status, 200, url)
  assert.ok(
    ['*', process.env.GAME_ORIGIN].includes(response.headers.get('access-control-allow-origin')),
    'Missing CORS for ' + url,
  )
  return Buffer.from(await response.arrayBuffer())
}

for (const url of packs) {
  if (cloudflare) {
    const match = url.match(/^\/([a-zA-Z0-9.-]+)\?v=([a-f0-9]{64})$/)
    assert.ok(match, 'Expected a same-origin asset: ' + url)
    const [, filename, hash] = match
    const bytes = await readFile(join(web, filename))
    assert.equal(createHash('sha256').update(bytes).digest('hex'), hash, filename)
    continue
  }
  const [, hash, filename] = new URL(url).pathname.match(/\/([a-f0-9]{64})\/([a-zA-Z0-9.-]+)$/) || []
  assert.ok(filename && hash, url)
  let bytes
  if (live) {
    bytes = await download(url)
  } else {
    bytes = await readFile(join(dir, 'packs', hash, filename))
    if (filename.endsWith('.bin')) bytes = brotliDecompressSync(bytes)
  }
  assert.equal(createHash('sha256').update(bytes).digest('hex'), hash, filename)
}
console.log(
  'Verified',
  files.length,
  'frontend files and',
  packs.length,
  cloudflare ? 'Cloudflare assets.' : live ? 'public downloads.' : 'staged downloads.',
)
