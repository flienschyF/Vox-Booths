'use client'
import { useState } from 'react'
import { ArrowDown, ArrowUp, ClipboardList, DollarSign, Flag, Package, Plus, Store, UserPlus, UserRoundCheck } from 'lucide-react'
import { api } from '../api'
import { useResource, fieldErrors } from '../lib/useResource'
import { DashBadge, DashCard, DashEmpty, DashNotice, DashStat, DashTitle, ConfirmModal } from '../dashboard/DashboardShell'
import { Async, FieldError, FormAlert, statusLabel } from '../components/ui'
import { Media } from '../components/Cards'
import { dollarsToCents, formatCents, formatDate } from '../lib/format'
import { href } from '../lib/router'
import { US_STATES, can, STAFF_ROLE_LABEL } from '@voxbazaar/shared'
import { useSession } from '../state/session'
import { Stars } from '../components/Reviews'

const Tabs = ({ value, onChange, options }) => <div className="vb-dash-tabs" role="tablist">{options.map(([k, l]) => <button key={k} role="tab" aria-selected={value === k} className={value === k ? 'active' : ''} onClick={() => onChange(k)}>{l}</button>)}</div>

// Overview lives in ./Overview.tsx; Sellers & verification in ./Sellers.tsx.

// ---------------- Orders & refunds ----------------
export function AdminOrders() {
  const res = useResource(() => api.admin.orders(), [])
  const [refund, setRefund] = useState(null)
  const [q, setQ] = useState('')
  return <>
    <DashTitle label="MARKETPLACE ADMIN / ORDERS" title="Orders & refunds" description="Every buyer order and its shop orders. Refunds are issued per shop order through Stripe." />
    <div className="vb-admin-search"><label className="vb-sr-only" htmlFor="admin-order-q">Search orders</label><input id="admin-order-q" placeholder="Search by order number or email" value={q} onChange={(e) => setQ(e.target.value)} /></div>
    <Async resource={res}>{(list) => {
      const shown = list.filter((o) => !q || (o.id + ' ' + o.email).toLowerCase().includes(q.toLowerCase()))
      return shown.length ? <div className="vb-admin-list">{shown.map((o) => <article key={o.id} className="vb-dash-panel">
        <div className="vb-dash-panel-heading"><h2>{o.id} · {formatCents(o.totalCents)}</h2><small className="vb-dash-table-sub">{formatDate(o.createdAt)} · {o.contact.fullName} · {o.email}</small></div>
        <div className="vb-dash-table-wrap"><table className="vb-dash-table"><thead><tr><th>Shop order</th><th>Shop</th><th>Delivery</th><th>Total</th><th>Fee</th><th>Status</th><th><span className="vb-sr-only">Actions</span></th></tr></thead>
          <tbody>{o.vendorOrders.map((v) => { const refunded = o.refunds.filter((r) => r.vendorOrderId === v.id).reduce((a, r) => a + r.amountCents, 0); return <tr key={v.id}>
            <td>{v.id}</td><td>{v.shop.name}</td><td>{v.delivery === 'pickup' ? 'Pickup' : `Ship${v.tracking ? ` · ${v.carrier} ${v.tracking}` : ''}`}</td>
            <td>{formatCents(v.subtotalCents + v.shippingCents + v.taxCents)}{refunded > 0 && <small className="vb-dash-table-sub"> −{formatCents(refunded)} refunded</small>}</td>
            <td>{formatCents(v.platformFeeCents)}</td><td><DashBadge status={v.status} label={statusLabel(v.status)} /></td>
            <td>{v.status !== 'refunded' && <button className="vb-outline-button" onClick={() => setRefund({ order: o, vo: v, max: v.subtotalCents + v.shippingCents + v.taxCents - refunded })}>Refund</button>}</td>
          </tr> })}</tbody></table></div>
      </article>)}</div> : <DashCard><DashEmpty title="No orders" description={q ? 'No orders match your search.' : 'Orders appear here after checkout.'} /></DashCard>
    }}</Async>
    {refund && <RefundModal {...refund} onClose={() => setRefund(null)} onDone={() => { setRefund(null); res.reload() }} />}
  </>
}
function RefundModal({ order, vo, max, onClose, onDone }) {
  const [amount, setAmount] = useState((max / 100).toFixed(2)), [reason, setReason] = useState(''), [error, setError] = useState(null)
  const errs = fieldErrors(error)
  const confirm = async () => { setError(null); try { await api.admin.refund(order.id, { vendorOrderId: vo.id, amountCents: dollarsToCents(amount), reason }); onDone() } catch (e) { setError(e) } }
  return <ConfirmModal title={`Refund ${vo.id}`} detail={`${vo.shop.name} · up to ${formatCents(max)} can be refunded. The buyer is refunded to their original payment method.`} confirmLabel="Issue refund" danger onConfirm={confirm} onClose={onClose}>
    <label className="vb-modal-field">Amount (USD)<input inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} /><FieldError message={errs.amountCents} /></label>
    <label className="vb-modal-field">Reason<select value={reason} onChange={(e) => setReason(e.target.value)}><option value="">Choose a reason</option><option>Item not received</option><option>Damaged in transit</option><option>Not as described</option><option>Seller cancelled</option><option>Goodwill</option></select><FieldError message={errs.reason} /></label>
    {error && !Object.keys(errs).length && <FormAlert error={error} />}
  </ConfirmModal>
}

