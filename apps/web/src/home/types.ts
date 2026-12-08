// Shapes the homepage reads from existing /api endpoints (see docs/API_CONTRACT.md). Only fields used here.
export interface HomeShop {
  id: string
  slug: string
  name: string
  city?: string
  state?: string
  stateName?: string
  logo?: string | null
  cover?: string | null
  tagline?: string | null
  story?: string | null
  createdAt?: string
}

export interface HomeProduct {
  id: string
  slug: string
  title: string
  images?: string[]
  priceCents: number
  salePriceCents?: number | null
  fromPriceCents?: number
  hasPriceRange?: boolean
  ratingAvg?: number | null
  ratingCount?: number
  tags?: string[]
  shop?: { id: string; slug: string; name: string; city?: string; state?: string }
}

export interface HomeCategory { slug: string; name: string; image?: string | null; productCount?: number }
