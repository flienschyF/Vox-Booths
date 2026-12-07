// Validation for images that Marketplace Admin places on the website: site image slots, category tiles, listing photos
// and shop logos/covers. Pure functions (no database), so they are unit-tested in test/site-images.test.ts.
// Every URL must be one of our own uploads (POST /api/media) or on MEDIA_URL_ALLOWLIST; a URL that is already in use
// at that place stays allowed, so an older image never blocks an unrelated save.
import { SITE_IMAGE_MAX_WIDTH, siteImageSlot, type SiteImage, type SiteImageVariant } from '@voxbazaar/shared'
import { isAllowedMediaUrl, type MediaUrlRules } from './media-check'

export type Detail = { field: string; message: string }
const MAX_SIDE = 20000
const OWN_UPLOAD = 'Upload the image to VoxBazaar first; links to other sites can’t be used'
const isSide = (n: unknown): n is number => Number.isInteger(n) && (n as number) > 0 && (n as number) <= MAX_SIDE

/** A slot image as stored in settings.siteImages[key]. */
export function parseSiteImage(key: string, body: any, rules: MediaUrlRules, now = new Date()): { image: SiteImage | null; details: Detail[] } {
  const slot = siteImageSlot(key)
  const details: Detail[] = []
  if (!slot) return { image: null, details: [{ field: 'key', message: 'Unknown image slot' }] }
  const b = body && typeof body === 'object' ? body : {}
  if (!isAllowedMediaUrl(b.url, rules)) details.push({ field: 'url', message: OWN_UPLOAD })
  if (!isSide(b.width) || !isSide(b.height)) details.push({ field: 'url', message: 'The image size could not be read. Upload it again.' })
  else if (b.width < slot.minWidth) details.push({ field: 'url', message: `This image is ${b.width} px wide. Use one at least ${slot.minWidth} px wide so it stays sharp on large screens.` })
  else if (b.width > SITE_IMAGE_MAX_WIDTH) details.push({ field: 'url', message: `This image is ${b.width} px wide. Upload it in Marketplace Admin, which resizes images to ${SITE_IMAGE_MAX_WIDTH} px.` })
  const alt = typeof b.alt === 'string' ? b.alt.trim().replace(/\s+/g, ' ') : ''
  if (alt.length > 200) details.push({ field: 'alt', message: 'Keep the description under 200 characters' })
  if (slot.fallback.alt && !alt) details.push({ field: 'alt', message: 'Describe the image for people using screen readers' })
  const variants: SiteImageVariant[] = []
  if (b.variants !== undefined && !Array.isArray(b.variants)) details.push({ field: 'variants', message: 'Invalid image sizes' })
  for (const v of Array.isArray(b.variants) ? b.variants : []) {
    if (variants.length >= 4 || !v || !isAllowedMediaUrl(v.url, rules) || !isSide(v.width) || (isSide(b.width) && v.width >= b.width)) {
      details.push({ field: 'variants', message: 'Invalid image sizes. Upload the image again.' }); break
    }
    variants.push({ url: v.url, width: v.width })
  }
  if (details.length) return { image: null, details }
  return { image: { url: b.url, width: b.width, height: b.height, alt, variants, updatedAt: now.toISOString() }, details }
}

/** Listing photos: 1–8, in display order (the first is the cover). */
export function parseListingImages(value: unknown, current: unknown, rules: MediaUrlRules): { images: string[]; details: Detail[] } {
  const existing = Array.isArray(current) ? current : []
  if (!Array.isArray(value)) return { images: [], details: [{ field: 'images', message: 'Add at least one photo' }] }
  const images = [...new Set(value.filter((x): x is string => typeof x === 'string' && !!x.trim()))]
  if (!images.length) return { images, details: [{ field: 'images', message: 'A listing needs at least one photo. Add the new photo before removing the last one.' }] }
  if (images.length > 8) return { images, details: [{ field: 'images', message: 'A listing can have up to 8 photos' }] }
  if (!images.every((x) => existing.includes(x) || isAllowedMediaUrl(x, rules))) return { images, details: [{ field: 'images', message: OWN_UPLOAD }] }
  return { images, details: [] }
}

/** One image field that may be empty: a category tile, a shop logo or cover. Undefined means "leave unchanged". */
export function parseOptionalImage(field: string, value: unknown, current: string, rules: MediaUrlRules): { value?: string; details: Detail[] } {
  if (value === undefined) return { details: [] }
  if (value === null || value === '') return { value: '', details: [] }
  if (typeof value !== 'string' || (value !== current && !isAllowedMediaUrl(value, rules))) return { details: [{ field, message: OWN_UPLOAD }] }
  return { value, details: [] }
}
