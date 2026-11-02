'use client'
import { useEffect, useState } from 'react'
import { BadgeCheck, ClipboardCheck, CreditCard, DollarSign, ExternalLink, Flag, FolderKanban, LayoutDashboard, ListChecks, LogOut, Menu, MessageCircle, Package, ScrollText, Settings, ShieldCheck, SlidersHorizontal, Star, Store, Tags, Truck, UserRoundCheck, Users, X } from 'lucide-react'
import { can, STAFF_ROLE_LABEL } from '@voxbazaar/shared'
import { useSession } from '../state/session'
import { href, navigate } from '../lib/router'

const sellerNavigation = [
  { label: 'Overview', url: '/studio', icon: LayoutDashboard },
  { label: 'Products', url: '/studio/products', icon: Package },
  { label: 'Orders', url: '/studio/orders', icon: ListChecks },
  { label: 'Messages', url: '/studio/messages', icon: MessageCircle },
  { label: 'Reviews', url: '/studio/reviews', icon: Star },
  { label: 'My Booth', url: '/studio/booth', icon: Store },
  { label: 'Shipping', url: '/studio/shipping', icon: Truck },
  { label: 'Payouts', url: '/studio/payouts', icon: CreditCard },
  { label: 'Verification', url: '/studio/verification', icon: BadgeCheck },
]
export const adminNavigation = [
  { label: 'Overview', url: '/admin', icon: LayoutDashboard, perm: 'stats:read' },
  { label: 'Sellers & verification', url: '/admin/sellers', icon: UserRoundCheck, perm: 'sellers:read' },
  { label: 'Orders & refunds', url: '/admin/orders', icon: ClipboardCheck, perm: 'orders:read' },
  { label: 'Listings', url: '/admin/products', icon: Package, perm: 'products:moderate' },
  { label: 'Reports & reviews', url: '/admin/reports', icon: Flag, perm: 'reports:manage' },
  { label: 'Users & staff', url: '/admin/users', icon: Users, perm: 'users:manage' },
  { label: 'Categories', url: '/admin/categories', icon: Tags, perm: 'categories:manage' },
  { label: 'Finance', url: '/admin/finance', icon: DollarSign, perm: 'finance:read' },
  { label: 'Settings', url: '/admin/settings', icon: SlidersHorizontal, perm: 'settings:manage' },
  { label: 'Audit log', url: '/admin/audit', icon: ScrollText, perm: 'audit:read' },
]