// Listings moderation lives in ./Listings.tsx.

// ---------------- Reports ----------------
export function AdminReports() {
  const [tab, setTab] = useState('open')
  const res = useResource(() => api.admin.reports(), [])
  const resolve = async (r, status) => { await api.admin.resolveReport(r.id, { status }); res.reload() }
  return <>
    <DashTitle label="MARKETPLACE ADMIN / REPORTS" title="Reports" description="Listings and shops reported by buyers. Aim to review within 2 business days." />
    <Tabs value={tab} onChange={setTab} options={[['open', 'Open'], ['closed', 'Closed'], ['reviews', 'Reviews']]} />
    {tab === 'reviews' ? <AdminReviews /> : <Async resource={res}>{(list) => {
      const shown = list.filter((r) => (tab === 'open' ? r.status === 'open' : r.status !== 'open'))
      return shown.length ? <div className="vb-admin-list">{shown.map((r) => <article key={r.id} className="vb-dash-panel">
        <div className="vb-commerce-row between"><div><span className="vb-dash-overline">{r.targetType === 'product' ? 'LISTING' : 'SHOP'} · {formatDate(r.at)}</span><h3>{r.target}</h3><p className="vb-dash-body-copy"><b>{r.reason}</b>{r.details ? ` · ${r.details}` : ''}</p><small className="vb-dash-table-sub">Reported by {r.reporter}</small></div><DashBadge status={r.status} label={statusLabel(r.status)} /></div>
        {r.status === 'open' && <div className="vb-dash-row-actions">
          <a className="vb-outline-button" href={href(r.targetType === 'product' ? '/admin/products' : '/admin/sellers')}>Take action</a>
          <button className="vb-button" onClick={() => resolve(r, 'resolved')}>Mark resolved</button>
          <button className="vb-outline-button" onClick={() => resolve(r, 'dismissed')}>Dismiss</button>
        </div>}
      </article>)}</div> : <DashCard><DashEmpty title={tab === 'open' ? 'No open reports' : 'No closed reports'} description="Reports from buyers show up here." /></DashCard>
    }}</Async>}
  </>
}

