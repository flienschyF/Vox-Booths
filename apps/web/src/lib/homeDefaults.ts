// What the home page shows when Marketplace Admin has not set its own hero or tile photo (settings.homeHero /
// settings.homeTiles hold '' for "use the default"). Shared by the public home page and the admin form, so the form
// previews exactly what buyers will see.

export type HomeHero = {
  desktopImage: string; mobileImage: string; imageAlt: string; focalX: number; focalY: number
  title: string; subtitle: string; ctaText: string; ctaUrl: string
  previousDesktopImage?: string; previousMobileImage?: string
}
export type HomeTiles = { personalizedGiftsImage: string }

export const DEFAULT_HERO = {
  image: '/images/visitor-hero-artisan.webp',
  srcSet: '/images/visitor-hero-artisan-900.webp 900w, /images/visitor-hero-artisan-1400.webp 1400w, /images/visitor-hero-artisan.webp 1774w',
  imageAlt: 'Artisan in her studio with handmade ceramics, candles and wrapped gifts',
  title: 'Discover something made different.',
  subtitle: 'Shop unique handmade products and support independent makers and small businesses. Every shop is run by the person who makes the goods.',
  ctaText: 'Shop Products', ctaUrl: '/products', focalX: 85, focalY: 50,
} as const

export const EMPTY_HERO: HomeHero = { desktopImage: '', mobileImage: '', imageAlt: '', focalX: DEFAULT_HERO.focalX, focalY: DEFAULT_HERO.focalY, title: '', subtitle: '', ctaText: '', ctaUrl: '' }
export const EMPTY_TILES: HomeTiles = { personalizedGiftsImage: '' }

/** The hero as buyers see it: admin values where set, defaults elsewhere. */
export function resolveHero(hero?: Partial<HomeHero> | null) {
  const h = { ...EMPTY_HERO, ...(hero || {}) }
  // The API only accepts a phone photo together with a wide-screen one, so one alt text describes both.
  const custom = !!h.desktopImage
  return {
    image: custom ? h.desktopImage : DEFAULT_HERO.image,
    srcSet: custom ? undefined : DEFAULT_HERO.srcSet,
    mobileImage: custom ? h.mobileImage : '',
    imageAlt: custom ? h.imageAlt : DEFAULT_HERO.imageAlt,
    objectPosition: `${h.focalX}% ${h.focalY}%`,
    title: h.title || '', subtitle: h.subtitle || DEFAULT_HERO.subtitle,
    ctaText: h.ctaText || DEFAULT_HERO.ctaText, ctaUrl: h.ctaUrl || DEFAULT_HERO.ctaUrl,
  }
}
