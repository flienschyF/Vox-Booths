'use client'
import { forwardRef, useEffect, useRef, useState } from 'react'
import { BadgeCheck, Bookmark, CheckCircle2, Clock3, Flag, MapPin, MessageCircle, Minus, PenLine, Plus, ShieldCheck, ShoppingBag, Truck } from 'lucide-react'
import { api } from '../api'
import { useResource, fieldErrors } from '../lib/useResource'
import { Breadcrumbs, SectionHeading } from '../components/Layout'
import { Media, ProductCard } from '../components/Cards'
import { Async, FieldError, FormAlert } from '../components/ui'
import { useCart } from '../state/cart'
import { useSaved } from '../state/saved'
import { useSession } from '../state/session'
import { arrivalWindow, formatCents, processingLabel } from '../lib/format'
import { href } from '../lib/router'
import { Stars, ReviewList, VerifiedBadge } from '../components/Reviews'

export function ProductPage({ slug, initial }) {
  const res = useResource(() => (initial ? Promise.resolve(initial) : api.catalog.product(slug)), [slug])
  return <div className="vb-container vb-page"><Async resource={res} errorTitle="This item isn’t available">{(d) => <ProductView key={d.product.id} {...d} />}</Async></div>
}

function ProductView({ product: p, shop, more, similar, reviews = [] }) {
  const cart = useCart(), saved = useSaved()
  const [image, setImage] = useState(0)
  const [variant, setVariant] = useState((p.variants?.options.find((o) => o.stock !== 0) || p.variants?.options[0])?.label || null)
  const [pers, setPers] = useState('')
  const [qty, setQty] = useState(1)
  const [error, setError] = useState('')
  const [added, setAdded] = useState(false)
  const askRef = useRef(null)
  const [askPrefill, setAskPrefill] = useState('')

  const option = p.variants?.options.find((o) => o.label === variant)
  const unit = option?.priceCents ?? p.salePriceCents ?? p.priceCents
  const available = option && option.stock != null ? option.stock : p.stock
  const soldOut = available === 0
  const maxQty = available == null ? 10 : Math.max(1, Math.min(10, available))
  const proc = p.processingDays || shop.shipping.processingDays
  const media = [...p.images.map((src) => ({ type: 'image', src })), ...(p.videoUrl ? [{ type: 'video', src: p.videoUrl }] : [])]

  const add = () => {
    setError('')
    if (p.personalization?.required && !pers.trim()) { document.getElementById('personalization')?.focus(); return setError('Add your personalization before adding this item to your bag.') }
    cart.add({ productId: p.id, slug: p.slug, variant, personalization: pers.trim() || null, quantity: qty })
    setAdded(true)
  }
  const askCustom = () => { setAskPrefill(`Hi! Could you make a custom version of “${p.title}” with `); askRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' }) }

  return <>
    <Breadcrumbs items={[{ name: 'Shop All', path: '/products' }, { name: shop.name, path: '/shop/' + shop.slug }, { name: p.title }]} />
    <div className="vb-detail-grid">
      <div className="vb-gallery">
        {media[image]?.type === 'video'
          ? <video className="vb-detail-photo vb-detail-video" src={media[image].src} controls playsInline aria-label={`${p.title} video`} />
          : <Media className="vb-detail-photo" src={media[image]?.src} alt={p.title} eager />}
        {media.length > 1 && <div className="vb-gallery-thumbs">{media.map((m, i) => <button key={i} type="button" aria-label={`Show ${m.type} ${i + 1}`} aria-pressed={i === image} className={i === image ? 'selected' : ''} onClick={() => setImage(i)}>{m.type === 'video' ? <span className="vb-thumb-video">Video</span> : <img src={m.src} alt="" />}</button>)}</div>}
      </div>

      <div className="vb-detail-copy">
        <a className="vb-detail-shop" href={href('/shop/' + shop.slug)}>
          {shop.logo ? <img src={shop.logo} alt="" /> : <span className="vb-bpv-avatar-initial">{shop.name[0]}</span>}
          <span><b>{shop.name}</b><small><MapPin size={12} /> {shop.city}, {shop.state}{shop.founding ? ' · Founding Maker' : ''}</small></span>
        </a>
        <div className="vb-shop-trust">{shop.verified && <VerifiedBadge />}{shop.ratingCount > 0 && <span className="vb-muted-note">Shop rating <Stars value={shop.ratingAvg} count={shop.ratingCount} size={12} /></span>}</div>
        <h1>{p.title}</h1>
        {p.ratingCount > 0 && <a className="vb-rating-link" href="#reviews"><Stars value={p.ratingAvg} count={p.ratingCount} /></a>}
        <p className="vb-detail-price">{formatCents(unit * qty)}{qty > 1 && <small> ({formatCents(unit)} each)</small>}{p.salePriceCents != null && !p.hasPriceRange && <s className="vb-price-was">{formatCents(p.priceCents)}</s>}</p>
        <div className="vb-fact-pills">
          <span>{p.tags.includes('vintage') ? 'Vintage' : 'Handmade'}</span>
          {p.tags.includes('made-to-order') && <span>Made to order</span>}
          {p.personalization && <span>Personalizable</span>}
          {soldOut ? <span className="warn">Sold out</span> : available != null && available <= 3 && <span className="warn">Only {available} left</span>}
        </div>

        {p.variants && <fieldset className="vb-option-group"><legend>{p.variants.name}: <b>{variant}</b></legend>
          <div>{p.variants.options.map((o) => <button key={o.label} type="button" aria-pressed={variant === o.label} className={'vb-chip ' + (variant === o.label ? 'selected ' : '') + (o.stock === 0 ? 'is-out' : '')} onClick={() => { setVariant(o.label); setQty(1) }}>{o.label}{o.priceCents ? ` · ${formatCents(o.priceCents)}` : ''}{o.stock === 0 ? ' · Sold out' : ''}</button>)}</div>
        </fieldset>}

        {p.personalization && <div className="vb-personalize">
          <label htmlFor="personalization">Personalization {p.personalization.required ? <span>(required)</span> : <span>(optional)</span>}</label>
          <small>{p.personalization.label}. Personalized items are usually final sale, so check spelling.</small>
          <div className="vb-input-count"><input id="personalization" maxLength={p.personalization.maxLength} value={pers} onChange={(e) => { setPers(e.target.value); setError('') }} aria-describedby="pers-count" />
            <span id="pers-count">{pers.length}/{p.personalization.maxLength}</span></div>
        </div>}

        <div className="vb-buy-row">
          <div className="vb-commerce-quantity" aria-label="Quantity"><button type="button" onClick={() => setQty(Math.max(1, qty - 1))} aria-label="Decrease quantity"><Minus size={15} /></button><span aria-live="polite">{qty}</span><button type="button" onClick={() => setQty(Math.min(maxQty, qty + 1))} aria-label="Increase quantity"><Plus size={15} /></button></div>
          <button className="vb-button vb-detail-cta" type="button" onClick={add} disabled={soldOut}><ShoppingBag size={18} /> {soldOut ? 'Sold out' : 'Add to bag'}</button>
        </div>
        {error && <p className="vb-field-error" role="alert">{error}</p>}
        {added && <p className="vb-commerce-cart-message" role="status"><CheckCircle2 size={16} /> Added to your bag. <a href={href('/cart')}>View bag</a> · <a href={href('/products')}>Keep shopping</a></p>}
        <div className="vb-detail-links">
          <button type="button" onClick={() => saved.toggle(p.slug)} aria-pressed={saved.has(p.slug)}><Bookmark size={16} fill={saved.has(p.slug) ? 'currentColor' : 'none'} /> {saved.has(p.slug) ? 'Saved' : 'Save'}</button>
          <button type="button" onClick={askCustom}><PenLine size={16} /> Request a custom version</button>
        </div>

        <ul className="vb-delivery-list">
          <li><Clock3 size={19} /><span><b>Ready to ship in {processingLabel(proc)}</b>{!soldOut && <small>Estimated arrival {arrivalWindow(proc)}</small>}</span></li>
          <li><Truck size={19} /><span><b>{p.freeShipping ? 'Free shipping' : `Ships from ${shop.city}, ${shop.state}`}</b><small>{shop.shipping.flatRateCents === 0 ? 'Free shipping on every order' : `${formatCents(shop.shipping.flatRateCents)} per order from this shop${shop.shipping.freeOverCents != null ? `, free over ${formatCents(shop.shipping.freeOverCents)}` : ''}`}{shop.shipping.pickup ? ` · Free local pickup in ${shop.city}` : ''}</small></span></li>
          <li><ShieldCheck size={19} /><span><b>VoxBazaar Buyer Promise</b><small>{shop.policies?.returns} If your order doesn’t arrive or isn’t as described, we’ll help make it right. <a href={href('/help/buyer-promise')}>Learn more</a></small></span></li>
        </ul>

        <div className="vb-detail-divider" />
        <h2 className="vb-detail-subhead">About this item</h2>
        <p>{p.description}</p>
        {p.materials && <div className="vb-detail-facts"><div><b>Materials</b><span>{p.materials}</span></div>{p.dimensions && <div><b>Dimensions</b><span>{p.dimensions}</span></div>}</div>}
      </div>
    </div>

    <div className="vb-maker-row">
      <section className="vb-maker-card">
        <span className="vb-bpv-kicker">MEET THE MAKER</span>
        <h2>{shop.name}</h2>
        <p>{shop.story}</p>
        <a className="vb-text-link" href={href('/shop/' + shop.slug)}>Visit the booth <BadgeCheck size={16} /></a>
      </section>
      <AskMaker ref={askRef} shop={shop} product={p} prefill={askPrefill} />
    </div>

    <p className="vb-report-line"><ReportLink targetType="product" targetId={p.id} /></p>

    <section className="vb-section vb-reviews" id="reviews">
      <SectionHeading eyebrow="Verified purchases" title={p.ratingCount ? `Reviews (${p.ratingCount})` : 'Reviews'} />
      {p.ratingCount > 0 && <div className="vb-rating-summary"><strong>{Number(p.ratingAvg).toFixed(1)}</strong><Stars value={p.ratingAvg} label={false} size={18} /><small>Only buyers who received this item can review it.</small></div>}
      <ReviewList reviews={reviews} empty="No reviews yet. Buyers can review this item after it’s delivered." />
    </section>

    <div className="vb-sticky-buy" aria-hidden={false}>
      <div><b>{formatCents(unit)}</b><small>{soldOut ? 'Sold out' : variant ? `${p.variants.name}: ${variant}` : processingLabel(proc)}</small></div>
      <button className="vb-button" type="button" onClick={add} disabled={soldOut}><ShoppingBag size={17} /> {soldOut ? 'Sold out' : added ? 'Added' : 'Add to bag'}</button>
    </div>

    {more.length > 0 && <section className="vb-section"><SectionHeading title={`More from ${shop.name}`} link={'/shop/' + shop.slug} linkText="Visit booth" /><div className="vb-product-grid">{more.map((x) => <ProductCard key={x.id} product={x} />)}</div></section>}
    {similar.length > 0 && <section className="vb-section"><SectionHeading title="You might also like" link="/products" linkText="Shop All" /><div className="vb-product-grid">{similar.map((x) => <ProductCard key={x.id} product={x} />)}</div></section>}
  </>
}

export const AskMaker = forwardRef(function AskMaker({ shop, product, prefill = '' }, ref) {
  const { user } = useSession()
  const [body, setBody] = useState('')
  const [email, setEmail] = useState('')
  const [state, setState] = useState({ busy: false, error: null, sent: false })
  useEffect(() => { if (prefill) setBody(prefill) }, [prefill])
  const errs = fieldErrors(state.error)
  const send = async (e) => {
    e.preventDefault(); setState({ busy: true, error: null, sent: false })
    try { await api.messages.send({ shopId: shop.id, productId: product?.id || null, body, email }); setState({ busy: false, error: null, sent: true }); setBody('') }
    catch (error) { setState({ busy: false, error, sent: false }) }
  }
  return <section className="vb-maker-card vb-ask" ref={ref} id="ask">
    <span className="vb-bpv-kicker"><MessageCircle size={13} /> ASK THE MAKER</span>
    <h2>Questions before you buy?</h2>
    <p>Ask about size, materials, gift wrap or a custom order. {shop.name} will reply by message{user ? '' : ' and email'}.</p>
    {state.sent ? <FormAlert success={<>Message sent. {user ? <a href={href('/account/messages')}>View your messages</a> : 'Check your email for the reply.'}</>} /> :
      <form onSubmit={send} className="vb-ask-form" noValidate>
        {!user && <label>Your email<input type="email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" aria-invalid={!!errs.email} /><FieldError message={errs.email} /></label>}
        <label>Message<textarea rows={4} value={body} onChange={(e) => setBody(e.target.value)} maxLength={2000} aria-invalid={!!errs.body} /><FieldError message={errs.body} /></label>
        {state.error && !Object.keys(errs).length && <FormAlert error={state.error} />}
        <button className="vb-outline-button" type="submit" disabled={state.busy}>{state.busy ? 'Sending…' : 'Send message'}</button>
      </form>}
  </section>
})

const REASONS = ['Counterfeit or trademark issue', 'Prohibited or unsafe item', 'Not handmade as described', 'Food or regulated product', 'Other']
export function ReportLink({ targetType, targetId }) {
  const [open, setOpen] = useState(false), [reason, setReason] = useState(''), [details, setDetails] = useState(''), [done, setDone] = useState(false), [error, setError] = useState(null)
  const submit = async (e) => { e.preventDefault(); try { await api.reports.create({ targetType, targetId, reason, details }); setDone(true) } catch (err) { setError(err) } }
  if (done) return <span className="vb-muted-note" role="status">Thanks. Our team will review this {targetType}.</span>
  if (!open) return <button type="button" className="vb-link-button" onClick={() => setOpen(true)}><Flag size={14} /> Report this {targetType}</button>
  return <form className="vb-report-form" onSubmit={submit}>
    <label>Reason<select value={reason} onChange={(e) => setReason(e.target.value)} required><option value="">Choose a reason</option>{REASONS.map((r) => <option key={r}>{r}</option>)}</select></label>
    <label>Details (optional)<input value={details} onChange={(e) => setDetails(e.target.value)} maxLength={500} /></label>
    {error && <FormAlert error={error} />}
    <div><button className="vb-outline-button" type="submit">Send report</button> <button type="button" className="vb-link-button" onClick={() => setOpen(false)}>Cancel</button></div>
  </form>
}

