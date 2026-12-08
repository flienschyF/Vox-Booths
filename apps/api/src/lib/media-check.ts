// Media checks for uploads and listing media URLs. The declared file type and name come from the client and are never
// trusted: the type is read from the file's first bytes. SVG, HTML and every other type are refused.
import { isSafeMediaName } from './media-path'

export const MEDIA_TYPES = {
  'image/jpeg': { ext: 'jpg', kind: 'image', maxBytes: 10 * 1024 * 1024 },
  'image/png': { ext: 'png', kind: 'image', maxBytes: 10 * 1024 * 1024 },
  'image/webp': { ext: 'webp', kind: 'image', maxBytes: 10 * 1024 * 1024 },
  'video/mp4': { ext: 'mp4', kind: 'video', maxBytes: 100 * 1024 * 1024 },
  'video/webm': { ext: 'webm', kind: 'video', maxBytes: 100 * 1024 * 1024 },
} as const
export type MediaType = keyof typeof MEDIA_TYPES

const startsWith = (b: Uint8Array, bytes: number[], at = 0) => bytes.every((x, i) => b[at + i] === x)
const ascii = (b: Uint8Array, from: number, to: number) => String.fromCharCode(...b.subarray(from, to))

/** The media type the file content shows, from its first bytes (at least 12; 64 lets WebM be confirmed). */
export function detectMediaType(head: Uint8Array): MediaType | null {
  if (startsWith(head, [0xff, 0xd8, 0xff])) return 'image/jpeg'
  if (startsWith(head, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) return 'image/png'
  if (ascii(head, 0, 4) === 'RIFF' && ascii(head, 8, 12) === 'WEBP') return 'image/webp'
  if (ascii(head, 4, 8) === 'ftyp') return 'video/mp4'
  if (startsWith(head, [0x1a, 0x45, 0xdf, 0xa3]) && ascii(head, 0, head.length).includes('webm')) return 'video/webm'
  return null
}

export interface MediaUrlRules { publicUrl: string; s3PublicBaseUrl?: string; allowlist?: string[] }

/** Our own upload URLs (local /uploads/ or the S3/R2 public base), or an https origin on the explicit allowlist. */
export function isAllowedMediaUrl(value: unknown, rules: MediaUrlRules): boolean {
  if (typeof value !== 'string' || value.length > 2048) return false
  let url: URL
  try { url = new URL(value) } catch { return false }
  if (!['https:', 'http:'].includes(url.protocol) || url.username || url.password) return false
  const parse = (base?: string) => { try { return base ? new URL(base) : null } catch { return null } }
  const own = parse(rules.publicUrl), s3 = parse(rules.s3PublicBaseUrl)
  if (own && !url.search) {
    const uploads = own.pathname.replace(/\/$/, '') + '/uploads/'
    if (url.origin === own.origin && url.pathname.startsWith(uploads) && isSafeMediaName(url.pathname.slice(uploads.length))) return true
  }
  if (s3 && !url.search) {
    const prefix = s3.pathname.replace(/\/$/, '') + '/'
    if (url.origin === s3.origin && url.pathname.startsWith(prefix) && url.pathname.length > prefix.length) return true
  }
  return url.protocol === 'https:' && (rules.allowlist || []).includes(url.origin)
}

/** Pixel size read from the file's own header (PNG IHDR, JPEG SOF, WebP VP8/VP8L/VP8X). JPEG needs the bytes up to its
 *  frame header, which can follow a large EXIF block, so pass the first 512 KB. Null when the header can't be read. */
export function imageDimensions(b: Uint8Array, type: MediaType): { width: number; height: number } | null {
  const u16be = (i: number) => (b[i]! << 8) | b[i + 1]!
  const u16le = (i: number) => b[i]! | (b[i + 1]! << 8)
  const u24le = (i: number) => b[i]! | (b[i + 1]! << 8) | (b[i + 2]! << 16)
  const u32be = (i: number) => ((b[i]! << 24) >>> 0) + (b[i + 1]! << 16) + (b[i + 2]! << 8) + b[i + 3]!
  const ok = (width: number, height: number) => width > 0 && height > 0 && width <= 65535 && height <= 65535 ? { width, height } : null
  if (type === 'image/png') return b.length >= 24 && ascii(b, 12, 16) === 'IHDR' ? ok(u32be(16), u32be(20)) : null
  if (type === 'image/webp') {
    if (b.length < 30) return null
    const chunk = ascii(b, 12, 16)
    if (chunk === 'VP8X') return ok(u24le(24) + 1, u24le(27) + 1)
    if (chunk === 'VP8L' && b[20] === 0x2f) { const bits = b[21]! | (b[22]! << 8) | (b[23]! << 16) | (b[24]! << 24); return ok((bits & 0x3fff) + 1, ((bits >>> 14) & 0x3fff) + 1) }
    if (chunk === 'VP8 ' && startsWith(b, [0x9d, 0x01, 0x2a], 23)) return ok(u16le(26) & 0x3fff, u16le(28) & 0x3fff)
    return null
  }
  if (type === 'image/jpeg') {
    let i = 2
    while (i + 9 < b.length) {
      if (b[i] !== 0xff) return null
      const marker = b[i + 1]!
      if (marker === 0xff) { i++; continue }
      // Standalone markers have no length.
      if (marker === 0xd8 || marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) { i += 2; continue }
      // SOF0–SOF15, except DHT (C4), JPG (C8) and DAC (CC).
      if (marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker)) return ok(u16be(i + 7), u16be(i + 5))
      i += 2 + u16be(i + 2)
    }
    return null
  }
  return null
}
