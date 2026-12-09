// One-off helper for the dark theme: rewrites every colour literal in the legacy stylesheets
// (src/**/*.css) as light-dark(<original>, <dark counterpart>). The light value is kept byte-for-byte,
// so the light theme is unchanged. Declarations already using light-dark() are skipped, so it is safe
// to run again after new legacy CSS is added:  node scripts/dark-colors.mjs
// The dark counterpart depends on the property's role (background, text, border) and is computed in OKLCH.
import { readFileSync, writeFileSync, readdirSync, statSync } from 'node:fs'
import { join } from 'node:path'

const toLin = (c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4)
const toSrgb = (c) => (c <= 0.0031308 ? 12.92 * c : 1.055 * c ** (1 / 2.4) - 0.055)
function rgbToOklch([r, g, b]) {
  ;[r, g, b] = [r, g, b].map((v) => toLin(v / 255))
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b)
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b)
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b)
  const L = 0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s
  const A = 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s
  const B = 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s
  return [L, Math.hypot(A, B), Math.atan2(B, A)]
}
function oklchToRgb([L, C, H]) {
  const A = C * Math.cos(H), B = C * Math.sin(H)
  const l = (L + 0.3963377774 * A + 0.2158037573 * B) ** 3
  const m = (L - 0.1055613458 * A - 0.0638541728 * B) ** 3
  const s = (L - 0.0894841775 * A - 1.291485548 * B) ** 3
  return [4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s, -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s, -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s]
    .map((v) => Math.round(Math.min(1, Math.max(0, toSrgb(v))) * 255))
}
const hex = (rgb) => '#' + rgb.map((v) => v.toString(16).padStart(2, '0')).join('')

// Dark palette anchors (OKLCH lightness): canvas .15, surface .195, raised .23-.26, line .30, muted .76, ink .95.
function darken(rgb, role) {
  let [L, C, H] = rgbToOklch(rgb)
  if (role === 'bg') {
    if (L >= 0.8) { L = 0.195 + (1 - L) * 0.45; C = Math.min(C * 1.3, 0.05) } // white / light washes -> surfaces (lighter greys stay a step lighter)
    else if (L <= 0.36) { L = 0.13 + L * 0.25; C *= 0.5 }                     // navy panels -> near-black
  } else if (role === 'fg') {
    if (L < 0.72) { L = Math.min(0.96, 1.12 - 0.72 * L); C = Math.min(C, 0.15) } // dark text -> light text, accents lighten
  } else if (role === 'line') {
    if (L >= 0.72) { L = 0.27 + (1 - L) * 0.5; C = Math.min(C, 0.03) }
    else if (L < 0.4) L = 0.45
  } else if (role === 'shadow') {
    return [0, 0, 0]
  }
  return oklchToRgb([L, C, H])
}
function parse(lit) {
  if (lit === 'white') return { rgb: [255, 255, 255], a: 1 }
  if (lit === 'black') return { rgb: [0, 0, 0], a: 1 }
  if (lit.startsWith('#')) {
    let h = lit.slice(1)
    if (h.length <= 4) h = [...h].map((c) => c + c).join('')
    const rgb = [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16))
    const a = h.length === 8 ? parseInt(h.slice(6), 16) / 255 : 1
    return { rgb, a }
  }
  const n = lit.match(/[\d.]+%?/g).map(Number.parseFloat)
  return { rgb: n.slice(0, 3), a: n[3] ?? 1 }
}
function role(prop) {
  if (prop.startsWith('--')) return null // tokens are themed by hand in app/globals.css
  if (/shadow/.test(prop)) return 'shadow'
  if (/^(background|background-color|background-image)$/.test(prop)) return 'bg'
  if (/^(border|outline|text-decoration|column-rule)/.test(prop)) return 'line'
  if (/^(color|fill|stroke|caret-color|accent-color|-webkit-text-fill-color)$/.test(prop)) return 'fg'
  return 'bg'
}
const COLOR = /#[0-9a-fA-F]{3,8}\b|rgba?\([^)]*\)|\b(?:white|black)\b(?![-\w])/g
function convert(css) {
  return css.replace(/([{;]\s*)([-a-zA-Z]+)(\s*:\s*)([^;{}]+)/g, (all, pre, prop, colon, value) => {
    const r = role(prop.toLowerCase())
    if (!r || value.includes('light-dark(') || !COLOR.test(value)) return all
    COLOR.lastIndex = 0
    return pre + prop + colon + value.replace(COLOR, (lit) => {
      const { rgb, a } = parse(lit)
      let d = darken(rgb, r), da = r === 'shadow' ? Math.min(1, a * 2.2 + 0.1) : a
      if (d.every((v, i) => Math.abs(v - rgb[i]) <= 1) && da === a) return lit // unchanged in dark: leave as is
      const dark = da < 1 ? `rgb(${d.join(' ')} / ${+da.toFixed(3)})` : hex(d)
      return `light-dark(${lit}, ${dark})`
    })
  })
}
const files = []
const walk = (d) => readdirSync(d).forEach((f) => { const p = join(d, f); statSync(p).isDirectory() ? walk(p) : p.endsWith('.css') && files.push(p) })
walk(new URL('../src', import.meta.url).pathname)
for (const f of files) { const a = readFileSync(f, 'utf8'), b = convert(a); if (a !== b) { writeFileSync(f, b); console.log('updated', f) } }
