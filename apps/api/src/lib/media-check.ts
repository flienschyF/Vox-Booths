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
