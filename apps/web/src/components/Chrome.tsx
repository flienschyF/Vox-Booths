'use client'
import type { ReactNode } from 'react'
import { Header, Footer, BottomNav } from './Layout'
import { useRoute } from '../lib/router'

/** Storefront header, footer and phone tab bar. Page titles come from each route's `metadata`. */
export function StoreChrome({ children }: { children: ReactNode }) {
  const { pathname, params } = useRoute()
  const productPage = pathname.startsWith('/product/')
  return <>
    <a className="vb-skip-link" href="#main">Skip to main content</a>
    <Header pathname={pathname} params={params} />
    {/* Product pages show a sticky buy bar on phones and tablets instead of the tab bar. */}
    <main id="main" tabIndex={-1} className={productPage ? 'max-lg:pb-[calc(76px+env(safe-area-inset-bottom))]' : ''}>{children}</main>
    <Footer />
    {!productPage && <BottomNav pathname={pathname} />}
  </>
}
