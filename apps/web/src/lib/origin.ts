// Where this site actually lives.
//
// Copy used to promise "voxbazaar.com/shop/…" from a hardcoded string, which was wrong on the staging origin and
// would be wrong again on any preview deploy. The booth address a seller is shown now comes from the origin the page
// is served from, so it is right on netlify.app today and on the real domain later without another change.
import { useEffect, useState } from 'react'
import { config } from '../config'

/** 'https://voxbazaar.netlify.app/' → 'voxbazaar.netlify.app'. Empty in, empty out: never a wrong promise. */
export const bareOrigin = (origin?: string | null) =>
  String(origin ?? '').trim().replace(/^https?:\/\//, '').replace(/\/+$/, '')

/** The booth address to show, e.g. 'voxbazaar.netlify.app/shop/handmade-by-anna'. */
export const boothAddress = (origin: string | null | undefined, slug: string) =>
  `${bareOrigin(origin)}/shop/${slug || 'your-shop'}`

/**
 * The live origin, as a bare host.
 *
 * The first render — including the server's — uses the configured site URL, so the server and client markup match.
 * The real `window.location.origin` is adopted in an effect after mount, which is what makes the address correct on
 * whatever origin is actually serving the page. Reading `window` during render would break hydration.
 */
export function useSiteOrigin(): string {
  const [origin, setOrigin] = useState(() => bareOrigin(config.siteUrl))
  useEffect(() => {
    const live = bareOrigin(window.location.origin)
    if (live) setOrigin(live)
  }, [])
  return origin
}
