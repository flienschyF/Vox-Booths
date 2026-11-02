import { serverGet } from '../src/lib/server-api'
export const revalidate = 3600
export default async function sitemap() {
  const site = process.env.NEXT_PUBLIC_SITE_URL || 'https://voxbazaar.com'
  const [products, shops] = await Promise.all([serverGet('/api/products?limit=60&page=1', 3600), serverGet('/api/shops', 3600)])
  const now = new Date()
  return [
    ...['', '/products', '/makers', '/local', '/sell', '/help/buyer-promise'].map((p) => ({ url: site + p, lastModified: now })),
    ...(shops.data || []).map((s) => ({ url: `${site}/shop/${s.slug}`, lastModified: now })),
    ...(products.data || []).map((p) => ({ url: `${site}/product/${p.slug}`, lastModified: new Date(p.updatedAt || p.createdAt) })),
  ]
}
