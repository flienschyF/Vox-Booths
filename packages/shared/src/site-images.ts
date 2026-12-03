// Site image slots: the fixed places on the public website whose photo Marketplace Admin can replace
// (Marketplace Admin › Site images). The API stores only the slots that were replaced, in the `settings` row
// `siteImages`; a slot with no stored image shows the built-in default below, so the site never shows a gap.
// To add a slot: add it here, then read it in the page with `siteImage(images, key)`. No database change is needed.

export type SiteImageVariant = { url: string; width: number }
/** What the API stores for a replaced slot. `variants` are smaller copies for `srcSet` (largest first is not required). */
export type SiteImage = { url: string; width: number; height: number; alt: string; variants: SiteImageVariant[]; updatedAt: string }

export type SiteImageSlot = {
  key: string
  /** Where it appears, as an admin would describe it. */
  section: string
  label: string
  description: string
  /** Frame the photo is cropped into, as width / height. The admin preview uses the same frame. */
  aspect: number
  aspectLabel: string
  /** Smallest width that still looks sharp in the largest frame; smaller uploads are refused. */
  minWidth: number
  /** Smaller copies the browser creates for `srcSet` (only those narrower than the upload). */
  variantWidths: number[]
  /** Shown when nothing was uploaded. `src: null` keeps the site's neutral placeholder. */
  fallback: { src: string | null; srcSet?: string; alt: string }
}

export const SITE_IMAGE_SLOTS: readonly SiteImageSlot[] = [
  {
    key: 'home.hero', section: 'Home page', label: 'Hero photo',
    description: 'The large photo beside “Discover something made different.” It is cropped to 4:3 on phones, 16:9 on tablets and 5:4 on desktop, so keep the subject near the right-hand middle.',
    aspect: 2, aspectLabel: '2:1 landscape', minWidth: 1400, variantWidths: [900, 1400],
    fallback: {
      src: '/images/visitor-hero-artisan.webp',
      srcSet: '/images/visitor-hero-artisan-900.webp 900w, /images/visitor-hero-artisan-1400.webp 1400w, /images/visitor-hero-artisan.webp 1774w',
      alt: 'Artisan in her studio with handmade ceramics, candles and wrapped gifts',
    },
  },
  {
    key: 'home.personalizedGifts', section: 'Home page', label: '“Personalized Gifts” tile',
    description: 'The last tile in the “Shop by category” row. It links to personalized products.',
    aspect: 4 / 3, aspectLabel: '4:3', minWidth: 600, variantWidths: [],
    fallback: { src: null, alt: '' },
  },
  {
    key: 'home.sellerInvite', section: 'Home page', label: '“Have something special to sell?” banner',
    description: 'The photo on the right of the dark blue seller banner near the bottom of the home page (tablet and desktop). Without a photo the banner shows the shop icon.',
    aspect: 4 / 3, aspectLabel: '4:3', minWidth: 800, variantWidths: [],
    fallback: { src: null, alt: '' },
  },
]

export const siteImageSlot = (key: string) => SITE_IMAGE_SLOTS.find((s) => s.key === key)

/** The image to show for a slot: the uploaded one, or the built-in default. */
export function siteImage(images: Record<string, SiteImage> | null | undefined, key: string): { src: string | null; srcSet?: string; alt: string; replaced: boolean } {
  const slot = siteImageSlot(key)
  const img = images?.[key]
  if (img?.url) {
    const widths = [...(img.variants || []), { url: img.url, width: img.width }].filter((v) => v.url && v.width > 0)
    return { src: img.url, srcSet: widths.length > 1 ? widths.sort((a, b) => a.width - b.width).map((v) => `${v.url} ${v.width}w`).join(', ') : undefined, alt: img.alt || slot?.fallback.alt || '', replaced: true }
  }
  return { ...(slot?.fallback || { src: null, alt: '' }), replaced: false }
}
