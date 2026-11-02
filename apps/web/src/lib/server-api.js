// Server-side fetch used by generateMetadata, product/shop pages and the sitemap.
const API = (process.env.API_URL || 'http://localhost:4000').replace(/\/+$/, '')
export async function serverGet(path, revalidate = 60) {
  try {
    const res = await fetch(API + path, { next: { revalidate } })
    if (res.status === 404) return { notFound: true }
    if (!res.ok) return { error: true }
    return { data: (await res.json()).data }
  } catch { return { error: true } }
}
