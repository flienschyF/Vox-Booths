// Homepage hero slides (Marketplace Admin › Homepage hero, permission hero:manage). Shared by the API, which validates
// and stores them (table voxbazaar.hero_slides, draft migration 0017), and the web app, which edits and shows them.

export type HeroSlide = {
  id: string
  position: number
  active: boolean
  image: { url: string; width: number; height: number; alt: string; variants: { url: string; width: number }[] }
  label: string
  title: string
  body: string
  button: { label: string; url: string } | null
  updatedAt: string
}

export const HERO_SLIDE_LIMITS = {
  /** All slides, active or hidden. */
  maxSlides: 10,
  /** At most this many are shown on the homepage, in order. */
  maxActive: 6,
  label: 40, title: 80, body: 200, buttonLabel: 30, buttonUrl: 300, alt: 200,
  /** The hero frame is 2:1 at its widest; the same sizes as the hero photo in Site images. */
  imageAspect: 2, imageMinWidth: 1400, imageVariantWidths: [900, 1400],
  /** Seconds each slide stays before the next one, when the slider plays. */
  intervalSeconds: 7,
} as const

/** A button link is a path on this site ("/products?tags=gifts") or an https URL. */
export const isHeroButtonUrl = (value: string) => /^\/(?!\/)/.test(value) || /^https:\/\/[^/\s]/.test(value)
