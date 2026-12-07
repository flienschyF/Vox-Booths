import { Suspense, type ReactNode } from 'react'
import { StoreChrome } from '../../src/components/Chrome'
import { serverGet } from '../../src/lib/server-api'

// The site logo can be replaced in Marketplace Admin › Site images. It is read on the server, so the header never flashes
// the built-in logo first; the layout refreshes in the background at most every 30 seconds. Without one (or when the API
// can't be reached, for example during a build) the built-in VoxBooths logo is shown.
export default async function StoreLayout({ children }: { children: ReactNode }) {
  const r = await serverGet('/api/site-images', 30)
  const img = r.data?.images?.['site.logo']
  const logo = img?.url ? { src: img.url, alt: img.alt || 'VoxBooths by Voxlumedia', width: img.width, height: img.height } : null
  return <Suspense fallback={null}><StoreChrome logo={logo}>{children}</StoreChrome></Suspense>
}
