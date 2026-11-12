// Deterministic synthetic orders for the LOCAL demo seed. Pure: no database, network or environment access.
// Money follows the backend rules exactly (src/lib/quote.ts and POST /api/orders):
//   unit = variant price ?? sale price ?? price; line = unit * qty; shipping per shop (pickup or free-over -> 0, else flat rate);
//   tax = round((subtotal + shipping) * state rate); fee = round(subtotal * platformFeeRate); payout = subtotal + shipping - fee.
// Every amount is checked again by the database constraints and triggers when the seed inserts it.
// Time: every demo event carries one timestamp, the seed transaction's now(). The database records status history
// (recorded_at), audit rows and account rows at that moment and vb_app cannot backdate them, so a spread of past dates
// would contradict those rows. Order of events is kept by insertion order (ids), exactly as the API records it.
import { DEFAULT_SETTINGS } from '../src/lib/settings-defaults'
import { SHOPS, PRODUCTS } from './fixtures.js'

export type ActorType = 'buyer' | 'seller' | 'staff' | 'system'
export interface DemoLine {
  productId: string; slug: string; title: string; image: string; variant: string | null; variantName: string | null
  personalization: string | null; quantity: number; unitCents: number; lineCents: number; processingDays: [number, number]
}
export interface DemoStep { to: string; at: string; actor: string; actorType: ActorType; reason?: string; carrier?: string; tracking?: string }
export interface DemoRefund { id: string; amountCents: number; reason: string; actor: string; at: string; kind: 'admin' | 'seller_cancel'; withStatusChange: boolean }
export interface DemoVendorOrder {
  id: string; shopId: string; items: DemoLine[]; delivery: 'ship' | 'pickup'; processingDays: [number, number]
  subtotalCents: number; shippingCents: number; taxCents: number; platformFeeCents: number; payoutCents: number
  initialStatus: 'awaiting_shipment' | 'preparing_pickup'; steps: DemoStep[]; refunds: DemoRefund[]
  /** Status after all steps. A history-only marker such as partially_refunded is NOT a stored status. */
  finalStatus: string
}
export interface DemoOrder {
  id: string; buyerId: string | null; email: string; createdAt: string
  contact: { fullName: string; phone: string }; address: Record<string, string>
  itemsCents: number; shippingCents: number; taxCents: number; totalCents: number
  payment: { status: 'paid'; provider: 'none'; paidAt: string }
  vendorOrders: DemoVendorOrder[]
}
export interface DemoSettings { platformFeeRate: number; fallbackTaxRates: Record<string, number> }

interface LineSpec { productId: string; quantity: number; variant?: string; personalization?: string }
interface VendorSpec { shopId: string; delivery?: 'ship' | 'pickup'; lines: LineSpec[]; steps?: Omit<DemoStep, 'at'>[]; refunds?: (Omit<DemoRefund, 'at' | 'amountCents' | 'withStatusChange'> & { amountCents?: number })[] }
interface OrderSpec { id: string; buyer: 'a' | 'b' | null; name: string; address: Record<string, string>; shops: VendorSpec[] }

/** Fixed time used only by offline tests; the seed passes its transaction time. */
export const DEMO_TEST_TIME = '2026-11-01T00:00:00.000Z'
const ownerOf = (shopId: string) => (SHOPS as any[]).find(s => s.id === shopId)!.ownerId as string

