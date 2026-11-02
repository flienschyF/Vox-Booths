'use client'
import { useEffect, useState } from 'react'
import { AlertTriangle, BadgeCheck, CheckCircle2, ClipboardList, CreditCard, DollarSign, ExternalLink, ImagePlus, MessageCircle, Package, Plus, Store, Trash2, Truck, Upload } from 'lucide-react'
import { api } from '../api'
import { useResource, fieldErrors } from '../lib/useResource'
import { DashBadge, DashCard, DashEmpty, DashNotice, DashStat, DashTitle, ConfirmModal } from '../dashboard/DashboardShell'
import { Async, FieldError, FormAlert, statusLabel } from '../components/ui'
import { Media } from '../components/Cards'
import { Threads } from '../views/Account'
import { Stars } from '../components/Reviews'
import { centsToDollars, dollarsToCents, formatCents, formatDate, processingLabel, slugify } from '../lib/format'
import { href, navigate } from '../lib/router'
import { US_STATES } from '@voxbazaar/shared'

// Overview lives in ./Overview.tsx.

// Products and the product editor live in ./Products.tsx.

// ---------------- Booth (storefront) ----------------
export function SellerBooth() {
  const res = useResource(() => api.seller.shop(), [])
  return <Async resource={res}>{(shop) => <BoothForm shop={shop} />}</Async>
}
function BoothForm({ shop }) {
  const [f, setF] = useState({ ...shop, returns: shop.policies?.returns || '' })
  const [state, setState] = useState({ busy: false, error: null, saved: false })
  const set = (k, v) => setF((x) => ({ ...x, [k]: v }))
  const errs = fieldErrors(state.error)
  const upload = async (file, k) => { try { const { url } = await api.media.upload(file); set(k, url) } catch (e) { setState((s) => ({ ...s, error: e })) } }
  const submit = async (e) => {
    e.preventDefault(); setState({ busy: true, error: null, saved: false })
    try { const s = await api.seller.updateShop({ ...f, policies: { ...shop.policies, returns: f.returns } }); setF({ ...s, returns: s.policies?.returns || '' }); setState({ busy: false, error: null, saved: true }) }
    catch (error) { setState({ busy: false, error, saved: false }) }
  }
  const text = (k, label, props = {}) => <label>{label}<input value={f[k] || ''} onChange={(e) => set(k, e.target.value)} aria-invalid={!!errs[k]} {...props} /><FieldError message={errs[k]} /></label>
  return <div className="vb-bpv-editor">
    <DashTitle label="MY SHOP / MY BOOTH" title="Personalize your booth" description="Your branded storefront: name, story, look and policies." actions={<a className="vb-outline-button" href={href('/shop/' + shop.slug)}><ExternalLink size={16} /> View booth</a>} />
    {state.saved && <div className="vb-bpv-feedback success" role="status"><CheckCircle2 size={17} /> Booth saved. <a href={href('/shop/' + f.slug)}>View your booth</a></div>}
    {state.error && <FormAlert error={state.error} />}
    <div className="vb-bpv-editor-grid">
      <form className="vb-bpv-form" onSubmit={submit} noValidate>
        <section className="vb-bpv-fields"><h2>Identity</h2>
          {text('name', 'Shop name', { maxLength: 80 })}
          <label>Booth URL<input value={f.slug} onChange={(e) => set('slug', e.target.value)} aria-invalid={!!errs.slug} /><small>voxbazaar.com/shop/{slugify(f.slug) || 'your-shop'}</small><FieldError message={errs.slug} /></label>
          {text('tagline', 'Tagline', { maxLength: 110, placeholder: 'Wheel-thrown stoneware for everyday rituals.' })}
          {text('category', 'What you make', { maxLength: 60 })}
          <div className="vb-two">
            <label>Logo<div className="vb-upload-inline">{f.logo && <img src={f.logo} alt="" />}<label className="vb-outline-button"><Upload size={15} /> Upload<input type="file" accept="image/*" className="vb-sr-only" onChange={(e) => e.target.files[0] && upload(e.target.files[0], 'logo')} /></label></div></label>
            <label>Cover photo<div className="vb-upload-inline">{f.cover && <img src={f.cover} alt="" />}<label className="vb-outline-button"><Upload size={15} /> Upload<input type="file" accept="image/*" className="vb-sr-only" onChange={(e) => e.target.files[0] && upload(e.target.files[0], 'cover')} /></label></div></label>
          </div>
          <label>Brand color <span className="vb-bpv-color"><input type="color" value={f.brandColor || '#1B63E0'} onChange={(e) => set('brandColor', e.target.value)} /><code>{f.brandColor}</code></span></label>
        </section>
        <section className="vb-bpv-fields"><h2>Story & location</h2>
          <label>About the maker<textarea rows={6} maxLength={1400} value={f.story || ''} onChange={(e) => set('story', e.target.value)} placeholder="Tell buyers about your craft, materials and inspiration." /></label>
          <div className="vb-two">{text('city', 'City')}<label>State<select value={f.state} onChange={(e) => set('state', e.target.value)}>{Object.entries(US_STATES).map(([c, n]) => <option key={c} value={c}>{n}</option>)}</select></label></div>
          <small className="vb-bpv-hint">Only your city and state are shown publicly. Never enter a home street address here.</small>
          {text('instagram', 'Instagram URL', { type: 'url', placeholder: 'https://instagram.com/yourshop' })}
          {text('website', 'Website', { type: 'url', placeholder: 'https://yourshop.com' })}
        </section>
        <section className="vb-bpv-fields"><h2>Policies</h2>
          <label>Return policy<textarea rows={3} value={f.returns} onChange={(e) => set('returns', e.target.value)} /></label>
          <p className="vb-bpv-hint">Shipping rates and pickup are set in <a href={href('/studio/shipping')}>Shipping</a>. Marketplace minimum standards (Buyer Promise) always apply.</p>
        </section>
        <div className="vb-bpv-save"><button type="submit" className="vb-button" disabled={state.busy}><CheckCircle2 size={17} /> {state.busy ? 'Saving…' : 'Save booth'}</button></div>
      </form>
      <aside className="vb-bpv-editor-aside" aria-label="Booth preview">
        <div className="vb-bpv-editor-preview" style={{ '--vb-bpv-accent': f.brandColor }}>
          <div className="vb-bpv-preview-cover"><Media src={f.cover} alt="Cover preview" /></div>
          <div className="vb-bpv-preview-brand">{f.logo ? <img className="vb-bpv-avatar" src={f.logo} alt="" /> : <span className="vb-bpv-avatar vb-bpv-avatar-initial">{(f.name || 'V')[0]}</span>}
            <span className="vb-bpv-kicker">YOUR BOOTH</span><h3>{f.name || 'Your shop name'}</h3><p>{f.tagline || 'Your tagline'}</p><small>{f.city}, {f.state}</small></div>
        </div>
      </aside>
    </div>
  </div>
}

