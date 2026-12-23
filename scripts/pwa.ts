import { createHash } from 'node:crypto'
import {
  copyFileSync,
  createReadStream,
  mkdirSync,
  readFileSync,
  readdirSync,
  statSync,
  writeFileSync,
} from 'node:fs'
import { dirname, resolve } from 'node:path'
import { brotliCompressSync, constants } from 'node:zlib'
import { normalizePath, type Plugin } from 'vite'

const hash = (content: Buffer | string) => createHash('sha256').update(content).digest('hex')

export function flightPwa(assetBase?: string): Plugin {
  const base = assetBase?.replace(/\/+$/, '')
  if (base) {
    const parsed = new URL(base)
    if (parsed.protocol !== 'https:' || parsed.username || parsed.password || parsed.search || parsed.hash)
      throw new Error(
        'VITE_ASSET_BASE_URL must be a public HTTPS directory without credentials or query parameters',
      )
  }
  const assets = Object.fromEntries(
    readdirSync('public')
      .filter((name) => /\.(bin|json|jpg)$/.test(name) && !name.startsWith('preview'))
      .map((name) => {
        const data = readFileSync(resolve('public', name))
        const revision = hash(data)
        const url = base ? `${base}/${revision}/${name}` : `/${name}?v=${revision}`
        return [name, { size: data.length, hash: revision, url }]
      }),
  )
  return {
    name: 'flight-pwa',
    config: () => ({ define: { __FLIGHT_ASSETS__: JSON.stringify(assets) } }),
    configResolved(config) {
      // The dev client gets the pack hashes from Vite's config. Rebuild that
      // config when a mesh or its metadata changes, even with an open tab.
      if (config.command === 'serve') {
        for (const name of Object.keys(assets))
          config.configFileDependencies.push(normalizePath(resolve(config.publicDir, name)))
      }
    },
    writeBundle(options, bundle) {
      const dir = options.dir!
      for (const name of Object.keys(assets)) {
        if (!name.endsWith('.bin')) continue
        const file = resolve(dir, name)
        writeFileSync(
          file + '.br',
          brotliCompressSync(readFileSync(file), {
            params: { [constants.BROTLI_PARAM_QUALITY]: 5 },
          }),
        )
      }
      const shell = [
        ...Object.keys(bundle).filter((name) => !name.endsWith('.map')),
        ...readdirSync('public').filter(
          (name) => /\.(txt|webmanifest|svg|png)$/.test(name) || name.startsWith('preview'),
        ),
      ].sort()
      const source = readFileSync('scripts/sw.js', 'utf8')
      const revisions = shell.map((name) => [name, hash(readFileSync(resolve(dir, name)))])
      const version = hash(source + JSON.stringify(revisions)).slice(0, 16)
      const packs = Object.values(assets).map((asset) => asset.url)
      const header =
        'const SHELL = "flight-shell-' +
        version +
        '", FILES = ' +
        JSON.stringify(shell.map((name) => '/' + name)) +
        ', PACKS = ' +
        JSON.stringify(packs) +
        '\n'
      writeFileSync(resolve(dir, 'sw.js'), header + source)
      if (base) {
        // Publish the immutable packs first. The smaller web release can then
        // switch versions without invalidating older installed clients.
        const stage = (source: string, target: string) => {
          const dest = resolve(dir, target)
          mkdirSync(dirname(dest), { recursive: true })
          copyFileSync(resolve(dir, source), dest)
        }
        // Keep account information navigable without the game or a signed-in session.
        for (const name of [...shell, 'sw.js', 'about/index.html', 'privacy/index.html', 'info.css'])
          stage(name, 'web/' + name)
        for (const [name, asset] of Object.entries(assets)) {
          const binary = name.endsWith('.bin')
          stage(binary ? name + '.br' : name, 'packs/' + asset.hash + '/' + name)
        }
      }
    },
    configurePreviewServer(server) {
      server.middlewares.use((req, res, next) => {
        const name = req.url?.split('?')[0].slice(1) ?? ''
        if (
          req.method !== 'GET' ||
          !name.endsWith('.bin') ||
          !Object.hasOwn(assets, name) ||
          req.headers.range
        )
          return next()
        res.setHeader('Vary', 'Accept-Encoding')
        if (!/\bbr\b(?!\s*;\s*q=0(?:\.0*)?(?:\s*,|$))/.test(req.headers['accept-encoding'] ?? ''))
          return next()
        const file = resolve(server.config.build.outDir, name + '.br')
        const stat = statSync(file, { throwIfNoEntry: false })
        if (!stat) return next()
        res.writeHead(200, {
          'Content-Type': 'application/octet-stream',
          'Content-Encoding': 'br',
          'Content-Length': stat.size,
        })
        createReadStream(file)
          .on('error', (err) => res.destroy(err))
          .pipe(res)
      })
    },
  }
}
