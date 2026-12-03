import { Home } from '../../src/views/Home'
import { serverGet } from '../../src/lib/server-api'

// Site images (Marketplace Admin › Site images) are rendered on the server so the hero never flashes the default photo.
// The page refreshes in the background at most every 30 seconds; the browser also re-reads /api/home on each visit.
export default async function Page() {
  const r = await serverGet('/api/home', 30)
  return <Home initialImages={r.data?.images ?? null} />
}