// Six orders, eight shop orders, covering every stored status path the API can produce today, plus refunds.
const SPECS: OrderSpec[] = [
  { id: 'VB-DEMO01', buyer: 'a', name: 'Synthetic Buyer A', address: { line1: '100 Demo St', line2: '', city: 'Asheville', state: 'NC', zip: '28801' }, shops: [
    { shopId: 'shp_blueridge', lines: [{ productId: 'prd_001', quantity: 2 }, { productId: 'prd_005', quantity: 1 }],
      steps: [{ to: 'shipped', actor: 'seller', actorType: 'seller', carrier: 'USPS', tracking: '9400100000000000000001' }, { to: 'delivered', actor: 'seller', actorType: 'seller' }] },
    { shopId: 'shp_greenmtn', lines: [{ productId: 'prd_010', quantity: 1 }],
      steps: [{ to: 'shipped', actor: 'seller', actorType: 'seller', carrier: 'UPS', tracking: '1Z000000000000000002' }] },
  ] },
  { id: 'VB-DEMO02', buyer: 'a', name: 'Synthetic Buyer A', address: { state: 'VA', zip: '22601' }, shops: [
    { shopId: 'shp_shenandoah', delivery: 'pickup', lines: [{ productId: 'prd_018', quantity: 1, variant: 'Large' }],
      steps: [{ to: 'ready_for_pickup', actor: 'seller', actorType: 'seller' }] },
  ] },
  { id: 'VB-DEMO03', buyer: 'b', name: 'Synthetic Buyer B', address: { line1: '200 Sample Ave', line2: 'Apt 3', city: 'Austin', state: 'TX', zip: '78701' }, shops: [
    { shopId: 'shp_lonestar', lines: [{ productId: 'prd_030', quantity: 2, personalization: 'ABC' }] },
  ] },
  { id: 'VB-DEMO04', buyer: 'b', name: 'Synthetic Buyer B', address: { line1: '200 Sample Ave', line2: 'Apt 3', city: 'Austin', state: 'TX', zip: '78701' }, shops: [
    // Seller cancellation: full refund of what was paid, status cancelled, stock restored (lib/refunds.ts, kind seller_cancel).
    { shopId: 'shp_steelcity', lines: [{ productId: 'prd_027', quantity: 1 }],
      steps: [{ to: 'cancelled', actor: 'seller', actorType: 'seller', reason: 'Cancelled by seller' }],
      refunds: [{ id: 'rfd_demo04_1', reason: 'Cancelled by seller', actor: 'seller', kind: 'seller_cancel' }] },
  ] },
  { id: 'VB-DEMO05', buyer: null, name: 'Synthetic Guest', address: { line1: '300 Example Rd', line2: '', city: 'San Diego', state: 'CA', zip: '92101' }, shops: [
    // Guest checkout, delivered, then a full admin refund: stored status becomes refunded.
    { shopId: 'shp_loom', lines: [{ productId: 'prd_013', quantity: 1 }, { productId: 'prd_015', quantity: 2 }],
      steps: [{ to: 'shipped', actor: 'seller', actorType: 'seller', carrier: 'USPS', tracking: '9400100000000000000005' }, { to: 'delivered', actor: 'seller', actorType: 'seller' },
        { to: 'refunded', actor: 'support@example.test', actorType: 'staff', reason: 'Arrived damaged' }],
      refunds: [{ id: 'rfd_demo05_1', reason: 'Arrived damaged', actor: 'support@example.test', kind: 'admin' }] },
  ] },
  { id: 'VB-DEMO06', buyer: 'a', name: 'Synthetic Buyer A', address: { line1: '100 Demo St', line2: '', city: 'Portland', state: 'OR', zip: '97201' }, shops: [
    // Partial admin refund: the stored status stays delivered; partially_refunded exists only in the history JSON (audit AUD-02).
    { shopId: 'shp_potomacglass', lines: [{ productId: 'prd_024', quantity: 1 }, { productId: 'prd_025', quantity: 1, variant: 'Set of 4' }],
      steps: [{ to: 'shipped', actor: 'seller', actorType: 'seller', carrier: 'FedEx', tracking: '700000000006' }, { to: 'delivered', actor: 'seller', actorType: 'seller' }],
      refunds: [{ id: 'rfd_demo06_1', amountCents: 1500, reason: 'One glass chipped', actor: 'support@example.test', kind: 'admin' }] },
    { shopId: 'shp_indigooak', delivery: 'pickup', lines: [{ productId: 'prd_022', quantity: 1 }],
      steps: [{ to: 'ready_for_pickup', actor: 'seller', actorType: 'seller' }, { to: 'picked_up', actor: 'seller', actorType: 'seller' }] },
  ] },
]

function line(spec: LineSpec): DemoLine & { shopId: string } {
  const p = (PRODUCTS as any[]).find(x => x.id === spec.productId)
  if (!p || p.status !== 'published') throw new Error(`Demo product ${spec.productId} is missing or unpublished`)
  const opt = p.variants?.options?.find((o: any) => o.label === spec.variant)
  if (p.variants && !opt) throw new Error(`Demo product ${p.id} needs a valid ${p.variants.name}`)
  if (!p.variants && spec.variant) throw new Error(`Demo product ${p.id} has no variants`)
  const pers = spec.personalization?.trim() || null
  if (pers && (!p.personalization || pers.length > p.personalization.maxLength)) throw new Error(`Demo product ${p.id} personalization is invalid`)
  if (p.personalization?.required && !pers) throw new Error(`Demo product ${p.id} requires personalization`)
  const shop = (SHOPS as any[]).find(s => s.id === p.shopId)
  const unit: number = opt?.priceCents ?? p.salePriceCents ?? p.priceCents
  return { shopId: p.shopId, productId: p.id, slug: p.slug, title: p.title, image: p.images?.[0] || '', variant: opt ? opt.label : null,
    variantName: p.variants?.name || null, personalization: pers, quantity: spec.quantity, unitCents: unit, lineCents: unit * spec.quantity,
    processingDays: p.processingDays || shop.shipping.processingDays }
}

/** `sellerActor` maps a shop to the actor the API would record for its seller (the seller's email); default: owner user id.
 *  `at` is the single event time (the seed passes the database transaction time). */
