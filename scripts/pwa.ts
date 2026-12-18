import { createHash } from 'node:crypto'
import { createReadStream, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { brotliCompressSync, constants } from 'node:zlib'
import type { Plugin } from 'vite'

const hash = (content: Buffer | string) => createHash('sha256').update(content).digest('hex')

export function flightPwa(): Plugin {
  const assets = Object.fromEntries(
    readdirSync('public')
      .filter((name) => /\.(bin|json|jpg)$/.test(name) && !name.startsWith('preview'))
      .map((name) => {
        const data = readFileSync(resolve('public', name))
        return [name, { size: data.length, hash: hash(data) }]
      }),
  )
  return {
    name: 'flight-pwa',
    config: () => ({ define: { __FLIGHT_ASSETS__: JSON.stringify(assets) } }),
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
      const packs = Object.entries(assets).map(([name, asset]) => '/' + name + '?v=' + asset.hash)
      const header =
        'const SHELL = "flight-shell-' +
        version +
        '", FILES = ' +
        JSON.stringify(shell.map((name) => '/' + name)) +
        ', PACKS = ' +
        JSON.stringify(packs) +
        '\n'
      writeFileSync(resolve(dir, 'sw.js'), header + source)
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
