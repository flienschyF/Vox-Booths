'use client'
import { useEffect, useRef, useState } from 'react'
import { ArrowRight, Bookmark, Home, LayoutGrid, LogOut, Menu, Search, ShoppingBag, Store, UserRound, X } from 'lucide-react'
import { useCart } from '../state/cart'
import { useSaved } from '../state/saved'
import { useSession } from '../state/session'
import { href, navigate } from '../lib/router'

export const navLinks = [
  { name: 'Shop All', path: '/products' },
  { name: 'Meet the Makers', path: '/makers' },
  { name: 'Shop Local', path: '/local' },
]

export function Brand() {
  return <a className="vb-brand" href={href('/')} aria-label="VoxBazaar home"><span className="vb-brand-icon" aria-hidden="true">V</span><span><strong>VoxBazaar</strong></span></a>
}

function AccountMenu() {
  const { user, logout } = useSession()
  const [open, setOpen] = useState(false)
  const ref = useRef(null)
  useEffect(() => {
    const close = (e) => { if (ref.current && !ref.current.contains(e.target)) setOpen(false) }
    document.addEventListener('mousedown', close)
    return () => document.removeEventListener('mousedown', close)
  }, [])
  if (!user) return <a className="vb-signin" href={href('/login')}><UserRound size={18} /><span>Sign in</span></a>
  return <div className="vb-account-menu" ref={ref}>
    <button type="button" className="vb-signin" aria-expanded={open} aria-haspopup="menu" onClick={() => setOpen(!open)}><UserRound size={18} /><span>{user.fullName.split(' ')[0]}</span></button>
    {open && <div className="vb-account-dropdown" role="menu">
      <a role="menuitem" href={href('/account')} onClick={() => setOpen(false)}>Orders & account</a>
      <a role="menuitem" href={href('/account/messages')} onClick={() => setOpen(false)}>Messages</a>
      {user.role === 'seller' && <a role="menuitem" href={href('/studio')} onClick={() => setOpen(false)}>My Shop Dashboard</a>}
      {user.role === 'admin' && <a role="menuitem" href={href('/admin')} onClick={() => setOpen(false)}>Marketplace Admin</a>}
      <button role="menuitem" type="button" onClick={async () => { setOpen(false); await logout(); navigate('/') }}><LogOut size={15} /> Sign out</button>
    </div>}
  </div>
}

export function Header({ pathname, params }) {
  const [menu, setMenu] = useState(false)
  const { count } = useCart()
  const saved = useSaved()
  const { user } = useSession()
  const [search, setSearch] = useState(params?.get('q') || '')
  useEffect(() => { setMenu(false) }, [pathname])
  const submit = (e) => { e.preventDefault(); navigate('/products?q=' + encodeURIComponent(search.trim())) }
  const sellLink = user?.role === 'seller' ? { label: 'My Shop', path: '/studio' } : user?.role === 'admin' ? { label: 'Admin', path: '/admin' } : { label: 'Open Your Shop', path: '/sell' }
  return <>
    <header className="vb-header"><div className="vb-head-inner">
      <Brand />
      <nav className="vb-top-nav" aria-label="Primary navigation">{navLinks.map((l) => <a key={l.path} className={pathname.startsWith(l.path) ? 'active' : ''} aria-current={pathname.startsWith(l.path) ? 'page' : undefined} href={href(l.path)}>{l.name}</a>)}</nav>
      {pathname !== '/' && <form className="vb-header-search" role="search" onSubmit={submit}>
        <label className="vb-sr-only" htmlFor="header-search">Search handmade products, gifts and makers</label>
        <Search size={18} aria-hidden="true" />
        <input id="header-search" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search handmade products, gifts, makers…" />
        <button type="submit" aria-label="Search"><ArrowRight size={18} /></button>
      </form>}
      <div className="vb-header-actions">
        <a className="vb-icon-link" href={href('/account/saved')} aria-label={`Saved items (${saved.ids.length})`}><Bookmark size={19} />{saved.ids.length > 0 && <span className="vb-count">{saved.ids.length}</span>}</a>
        <a className="vb-commerce-header-cart" href={href('/cart')} aria-label={`Bag with ${count} items`}><ShoppingBag size={18} /> Bag{count > 0 && <span>{count}</span>}</a>
        <a className="vb-outline-button" href={href(sellLink.path)}>{sellLink.label}</a>
        <AccountMenu />
      </div>
      <div className="vb-mobile-head">
        <a className="vb-commerce-mobile-cart" href={href('/cart')} aria-label={`Bag with ${count} items`}><ShoppingBag size={21} />{count > 0 && <span>{count}</span>}</a>
        <button type="button" onClick={() => setMenu(!menu)} aria-label={menu ? 'Close menu' : 'Open menu'} aria-expanded={menu}>{menu ? <X size={23} /> : <Menu size={23} />}</button>
      </div>
    </div></header>
    {menu && <nav className="vb-mobile-menu" aria-label="Menu">
      {navLinks.map((l) => <a key={l.path} href={href(l.path)}>{l.name}</a>)}
      <a href={href('/account/saved')}>Saved items</a>
      <a href={href(sellLink.path)}>{sellLink.label}</a>
      <a href={href(user ? '/account' : '/login')}>{user ? 'My account' : 'Sign in'}</a>
    </nav>}
  </>
}

