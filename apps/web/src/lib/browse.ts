// The one browse list behind the "Shop by category" nav and the Shop All filter sidebar. They used to be built
// separately, so "Personalized Gifts" appeared in the nav but was missing from the filters.
//
// Most entries are real categories from /api/categories. Personalized Gifts is not a category but the
// `personalized` tag, which is why it needs an entry of its own rather than a row in the categories table.
import { categoryLabel } from '@voxbazaar/shared'

export interface BrowseEntry { key: string; name: string; category: string; tags: string[] }
/** Just the parts of Shop All's filter state this module reads. */
export interface BrowseFilters { category: string; tags: string[] }

const PERSONALIZED_TAG = 'personalized'

/** The nav and filter entries, in display order. `null` stands for "All categories" wherever an entry is expected. */
export const browseEntries = (apiCategories?: { slug: string; name: string }[] | null): BrowseEntry[] => [
  ...(apiCategories ?? []).map((c) => ({
    key: c.slug,
    // Prefer the name the API sent (Marketplace Admin may have renamed it); never fall through to the slug.
    name: categoryLabel(c.slug, apiCategories),
    category: c.slug,
    tags: [] as string[],
  })),
  { key: PERSONALIZED_TAG, name: 'Personalized Gifts', category: '', tags: [PERSONALIZED_TAG] },
]

export const browseHref = (entry: BrowseEntry) =>
  entry.tags.length ? '/products?tags=' + entry.tags.join(',') : '/products?category=' + entry.category

/**
 * The filter patch for choosing `entry`, or `null` for "All categories". A category and the personalized tag are
 * mutually exclusive, so exactly one entry is ever marked; unrelated tags (free shipping, in stock) are kept.
 */
export const browseSelection = (entry: BrowseEntry | null, filters: BrowseFilters): BrowseFilters => {
  const kept = (filters.tags ?? []).filter((t) => t !== PERSONALIZED_TAG)
  if (!entry) return { category: '', tags: kept }
  return entry.tags.length
    ? { category: '', tags: [...kept, ...entry.tags] }
    : { category: entry.category, tags: kept }
}

/** Whether `entry` (or "All categories" for `null`) is the one the current filters describe. */
export const isBrowseSelected = (entry: BrowseEntry | null, filters: BrowseFilters) => {
  const category = filters.category || ''
  const personalized = (filters.tags ?? []).includes(PERSONALIZED_TAG)
  if (!entry) return !category && !personalized
  // A chosen category wins, so a stale tag cannot light up a second row.
  if (entry.tags.length) return !category && personalized
  return category === entry.category
}
