import { Home } from '../../src/views/Home'
import { serverGet } from '../../src/lib/server-api'

// Site images and the hero carousel (Marketplace Admin › Site images, › Hero carousel) are rendered on the server, so the
// hero never flashes the built-in photos before the published ones.
// The page refreshes in the background at most every 30 seconds; the browser also re-reads /api/home on each visit.
export default async function Page() {
  const r = await serverGet('/api/home', 30)
  return <Home initialImages={r.data?.images ?? null} initialHeroCarousel={r.data?.heroCarousel ?? null} />
}