export function DashboardShell({ admin = false, pathname, children }) {
  const [open, setOpen] = useState(false)
  const { user, logout } = useSession()
  const nav = admin ? adminNavigation.filter((n) => can(user, n.perm)) : sellerNavigation
  const name = admin ? 'Marketplace Admin' : 'My Shop Dashboard'
  const isActive = (url) => (url === '/studio' || url === '/admin' ? pathname === url : pathname.startsWith(url))
  return <div className="vb-dash-shell">
    <a className="vb-skip-link" href="#dash-main">Skip to main content</a>
    <aside className={'vb-dash-sidebar ' + (open ? 'is-open' : '')} aria-label={name + ' navigation'}>
      <div className="vb-dash-brand"><a href={href('/')} className="vb-dash-logo" aria-label="VoxBazaar homepage"><span className="vb-brand-icon" aria-hidden="true">V</span><strong>VoxBazaar</strong></a><span className="vb-dash-brand-caption">{name}</span><button type="button" onClick={() => setOpen(false)} className="vb-dash-mobile-close" aria-label="Close sidebar"><X size={21} /></button></div>
      <div className="vb-dash-workspace"><span className="vb-dash-avatar">{(user?.fullName || 'V')[0]}</span><span><b>{user?.fullName}</b><small>{admin && user?.staffRole ? STAFF_ROLE_LABEL[user.staffRole] + ' · ' : ''}{user?.email}</small></span></div>
      <p className="vb-dash-sidebar-title">WORKSPACE</p>
      <nav className="vb-dash-nav">{nav.map(({ label, url, icon: Icon }) => <a key={url} href={href(url)} className={isActive(url) ? 'active' : ''} aria-current={isActive(url) ? 'page' : undefined} onClick={() => setOpen(false)}><Icon size={19} /><span>{label}</span></a>)}</nav>
      <div className="vb-dash-sidebar-bottom">
        <a href={href('/')}><ExternalLink size={17} />View marketplace</a>
        <button type="button" className="vb-dash-signout" onClick={async () => { await logout(); navigate('/') }}><LogOut size={17} /> Sign out</button>
      </div>
    </aside>
    {open && <button className="vb-dash-scrim" aria-label="Close navigation" onClick={() => setOpen(false)} />}
    <div className="vb-dash-right">
      <header className="vb-dash-header">
        <button className="vb-dash-menu-button" onClick={() => setOpen(true)} aria-label="Open navigation"><Menu size={22} /></button>
        <div className="vb-dash-header-title"><b>{name}</b><small>{admin ? 'Run the marketplace' : 'Manage your booth'}</small></div>
        <div className="vb-dash-header-spacer" />
        <a className="vb-dash-header-link" href={href('/')}><Store size={17} /> Marketplace</a>
        <span className="vb-dash-avatar" aria-hidden="true">{(user?.fullName || 'V')[0]}</span>
      </header>
      <main id="dash-main" tabIndex="-1" className="vb-dash-main"><div className="vb-dash-inner">{children}</div></main>
    </div>
  </div>
}

export function DashTitle({ label, title, description, actions }) { return <div className="vb-dash-title"><div>{label && <span className="vb-dash-overline">{label}</span>}<h1>{title}</h1>{description && <p>{description}</p>}</div>{actions && <div className="vb-dash-actions">{actions}</div>}</div> }
export function DashCard({ title, extra, children, className = '' }) { return <section className={'vb-dash-panel ' + className}>{(title || extra) && <div className="vb-dash-panel-heading"><h2>{title}</h2>{extra}</div>}{children}</section> }
export function DashBadge({ status, label }) { const norm = String(status || 'draft').toLowerCase().replace(/[\s_]+/g, '-'); return <span className={'vb-dash-badge is-' + norm}><span aria-hidden="true" className="vb-dash-status-dot" />{label || status}</span> }
export function DashStat({ label, value, detail, icon: Icon }) { return <div className="vb-dash-stat"><div className="vb-dash-stat-top"><span>{label}</span>{Icon && <Icon size={18} />}</div><strong>{value}</strong>{detail && <small>{detail}</small>}</div> }
export function DashNotice({ children, tone }) { return <div className={'vb-dash-notice' + (tone ? ' is-' + tone : '')}><ShieldCheck size={17} /><span>{children}</span></div> }
export function DashEmpty({ title, description, action }) { return <div className="vb-dash-empty"><FolderKanban size={29} /><h3>{title}</h3><p>{description}</p>{action}</div> }
export function ConfirmModal({ title, detail, confirmLabel = 'Confirm', danger = false, onConfirm, onClose, children }) {
  useEffect(() => { const esc = (e) => { if (e.key === 'Escape') onClose() }; document.addEventListener('keydown', esc); return () => document.removeEventListener('keydown', esc) }, [onClose])
  return <div className="vb-modal-backdrop" role="presentation" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose() }}>
    <section className="vb-modal" role="alertdialog" aria-modal="true" aria-labelledby="vb-confirm-title"><h2 id="vb-confirm-title">{title}</h2>{detail && <p>{detail}</p>}{children}
      <div className="vb-modal-buttons"><button className="vb-outline-button" onClick={onClose} autoFocus>Cancel</button><button className={'vb-button ' + (danger ? 'vb-danger' : '')} onClick={onConfirm}>{confirmLabel}</button></div></section>
  </div>
}