export function buildDemoOrders(settings: DemoSettings = DEFAULT_SETTINGS, sellerActor: (shopId: string) => string = ownerOf,
  at: string = DEMO_TEST_TIME): DemoOrder[] {
  if (Number.isNaN(Date.parse(at))) throw new Error('Demo event time must be an ISO timestamp')
  return SPECS.map(o => {
    const rate = settings.fallbackTaxRates[o.address.state] ?? 0.06
    let n = 0
    const vendorOrders = o.shops.map((v): DemoVendorOrder => {
      const shop = (SHOPS as any[]).find(s => s.id === v.shopId)
      if (!shop) throw new Error(`Demo shop ${v.shopId} is missing`)
      const items = v.lines.map(line).map(({ shopId, ...l }) => { if (shopId !== v.shopId) throw new Error(`${l.productId} is not sold by ${v.shopId}`); return l })
      const cfg = shop.shipping
      const delivery = v.delivery === 'pickup' && cfg.pickup ? 'pickup' : 'ship'
      if (v.delivery === 'pickup' && delivery !== 'pickup') throw new Error(`${v.shopId} does not offer pickup`)
      const subtotalCents = items.reduce((a, l) => a + l.lineCents, 0)
      const free = cfg.flatRateCents === 0 || (cfg.freeOverCents != null && subtotalCents >= cfg.freeOverCents)
      const shippingCents = delivery === 'pickup' || free ? 0 : cfg.flatRateCents
      const taxCents = Math.round((subtotalCents + shippingCents) * rate)
      const platformFeeCents = Math.round(subtotalCents * settings.platformFeeRate)
      const processingDays = items.reduce((m, l) => [Math.max(m[0], l.processingDays[0]), Math.max(m[1], l.processingDays[1])] as [number, number], [0, 0] as [number, number])
      const paid = subtotalCents + shippingCents + taxCents
      const steps = (v.steps || []).map(s => ({ ...s, actor: s.actor === 'seller' ? sellerActor(v.shopId) : s.actor, at }))
      // A full refund (no amount given) is recorded together with its status change (cancelled or refunded); a partial
      // refund is recorded after the last step and changes no status.
      const refunds = (v.refunds || []).map(r => ({ ...r, actor: r.actor === 'seller' ? sellerActor(v.shopId) : r.actor,
        amountCents: r.amountCents ?? paid, withStatusChange: r.amountCents == null, at }))
      const initialStatus = delivery === 'pickup' ? 'preparing_pickup' : 'awaiting_shipment'
      return { id: `${o.id}-${++n}`, shopId: v.shopId, items, delivery, processingDays, subtotalCents, shippingCents, taxCents, platformFeeCents,
        payoutCents: subtotalCents + shippingCents - platformFeeCents, initialStatus, steps, refunds, finalStatus: steps.at(-1)?.to ?? initialStatus }
    })
    const sum = (k: 'subtotalCents' | 'shippingCents' | 'taxCents') => vendorOrders.reduce((a, v) => a + v[k], 0)
    const itemsCents = sum('subtotalCents'), shippingCents = sum('shippingCents'), taxCents = sum('taxCents')
    const email = o.buyer ? `buyer-${o.buyer}@example.test` : 'guest-demo@example.test'
    return { id: o.id, buyerId: o.buyer ? `usr_buyer_${o.buyer}` : null, email, createdAt: at,
      contact: { fullName: o.name, phone: '' }, address: o.address, itemsCents, shippingCents, taxCents, totalCents: itemsCents + shippingCents + taxCents,
      payment: { status: 'paid', provider: 'none', paidAt: at }, vendorOrders }
  })
}

/** Net stock change per product after all demo orders: sales reduce stock; cancelled shop orders give it back. */
export function demoStockChanges(orders: DemoOrder[]): Map<string, number> {
  const out = new Map<string, number>()
  for (const v of orders.flatMap(o => o.vendorOrders)) {
    if (v.finalStatus === 'cancelled') continue
    for (const l of v.items) {
      const p = (PRODUCTS as any[]).find(x => x.id === l.productId)
      if (p.stock == null) continue // unlimited stock (made to order)
      out.set(l.productId, (out.get(l.productId) || 0) - l.quantity)
    }
  }
  return out
}

/** The vendor_orders.history JSON the API would have written for these steps (kept for API compatibility, see AUD-02). */
export function demoHistory(v: DemoVendorOrder, orderCreatedAt: string) {
  const h: { status: string; at: string }[] = [{ status: v.initialStatus, at: orderCreatedAt }]
  for (const s of v.steps) h.push({ status: s.to, at: s.at })
  const paid = v.subtotalCents + v.shippingCents + v.taxCents
  let refunded = 0
  for (const r of v.refunds.filter(r => r.kind === 'admin')) {
    refunded += r.amountCents
    if (refunded < paid) h.push({ status: 'partially_refunded', at: r.at })
  }
  return h
}
