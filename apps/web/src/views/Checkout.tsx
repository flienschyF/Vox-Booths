'use client'
import { useEffect, useRef, useState, type FormEvent, type InputHTMLAttributes } from 'react'
import { ArrowLeft, CheckCircle2, CreditCard, Lock, MapPin, ShieldCheck, Star, Truck } from 'lucide-react'
import { US_STATES } from '@voxbazaar/shared'
import { api } from '../api'
import { config } from '../config'
import { PageIntro } from '../components/Layout'
import { EmptyState, ErrorState, FieldError, FormAlert, LoadingBlock, statusLabel } from '../components/ui'
import { CHECKOUT_ERRORS, explainError } from '../lib/apiErrors'
import { StarInput } from '../components/Reviews'
import { useCart } from '../state/cart'
import { useSession } from '../state/session'
import { useQuote } from './Cart'
import { useResource, fieldErrors } from '../lib/useResource'
import { formatCents, formatDate, processingLabel } from '../lib/format'
import { loadStripe } from '../lib/stripe'
import { href, navigate } from '../lib/router'

const LAST_ORDER = 'voxbazaar-last-order'
const rememberOrder = (id: string, key: string) => { try { sessionStorage.setItem(LAST_ORDER, JSON.stringify({ id, key })) } catch {} }
const recallKey = (id: string): string | null => { try { const o = JSON.parse(sessionStorage.getItem(LAST_ORDER) || 'null'); return o?.id === id ? o.key : null } catch { return null } }

type Form = { email: string; fullName: string; phone: string; line1: string; line2: string; city: string; state: string; zip: string }

/** Stripe Payment Element: cards, Apple Pay, Google Pay and Link in one form. */
function PaymentStep({ order, clientSecret, accessKey, contact }: { order: any; clientSecret: string; accessKey: string; contact: { email: string; fullName: string } }) {
  const ref = useRef<HTMLDivElement>(null)
  const stripeRef = useRef<{ stripe: any; elements: any } | null>(null)
  const [state, setState] = useState({ ready: false, busy: false, error: '' })
  useEffect(() => {
    let el: any
    loadStripe().then((stripe) => {
      const elements = stripe.elements({ clientSecret, appearance: { theme: 'stripe', variables: { colorPrimary: '#1B63E0', fontFamily: 'Inter, system-ui, sans-serif', borderRadius: '10px' } } })
      el = elements.create('payment', { layout: 'tabs', defaultValues: { billingDetails: { name: contact.fullName, email: contact.email } } })
      el.mount(ref.current)
      el.on('ready', () => setState((s) => ({ ...s, ready: true })))
      stripeRef.current = { stripe, elements }
    }).catch((e: Error) => setState((s) => ({ ...s, error: e.message })))
    return () => el?.destroy()
  }, [clientSecret])
  const pay = async () => {
    setState((s) => ({ ...s, busy: true, error: '' }))
    const { stripe, elements } = stripeRef.current!
    const returnUrl = `${window.location.origin}/orders/${encodeURIComponent(order.id)}?placed=1&key=${encodeURIComponent(accessKey)}`
    const result = await stripe.confirmPayment({ elements, confirmParams: { return_url: returnUrl }, redirect: 'if_required' })
    if (result.error) return setState((s) => ({ ...s, busy: false, error: result.error.message }))
    navigate(`/orders/${encodeURIComponent(order.id)}?placed=1&key=${encodeURIComponent(accessKey)}`)
  }
  return <section className="vb-commerce-card vb-commerce-form">
    <h2><CreditCard size={21} /> Payment</h2>
    <p className="vb-commerce-muted">Order <b>{order.id}</b> is reserved. Complete payment to send it to the makers.</p>
    <div ref={ref} className="vb-payment-element" />
    {state.error && <FormAlert error={{ message: state.error }} />}
    <button type="button" className="vb-button vb-commerce-full" onClick={pay} disabled={!state.ready || state.busy}><Lock size={16} /> {state.busy ? 'Processing…' : `Pay ${formatCents(order.totalCents)}`}</button>
    <p className="vb-secure-note"><Lock size={14} /> Payments are processed securely by Stripe. VoxBazaar never sees or stores your card number.</p>
  </section>
}