// Orders live in ./Orders.tsx.

// ---------------- Shipping ----------------
export function SellerShipping() {
  const res = useResource(() => api.seller.shipping(), [])
  return <Async resource={res}>{(s) => <ShippingForm initial={s} />}</Async>
}
function ShippingForm({ initial }) {
  const [f, setF] = useState({ flat: centsToDollars(initial.flatRateCents), freeOn: initial.freeOverCents != null, freeOver: initial.freeOverCents != null ? centsToDollars(initial.freeOverCents) : '50.00', pickup: initial.pickup, min: initial.processingDays[0], max: initial.processingDays[1] })
  const [state, setState] = useState({ busy: false, error: null, saved: false })
  const set = (k, v) => setF((x) => ({ ...x, [k]: v }))
  const errs = fieldErrors(state.error)
  const submit = async (e) => {
    e.preventDefault(); setState({ busy: true, error: null, saved: false })
    try { await api.seller.updateShipping({ flatRateCents: dollarsToCents(f.flat), freeOverCents: f.freeOn ? dollarsToCents(f.freeOver) : null, pickup: f.pickup, processingDays: [Number(f.min), Number(f.max)] }); setState({ busy: false, error: null, saved: true }) }
    catch (error) { setState({ busy: false, error, saved: false }) }
  }
  return <>
    <DashTitle label="MY SHOP / SHIPPING" title="Shipping & pickup" description="Rates are charged once per order from your shop, no matter what else the buyer has in their bag." />
    {state.saved && <DashNotice tone="success">Shipping settings saved.</DashNotice>}
    {state.error && !Object.keys(errs).length && <FormAlert error={state.error} />}
    <DashCard title="Shipping profile"><form className="vb-dash-form" onSubmit={submit} noValidate>
      <div className="vb-dash-form-columns">
        <label>Ready to ship in (min business days)<input inputMode="numeric" value={f.min} onChange={(e) => set('min', e.target.value)} /></label>
        <label>Ready to ship in (max business days)<input inputMode="numeric" value={f.max} onChange={(e) => set('max', e.target.value)} /></label>
      </div><FieldError message={errs.processingDays} />
      <label>Flat shipping rate per order (USD)<input inputMode="decimal" value={f.flat} onChange={(e) => set('flat', e.target.value)} /><FieldError message={errs.flatRateCents} /></label>
      <label className="vb-check-row"><input type="checkbox" checked={f.freeOn} onChange={(e) => set('freeOn', e.target.checked)} /> Offer free shipping over an order amount</label>
      {f.freeOn && <label>Free shipping on orders over (USD)<input inputMode="decimal" value={f.freeOver} onChange={(e) => set('freeOver', e.target.value)} /><FieldError message={errs.freeOverCents} /></label>}
      <label className="vb-check-row"><input type="checkbox" checked={f.pickup} onChange={(e) => set('pickup', e.target.checked)} /> Offer free local pickup (you’ll message buyers a time and place)</label>
      <p className="vb-dash-body-copy">Real-time USPS, UPS and FedEx rates and printable labels arrive with the Shippo integration; until then your flat rate is used at checkout.</p>
      <div className="vb-dash-form-actions"><button className="vb-button" type="submit" disabled={state.busy}>{state.busy ? 'Saving…' : 'Save shipping'}</button></div>
    </form></DashCard>
  </>
}

