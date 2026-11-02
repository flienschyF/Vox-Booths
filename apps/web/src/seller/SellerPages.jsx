'use client'
import { useEffect, useState } from 'react'
import { AlertTriangle, BadgeCheck, CheckCircle2, ClipboardList, CreditCard, DollarSign, ExternalLink, ImagePlus, MessageCircle, Package, Plus, Store, Trash2, Truck, Upload } from 'lucide-react'
import { api } from '../api'
import { useResource, fieldErrors } from '../lib/useResource'
import { DashBadge, DashCard, DashEmpty, DashNotice, DashStat, DashTitle, ConfirmModal } from '../dashboard/DashboardShell'
import { Async, FieldError, FormAlert, statusLabel } from '../components/ui'
import { Media } from '../components/Cards'
import { Threads } from '../pages/Account'
import { Stars } from '../components/Reviews'
import { centsToDollars, dollarsToCents, formatCents, formatDate, processingLabel, slugify } from '../lib/format'
import { href, navigate } from '../lib/router'
import { US_STATES } from '@voxbazaar/shared'

// ---------------- Overview ----------------
export function SellerOverview({ params }) {
  const res = useResource(() => api.seller.dashboard(), [])
  return <Async resource={res}>{(d) => {
    const steps = [
      { done: !!d.shop.story && !!d.shop.logo, label: 'Personalize your booth', url: '/studio/booth' },
      { done: d.verification?.status === 'verified' || d.verification?.status === 'submitted', label: 'Verify your identity', url: '/studio/verification' },
      { done: d.payouts?.status === 'active', label: 'Connect payouts', url: '/studio/payouts' },
      { done: d.stats.published > 0, label: 'Publish your first product', url: '/studio/products/new' },
    ]
    return <>
      <DashTitle label="MY SHOP DASHBOARD" title={d.shop.name} description={`voxbazaar.com/shop/${d.shop.slug} · ${d.shop.city}, ${d.shop.state}`}
        actions={<><a className="vb-outline-button" href={href('/shop/' + d.shop.slug)}><ExternalLink size={16} /> View booth</a><a className="vb-button" href={href('/studio/products/new')}><Plus size={17} /> Add product</a></>} />
      {params.get('welcome') && <DashNotice tone="success">Welcome to VoxBazaar! Finish the steps below and your booth will go live after review.</DashNotice>}
      {d.shop.status === 'pending' && <DashNotice>Your shop is under review. You can set everything up now; buyers will see it once it’s approved.</DashNotice>}
      {['rejected', 'suspended'].includes(d.shop.status) && <DashNotice tone="danger">Your shop is {d.shop.status}. {d.shop.statusReason}</DashNotice>}
      {steps.some((s) => !s.done) && <DashCard title="Get your booth ready"><ol className="vb-setup-steps">{steps.map((s) => <li key={s.label} className={s.done ? 'done' : ''}><CheckCircle2 size={18} /><a href={href(s.url)}>{s.label}</a></li>)}</ol></DashCard>}
      <div className="vb-dash-stats">
        <DashStat label="Sales" value={formatCents(d.stats.salesCents)} detail="Items sold, before fees" icon={DollarSign} />
        <DashStat label="Your earnings" value={formatCents(d.stats.payoutCents)} detail="After platform fee" icon={CreditCard} />
        <DashStat label="Open orders" value={d.stats.openOrders} detail="Need shipping or pickup" icon={ClipboardList} />
        <DashStat label="Products" value={`${d.stats.published}/${d.stats.products}`} detail="Published / total" icon={Package} />
      </div>
      <div className="vb-dash-columns">
        <DashCard title="Recent orders" extra={<a className="vb-dash-inline-link" href={href('/studio/orders')}>All orders</a>}>
          {d.recentOrders.length ? <div className="vb-dash-feed">{d.recentOrders.map((o) => <div key={o.id} className="vb-dash-project-row"><span><b>{o.id}</b><small>{formatDate(o.createdAt)} · {o.items.length} {o.items.length === 1 ? 'item' : 'items'} · {o.delivery === 'pickup' ? 'Pickup' : 'Ship'}</small></span><DashBadge status={o.status} label={statusLabel(o.status)} /></div>)}</div>
            : <DashEmpty title="No orders yet" description="Share your booth link to get your first sale." />}
        </DashCard>
        <DashCard title="Needs attention">
          <div className="vb-dash-feed">
            {d.unreadThreads > 0 && <a className="vb-dash-project-row" href={href('/studio/messages')}><span><b><MessageCircle size={15} /> {d.unreadThreads} buyer {d.unreadThreads === 1 ? 'question' : 'questions'}</b><small>Reply within 2 business days</small></span></a>}
            {d.lowStock.map((p) => <a key={p.id} className="vb-dash-project-row" href={href('/studio/products/' + p.id)}><span><b><AlertTriangle size={15} /> {p.title}</b><small>{p.stock === 0 ? 'Sold out' : `Only ${p.stock} left`}</small></span></a>)}
            {!d.unreadThreads && !d.lowStock.length && <p className="vb-dash-body-copy">You’re all caught up.</p>}
          </div>
        </DashCard>
      </div>
    </>
  }}</Async>
}

