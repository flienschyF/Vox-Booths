// Homepage hero carousel: validation and the stored shape. Pure functions (no database), unit-tested in
// test/hero-carousel.test.ts. Stored in the existing settings table under "heroCarousel" (no migration):
//   { version, draft: HeroSlide[], published: HeroSlide[], draftSavedAt, publishedAt }
// Admins edit the draft ("Save changes") and copy it to published ("Publish changes"). The homepage shows the published
// slides that aren't hidden. Slides saved before slides had text (photo only) stay valid: they simply have no text.
import { HERO_CAROUSEL as C, HERO_CAROUSEL_DEFAULT, heroSlide, heroText, isHeroCtaUrl, type HeroFocal, type HeroSlide } from '@voxbazaar/shared'
import { isAllowedMediaUrl, type MediaUrlRules } from './media-check'
import type { Detail } from './site-images'

export type HeroCarouselState = { version: number; draft: HeroSlide[]; published: HeroSlide[]; draftSavedAt: string | null; publishedAt: string | null }

const isSide = (n: unknown): n is number => Number.isInteger(n) && (n as number) > 0 && (n as number) <= 20000
const copy = (list: HeroSlide[]) => list.map((i) => heroSlide(i))

/** The stored state, or the built-in carousel when nothing was saved yet (or the stored value is unusable). */
export function heroCarouselState(stored: unknown): HeroCarouselState {
  const s: any = stored && typeof stored === 'object' ? stored : null
  const ok = (l: unknown): l is HeroSlide[] => Array.isArray(l) && l.length > 0 && l.every((i: any) => i && typeof i.url === 'string' && isSide(i.width) && isSide(i.height))
  if (!s || !Number.isInteger(s.version) || !ok(s.published) || !ok(s.draft))
    return { version: 0, draft: copy(HERO_CAROUSEL_DEFAULT), published: copy(HERO_CAROUSEL_DEFAULT), draftSavedAt: null, publishedAt: null }
  return { version: s.version, draft: s.draft, published: s.published, draftSavedAt: s.draftSavedAt ?? null, publishedAt: s.publishedAt ?? null }
}

const sameList = (a: HeroSlide[], b: HeroSlide[]) => JSON.stringify(a) === JSON.stringify(b)
export const hasUnpublishedChanges = (s: HeroCarouselState) => !sameList(s.draft, s.published)

const percent = (n: unknown): n is number => typeof n === 'number' && Number.isFinite(n) && n >= 0 && n <= 100

/** Optional text: absent, null or a string. Returns the cleaned text, or null with a detail when it can't be used. */
function optionalText(raw: unknown, max: number, at: string, label: string, details: Detail[]): string | null {
  if (raw === undefined || raw === null) return ''
  if (typeof raw !== 'string') { details.push({ field: at, message: `${label} must be text` }); return null }
  const text = heroText(raw)
  if (text.length > max) { details.push({ field: at, message: `${label}: keep it under ${max} characters` }); return null }
  return text
}

/**
 * A new draft list. Each slide's image must be one of our own uploads (POST /api/media), or an image the carousel
 * already uses (the built-in photos, or one in the current draft or published list), with its pixel size and alt text.
 * Text, button and focal point are optional; a button needs both its label and a safe link.
 */
