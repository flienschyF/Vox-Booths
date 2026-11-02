'use client'
import { useEffect } from 'react'
import { Header, Footer, BottomNav } from './Layout'
import { useRoute } from '../lib/router'

const TITLES = { '/products': 'Shop All', '/makers': 'Meet the Makers', '/local': 'Shop Local', '/cart': 'Your bag', '/checkout': 'Checkout', '/sell': 'Open Your Shop', '/account': 'Your orders', '/account/saved': 'Saved items', '/account/messages': 'Messages' }

/** Storefront header, footer and mobile nav. */
export function StoreChrome({ children }) {
  const { pathname, params } = useRoute()
  useEffect(() => { if (TITLES[pathname]) document.title = `${TITLES[pathname]} · VoxBazaar` }, [pathname])
  return <>
    <a className="vb-skip-link" href="#main">Skip to main content</a>
    <Header pathname={pathname} params={params} />
    <main id="main" tabIndex={-1} className={pathname.startsWith('/product/') ? 'vb-has-sticky-buy' : ''}>{children}</main>
    <Footer />
    <BottomNav pathname={pathname} />
  </>
}