// ---------------- Products ----------------
export function SellerProducts() {
  const res = useResource(() => api.seller.products(), [])
  const cats = useResource(() => api.catalog.categories(), [])
  const CATEGORIES = cats.data || []
  const [confirm, setConfirm] = useState(null)
  const remove = async () => { await api.seller.deleteProduct(confirm.id); setConfirm(null); res.reload() }
  return <>
    <DashTitle label="MY SHOP / PRODUCTS" title="Products" description="Listings, stock, variations and personalization." actions={<a className="vb-button" href={href('/studio/products/new')}><Plus size={17} /> Add product</a>} />
    <Async resource={res}>{(list) => list.length ? <DashCard title={`${list.length} products`}><div className="vb-dash-table-wrap"><table className="vb-dash-table">
      <thead><tr><th>Product</th><th>Price</th><th>Stock</th><th>Status</th><th><span className="vb-sr-only">Actions</span></th></tr></thead>
      <tbody>{list.map((p) => <tr key={p.id}>
        <td><div className="vb-dash-product-cell"><Media className="vb-dash-thumbnail" src={p.images[0]} alt="" /><span><b><a href={href('/studio/products/' + p.id)}>{p.title}</a></b><small className="vb-dash-table-sub">{CATEGORIES.find((c) => c.slug === p.category)?.name}{p.variants ? ` · ${p.variants.options.length} ${p.variants.name.toLowerCase()} options` : ''}{p.personalization ? ' · Personalizable' : ''}</small></span></div></td>
        <td>{formatCents(p.salePriceCents ?? p.priceCents)}{p.salePriceCents != null && <small className="vb-dash-table-sub"> was {formatCents(p.priceCents)}</small>}</td>
        <td>{(() => { const per = p.variants?.options?.some((o) => o.stock != null); const st = per ? p.variants.options.reduce((a, o) => a + (o.stock ?? 0), 0) : p.stock; return st == null ? 'Made to order' : st === 0 ? <b className="vb-text-danger">Sold out</b> : per ? `${st} across options` : st })()}</td>
        <td><DashBadge status={p.status} label={statusLabel(p.status)} /></td>
        <td><div className="vb-dash-row-actions"><a className="vb-outline-button" href={href('/studio/products/' + p.id)}>Edit</a><button className="vb-outline-button" aria-label={`Delete ${p.title}`} onClick={() => setConfirm(p)}><Trash2 size={15} /></button></div></td>
      </tr>)}</tbody></table></div></DashCard>
      : <DashCard><DashEmpty title="No products yet" description="Add your first product with photos, price and shipping details." action={<a className="vb-button" href={href('/studio/products/new')}>Add product</a>} /></DashCard>}</Async>
    {confirm && <ConfirmModal title={`Delete “${confirm.title}”?`} detail="This removes the listing from your booth. Past orders are not affected." confirmLabel="Delete" danger onConfirm={remove} onClose={() => setConfirm(null)} />}
  </>
}

