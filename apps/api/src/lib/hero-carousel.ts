// Homepage hero carousel: validation and the stored shape. Pure functions (no database), unit-tested in
// test/hero-carousel.test.ts. Stored in the existing settings table under "heroCarousel" (no migration):
//   { version, draft: HeroImage[], published: HeroImage[], draftSavedAt, publishedAt }
// Admins edit the draft ("Save changes") and copy it to published ("Publish changes"). The homepage shows the published
// photos that aren't hidden.
import { HERO_CAROUSEL as C, HERO_CAROUSEL_DEFAULT, type HeroImage } from '@voxbazaar/shared'
import { isAllowedMediaUrl, type MediaUrlRules } from './media-check'
import type { Detail } from './site-images'

export type HeroCarouselState = { version: number; draft: HeroImage[]; published: HeroImage[]; draftSavedAt: string | null; publishedAt: string | null }

const isSide = (n: unknown): n is number => Number.isInteger(n) && (n as number) > 0 && (n as number) <= 20000
const copy = (list: HeroImage[]) => list.map((i) => ({ ...i, variants: i.variants.map((v) => ({ ...v })) }))

/** The stored state, or the built-in carousel when nothing was saved yet (or the stored value is unusable). */
export function heroCarouselState(stored: unknown): HeroCarouselState {
  const s: any = stored && typeof stored === 'object' ? stored : null
  const ok = (l: unknown): l is HeroImage[] => Array.isArray(l) && l.length > 0 && l.every((i: any) => i && typeof i.url === 'string' && isSide(i.width) && isSide(i.height))
  if (!s || !Number.isInteger(s.version) || !ok(s.published) || !ok(s.draft))
    return { version: 0, draft: copy(HERO_CAROUSEL_DEFAULT), published: copy(HERO_CAROUSEL_DEFAULT), draftSavedAt: null, publishedAt: null }
  return { version: s.version, draft: s.draft, published: s.published, draftSavedAt: s.draftSavedAt ?? null, publishedAt: s.publishedAt ?? null }
}

const sameList = (a: HeroImage[], b: HeroImage[]) => JSON.stringify(a) === JSON.stringify(b)
export const hasUnpublishedChanges = (s: HeroCarouselState) => !sameList(s.draft, s.published)

/**
 * A new draft list. Each image must be one of our own uploads (POST /api/media), or an image the carousel already
 * uses (the built-in photos, or one in the current draft or published list), with its pixel size and alt text.
 */
export function parseCarouselImages(value: unknown, state: HeroCarouselState, rules: MediaUrlRules): { images: HeroImage[] | null; details: Detail[] } {
  const known = new Map<string, HeroImage>()
  for (const i of [...HERO_CAROUSEL_DEFAULT, ...state.published, ...state.draft]) known.set(i.url, i)
  const knownUrl = (u: string) => known.has(u) || [...known.values()].some((i) => i.variants.some((v) => v.url === u))
  const details: Detail[] = []
  if (!Array.isArray(value)) return { images: null, details: [{ field: 'images', message: 'Send the carousel images as a list' }] }
  if (value.length < C.minImages) details.push({ field: 'images', message: 'The carousel needs at least one image. Add a new image before deleting the last one.' })
  if (value.length > C.maxImages) details.push({ field: 'images', message: `The carousel can have up to ${C.maxImages} images` })
  const images: HeroImage[] = []
  value.slice(0, C.maxImages).forEach((raw: any, n) => {
    const at = `images.${n}`, label = `Image ${n + 1}`
    if (!raw || typeof raw !== 'object') { details.push({ field: at, message: `${label} is missing` }); return }
    const url = typeof raw.url === 'string' ? raw.url : ''
    const builtIn = known.get(url)
    if (!url || (!builtIn && !isAllowedMediaUrl(url, rules))) { details.push({ field: at, message: `${label}: upload the image to VoxBooths first; links to other sites can’t be used` }); return }
    // Sizes of an image the carousel already has come from what was stored, not from the request.
    const width = builtIn ? builtIn.width : raw.width, height = builtIn ? builtIn.height : raw.height
    if (!isSide(width) || !isSide(height)) { details.push({ field: at, message: `${label}: the image size could not be read. Upload it again.` }); return }
    if (!builtIn && width < C.imageMinWidth) details.push({ field: at, message: `${label} is ${width} px wide. Use one at least ${C.imageMinWidth} px wide so it stays sharp on large screens.` })
    // Oversized originals never reach the homepage: the admin uploader resizes to this width, so only an upload that
    // skipped it (for example straight to the API) is refused.
    if (!builtIn && width > C.imageMaxWidth) details.push({ field: at, message: `${label} is ${width} px wide. Upload it in Marketplace Admin, which resizes photos to ${C.imageMaxWidth} px.` })
    if (raw.hidden !== undefined && typeof raw.hidden !== 'boolean') details.push({ field: at, message: `${label}: “hidden” must be true or false` })
    const alt = typeof raw.alt === 'string' ? raw.alt.trim().replace(/\s+/g, ' ') : ''
    if (!alt) details.push({ field: `${at}.alt`, message: `${label}: describe the image for people using screen readers` })
    else if (alt.length > C.alt) details.push({ field: `${at}.alt`, message: `${label}: keep the description under ${C.alt} characters` })
    let variants = builtIn ? builtIn.variants : []
    if (!builtIn && raw.variants !== undefined) {
      const list = raw.variants
      if (!Array.isArray(list) || list.length > 4 || !list.every((v: any) => v && (isAllowedMediaUrl(v.url, rules) || knownUrl(v.url)) && isSide(v.width) && v.width < width))
        details.push({ field: at, message: `${label}: invalid image sizes. Upload it again.` })
      else variants = list.map((v: any) => ({ url: v.url, width: v.width }))
    }
    images.push({ url, width, height, alt, variants: variants.map((v) => ({ ...v })), ...(raw.hidden === true ? { hidden: true } : {}) })
  })
  if (images.length && images.every((i) => i.hidden)) details.push({ field: 'images', message: 'Show at least one photo on the homepage. Hidden photos stay in the list for later.' })
  const urls = images.map((i) => i.url)
  if (new Set(urls).size !== urls.length) details.push({ field: 'images', message: 'The same image is in the carousel twice' })
  return details.length ? { images: null, details } : { images, details }
}