// ---------------- Payouts ----------------
export function SellerPayouts() {
  const res = useResource(() => api.seller.payouts(), [])
  const [busy, setBusy] = useState(false), [error, setError] = useState(null)
  const connect = async () => { setBusy(true); setError(null); try { const { url } = await api.seller.startPayoutOnboarding(); if (url) window.location.href = url; else res.reload() } catch (e) { setError(e) } finally { setBusy(false) } }
  return <>
    <DashTitle label="MY SHOP / PAYOUTS" title="Payouts" description="Buyers pay VoxBazaar once at checkout. Your share of every order is transferred to your bank through Stripe Connect." />
    {error && <FormAlert error={error} />}
    <Async resource={res}>{(p) => <>
      {p.status !== 'active' ? <DashCard title="Connect your bank account"><div className="vb-commerce-provider"><CreditCard size={27} /><div><h3>Stripe Connect</h3><p>Stripe verifies your identity and bank account securely. VoxBazaar never sees your bank details.</p></div><DashBadge status={p.status} label={statusLabel(p.status)} /></div>
        <button className="vb-button" onClick={connect} disabled={busy}>{busy ? 'Opening Stripe…' : 'Set up payouts with Stripe'}</button></DashCard>
        : <DashNotice tone="success">Payouts are active. Earnings become available after each order is delivered or picked up.</DashNotice>}
      <div className="vb-dash-stats vb-dash-stats-3">
        <DashStat label="Available" value={formatCents(p.availableCents)} detail="Delivered orders" icon={DollarSign} />
        <DashStat label="Pending" value={formatCents(p.pendingCents)} detail="Not yet delivered" icon={Truck} />
        <DashStat label="Platform fee" value={`${Math.round(p.feeRate * 100)}%`} detail="Of item price, per sale" icon={Store} />
      </div>
      <DashCard title="Earnings by order">{p.orders.length ? <div className="vb-dash-table-wrap"><table className="vb-dash-table"><thead><tr><th>Order</th><th>Items</th><th>Shipping</th><th>Platform fee</th><th>You earn</th><th>Status</th></tr></thead>
        <tbody>{p.orders.map((o) => <tr key={o.id}><td>{o.id}</td><td>{formatCents(o.subtotalCents)}</td><td>{formatCents(o.shippingCents)}</td><td>−{formatCents(o.platformFeeCents)}</td><td><b>{formatCents(o.payoutCents)}</b></td><td><DashBadge status={o.status} label={statusLabel(o.status)} /></td></tr>)}</tbody></table></div>
        : <DashEmpty title="No earnings yet" description="Your first sale will show up here." />}</DashCard>
    </>}</Async>
  </>
}

