// Validation and mapping for homepage hero slides (voxbazaar.hero_slides, draft migration 0017). Pure functions, no
// database, unit-tested in test/hero-slides.test.ts. The routes are in src/routes/hero-slides.ts.
import { HERO_SLIDE_LIMITS as L, isHeroButtonUrl, type HeroSlide } from '@voxbazaar/shared'
import { isAllowedMediaUrl, type MediaUrlRules } from './media-check'
import type { Detail } from './site-images'

/** Column values for an insert or update. */
export type HeroSlideRow = {
  active: boolean; image_url: string; image_width: number; image_height: number; image_variants: { url: string; width: number }[]
  image_alt: string; label: string; title: string; body: string; button_label: string; button_url: string
}

export const toHeroSlide = (r: any): HeroSlide => ({
  id: r.id, position: r.position, active: r.active,
  image: { url: r.image_url, width: r.image_width, height: r.image_height, alt: r.image_alt, variants: Array.isArray(r.image_variants) ? r.image_variants : [] },
  label: r.label, title: r.title, body: r.body,
  button: r.button_label && r.button_url ? { label: r.button_label, url: r.button_url } : null,
  updatedAt: r.updated_at instanceof Date ? r.updated_at.toISOString() : String(r.updated_at),
})

const isSide = (n: unknown): n is number => Number.isInteger(n) && (n as number) > 0 && (n as number) <= 20000
const text = (v: unknown) => (typeof v === 'string' ? v.trim().replace(/\s+/g, ' ') : '')

/**
 * The whole slide after applying `body` on top of `current` (an existing row, for an edit; null for a new slide).
 * Fields missing from `body` keep their current value. An image URL the slide already has stays allowed.
 */
export function parseHeroSlide(body: any, current: HeroSlideRow | null, rules: MediaUrlRules): { row: HeroSlideRow | null; details: Detail[] } {
  const b = body && typeof body === 'object' ? body : {}
  const details: Detail[] = []
  const has = (k: string) => b[k] !== undefined
  const img = has('image') ? (b.image && typeof b.image === 'object' ? b.image : {}) : null

  const image_url = img ? img.url : current?.image_url
  const sameImage = !!current && image_url === current.image_url
  if (!image_url || (!sameImage && !isAllowedMediaUrl(image_url, rules))) details.push({ field: 'image', message: 'Upload the image to VoxBazaar first; links to other sites can’t be used' })
  const image_width = img && !sameImage ? img.width : current?.image_width
  const image_height = img && !sameImage ? img.height : current?.image_height
  if (!isSide(image_width) || !isSide(image_height)) details.push({ field: 'image', message: 'The image size could not be read. Upload it again.' })
  else if (!sameImage && image_width < L.imageMinWidth) details.push({ field: 'image', message: `This image is ${image_width} px wide. Use one at least ${L.imageMinWidth} px wide so it stays sharp on large screens.` })

  let image_variants = current?.image_variants ?? []
  if (img && !sameImage) {
    image_variants = []
    const list = img.variants === undefined ? [] : img.variants
    if (!Array.isArray(list) || list.length > 4 || !list.every((v: any) => v && isAllowedMediaUrl(v.url, rules) && isSide(v.width) && (!isSide(image_width) || v.width < image_width)))
      details.push({ field: 'image', message: 'Invalid image sizes. Upload the image again.' })
    else image_variants = list.map((v: any) => ({ url: v.url, width: v.width }))
  }

  const image_alt = img && img.alt !== undefined ? text(img.alt) : has('alt') ? text(b.alt) : current?.image_alt ?? ''
  if (!image_alt) details.push({ field: 'alt', message: 'Describe the image for people using screen readers' })
  else if (image_alt.length > L.alt) details.push({ field: 'alt', message: `Keep the description under ${L.alt} characters` })

  const pick = (k: string, cur: string | undefined) => (has(k) ? text(b[k]) : cur ?? '')
  const label = pick('label', current?.label), title = pick('title', current?.title), bodyText = pick('body', current?.body)
  if (label.length > L.label) details.push({ field: 'label', message: `Keep the label under ${L.label} characters` })
  if (!title) details.push({ field: 'title', message: 'Enter a title' })
  else if (title.length > L.title) details.push({ field: 'title', message: `Keep the title under ${L.title} characters` })
  if (bodyText.length > L.body) details.push({ field: 'body', message: `Keep the text under ${L.body} characters` })

  let button_label = current?.button_label ?? '', button_url = current?.button_url ?? ''
  if (has('button')) {
    button_label = b.button ? text(b.button.label) : ''
    button_url = b.button ? text(b.button.url) : ''
  }
  if (!!button_label !== !!button_url) details.push({ field: button_label ? 'buttonUrl' : 'buttonLabel', message: 'A button needs both its text and its link, or neither' })
  if (button_label.length > L.buttonLabel) details.push({ field: 'buttonLabel', message: `Keep the button text under ${L.buttonLabel} characters` })
  if (button_url && (button_url.length > L.buttonUrl || !isHeroButtonUrl(button_url)))
    details.push({ field: 'buttonUrl', message: 'Use a page on VoxBazaar starting with / (for example /products?tags=gifts) or a full https:// link' })

  let active = current?.active ?? false
  if (has('active')) {
    if (typeof b.active !== 'boolean') details.push({ field: 'active', message: 'Must be true or false' })
    else active = b.active
  }
  if (details.length) return { row: null, details }
  return { row: { active, image_url, image_width: image_width!, image_height: image_height!, image_variants, image_alt, label, title, body: bodyText, button_label, button_url }, details }
}

/** A new order: every slide id exactly once. */
export function parseSlideOrder(ids: unknown, existing: string[]): { ids: string[] | null; details: Detail[] } {
  const ok = Array.isArray(ids) && ids.length === existing.length && new Set(ids).size === ids.length && ids.every((x) => typeof x === 'string' && existing.includes(x))
  return ok ? { ids: ids as string[], details: [] } : { ids: null, details: [{ field: 'ids', message: 'The slides changed since you opened this page. Reload it and try again.' }] }
}
