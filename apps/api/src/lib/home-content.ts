// Home page content Marketplace Admin can change without a deploy: the hero (photo for wide and narrow screens,
// focal point, headline, CTA) and the "Personalized Gifts" category tile. Stored in `settings` (homeHero, homeTiles).
// Empty strings mean "use the built-in default" in the web app, so an unconfigured site looks exactly as before.
import { isAllowedMediaUrl, type MediaUrlRules } from './media-check'
import type { Settings } from './settings-defaults'

type Detail = { field: string; message: string }
export type HomeHero = Settings['homeHero']
export type HomeTiles = Settings['homeTiles']

const LIMITS = { imageAlt: 140, title: 90, subtitle: 240, ctaText: 30, ctaUrl: 300 } as const
const text = (v: unknown) => (typeof v === 'string' ? v.trim() : '')
const percent = (v: unknown, fallback: number) => (v === undefined ? fallback : Number.isInteger(v) && (v as number) >= 0 && (v as number) <= 100 ? (v as number) : NaN)

/** An image field may be empty, a VoxBazaar upload, or a value the setting already holds (so restoring works). */
function image(v: unknown, known: string[], rules: MediaUrlRules, field: string, details: Detail[]): string {
  const value = text(v)
  if (value && !known.includes(value) && !isAllowedMediaUrl(value, rules)) details.push({ field, message: 'Upload the photo to VoxBazaar; links to other sites can’t be used' })
  return value
}

/**
 * Validates an admin's hero update against the current value. The previous photos are kept server-side whenever a
 * photo changes, so "Restore previous" can always put the last published photo back; they are never taken from input.
 */
export function validateHomeHero(input: unknown, current: HomeHero, rules: MediaUrlRules): { value: HomeHero; details: Detail[] } {
  const details: Detail[] = []
  const b: any = input && typeof input === 'object' ? input : {}
  if (!input || typeof input !== 'object' || Array.isArray(input)) details.push({ field: 'homeHero', message: 'Send the hero settings as an object' })
  const known = [current.desktopImage, current.mobileImage, current.previousDesktopImage, current.previousMobileImage].filter(Boolean)
  const desktopImage = image(b.desktopImage, known, rules, 'desktopImage', details)
  const mobileImage = image(b.mobileImage, known, rules, 'mobileImage', details)
  const value: HomeHero = {
    desktopImage, mobileImage, imageAlt: text(b.imageAlt),
    focalX: percent(b.focalX, current.focalX), focalY: percent(b.focalY, current.focalY),
    title: text(b.title), subtitle: text(b.subtitle), ctaText: text(b.ctaText), ctaUrl: text(b.ctaUrl),
    previousDesktopImage: desktopImage !== current.desktopImage && current.desktopImage ? current.desktopImage : current.previousDesktopImage,
    previousMobileImage: mobileImage !== current.mobileImage && current.mobileImage ? current.mobileImage : current.previousMobileImage,
  }
  if (Number.isNaN(value.focalX)) details.push({ field: 'focalX', message: 'Use a whole number from 0 to 100' })
  if (Number.isNaN(value.focalY)) details.push({ field: 'focalY', message: 'Use a whole number from 0 to 100' })
  for (const key of ['imageAlt', 'title', 'subtitle', 'ctaText', 'ctaUrl'] as const) {
    if (value[key].length > LIMITS[key]) details.push({ field: key, message: `Keep it under ${LIMITS[key]} characters` })
  }
  if (value.ctaUrl && !/^\/(?!\/)/.test(value.ctaUrl)) details.push({ field: 'ctaUrl', message: 'Use a VoxBazaar path that starts with /, like /products' })
  if (value.mobileImage && !value.desktopImage) details.push({ field: 'desktopImage', message: 'Add the photo for wide screens first; the phone photo only replaces it on small screens' })
  if ((value.desktopImage || value.mobileImage) && !value.imageAlt) details.push({ field: 'imageAlt', message: 'Describe the photo for people who can’t see it' })
  if (!value.ctaText !== !value.ctaUrl) details.push({ field: value.ctaText ? 'ctaUrl' : 'ctaText', message: 'Give the button both a text and a link, or leave both empty' })
  return { value, details }
}

export function validateHomeTiles(input: unknown, current: HomeTiles, rules: MediaUrlRules): { value: HomeTiles; details: Detail[] } {
  const details: Detail[] = []
  const b: any = input && typeof input === 'object' && !Array.isArray(input) ? input : {}
  if (b !== input) details.push({ field: 'homeTiles', message: 'Send the tiles as an object' })
  return { value: { personalizedGiftsImage: image(b.personalizedGiftsImage, [current.personalizedGiftsImage].filter(Boolean), rules, 'personalizedGiftsImage', details) }, details }
}

/** What the public home page needs: no previous photos. */
export const publicHero = ({ previousDesktopImage: _d, previousMobileImage: _m, ...hero }: HomeHero) => hero

/**
 * Product photos set by Marketplace Admin: VoxBazaar uploads or photos the listing already has, at most 8, no
 * duplicates. An empty list is allowed (removing a listing's only offending photo); the card then shows a placeholder.
 */
export function validateAdminProductImages(input: unknown, existing: string[], rules: MediaUrlRules): { value: string[]; details: Detail[] } {
  if (!Array.isArray(input)) return { value: [], details: [{ field: 'images', message: 'Send the photos as a list' }] }
  const value = [...new Set(input.map(text).filter(Boolean))]
  const details: Detail[] = []
  if (value.length > 8) details.push({ field: 'images', message: 'A listing can have at most 8 photos' })
  if (!value.every((u) => existing.includes(u) || isAllowedMediaUrl(u, rules))) details.push({ field: 'images', message: 'Upload the photos to VoxBazaar; links to other sites can’t be used' })
  return { value, details }
}

/** Category photo: empty, a VoxBazaar upload, or the value it already has. */
export function validateCategoryImage(input: unknown, current: string, rules: MediaUrlRules): Detail | null {
  const value = text(input)
  return !value || value === current || isAllowedMediaUrl(value, rules) ? null : { field: 'image', message: 'Upload the photo to VoxBazaar; links to other sites can’t be used' }
}