function AdminReviews() {
  const res = useResource(() => api.admin.reviews(), [])
  const toggle = async (r) => { await api.admin.moderateReview(r.id, { status: r.status === 'removed' ? 'published' : 'removed' }); res.reload() }
  return <Async resource={res}>{(list) => list.length ? <div className="vb-admin-list">{list.map((r) => <article key={r.id} className="vb-dash-panel">
    <div className="vb-commerce-row between"><div className="vb-review-head"><Stars value={r.rating} label={false} /><b>{r.authorName}</b><small>{formatDate(r.createdAt)} · {r.productTitle}</small></div><DashBadge status={r.status} label={statusLabel(r.status)} /></div>
    {r.body && <p className="vb-dash-body-copy">{r.body}</p>}
    <div className="vb-dash-row-actions"><button className="vb-outline-button" onClick={() => toggle(r)}>{r.status === 'removed' ? 'Restore review' : 'Remove review'}</button></div>
  </article>)}</div> : <DashCard><DashEmpty title="No reviews yet" description="Verified-purchase reviews appear here." /></DashCard>}</Async>
}

// ---------------- Audit log ----------------
export function AdminAudit() {
  const res = useResource(() => api.admin.audit(), [])
  return <>
    <DashTitle label="MARKETPLACE ADMIN / AUDIT LOG" title="Audit log" description="A record of sensitive actions: approvals, refunds, moderation and account changes." />
    <Async resource={res}>{(list) => <DashCard><div className="vb-dash-table-wrap"><table className="vb-dash-table"><thead><tr><th>When</th><th>Who</th><th>What</th></tr></thead>
      <tbody>{list.map((a) => <tr key={a.id}><td>{formatDate(a.at, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })}</td><td>{a.actor}</td><td>{a.action}</td></tr>)}</tbody></table></div></DashCard>}</Async>
  </>
}