export function parseCarouselImages(value: unknown, state: HeroCarouselState, rules: MediaUrlRules): { images: HeroSlide[] | null; details: Detail[] } {
  const known = new Map<string, HeroSlide>()
  for (const i of [...HERO_CAROUSEL_DEFAULT, ...state.published, ...state.draft]) known.set(i.url, i)
  const knownUrl = (u: string) => known.has(u) || [...known.values()].some((i) => i.variants.some((v) => v.url === u))
  const details: Detail[] = []
  if (!Array.isArray(value)) return { images: null, details: [{ field: 'images', message: 'Send the carousel slides as a list' }] }
  if (value.length < C.minImages) details.push({ field: 'images', message: 'The carousel needs at least one slide. Add a new slide before deleting the last one.' })
  if (value.length > C.maxImages) details.push({ field: 'images', message: `The carousel can have up to ${C.maxImages} slides` })
  const images: HeroSlide[] = []
  value.slice(0, C.maxImages).forEach((raw: any, n) => {
    const at = `images.${n}`, label = `Slide ${n + 1}`
    if (!raw || typeof raw !== 'object') { details.push({ field: at, message: `${label} is missing` }); return }
    const url = typeof raw.url === 'string' ? raw.url : ''
    const builtIn = known.get(url)
    if (!url || (!builtIn && !isAllowedMediaUrl(url, rules))) { details.push({ field: at, message: `${label}: upload the image to VoxBooths first; links to other sites can’t be used` }); return }
    // Sizes of an image the carousel already has come from what was stored, not from the request.
    const width = builtIn ? builtIn.width : raw.width, height = builtIn ? builtIn.height : raw.height
    if (!isSide(width) || !isSide(height)) { details.push({ field: at, message: `${label}: the image size could not be read. Upload it again.` }); return }
    if (!builtIn && width < C.imageMinWidth) details.push({ field: at, message: `${label}: the image is ${width} px wide. Use one at least ${C.imageMinWidth} px wide so it stays sharp on large screens.` })
    // Oversized originals never reach the homepage: the admin uploader resizes to this width, so only an upload that
    // skipped it (for example straight to the API) is refused.
    if (!builtIn && width > C.imageMaxWidth) details.push({ field: at, message: `${label}: the image is ${width} px wide. Upload it in Marketplace Admin, which resizes photos to ${C.imageMaxWidth} px.` })
    if (raw.hidden !== undefined && typeof raw.hidden !== 'boolean') details.push({ field: at, message: `${label}: “hidden” must be true or false` })
    const alt = heroText(raw.alt)
    if (!alt) details.push({ field: `${at}.alt`, message: `${label}: describe the image for people using screen readers` })
    else if (alt.length > C.alt) details.push({ field: `${at}.alt`, message: `${label}: keep the image description under ${C.alt} characters` })
    let variants = builtIn ? builtIn.variants : []
    if (!builtIn && raw.variants !== undefined) {
      const list = raw.variants
      if (!Array.isArray(list) || list.length > 4 || !list.every((v: any) => v && (isAllowedMediaUrl(v.url, rules) || knownUrl(v.url)) && isSide(v.width) && v.width < width))
        details.push({ field: at, message: `${label}: invalid image sizes. Upload it again.` })
      else variants = list.map((v: any) => ({ url: v.url, width: v.width }))
    }

    // Focal point: percent of the photo's width and height, rounded to whole percent.
    let focal: HeroFocal | undefined
    if (raw.focal !== undefined && raw.focal !== null) {
      if (typeof raw.focal !== 'object' || !percent(raw.focal.x) || !percent(raw.focal.y)) details.push({ field: `${at}.focal`, message: `${label}: the focal point must be two numbers from 0 to 100` })
      else focal = { x: Math.round(raw.focal.x), y: Math.round(raw.focal.y) }
    }
    const headline = optionalText(raw.headline, C.headline, `${at}.headline`, `${label} headline`, details)
    const description = optionalText(raw.description, C.description, `${at}.description`, `${label} description`, details)

    // Button: both a label and a link, or neither.
    let cta: HeroSlide['cta']
    if (raw.cta !== undefined && raw.cta !== null) {
      if (typeof raw.cta !== 'object') details.push({ field: `${at}.cta`, message: `${label}: the button must have a label and a link` })
      else {
        const ctaLabel = optionalText(raw.cta.label, C.ctaLabel, `${at}.cta.label`, `${label} button text`, details)
        const link = raw.cta.url === undefined || raw.cta.url === null ? '' : typeof raw.cta.url === 'string' ? raw.cta.url.trim() : null
        if (link === null) details.push({ field: `${at}.cta.url`, message: `${label}: the button link must be text` })
        else if (link && !isHeroCtaUrl(link)) details.push({ field: `${at}.cta.url`, message: `${label}: use a VoxBooths page such as /makers, or a full address starting with https://` })
        else if (ctaLabel !== null) {
          if (ctaLabel && !link) details.push({ field: `${at}.cta.url`, message: `${label}: add the page the button opens, or remove the button text` })
          else if (link && !ctaLabel) details.push({ field: `${at}.cta.label`, message: `${label}: add the button text, or remove the link` })
          else if (ctaLabel && link) cta = { label: ctaLabel, url: link }
        }
      }
    }

    images.push(heroSlide({ url, width, height, alt, variants, ...(raw.hidden === true ? { hidden: true } : {}), focal,
      headline: headline || undefined, description: description || undefined, cta }))
  })
  if (images.length && images.every((i) => i.hidden)) details.push({ field: 'images', message: 'Show at least one slide on the homepage. Hidden slides stay in the list for later.' })
  const urls = images.map((i) => i.url)
  if (new Set(urls).size !== urls.length) details.push({ field: 'images', message: 'The same image is in the carousel twice' })
  return details.length ? { images: null, details } : { images, details }
}
