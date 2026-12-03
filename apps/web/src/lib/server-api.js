// Server-side fetch used by generateMetadata, product/shop pages and the sitemap.
const API = (process.env.API_URL || 'http://localhost:4000').replace(/\/+$/, '')
// No caching by default: product and shop pages must show a change from My Shop Dashboard or Marketplace Admin
// (photos included) on the next page load. Callers that can be stale say so (the sitemap caches for an hour).
export async function serverGet(path, revalidate = 0) {
  try {
    const res = await fetch(API + path, { next: { revalidate } })
    if (res.status === 404) return { notFound: true }
    if (!res.ok) return { error: true }
    return { data: (await res.json()).data }
  } catch { return { error: true } }
}