// ---------------- Users & staff ----------------
export function AdminUsers() {
  const { user: me } = useSession()
  const [q, setQ] = useState(''), [role, setRole] = useState('')
  const res = useResource(() => api.admin.users({ q, role }), [q, role])
  const [adding, setAdding] = useState(false), [error, setError] = useState(null)
  const update = async (u, body) => { setError(null); try { await api.admin.updateUser(u.id, body); res.reload() } catch (e) { setError(e) } }
  const canStaff = can(me, 'staff:manage')
  return <>
    <DashTitle label="MARKETPLACE ADMIN / USERS" title="Users & staff" description="Find accounts, disable abusive users and manage who can access Marketplace Admin."
      actions={canStaff && <button className="vb-button" onClick={() => setAdding(true)}><UserPlus size={17} /> Add staff</button>} />
    {error && <FormAlert error={error} />}
    <div className="vb-admin-filters">
      <input className="vb-admin-search-input" placeholder="Search name or email" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search users" />
      <select value={role} onChange={(e) => setRole(e.target.value)} aria-label="Filter by role"><option value="">All roles</option><option value="buyer">Buyers</option><option value="seller">Sellers</option><option value="admin">Staff</option></select>
    </div>
    <Async resource={res}>{(list) => <DashCard><div className="vb-dash-table-wrap"><table className="vb-dash-table">
      <thead><tr><th>User</th><th>Role</th><th>Orders</th><th>Joined</th><th>Status</th><th><span className="vb-sr-only">Actions</span></th></tr></thead>
      <tbody>{list.map((u) => <tr key={u.id}>
        <td><b>{u.fullName}</b><small className="vb-dash-table-sub"> {u.email}</small></td>
        <td>{u.role === 'admin' ? (canStaff && u.id !== me?.id
          ? <select value={u.staffRole || ''} onChange={(e) => update(u, { staffRole: e.target.value || null })} aria-label={`Staff role for ${u.email}`}>
              {Object.entries(STAFF_ROLE_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}<option value="">Remove staff access</option></select>
          : STAFF_ROLE_LABEL[u.staffRole]) : u.role === 'seller' ? `Seller · ${u.shopName || ''}` : 'Buyer'}</td>
        <td>{u.orderCount}</td><td>{formatDate(u.createdAt)}</td>
        <td><DashBadge status={u.status} label={statusLabel(u.status)} /></td>
        <td>{u.id !== me?.id && (u.role !== 'admin' || canStaff) && <button className="vb-outline-button" onClick={() => update(u, { status: u.status === 'active' ? 'disabled' : 'active' })}>{u.status === 'active' ? 'Disable' : 'Enable'}</button>}</td>
      </tr>)}</tbody></table></div>{!list.length && <DashEmpty title="No users found" description="Try a different search." />}</DashCard>}</Async>
    {adding && <AddStaffModal onClose={() => setAdding(false)} onDone={() => { setAdding(false); res.reload() }} />}
  </>
}
function AddStaffModal({ onClose, onDone }) {
  const [f, setF] = useState({ email: '', fullName: '', staffRole: 'support', password: '' }), [error, setError] = useState(null)
  const errs = fieldErrors(error)
  const confirm = async () => { setError(null); try { await api.admin.addStaff(f); onDone() } catch (e) { setError(e) } }
  const set = (k, v) => setF((x) => ({ ...x, [k]: v }))
  return <ConfirmModal title="Add a staff member" detail="Use a work email. Existing buyer accounts are promoted; new accounts get the temporary password below." confirmLabel="Add staff" onConfirm={confirm} onClose={onClose}>
    <label className="vb-modal-field">Email<input type="email" value={f.email} onChange={(e) => set('email', e.target.value)} /><FieldError message={errs.email} /></label>
    <label className="vb-modal-field">Full name<input value={f.fullName} onChange={(e) => set('fullName', e.target.value)} /><FieldError message={errs.fullName} /></label>
    <label className="vb-modal-field">Role<select value={f.staffRole} onChange={(e) => set('staffRole', e.target.value)}>{Object.entries(STAFF_ROLE_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
    <label className="vb-modal-field">Temporary password<input type="text" value={f.password} onChange={(e) => set('password', e.target.value)} autoComplete="off" /><FieldError message={errs.password} /></label>
    <p className="vb-dash-body-copy">Support: orders, refunds, users. Moderator: sellers, listings, reports. Super Admin: everything, including staff, finance and settings.</p>
    {error && !Object.keys(errs).length && <FormAlert error={error} />}
  </ConfirmModal>
}

// ---------------- Categories ----------------
export function AdminCategories() {
  const res = useResource(() => api.admin.categories(), [])
  const [name, setName] = useState(''), [error, setError] = useState(null)
  const add = async (e) => { e.preventDefault(); setError(null); try { await api.admin.addCategory({ name }); setName(''); res.reload() } catch (err) { setError(err) } }
  const patch = async (c, body) => { setError(null); try { await api.admin.updateCategory(c.slug, body); res.reload() } catch (err) { setError(err) } }
  return <>
    <DashTitle label="MARKETPLACE ADMIN / CATEGORIES" title="Categories" description="What buyers can browse by. Hidden categories keep their products but disappear from navigation and filters." />
    {error && <FormAlert error={error} />}
    <DashCard title="Add a category"><form className="vb-admin-filters" onSubmit={add}><input className="vb-admin-search-input" value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Personalized Gifts" aria-label="Category name" /><button className="vb-button" type="submit" disabled={!name.trim()}><Plus size={16} /> Add</button></form>
      <FieldError message={fieldErrors(error).name} /><p className="vb-dash-body-copy">Food categories are not accepted at launch.</p></DashCard>
    <Async resource={res}>{(list) => <DashCard title={`${list.length} categories`}><div className="vb-dash-table-wrap"><table className="vb-dash-table">
      <thead><tr><th>Order</th><th>Name</th><th>Products</th><th>Visible</th><th><span className="vb-sr-only">Actions</span></th></tr></thead>
      <tbody>{list.map((c, i) => <tr key={c.slug}>
        <td><div className="vb-dash-row-actions"><button className="vb-outline-button" aria-label={`Move ${c.name} up`} disabled={i === 0} onClick={() => patch(c, { position: list[i - 1].position - 1 })}><ArrowUp size={14} /></button><button className="vb-outline-button" aria-label={`Move ${c.name} down`} disabled={i === list.length - 1} onClick={() => patch(c, { position: list[i + 1].position + 1 })}><ArrowDown size={14} /></button></div></td>
        <td><b>{c.name}</b><small className="vb-dash-table-sub"> /{c.slug}</small></td><td>{c.productCount}</td>
        <td><DashBadge status={c.active ? 'active' : 'disabled'} label={c.active ? 'Visible' : 'Hidden'} /></td>
        <td><div className="vb-dash-row-actions"><button className="vb-outline-button" onClick={() => { const n = window.prompt('Rename category', c.name); if (n && n.trim()) patch(c, { name: n.trim() }) }}>Rename</button><button className="vb-outline-button" onClick={() => patch(c, { active: !c.active })}>{c.active ? 'Hide' : 'Show'}</button></div></td>
      </tr>)}</tbody></table></div></DashCard>}</Async>
  </>
}

// ---------------- Finance ----------------
const monthStart = () => { const d = new Date(); return new Date(d.getFullYear(), d.getMonth(), 1).toISOString().slice(0, 10) }
export function AdminFinance() {
  const [range, setRange] = useState({ from: '2026-01-01', to: new Date().toISOString().slice(0, 10) })
  const res = useResource(() => api.admin.finance(range), [range.from, range.to])
  return <>
    <DashTitle label="MARKETPLACE ADMIN / FINANCE" title="Finance" description="Paid orders only. Payouts become payable when a shop order is delivered or picked up." />
    <div className="vb-admin-filters">
      <label>From<input type="date" value={range.from} onChange={(e) => setRange((r) => ({ ...r, from: e.target.value }))} /></label>
      <label>To<input type="date" value={range.to} onChange={(e) => setRange((r) => ({ ...r, to: e.target.value }))} /></label>
      <button className="vb-outline-button" onClick={() => setRange({ from: monthStart(), to: new Date().toISOString().slice(0, 10) })}>This month</button>
    </div>
    <Async resource={res}>{(f) => <>
      <div className="vb-dash-stats">
        <DashStat label="Gross merchandise value" value={formatCents(f.gmvCents)} detail={`${f.orders} ${f.orders === 1 ? 'order' : 'orders'} · items only`} icon={DollarSign} />
        <DashStat label="Platform fees" value={formatCents(f.feesCents)} detail="VoxBazaar revenue" icon={ClipboardList} />
        <DashStat label="Payable to sellers" value={formatCents(f.payableCents)} detail={`${formatCents(f.pendingPayoutCents)} pending delivery`} icon={Store} />
        <DashStat label="Refunds" value={formatCents(f.refundsCents)} detail={`Sales tax collected ${formatCents(f.taxCents)}`} icon={Flag} />
      </div>
      <div className="vb-dash-columns">
        <DashCard title="By month">{f.byMonth.length ? <div className="vb-bars">{f.byMonth.map((m) => { const max = Math.max(...f.byMonth.map((x) => x.salesCents)) || 1; return <div key={m.month} className="vb-bar-row"><span>{m.month}</span><div className="vb-bar-track"><div className="vb-bar-fill" style={{ width: `${Math.max(2, (m.salesCents / max) * 100)}%` }} /></div><b>{formatCents(m.salesCents)}</b></div> })}</div> : <DashEmpty title="No sales in this range" description="Change the dates above." />}</DashCard>
        <DashCard title="By shop"><div className="vb-dash-table-wrap"><table className="vb-dash-table"><thead><tr><th>Shop</th><th>Orders</th><th>Sales</th><th>Fees</th><th>Payout</th></tr></thead>
          <tbody>{f.byShop.map((x) => <tr key={x.shopId}><td>{x.name}</td><td>{x.orders}</td><td>{formatCents(x.salesCents)}</td><td>{formatCents(x.feesCents)}</td><td>{formatCents(x.payoutCents)}</td></tr>)}</tbody></table></div></DashCard>
      </div>
    </>}</Async>
  </>
}

// ---------------- Settings ----------------
export function AdminSettings() {
  const res = useResource(() => api.admin.settings(), [])
  return <Async resource={res}>{(st) => <SettingsForm initial={st} />}</Async>
}
function SettingsForm({ initial }) {
  const [f, setF] = useState({ fee: String(+(initial.platformFeeRate * 100).toFixed(2)), quota: String(initial.foundingQuota), banner: initial.homeBanner, featuredProducts: initial.featuredProductIds.join(', ') })
  const [state, setState] = useState({ busy: false, error: null, saved: false })
  const errs = fieldErrors(state.error)
  const setB = (k, v) => setF((x) => ({ ...x, banner: { ...x.banner, [k]: v } }))
  const save = async (e) => {
    e.preventDefault(); setState({ busy: true, error: null, saved: false })
    try {
      await api.admin.saveSettings({ platformFeeRate: Number(f.fee) / 100, foundingQuota: Number.parseInt(f.quota, 10), homeBanner: f.banner, featuredProductIds: f.featuredProducts.split(',').map((x) => x.trim()).filter(Boolean) })
      setState({ busy: false, error: null, saved: true })
    } catch (error) { setState({ busy: false, error, saved: false }) }
  }
  return <>
    <DashTitle label="MARKETPLACE ADMIN / SETTINGS" title="Marketplace settings" description="Changes apply to new orders and sign-ups immediately." />
    {state.saved && <DashNotice tone="success">Settings saved.</DashNotice>}
    {state.error && !Object.keys(errs).length && <FormAlert error={state.error} />}
    <form className="vb-dash-form" onSubmit={save} noValidate>
      <DashCard title="Fees & programs">
        <div className="vb-dash-form-columns">
          <label>Platform fee (% of item price)<input inputMode="decimal" value={f.fee} onChange={(e) => setF((x) => ({ ...x, fee: e.target.value }))} /><FieldError message={errs.platformFeeRate} /></label>
          <label>Founding Makers quota<input inputMode="numeric" value={f.quota} onChange={(e) => setF((x) => ({ ...x, quota: e.target.value }))} /><FieldError message={errs.foundingQuota} /></label>
        </div>
        <p className="vb-dash-body-copy">Existing orders keep the fee they were placed with.</p>
      </DashCard>
      <DashCard title="Home page banner">
        <label className="vb-check-row"><input type="checkbox" checked={!!f.banner.enabled} onChange={(e) => setB('enabled', e.target.checked)} /> Show a banner at the top of the home page</label>
        <div className="vb-dash-form-columns">
          <label>Title<input value={f.banner.title} maxLength={80} onChange={(e) => setB('title', e.target.value)} placeholder="Holiday Market is open" /></label>
          <label>Text<input value={f.banner.body} maxLength={140} onChange={(e) => setB('body', e.target.value)} placeholder="Gifts from makers near you" /></label>
          <label>Link text<input value={f.banner.linkText} maxLength={30} onChange={(e) => setB('linkText', e.target.value)} placeholder="Shop gifts" /></label>
          <label>Link (path)<input value={f.banner.linkUrl} onChange={(e) => setB('linkUrl', e.target.value)} placeholder="/products?tags=personalized" /></label>
        </div>
      </DashCard>
      <DashCard title="Featured on home">
        <p className="vb-dash-body-copy">Feature shops from <a href={href('/admin/sellers')}>Sellers</a> (“Feature on home”). For products, paste product IDs (from Listings), comma-separated; leave empty to show newest arrivals.</p>
        <label>Featured product IDs<input value={f.featuredProducts} onChange={(e) => setF((x) => ({ ...x, featuredProducts: e.target.value }))} placeholder="prd_001, prd_014" /></label>
      </DashCard>
      <div className="vb-dash-form-actions"><button className="vb-button" type="submit" disabled={state.busy}>{state.busy ? 'Saving…' : 'Save settings'}</button></div>
    </form>
  </>
}
