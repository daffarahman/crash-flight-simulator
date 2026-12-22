// Build a small, self-contained scenery LOD for the menu from the Swiss flight pack.
// The 36 km patch is centred on the preview orbit, 4.5 km south of Samedan.
import { readFileSync, writeFileSync } from 'node:fs'
import { chromium } from 'playwright'

const terrain = readFileSync('public/engadin.bin')
const elevations = new Int16Array(terrain.buffer, terrain.byteOffset, 2048 ** 2)
const grid = new Int16Array(241 ** 2)
const left = 1024 - 600
const top = left + 150
for (let row = 0; row <= 240; row++) {
  for (let col = 0; col <= 240; col++) {
    grid[row * 241 + col] = elevations[(top + row * 5) * 2048 + left + col * 5]
  }
}
const browser = await chromium.launch({ channel: process.env.CHROME_CHANNEL || 'chrome' })
try {
  const page = await browser.newPage()
  const texture = await page.evaluate(
    async ({ src, left, top }) => {
      const image = new Image()
      image.src = 'data:image/jpeg;base64,' + src
      await image.decode()
      const canvas = document.createElement('canvas')
      canvas.width = canvas.height = 2048
      const scale = image.width / 2048
      const context = canvas.getContext('2d')
      context.imageSmoothingQuality = 'high'
      context.drawImage(
        image,
        (left + 0.5) * scale,
        (top + 0.5) * scale,
        1200 * scale,
        1200 * scale,
        0,
        0,
        2048,
        2048,
      )
      return canvas.toDataURL('image/webp', 0.74).split(',')[1]
    },
    { src: readFileSync('public/engadin.jpg').toString('base64'), left, top },
  )
  writeFileSync('public/preview-valley.bin', grid)
  writeFileSync('public/preview-valley.webp', Buffer.from(texture, 'base64'))
} finally {
  await browser.close()
}
