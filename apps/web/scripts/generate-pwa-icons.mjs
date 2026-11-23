// Generates the web app manifest icons from the existing brand mark (app/icon.svg). No new artwork and no external
// service: the SVG is rendered by a local Chrome through playwright-core. Re-run after changing app/icon.svg:
//   node scripts/generate-pwa-icons.mjs          (Chrome from VB_CHROME_PATH, the Windows default path, or the "chrome" channel)
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

const WEB = fileURLToPath(new URL('..', import.meta.url))
const mark = readFileSync(join(WEB, 'app', 'icon.svg'), 'utf8')
const gradient = mark.match(/<defs>[\s\S]*<\/defs>/)?.[0]
const letter = mark.match(/<path [^>]*\/>/)?.[0]
if (!gradient || !letter) throw new Error('app/icon.svg no longer has the expected gradient and path')

// "any": the mark as it is (rounded square). Full-bleed: the same gradient and letter without rounded corners, for
// platforms that apply their own mask (Apple touch icon) or need a safe zone (maskable: the letter scaled to 80%).
const any = mark
const fullBleed = (scale) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64">${gradient}<rect width="64" height="64" fill="url(#g)"/>` +
  `<g transform="translate(32 32) scale(${scale}) translate(-32 -32)">${letter}</g></svg>`

const OUTPUTS = [
  ['public/icons/icon-192.png', any, 192],
  ['public/icons/icon-512.png', any, 512],
  ['public/icons/maskable-512.png', fullBleed(0.8), 512],
  ['app/apple-icon.png', fullBleed(0.9), 180],
]

const pw = await import('playwright-core')
const executablePath = process.env.VB_CHROME_PATH || ['C:/Program Files/Google/Chrome/Application/chrome.exe', '/usr/bin/google-chrome'].find((p) => existsSync(p))
const browser = await pw.chromium.launch(executablePath ? { executablePath } : { channel: 'chrome' })
try {
  for (const [file, svg, size] of OUTPUTS) {
    const page = await browser.newPage({ viewport: { width: size, height: size }, deviceScaleFactor: 1 })
    await page.setContent(`<!doctype html><html><body style="margin:0;background:transparent">` +
      `<img src="data:image/svg+xml;base64,${Buffer.from(svg).toString('base64')}" width="${size}" height="${size}" style="display:block"></body></html>`)
    await page.locator('img').evaluate((img) => img.decode())
    const target = join(WEB, file)
    mkdirSync(join(target, '..'), { recursive: true })
    writeFileSync(target, await page.screenshot({ omitBackground: true, clip: { x: 0, y: 0, width: size, height: size } }))
    await page.close()
    console.log(`${file} ${size}x${size}`)
  }
} finally { await browser.close() }