const emptyProduct = { title: '', category: '', description: '', materials: '', price: '', salePrice: '', madeToOrder: false, vintage: false, stock: '1', images: [], videoUrl: '',
  procMin: '', procMax: '', hasVariants: false, variantName: 'Size', variantOptions: [{ label: '', price: '', stock: '' }], hasPers: false, persLabel: '', persMax: '20', persRequired: true,
  weightOz: '', dimensions: '', status: 'published' }

const toForm = (p) => ({ ...emptyProduct, id: p.id, title: p.title, category: p.category, description: p.description, materials: p.materials, price: centsToDollars(p.priceCents),
  salePrice: p.salePriceCents != null ? centsToDollars(p.salePriceCents) : '', madeToOrder: p.stock == null && !p.variants?.options?.some((o) => o.stock != null), vintage: p.tags.includes('vintage'), stock: p.stock == null ? '' : String(p.stock),
  images: p.images, videoUrl: p.videoUrl || '', procMin: p.processingDays?.[0] ?? '', procMax: p.processingDays?.[1] ?? '', hasVariants: !!p.variants, variantName: p.variants?.name || 'Size',
  variantOptions: p.variants?.options.map((o) => ({ label: o.label, price: o.priceCents ? centsToDollars(o.priceCents) : '', stock: o.stock != null ? String(o.stock) : '' })) || [{ label: '', price: '', stock: '' }],
  hasPers: !!p.personalization, persLabel: p.personalization?.label || '', persMax: String(p.personalization?.maxLength || 20), persRequired: p.personalization?.required ?? true,
  weightOz: p.weightOz ?? '', dimensions: p.dimensions || '', status: p.status })

export function SellerProductEditor({ id }) {
  const res = useResource(() => (id ? api.seller.product(id) : Promise.resolve(null)), [id])
  return <Async resource={res}>{(p) => <ProductForm key={id || 'new'} initial={p ? toForm(p) : emptyProduct} />}</Async>
}