export function CheckoutPage() {
  const cart = useCart()
  const { user } = useSession()
  const [form, setForm] = useState<Form>({ email: '', fullName: '', phone: '', line1: '', line2: '', city: '', state: '', zip: '' })
  const [status, setStatus] = useState<{ busy: boolean; error: any }>({ busy: false, error: null })
  const [pending, setPending] = useState<{ order: any; clientSecret: string; accessKey: string } | null>(null)
  const { quote, error, loading } = useQuote({ state: form.state, zip: form.zip })
  const set = (k: keyof Form, v: string) => setForm((f) => ({ ...f, [k]: v }))
  const errs = fieldErrors(status.error)
  useEffect(() => { if (user) setForm((f) => ({ ...f, email: f.email || user.email, fullName: f.fullName || user.fullName })) }, [user])

  if (pending) return <div className="vb-container vb-page vb-commerce-page vb-checkout-pay">
    <PageIntro title="Payment" description={`${pending.order.vendorOrders.length} ${pending.order.vendorOrders.length === 1 ? 'maker' : 'makers'} · ${formatCents(pending.order.totalCents)}`} />
    <PaymentStep {...pending} contact={{ email: form.email, fullName: form.fullName }} />
  </div>
  if (!cart.ready) return <div className="vb-container vb-page"><LoadingBlock label="Preparing checkout…" /></div>
  if (!cart.items.length) return <div className="vb-container vb-page"><EmptyState title="Your bag is empty" body="Add something you love, then come back to check out." action={<a className="vb-button" href={href('/products')}>Shop All</a>} /></div>
  if (loading && !quote) return <div className="vb-container vb-page"><LoadingBlock label="Preparing checkout…" /></div>
  if (error) return <div className="vb-container vb-page"><ErrorState error={error} /></div>
  if (quote.errors.length) return <div className="vb-container vb-page"><EmptyState title="Some items need attention" body={quote.errors[0].message} action={<a className="vb-button" href={href('/cart')}>Review your bag</a>} /></div>

  const needsAddress = quote.shops.some((s: any) => s.delivery === 'ship')
  const submit = async (e: FormEvent) => {
    e.preventDefault()
    setStatus({ busy: true, error: null })
    try {
      const { order, accessKey, payment } = await api.orders.create({
        items: cart.payload, delivery: cart.delivery,
        contact: { email: form.email, fullName: form.fullName, phone: form.phone },
        address: needsAddress ? { line1: form.line1, line2: form.line2, city: form.city, state: form.state, zip: form.zip } : { state: form.state, zip: form.zip },
      })
      rememberOrder(order.id, accessKey)
      cart.clear()
      if (payment?.clientSecret) { setPending({ order, clientSecret: payment.clientSecret, accessKey }); setStatus({ busy: false, error: null }); window.scrollTo({ top: 0 }); return }
      navigate(`/orders/${encodeURIComponent(order.id)}?placed=1&key=${encodeURIComponent(accessKey)}`)
    } catch (err) {
      setStatus({ busy: false, error: explainError(err, CHECKOUT_ERRORS) })
      setTimeout(() => document.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus(), 50)
    }
  }
  const input = (k: keyof Form, label: string, props: InputHTMLAttributes<HTMLInputElement> & { wide?: boolean } = {}) => {
    const { wide, ...rest } = props
    return <label className={wide ? 'wide' : ''}>{label}<input value={form[k]} onChange={(e) => set(k, e.target.value)} aria-invalid={!!errs[k]} {...rest} /><FieldError message={errs[k]} /></label>
  }

  return <div className="vb-container vb-page vb-commerce-page">
    <a className="vb-commerce-back vb-back-top" href={href('/cart')}><ArrowLeft size={15} /> Back to bag</a>
    <PageIntro title="Checkout" description="One payment. Each maker receives their own order and ships it separately." />
    {status.error && !Object.keys(errs).length && <FormAlert error={status.error} />}
    {Object.keys(errs).length > 0 && <FormAlert error={{ message: 'Please check the highlighted fields.' }} />}
    <form className="vb-commerce-columns" onSubmit={submit} noValidate>
      <div className="vb-checkout-main">
        <section className="vb-commerce-card vb-commerce-form">
          <h2>Contact</h2>
          <div className="vb-commerce-form-grid">
            {input('email', 'Email', { type: 'email', autoComplete: 'email', required: true, wide: true })}
            {input('fullName', 'Full name', { autoComplete: 'name', required: true })}
            {input('phone', 'Phone (optional, for delivery updates)', { type: 'tel', autoComplete: 'tel' })}
          </div>
          {!user && <p className="vb-commerce-muted">Checking out as a guest. <a href={href('/login?next=/checkout')}>Sign in</a> to track orders in your account.</p>}
        </section>

        <section className="vb-commerce-card vb-commerce-form">
          <h2>{needsAddress ? 'Shipping address' : 'Billing location'}</h2>
          {!needsAddress && <p className="vb-commerce-muted">All items are local pickup. We only need your state and ZIP to calculate sales tax.</p>}
          <div className="vb-commerce-form-grid">
            {needsAddress && input('line1', 'Street address', { autoComplete: 'address-line1', required: true, wide: true })}
            {needsAddress && input('line2', 'Apartment, suite (optional)', { autoComplete: 'address-line2', wide: true })}
            {needsAddress && input('city', 'City', { autoComplete: 'address-level2', required: true })}
            <label>State<select value={form.state} onChange={(e) => set('state', e.target.value)} autoComplete="address-level1" aria-invalid={!!errs.state}><option value="">Select a state</option>{Object.entries(US_STATES as Record<string, string>).map(([c, n]) => <option key={c} value={c}>{n}</option>)}</select><FieldError message={errs.state} /></label>
            {input('zip', 'ZIP code', { inputMode: 'numeric', autoComplete: 'postal-code', maxLength: 10, required: true })}
          </div>
          <p className="vb-commerce-muted">VoxBazaar currently delivers within the United States.</p>
        </section>

        <section className="vb-commerce-card">
          <h2>Delivery</h2>
          {quote.shops.map((g: any) => { const n = g.items.reduce((a: number, l: any) => a + l.quantity, 0); return <div className="vb-commerce-shipping-option" key={g.shopId}>{g.delivery === 'pickup' ? <MapPin size={21} /> : <Truck size={21} />}
            <div><b>{g.shop.name} · {n} {n === 1 ? 'item' : 'items'}</b>
              <small>{g.delivery === 'pickup' ? `Local pickup in ${g.shop.city}, ${g.shop.state}. The maker will message you a pickup time.` : `Ships from ${g.shop.city}, ${g.shop.state} · ready in ${processingLabel(g.processingDays)} · ${g.shippingCents ? formatCents(g.shippingCents) : 'Free shipping'}`}</small></div>
            <a href={href('/cart')}>Change</a></div> })}
        </section>

        <section className="vb-commerce-card vb-commerce-form">
          <h2><CreditCard size={21} /> Payment</h2>
          <p className="vb-commerce-muted">{config.stripePublishableKey ? 'Pay by card, Apple Pay or Google Pay on the next step.' : 'Payments are not enabled in this environment: orders are recorded without charging.'}</p>
          <p className="vb-secure-note"><Lock size={14} /> Payments are processed securely by Stripe. VoxBazaar never sees or stores your card number.</p>
        </section>
      </div>

      <aside>
        <div className="vb-commerce-summary">
          <h3>Order summary</h3>
          {quote.shops.map((g: any) => <div className="vb-commerce-summary-line" key={g.shopId}><span>{g.shop.name}</span><b>{formatCents(g.subtotalCents + g.shippingCents)}</b></div>)}
          <div className="vb-commerce-summary-line vb-line-top"><span>Items</span><b>{formatCents(quote.itemsCents)}</b></div>
          <div className="vb-commerce-summary-line"><span>Shipping</span><b>{quote.shippingCents ? formatCents(quote.shippingCents) : 'Free'}</b></div>
          <div className="vb-commerce-summary-line"><span>Sales tax{quote.taxRegion ? ` (${quote.taxRegion})` : ''}</span><b>{quote.taxEstimated ? 'Enter your state' : formatCents(quote.taxCents)}</b></div>
          <div className="vb-commerce-total"><span>Total</span><strong>{formatCents(quote.totalCents)}</strong></div>
          <small>Sales tax is collected by VoxBazaar as the marketplace facilitator where required.</small>
        </div>
        <button className="vb-button vb-commerce-full" type="submit" disabled={status.busy || loading}><Lock size={16} /> {status.busy ? 'Placing order…' : config.stripePublishableKey ? `Continue to payment · ${formatCents(quote.totalCents)}` : `Place order · ${formatCents(quote.totalCents)}`}</button>
        <p className="vb-secure-note"><ShieldCheck size={14} /> Covered by the <a href={href('/help/buyer-promise')}>VoxBazaar Buyer Promise</a>.</p>
      </aside>
    </form>
  </div>
}

