// Homepage hero carousel (Marketplace Admin › Content management › Hero carousel, permission hero:manage).
// The API keeps a draft and a published list in the existing `settings` table (key "heroCarousel"); the homepage shows
// the published list. Until an admin publishes anything, the carousel shows the three built-in slides below.
// Each slide is a photo plus its own optional text: a headline, a short description and a button (label + link).
// The focal point says which part of the photo stays in view when the frame crops it (phones, tablets and desktop use
// different shapes). A slide can be hidden: it stays in the list (and in storage) but the homepage doesn't show it.

export type HeroFocal = {
  /** Percent from the left edge of the photo, 0 to 100. */
  x: number
  /** Percent from the top edge of the photo, 0 to 100. */
  y: number
}

export type HeroCta = { label: string; url: string }

export type HeroSlide = {
  url: string
  width: number
  height: number
  /** Required: read by screen readers. */
  alt: string
  /** Smaller copies for srcSet. */
  variants: { url: string; width: number }[]
  /** Kept in the list but not shown on the homepage. Absent means shown. */
  hidden?: boolean
  /** The part of the photo that stays in view when it is cropped. Absent means the centre. */
  focal?: HeroFocal
  headline?: string
  description?: string
  /** Optional button: a page on this site ("/makers") or a full https:// address. */
  cta?: HeroCta
}

/** The earlier name of a slide (a photo without text). */
export type HeroImage = HeroSlide

export const HERO_CAROUSEL = {
  minImages: 1,
  maxImages: 6,
  /** The hero frame is drawn up to about 900 CSS px wide; 1200 px keeps photos sharp on most screens. */
  imageMinWidth: 1200,
  /** The admin uploader resizes photos to this; the API refuses wider new photos, so originals never reach the homepage. */
  imageMaxWidth: 2400,
  imageVariantWidths: [800, 1200],
  alt: 200,
  headline: 80,
  description: 200,
  ctaLabel: 32,
  ctaUrl: 300,
} as const

export const HERO_FOCAL_CENTER: HeroFocal = { x: 50, y: 50 }

/** CSS object-position for a slide's photo. */
export const heroObjectPosition = (s: Pick<HeroSlide, 'focal'>) => `${s.focal?.x ?? 50}% ${s.focal?.y ?? 50}%`

/** One line of text: trimmed, with runs of spaces and line breaks made single spaces. */
export const heroText = (t: unknown) => (typeof t === 'string' ? t.trim().replace(/\s+/g, ' ') : '')

/**
 * A button link the homepage can use: a page on this site ("/makers", "/products?tags=personalized", "/#founding") or a
 * full https:// address. No other schemes (javascript:, data:, http:), no "//host" or backslashes that browsers read as
 * another site, no spaces or control characters, and no user names or passwords in the address.
 */
export function isHeroCtaUrl(url: unknown): url is string {
  if (typeof url !== 'string' || !url || url.length > HERO_CAROUSEL.ctaUrl) return false
  if (/[\s\\\u0000-\u001f\u007f]/.test(url)) return false
  if (url.startsWith('/')) return !url.startsWith('//')
  try {
    const u = new URL(url)
    return u.protocol === 'https:' && !!u.hostname && !u.username && !u.password
  } catch {
    return false
  }
}

/** Whether a link leaves the site (a full https:// address). */
export const isExternalHeroUrl = (url: string) => !url.startsWith('/')

/**
 * The stored form of a slide: always the same field order, text trimmed, and empty optional fields (and a centred
 * focal point) left out. The API stores slides in this form and Marketplace Admin compares with it, so an edit that
 * changes nothing is not an unsaved change.
 */
export function heroSlide(s: HeroSlide): HeroSlide {
  const headline = heroText(s.headline), description = heroText(s.description)
  const label = heroText(s.cta?.label), link = typeof s.cta?.url === 'string' ? s.cta.url.trim() : ''
  const focal = s.focal && (s.focal.x !== 50 || s.focal.y !== 50) ? { x: s.focal.x, y: s.focal.y } : null
  return {
    url: s.url, width: s.width, height: s.height, alt: heroText(s.alt),
    variants: (s.variants || []).map((v) => ({ url: v.url, width: v.width })),
    ...(s.hidden ? { hidden: true } : {}),
    ...(focal ? { focal } : {}),
    ...(headline ? { headline } : {}),
    ...(description ? { description } : {}),
    ...(label && link ? { cta: { label, url: link } } : {}),
  }
}

const builtIn = (name: string, alt: string, text: Pick<HeroSlide, 'headline' | 'description' | 'cta'>): HeroSlide => heroSlide({
  url: `/images/hero/${name}-1600.webp`, width: 1600, height: 900, alt,
  variants: [{ url: `/images/hero/${name}-800.webp`, width: 800 }, { url: `/images/hero/${name}-1200.webp`, width: 1200 }],
  ...text,
})

/** The carousel before an admin publishes their own slides. */
export const HERO_CAROUSEL_DEFAULT: HeroSlide[] = [
  // First: the Bazaar Day, which the homepage leads with (Joseph's plan: "Next Bazaar Day" hero).
  builtIn('booth-bazaar-day', 'A robot assistant welcoming two shoppers to a lit maker booth with a Bazaar Day banner', {
    headline: 'Next Bazaar Day',
    description: 'One day, every booth open at once, with the makers live behind the counter.',
    cta: { label: 'Explore the booths', url: '/makers' },
  }),
  builtIn('booth-shelves', 'Two shoppers browsing lit wooden shelves of maker products at a booth', {
    headline: 'Every maker has a story.',
    description: 'Meet the people behind the products, and the craft behind every booth.',
    cta: { label: 'Meet the Makers', url: '/makers' },
  }),
  builtIn('booth-checkout', 'A robot assistant handing a shopping bag to two shoppers at a booth counter', {
    headline: 'Your Business. Your Booth. Your Marketplace.',
    description: 'Open your own shop and sell what you make to shoppers across the U.S.',
    cta: { label: 'Open Your Shop', url: '/sell' },
  }),
]

/** The slides the homepage shows, in order (hidden ones left out). */
export const shownHeroSlides = (list: HeroSlide[]) => list.filter((i) => !i.hidden)
/** The earlier name of shownHeroSlides. */
export const shownHeroImages = shownHeroSlides

/** "01 / 02": the slide counter. */
export const heroCounter = (index: number, count: number) => `${String(index + 1).padStart(2, '0')} / ${String(count).padStart(2, '0')}`

/** srcSet for an image and its smaller copies, narrowest first; undefined when there is only one size. */
export function heroSrcSet(img: HeroSlide): string | undefined {
  const all = [...(img.variants || []), { url: img.url, width: img.width }].filter((v) => v.url && v.width > 0).sort((a, b) => a.width - b.width)
  return all.length > 1 ? all.map((v) => `${v.url} ${v.width}w`).join(', ') : undefined
}