function ProductForm({ initial }) {
  const [f, setF] = useState(initial)
  const cats = useResource(() => api.catalog.categories(), [])
  const CATEGORIES = cats.data || []
  const [state, setState] = useState({ busy: false, error: null, saved: false })
  const [uploading, setUploading] = useState(false)
  const set = (k, v) => setF((x) => ({ ...x, [k]: v }))
  const errs = fieldErrors(state.error)
  const upload = async (file, field) => {
    setUploading(true); setState((s) => ({ ...s, error: null }))
    try { const { url } = await api.media.upload(file); field === 'images' ? set('images', [...f.images, url].slice(0, 8)) : set('videoUrl', url) } catch (e) { setState((s) => ({ ...s, error: e })) } finally { setUploading(false) }
  }
  const submit = async (e) => {
    e.preventDefault(); setState({ busy: true, error: null, saved: false })
    const body = {
      id: f.id, title: f.title, category: f.category, description: f.description, materials: f.materials, priceCents: dollarsToCents(f.price),
      salePriceCents: f.salePrice === '' ? null : dollarsToCents(f.salePrice), madeToOrder: f.madeToOrder, vintage: f.vintage, stock: f.madeToOrder ? null : Number.parseInt(f.stock, 10),
      images: f.images, videoUrl: f.videoUrl, processingDays: f.procMin && f.procMax ? [Number(f.procMin), Number(f.procMax)] : null,
      variants: f.hasVariants ? { name: f.variantName.trim() || 'Option', options: f.variantOptions.filter((o) => o.label.trim()).map((o) => ({ label: o.label.trim(), ...(o.price !== '' ? { priceCents: dollarsToCents(o.price) } : {}), ...(o.stock !== '' && !f.madeToOrder ? { stock: Number.parseInt(o.stock, 10) } : {}) })) } : null,
      personalization: f.hasPers ? { label: f.persLabel.trim() || 'Personalization', maxLength: Math.max(1, Math.min(200, Number(f.persMax) || 20)), required: f.persRequired } : null,
      weightOz: f.weightOz === '' ? null : Number(f.weightOz), dimensions: f.dimensions, status: f.status,
    }
    try { const saved = await api.seller.saveProduct(body); setState({ busy: false, error: null, saved: true }); if (!f.id) navigate('/studio/products/' + saved.id, { replace: true }); else setF(toForm(saved)) }
    catch (error) { setState({ busy: false, error, saved: false }) }
  }
  const field = (k, label, props = {}) => <label>{label}<input value={f[k]} onChange={(e) => set(k, e.target.value)} aria-invalid={!!errs[k]} {...props} /><FieldError message={errs[k]} /></label>

  return <form onSubmit={submit} noValidate className="vb-product-editor">
    <DashTitle label="MY SHOP / PRODUCTS" title={f.id ? 'Edit product' : 'Add a product'} actions={<><a className="vb-outline-button" href={href('/studio/products')}>Back to products</a><button className="vb-button" type="submit" disabled={state.busy || uploading}>{state.busy ? 'Saving…' : 'Save product'}</button></>} />
    {state.saved && <DashNotice tone="success">Product saved.</DashNotice>}
    {state.error && <FormAlert error={state.error} />}
    <div className="vb-dash-editor-grid">
      <div className="vb-dash-form">
        <DashCard title="Basics">
          {field('title', 'Title', { maxLength: 140, placeholder: 'Hand-thrown stoneware mug' })}
          <label>Category<select value={f.category} onChange={(e) => set('category', e.target.value)} aria-invalid={!!errs.category}><option value="">Choose a category</option>{CATEGORIES.map((c) => <option key={c.slug} value={c.slug}>{c.name}</option>)}</select><FieldError message={errs.category} /></label>
          <label>Description<textarea rows={6} value={f.description} onChange={(e) => set('description', e.target.value)} maxLength={4000} placeholder="What it is, how it’s made, how to care for it." /></label>
          {field('materials', 'Materials', { placeholder: 'Stoneware clay, food-safe glaze' })}
          <div className="vb-dash-form-columns">
            <label className="vb-check-row"><input type="checkbox" checked={f.madeToOrder} onChange={(e) => set('madeToOrder', e.target.checked)} /> Made to order (no fixed stock)</label>
            <label className="vb-check-row"><input type="checkbox" checked={f.vintage} onChange={(e) => set('vintage', e.target.checked)} /> Vintage item</label>
          </div>
        </DashCard>
        <DashCard title="Photos & video">
          <div className="vb-image-grid">
            {f.images.map((src, i) => <div key={src + i} className="vb-image-tile"><img src={src} alt={`Photo ${i + 1}`} />{i === 0 && <span>Main</span>}<button type="button" aria-label={`Remove photo ${i + 1}`} onClick={() => set('images', f.images.filter((_, j) => j !== i))}><Trash2 size={14} /></button></div>)}
            {f.images.length < 8 && <label className="vb-image-add"><ImagePlus size={22} /><span>{uploading ? 'Uploading…' : 'Add photo'}</span><input type="file" accept="image/jpeg,image/png,image/webp" className="vb-sr-only" onChange={(e) => e.target.files[0] && upload(e.target.files[0], 'images')} /></label>}
          </div>
          <FieldError message={errs.images} />
          <small className="vb-dash-table-sub">Up to 8 photos. The first photo is the main image. JPG, PNG or WebP.</small>
          <label className="vb-image-add vb-video-add"><Upload size={18} /><span>{f.videoUrl ? 'Replace product video' : 'Add a short product video (MP4 or WebM)'}</span><input type="file" accept="video/mp4,video/webm" className="vb-sr-only" onChange={(e) => e.target.files[0] && upload(e.target.files[0], 'video')} /></label>
          {f.videoUrl && <div className="vb-video-row"><video src={f.videoUrl} controls muted /><button type="button" className="vb-commerce-textbtn" onClick={() => set('videoUrl', '')}>Remove video</button></div>}
        </DashCard>
        <DashCard title="Variations">
          <label className="vb-check-row"><input type="checkbox" checked={f.hasVariants} onChange={(e) => set('hasVariants', e.target.checked)} /> This product comes in different options (size, color, style, material)</label>
          {f.hasVariants && <>
            {field('variantName', 'Option name', { placeholder: 'Size' })}
            {f.variantOptions.map((o, i) => <div key={i} className="vb-dash-form-columns vb-variant-row">
              <label>Option<input value={o.label} onChange={(e) => set('variantOptions', f.variantOptions.map((x, j) => (j === i ? { ...x, label: e.target.value } : x)))} placeholder="Small" /></label>
              <label>Price (optional)<input inputMode="decimal" value={o.price} onChange={(e) => set('variantOptions', f.variantOptions.map((x, j) => (j === i ? { ...x, price: e.target.value } : x)))} placeholder="Same as base" /></label>
              {!f.madeToOrder && <label>Stock<input inputMode="numeric" value={o.stock} onChange={(e) => set('variantOptions', f.variantOptions.map((x, j) => (j === i ? { ...x, stock: e.target.value } : x)))} placeholder="Shared" /></label>}
              <button type="button" className="vb-outline-button" aria-label="Remove option" onClick={() => set('variantOptions', f.variantOptions.filter((_, j) => j !== i))}><Trash2 size={15} /></button>
            </div>)}
            <button type="button" className="vb-outline-button" onClick={() => set('variantOptions', [...f.variantOptions, { label: '', price: '', stock: '' }])}><Plus size={15} /> Add option</button>
          </>}
        </DashCard>
        <DashCard title="Personalization">
          <label className="vb-check-row"><input type="checkbox" checked={f.hasPers} onChange={(e) => set('hasPers', e.target.checked)} /> Buyers can add personalization (names, initials, dates)</label>
          {f.hasPers && <div className="vb-dash-form-columns">
            {field('persLabel', 'Instructions for buyers', { placeholder: 'Name to engrave, up to 12 letters' })}
            {field('persMax', 'Character limit', { inputMode: 'numeric' })}
            <label className="vb-check-row"><input type="checkbox" checked={f.persRequired} onChange={(e) => set('persRequired', e.target.checked)} /> Required</label>
          </div>}
        </DashCard>
      </div>
      <div className="vb-dash-form">
        <DashCard title="Pricing & inventory">
          {field('price', 'Price (USD)', { inputMode: 'decimal', placeholder: '34.00' })}
          <FieldError message={errs.priceCents} />
          {field('salePrice', 'Sale price (optional)', { inputMode: 'decimal', placeholder: '29.00' })}
          <FieldError message={errs.salePriceCents} />
          {!f.madeToOrder && (f.hasVariants && f.variantOptions.some((o) => o.stock !== '') ? <p className="vb-dash-body-copy">Stock is tracked per option under Variations.</p> : field('stock', 'Quantity in stock', { inputMode: 'numeric' }))}
        </DashCard>
        <DashCard title="Shipping details">
          <div className="vb-dash-form-columns">{field('procMin', 'Ready in (min days)', { inputMode: 'numeric', placeholder: 'Shop default' })}{field('procMax', 'Ready in (max days)', { inputMode: 'numeric', placeholder: 'Shop default' })}</div>
          {field('weightOz', 'Packed weight (oz)', { inputMode: 'decimal' })}
          {field('dimensions', 'Dimensions', { placeholder: '4 × 4 × 5 in' })}
          <small className="vb-dash-table-sub">Weight and size are used for accurate carrier rates and labels.</small>
        </DashCard>
        <DashCard title="Visibility">
          <label>Status<select value={f.status} onChange={(e) => set('status', e.target.value)}><option value="published">Published · visible in your booth</option><option value="draft">Draft · hidden</option></select></label>
        </DashCard>
      </div>
    </div>
  </form>
}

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