function ReviewForm({ vo, item, accessKey, onDone }: { order: any; vo: any; item: any; accessKey: string | null; onDone: () => void }) {
  const [rating, setRating] = useState(0), [body, setBody] = useState(''), [error, setError] = useState<any>(null), [busy, setBusy] = useState(false)
  const submit = async (e: FormEvent) => {
    e.preventDefault(); setBusy(true); setError(null)
    try { await api.reviews.create({ vendorOrderId: vo.id, productId: item.productId, rating, body, key: accessKey }); onDone() } catch (err) { setError(err) } finally { setBusy(false) }
  }
  return <form className="vb-review-form" onSubmit={submit}>
    <b>Review {item.title}</b>
    <StarInput value={rating} onChange={setRating} />
    <FieldError message={fieldErrors(error).rating} />
    <label className="vb-sr-only" htmlFor={'rv-' + vo.id + item.productId}>Your review</label>
    <textarea id={'rv-' + vo.id + item.productId} rows={3} maxLength={2000} value={body} onChange={(e) => setBody(e.target.value)} placeholder="What did you love? How was the quality, packaging, communication?" />
    {error && !fieldErrors(error).rating && <FormAlert error={error} />}
    <button className="vb-outline-button" type="submit" disabled={busy || !rating}>{busy ? 'Posting…' : 'Post review'}</button>
  </form>
}

