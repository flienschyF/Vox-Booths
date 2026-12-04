import { Home } from '../../src/views/Home'
import { serverGet } from '../../src/lib/server-api'

// Site images and hero slides (Marketplace Admin › Site images, › Homepage hero) are rendered on the server, so the hero
// never flashes the old photo or jumps when the slides arrive.
// The page refreshes in the background at most every 30 seconds; the browser also re-reads /api/home on each visit.
export default async function Page() {
  const r = await serverGet('/api/home', 30)
  return <Home initialImages={r.data?.images ?? null} initialHeroSlides={r.data?.heroSlides ?? null} />
}
