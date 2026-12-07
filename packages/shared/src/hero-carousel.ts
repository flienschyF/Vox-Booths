// Homepage hero carousel (Marketplace Admin › Content management › Hero carousel, permission hero:manage).
// The API keeps a draft and a published list in the existing `settings` table (key "heroCarousel"); the homepage shows
// the published list. Until an admin publishes anything, the carousel shows the two built-in VoxBooths photos below.
// A photo can be hidden: it stays in the list (and in storage) but the homepage doesn't show it until it is shown again.

export type HeroImage = {
  url: string
  width: number
  height: number
  /** Required: read by screen readers. */
  alt: string
  /** Smaller copies for srcSet. */
  variants: { url: string; width: number }[]
  /** Kept in the list but not shown on the homepage. Absent means shown. */
  hidden?: boolean
}

export const HERO_CAROUSEL = {
  minImages: 1,
  maxImages: 6,
  /** The hero frame is drawn up to about 900 CSS px wide; 1200 px keeps photos sharp on most screens. */
  imageMinWidth: 1200,
  /** The admin uploader resizes photos to this; the API refuses wider new photos, so originals never reach the homepage. */
  imageMaxWidth: 2400,
  imageVariantWidths: [800, 1200],
  alt: 200,
} as const

const builtIn = (name: string, alt: string): HeroImage => ({
  url: `/images/hero/${name}-1600.webp`, width: 1600, height: 900, alt,
  variants: [{ url: `/images/hero/${name}-800.webp`, width: 800 }, { url: `/images/hero/${name}-1200.webp`, width: 1200 }],
})

/** The carousel before an admin publishes their own images. */
export const HERO_CAROUSEL_DEFAULT: HeroImage[] = [
  builtIn('voxbooths-hero-shelves', 'Two shoppers browsing lit wooden shelves of maker products at a VoxBooths booth'),
  builtIn('voxbooths-hero-checkout', 'A VoxBooths robot assistant handing a shopping bag to two shoppers at a booth counter'),
]

/** The photos the homepage shows, in order (hidden ones left out). */
export const shownHeroImages = (list: HeroImage[]) => list.filter((i) => !i.hidden)

/** srcSet for an image and its smaller copies, narrowest first; undefined when there is only one size. */
export function heroSrcSet(img: HeroImage): string | undefined {
  const all = [...(img.variants || []), { url: img.url, width: img.width }].filter((v) => v.url && v.width > 0).sort((a, b) => a.width - b.width)
  return all.length > 1 ? all.map((v) => `${v.url} ${v.width}w`).join(', ') : undefined
}