export function Footer() {
  return <footer className="vb-footer">
    <div className="vb-container vb-footer-grid vb-footer-grid-5">
      <div><Brand /><p>Your Business. Your Booth. Your Marketplace. An independent marketplace where small businesses become discoverable, independent and ready to sell.</p></div>
      <div><b>Shop</b><a href="/products">Shop All</a><a href="/makers">Meet the Makers</a><a href="/local">Shop Local Makers</a><a href="/products?tags=personalized">Personalized gifts</a></div>
      <div><b>Sell</b><a href="/sell">Open Your Shop</a><a href="/sell#founding">Founding Makers</a><a href="/help/seller-policy">Seller policy</a><a href="/studio">My Shop Dashboard</a></div>
      <div><b>Help</b><a href="/help/buyer-promise">Buyer Promise</a><a href="/help/shipping-returns">Shipping & returns</a><a href="/help/prohibited-items">Prohibited items</a><a href="/help/report">Report a listing</a></div>
      <div><b>VoxBazaar</b><a href="/help/about">About</a><a href="/help/privacy">Privacy</a><a href="/help/terms">Terms</a><a href="/help/contact">Contact</a></div>
    </div>
    <div className="vb-container vb-footer-bottom"><span>© {new Date().getFullYear()} VoxBazaar · A Voxlumedia company</span><span>Made for independent makers across the United States</span></div>
  </footer>
}

export function BottomNav({ pathname }) {
  const { count } = useCart()
  const links = [
    { name: 'Home', path: '/', icon: Home }, { name: 'Shop', path: '/products', icon: LayoutGrid }, { name: 'Makers', path: '/makers', icon: Store },
    { name: 'Bag', path: '/cart', icon: ShoppingBag, badge: count }, { name: 'Account', path: '/account', icon: UserRound },
  ]
  return <nav className="vb-bottom-nav" aria-label="Mobile navigation">{links.map(({ name, path, icon: Icon, badge }) => {
    const current = path === '/' ? pathname === '/' : pathname.startsWith(path)
    return <a key={name} href={href(path)} className={current ? 'current' : ''} aria-current={current ? 'page' : undefined}><Icon size={21} strokeWidth={1.9} /><span>{name}{badge ? ` (${badge})` : ''}</span></a>
  })}</nav>
}

export function SectionHeading({ eyebrow, title, body, link, linkText = 'View all' }) {
  return <div className="vb-section-head"><div>{eyebrow && <span className="vb-eyebrow">{eyebrow}</span>}<h2>{title}</h2>{body && <p>{body}</p>}</div>{link && <a className="vb-text-link" href={href(link)}>{linkText} <ArrowRight size={17} /></a>}</div>
}
export function PageIntro({ eyebrow, title, description, children }) {
  return <div className="vb-page-intro">{eyebrow && <span className="vb-eyebrow">{eyebrow}</span>}<h1>{title}</h1>{description && <p>{description}</p>}{children}</div>
}
export function Breadcrumbs({ items }) {
  return <nav className="vb-crumbs" aria-label="Breadcrumb"><a href="/">Home</a>{items.map((item, i) => <span key={i} className="vb-crumb-item"><span aria-hidden="true">/</span>{item.path ? <a href={href(item.path)}>{item.name}</a> : <span aria-current="page">{item.name}</span>}</span>)}</nav>
}