// ---------------- Verification (INFORM Consumers Act) ----------------
export function SellerVerification() {
  const res = useResource(() => api.seller.verification(), [])
  return <Async resource={res}>{(v) => <VerificationForm initial={v} />}</Async>
}
function VerificationForm({ initial }) {
  const [v, setV] = useState(initial)
  const [f, setF] = useState({ businessType: initial.businessType || 'individual', legalName: initial.legalName || '', businessName: initial.businessName || '', phone: initial.phone || '', addressLine1: '', city: '', state: '', zip: '', homeBased: initial.homeBased ?? true, agreement: false })
  const [state, setState] = useState({ busy: false, error: null })
  const set = (k, val) => setF((x) => ({ ...x, [k]: val }))
  const errs = fieldErrors(state.error)
  const submit = async (e) => { e.preventDefault(); setState({ busy: true, error: null }); try { setV(await api.seller.submitVerification(f)); setState({ busy: false, error: null }) } catch (error) { setState({ busy: false, error }) } }
  return <>
    <DashTitle label="MY SHOP / VERIFICATION" title="Seller verification" description="We verify every seller before payouts, and collect the information required for high-volume sellers under the INFORM Consumers Act." />
    <div className="vb-verify-status"><BadgeCheck size={20} /> Status: <DashBadge status={v.status} label={statusLabel(v.status)} />{v.submittedAt && <small>Submitted {formatDate(v.submittedAt)}</small>}</div>
    {v.status === 'verified' ? <DashNotice tone="success">Your shop is verified. You’ll be asked to confirm these details once a year.</DashNotice> :
      v.status === 'submitted' ? <DashNotice>Thanks. Our team is reviewing your details, usually within 2 business days.</DashNotice> :
      <DashCard title="Business details"><form className="vb-dash-form" onSubmit={submit} noValidate>
        {state.error && !Object.keys(errs).length && <FormAlert error={state.error} />}
        <fieldset className="vb-radio-row"><legend>I sell as</legend>
          <label><input type="radio" checked={f.businessType === 'individual'} onChange={() => set('businessType', 'individual')} /> An individual / sole proprietor</label>
          <label><input type="radio" checked={f.businessType === 'business'} onChange={() => set('businessType', 'business')} /> A registered business</label>
        </fieldset>
        <label>Legal name<input value={f.legalName} onChange={(e) => set('legalName', e.target.value)} autoComplete="name" /><FieldError message={errs.legalName} /></label>
        {f.businessType === 'business' && <label>Registered business name<input value={f.businessName} onChange={(e) => set('businessName', e.target.value)} /></label>}
        <label>Phone<input type="tel" value={f.phone} onChange={(e) => set('phone', e.target.value)} autoComplete="tel" /><FieldError message={errs.phone} /></label>
        <label>Business address<input value={f.addressLine1} onChange={(e) => set('addressLine1', e.target.value)} autoComplete="street-address" /></label>
        <div className="vb-dash-form-columns">
          <label>City<input value={f.city} onChange={(e) => set('city', e.target.value)} /></label>
          <label>State<select value={f.state} onChange={(e) => set('state', e.target.value)}><option value="">Select</option>{Object.entries(US_STATES).map(([c, n]) => <option key={c} value={c}>{n}</option>)}</select></label>
          <label>ZIP<input inputMode="numeric" value={f.zip} onChange={(e) => set('zip', e.target.value)} /></label>
        </div><FieldError message={errs.address} />
        <label className="vb-check-row"><input type="checkbox" checked={f.homeBased} onChange={(e) => set('homeBased', e.target.checked)} /> This is my home address. Keep it private (only city and state are shown on my booth).</label>
        <p className="vb-dash-body-copy">Tax ID and bank details are collected securely by Stripe during payout setup, not here.</p>
        <label className="vb-check-row"><input type="checkbox" checked={f.agreement} onChange={(e) => set('agreement', e.target.checked)} /> I confirm these details are accurate and accept the <a href={href('/help/seller-policy')}>Seller Policy</a>.</label><FieldError message={errs.agreement} />
        <div className="vb-dash-form-actions"><button className="vb-button" type="submit" disabled={state.busy}>{state.busy ? 'Submitting…' : 'Submit for verification'}</button></div>
      </form></DashCard>}
  </>
}

export function SellerMessages() {
  return <><DashTitle label="MY SHOP / MESSAGES" title="Messages" description="Questions from buyers, before and after they order. Aim to reply within 2 business days." /><Threads seller /></>
}

export function SellerReviews() {
  const res = useResource(() => api.seller.reviews(), [])
  const [drafts, setDrafts] = useState({}), [error, setError] = useState(null)
  const reply = async (r) => { setError(null); try { const u = await api.seller.replyReview(r.id, drafts[r.id] || ''); res.setData((l) => l.map((x) => (x.id === u.id ? { ...x, ...u } : x))) } catch (e) { setError(e) } }
  return <>
    <DashTitle label="MY SHOP / REVIEWS" title="Reviews" description="Reviews come only from buyers who received their order. You can reply once, publicly." />
    {error && <FormAlert error={error} />}
    <Async resource={res}>{(list) => list.length ? <div className="vb-admin-list">{list.map((r) => <article key={r.id} className="vb-dash-panel">
      <div className="vb-review-head"><Stars value={r.rating} label={false} /><b>{r.authorName}</b><small>{formatDate(r.createdAt)} · {r.productTitle}</small></div>
      {r.body && <p className="vb-dash-body-copy">{r.body}</p>}
      {r.reply ? <div className="vb-review-reply"><b>Your reply</b><p>{r.reply}</p></div>
        : <div className="vb-thread-reply"><label className="vb-sr-only" htmlFor={'rr-' + r.id}>Reply</label><textarea id={'rr-' + r.id} rows={2} maxLength={1000} value={drafts[r.id] || ''} onChange={(e) => setDrafts((d) => ({ ...d, [r.id]: e.target.value }))} placeholder="Thank the buyer or answer their feedback" /><button className="vb-button" onClick={() => reply(r)} disabled={!(drafts[r.id] || '').trim()}>Reply</button></div>}
    </article>)}</div> : <DashCard><DashEmpty title="No reviews yet" description="Buyers can review items after delivery or pickup." /></DashCard>}</Async>
  </>
}