// ---------------- Orders ----------------
const NEXT = { awaiting_shipment: [['shipped', 'Mark as shipped'], ['cancelled', 'Cancel']], shipped: [['delivered', 'Mark as delivered']], preparing_pickup: [['ready_for_pickup', 'Ready for pickup'], ['cancelled', 'Cancel']], ready_for_pickup: [['picked_up', 'Mark as picked up']] }
export function SellerOrders() {
  const res = useResource(() => api.seller.orders(), [])
  const [filter, setFilter] = useState('open')
  return <>
    <DashTitle label="MY SHOP / ORDERS" title="Orders" description="Your part of each buyer’s order. Ship it, add tracking, and the buyer is notified automatically." actions={<a href={href('/studio/shipping')} className="vb-outline-button"><Truck size={17} /> Shipping settings</a>} />
    <div className="vb-dash-tabs" role="tablist">{[['open', 'To fulfill'], ['shipped', 'Shipped'], ['done', 'Completed'], ['all', 'All']].map(([k, l]) => <button key={k} role="tab" aria-selected={filter === k} className={filter === k ? 'active' : ''} onClick={() => setFilter(k)}>{l}</button>)}</div>
    <Async resource={res}>{(list) => {
      const open = ['awaiting_shipment', 'preparing_pickup', 'ready_for_pickup']
      const shown = list.filter((o) => filter === 'all' || (filter === 'open' ? open.includes(o.status) : filter === 'shipped' ? o.status === 'shipped' : !open.includes(o.status) && o.status !== 'shipped'))
      return shown.length ? <div className="vb-commerce-order-list">{shown.map((o) => <OrderCard key={o.id} order={o} onChange={(u) => res.setData((l) => l.map((x) => (x.id === u.id ? { ...x, ...u } : x)))} />)}</div>
        : <DashCard><DashEmpty title="Nothing here" description={filter === 'open' ? 'No orders waiting to be fulfilled.' : 'No orders yet.'} /></DashCard>
    }}</Async>
  </>
}
function OrderCard({ order: o, onChange }) {
  const [carrier, setCarrier] = useState(o.carrier || ''), [tracking, setTracking] = useState(o.tracking || '')
  const [state, setState] = useState({ busy: false, error: null })
  const act = async (status) => { setState({ busy: true, error: null }); try { onChange(await api.seller.updateOrder(o.id, { status, carrier, tracking })); setState({ busy: false, error: null }) } catch (error) { setState({ busy: false, error }) } }
  return <article className="vb-commerce-vendor-order">
    <div className="vb-commerce-row between"><div><span className="vb-eyebrow">{o.id} · {formatDate(o.createdAt)}</span><h3>{o.items.map((x) => `${x.title}${x.variant ? ` (${x.variant})` : ''} × ${x.quantity}`).join(', ')}</h3>
      {o.items.filter((x) => x.personalization).map((x) => <p key={x.productId} className="vb-pers-note">Personalization for {x.title}: <b>“{x.personalization}”</b></p>)}</div>
      <DashBadge status={o.status} label={statusLabel(o.status)} /></div>
    <p className="vb-commerce-muted">{o.delivery === 'pickup' ? `Local pickup · ${o.buyer.name} (${o.buyer.email})` : `Ship to ${o.shipTo?.name}, ${o.shipTo?.line1}${o.shipTo?.line2 ? ', ' + o.shipTo.line2 : ''}, ${o.shipTo?.city}, ${o.shipTo?.state} ${o.shipTo?.zip}`} · {o.delivery === 'pickup' ? 'Have it ready in' : 'Ship within'} {processingLabel(o.processingDays)}</p>
    <p className="vb-commerce-muted">Items {formatCents(o.subtotalCents)} · Shipping {formatCents(o.shippingCents)} · Platform fee −{formatCents(o.platformFeeCents)} · <b>You earn {formatCents(o.payoutCents)}</b></p>
    {o.delivery === 'ship' && ['awaiting_shipment', 'shipped'].includes(o.status) && <div className="vb-commerce-order-fields">
      <label>Carrier<select value={carrier} onChange={(e) => setCarrier(e.target.value)}><option value="">Choose</option><option>USPS</option><option>UPS</option><option>FedEx</option></select></label>
      <label>Tracking number<input value={tracking} onChange={(e) => setTracking(e.target.value)} aria-invalid={!!fieldErrors(state.error).tracking} /><FieldError message={fieldErrors(state.error).tracking} /></label>
    </div>}
    {state.error && !fieldErrors(state.error).tracking && <FormAlert error={state.error} />}
    <div className="vb-dash-row-actions">{(NEXT[o.status] || []).map(([s, l]) => <button key={s} className={s === 'cancelled' ? 'vb-outline-button' : 'vb-button'} disabled={state.busy} onClick={() => act(s)}>{l}</button>)}
      {o.delivery === 'ship' && o.status === 'shipped' && <button className="vb-outline-button" disabled={state.busy} onClick={() => act(undefined)}>Update tracking</button>}</div>
  </article>
}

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
