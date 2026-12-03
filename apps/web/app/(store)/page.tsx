import { Home } from '../../src/views/Home'
import { serverGet } from '../../src/lib/server-api'

// The hero comes from Marketplace Admin › Home page. Fetched on the server without caching (revalidate 0), so a
// published change is in the next page load and the hero photo is in the first HTML (no layout shift, early LCP).
export default async function Page() {
  const r = await serverGet('/api/home', 0)
  return <Home initialHome={r.data ?? undefined} />
}