export function OrderPage({ id, params }: { id: string; params: URLSearchParams }) {
  const key = params.get('key') || recallKey(id)
  const res = useResource<any>(() => api.orders.get(id, key || undefined), [id, key])
  const placed = params.get('placed') === '1'
  if (res.loading && !res.data) return <div className="vb-container vb-page"><LoadingBlock label="Loading your order…" /></div>
  if (res.error) return <div className="vb-container vb-page"><ErrorState error={res.error} title={res.error.status === 403 ? 'Sign in to see this order' : undefined} /></div>
  const o = res.data
  const awaitingPayment = o.payment?.status === 'requires_payment'
  return <div className="vb-container vb-page vb-commerce-page vb-order-page">
    {placed && !awaitingPayment && <div className="vb-commerce-confirm vb-order-confirm"><CheckCircle2 size={44} /><h1>Thank you, your order is in.</h1><p>A confirmation has been sent to <b>{o.email}</b>. Your order went to {o.vendorOrders.length} {o.vendorOrders.length === 1 ? 'maker' : 'makers'}; each will send their own tracking number.</p></div>}
    {awaitingPayment && <FormAlert error={{ message: 'We are waiting for payment confirmation from Stripe. This page updates once it arrives; refresh in a moment.' }} />}
    {!placed && <PageIntro eyebrow="Order" title={`Order ${o.id}`} description={`Placed ${formatDate(o.createdAt)} · ${o.email}`} />}
    <div className="vb-commerce-confirm-number">Order number <strong>{o.id}</strong> · placed {formatDate(o.createdAt)}</div>
    <div className="vb-commerce-order-list">
      {o.vendorOrders.map((v: any) => <article className="vb-commerce-card" key={v.id}>
        <div className="vb-commerce-row between"><div><span className="vb-eyebrow">{v.id}</span><h2><a href={href('/shop/' + v.shop.slug)}>{v.shop.name}</a></h2></div><span className="vb-commerce-status">{statusLabel(v.status)}</span></div>
        {v.items.map((l: any) => <div key={l.productId + (l.variant || '') + (l.personalization || '')}>
          <div className="vb-commerce-cart-row"><img src={l.image} alt="" /><div><strong>{l.title}</strong><p>{[l.variant, l.personalization && `“${l.personalization}”`, `Qty ${l.quantity}`].filter(Boolean).join(' · ')}</p></div><b>{formatCents(l.lineCents)}</b></div>
          {['delivered', 'picked_up'].includes(v.status) && (v.reviewedProductIds?.includes(l.productId)
            ? <p className="vb-commerce-muted"><Star size={14} fill="currentColor" /> Thanks for reviewing this item.</p>
            : <ReviewForm order={o} vo={v} item={l} accessKey={key} onDone={res.reload} />)}
        </div>)}
        <p className="vb-commerce-muted">{v.delivery === 'pickup' ? `Local pickup in ${v.shop.city}, ${v.shop.state}` : `Ships from ${v.shop.city}, ${v.shop.state} · ready in ${processingLabel(v.processingDays)}`}{v.tracking ? ` · ${v.carrier} tracking ${v.tracking}` : ''}</p>
      </article>)}
    </div>
    <div className="vb-commerce-summary vb-order-totals">
      <div className="vb-commerce-summary-line"><span>Items</span><b>{formatCents(o.itemsCents)}</b></div>
      <div className="vb-commerce-summary-line"><span>Shipping</span><b>{formatCents(o.shippingCents)}</b></div>
      <div className="vb-commerce-summary-line"><span>Sales tax</span><b>{formatCents(o.taxCents)}</b></div>
      {o.refunds?.length > 0 && <div className="vb-commerce-summary-line"><span>Refunded</span><b>−{formatCents(o.refunds.reduce((a: number, r: any) => a + r.amountCents, 0))}</b></div>}
      <div className="vb-commerce-total"><span>Total paid</span><strong>{formatCents(o.totalCents)}</strong></div>
    </div>
    <div className="vb-commerce-actions"><a className="vb-button" href={href('/products')}>Continue shopping</a><a className="vb-outline-button" href={href('/account')}>My Orders</a></div>
  </div>
}
