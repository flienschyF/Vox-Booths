import { isEmail, isZip, US_STATES, formatCents, COMPLETED_VENDOR_STATUSES, can } from '@voxbazaar/shared'
import { Router, fail, invalid, notFound, json, corsHeaders, type Ctx } from '../lib/http'
import { sql, uid, audit, getSettings, type Tx } from '../lib/db'
import { currentUser, requireUser } from '../lib/auth'
import { buildQuote } from '../lib/quote'
import { env } from '../lib/env'
import { sendMail, mailLayout } from '../lib/services'
import { checkoutPaymentMode } from '../lib/payment-policy'
import { CARD_PAYMENT_PROFILE } from '../lib/stripe-payment-profile'
import { assertShopAccess } from '../lib/shop-policy'
import { adjustStock } from '../lib/inventory'
import { createRateLimiter } from '../lib/rate-limit'
import {
  INTERNAL_PAYMENT_KEYS, advisoryLockId, checkoutFingerprint, checkoutIdempotencyKey, checkoutKeyHash,
  resumeCheckoutPayment, reservationMinutes,
} from '../lib/checkout-safety'
import { toReview } from './catalog'

export const toVendorOrder = (v: any, shop?: any) => ({
  id: v.id, orderId: v.order_id, shopId: v.shop_id, shop: shop || v.shop_json || null, items: v.items, delivery: v.delivery, processingDays: v.processing_days,
  subtotalCents: v.subtotal_cents, shippingCents: v.shipping_cents, taxCents: v.tax_cents, platformFeeCents: v.platform_fee_cents, payoutCents: v.payout_cents,
  status: v.status, carrier: v.carrier, tracking: v.tracking, history: v.history, createdAt: v.created_at,
})

export async function loadOrder(id: string, tx: Tx = sql) {
  const [o] = await tx`select * from orders where id = ${id}`
  if (!o) return null
  const vos = await tx`select vo.*, json_build_object('id', s.id, 'slug', s.slug, 'name', s.name, 'city', s.city, 'state', s.state, 'logo', s.logo) as shop_json
    from vendor_orders vo join shops s on s.id = vo.shop_id where vo.order_id = ${id} order by vo.id`
  const refunds = await tx`select * from refunds where order_id = ${id} order by created_at`
  const reviews = await tx`select vendor_order_id, product_id from reviews where vendor_order_id in (select id from vendor_orders where order_id = ${id})`
  return {
    id: o.id, createdAt: o.created_at, buyerId: o.buyer_id, email: o.email, contact: o.contact, address: o.address, currency: 'USD',
    itemsCents: o.items_cents, shippingCents: o.shipping_cents, taxCents: o.tax_cents, totalCents: o.total_cents, payment: publicPayment(o.payment),
    refunds: refunds.map((r: any) => ({ id: r.id, vendorOrderId: r.vendor_order_id, amountCents: r.amount_cents, reason: r.reason, at: r.created_at })),
    vendorOrders: vos.map((v: any) => ({ ...toVendorOrder(v), reviewedProductIds: reviews.filter((x: any) => x.vendor_order_id === v.id).map((x: any) => x.product_id) })),
    _accessKey: o.access_key,
  }
}
const strip = (o: any) => { const { _accessKey, ...rest } = o; return rest }
// An in-flight refund (lib/refunds.ts) holds its idempotency key, reason and staff actor, and checkout keeps its key
// hash, request fingerprint and reservation expiry (lib/checkout-safety.ts); none of it is for clients.
const publicPayment = (p: any) => {
  if (!p || typeof p !== 'object') return p
  const rest = { ...p }
  for (const key of INTERNAL_PAYMENT_KEYS) delete rest[key]
  return rest
}

// POST /api/orders limits per client address and per buyer (account or guest email), each per 10 minutes.
const checkoutLimits = createRateLimiter({ windowMs: 10 * 60_000 })
function limitCheckout(ip: string, identity: string | null) {
  const ipAllowed = checkoutLimits.hit('ip:' + ip, env.checkoutRateLimitPerIp ?? 30)
  const identityAllowed = identity === null || checkoutLimits.hit('id:' + identity, env.checkoutRateLimitPerIdentity ?? 10)
  if (!ipAllowed || !identityAllowed) fail(429, 'RATE_LIMITED', 'Too many checkout attempts. Please wait a few minutes and try again.')
}
/** Answers a repeated checkout (same key and content) with the original order. It never creates a second order. */
async function replayCheckout(id: string) {
  const order = await loadOrder(id)
  if (!order) return notFound('Order')
  const payment = order.payment?.provider === 'stripe' ? await resumeCheckoutPayment(id) : { mode: 'none' }
  const fresh = (await loadOrder(id))!
  return { order: strip(fresh), accessKey: fresh._accessKey, payment }
}

export { adjustStock } from '../lib/inventory'

export async function notifyPaid(orderId: string) {
  const o = await loadOrder(orderId)
  if (!o) return
  const link = `${env.webUrl}/orders/${o.id}?key=${o._accessKey}`
  sendMail(o.email, `Order ${o.id} confirmed`, mailLayout('Thank you, your order is in.',
    `<p>Order <b>${o.id}</b> · ${formatCents(o.totalCents)}</p><p>Your order went to ${o.vendorOrders.length} ${o.vendorOrders.length === 1 ? 'maker' : 'makers'}. Each ships separately with its own tracking.</p><p><a href="${link}">View your order</a></p>`))
  for (const v of o.vendorOrders) {
    const [owner] = await sql`select u.email from shops s join users u on u.id = s.owner_id where s.id = ${v.shopId}`
    if (owner) sendMail(owner.email, `New order ${v.id}`, mailLayout('You have a new order', `<p>${v.items.map((i: any) => `${i.title} × ${i.quantity}`).join('<br>')}</p><p>You earn ${formatCents(v.payoutCents)}. <a href="${env.webUrl}/studio/orders">Open My Shop Dashboard</a></p>`))
  }
}

async function canSeeOrder(ctx: Ctx, o: any) {
  const u = await currentUser(ctx)
  if (can(u, 'orders:read')) return true
  if (o.buyerId && u?.id === o.buyerId) return true
  return !!ctx.query.get('key') && ctx.query.get('key') === o._accessKey
}

export function orderRoutes(r: Router) {
  r.post('/api/checkout/quote', async (ctx) => buildQuote(ctx.body || {}))

  r.post('/api/orders', async (ctx) => {
    const paymentMode = checkoutPaymentMode()
    const { items = [], contact = {}, address = {}, delivery = {} } = ctx.body || {}
    const user = await currentUser(ctx)
    const details: any[] = []
    const email = String(contact.email || user?.email || '').trim().toLowerCase()
    limitCheckout(ctx.ip, user ? 'user:' + user.id : isEmail(email) ? 'email:' + email : null)
    const idempotencyKey = checkoutIdempotencyKey(ctx.req.headers.get('idempotency-key'))
    const keyHash = idempotencyKey ? checkoutKeyHash(user, email, idempotencyKey) : null
    const fingerprint = idempotencyKey ? checkoutFingerprint(ctx.body, email) : null
    // Recovery is scoped exactly like checkout and uses the same fingerprint. It can never reserve new stock.
    const recoveryOnly = ctx.query.get('recover') === '1'
    if (recoveryOnly && !idempotencyKey) fail(400, 'CHECKOUT_RECOVERY_KEY_REQUIRED', 'The original checkout key is required to recover an order.')
    if (!isEmail(email)) details.push({ field: 'email', message: 'Enter a valid email address' })
    if (!String(contact.fullName || '').trim()) details.push({ field: 'fullName', message: 'Enter your full name' })
    const settings = await getSettings()

    const result = await sql.begin(async (tx) => {
      if (keyHash) {
        // Serializes concurrent requests with one key, so a double submit creates one order and one stock hold.
        await tx`select pg_advisory_xact_lock(${advisoryLockId(keyHash)}::bigint)`
        const [prior] = await tx`select id, payment from orders where payment->>'checkoutKeyHash' = ${keyHash} limit 1`
        if (prior) {
          if (prior.payment?.checkoutFingerprint !== fingerprint) fail(409, 'IDEMPOTENCY_KEY_REUSED', 'This checkout key was already used for a different order.')
          return { id: prior.id as string, total: 0, paid: false, replay: true }
        }
      }
      if (recoveryOnly) fail(409, 'CHECKOUT_RECOVERY_NOT_FOUND', 'No matching checkout was found. Use the original bag and contact details, or review your bag.')
      const quote = await buildQuote({ items, destination: { state: address.state, zip: address.zip }, delivery }, tx)
      if (!quote.shops.length && !quote.errors.length) details.push({ field: 'items', message: 'Your bag is empty' })
      const needsAddress = quote.shops.some((s) => s.delivery === 'ship')
      if (needsAddress) {
        if (!String(address.line1 || '').trim()) details.push({ field: 'line1', message: 'Enter your street address' })
        if (!String(address.city || '').trim()) details.push({ field: 'city', message: 'Enter your city' })
      }
      if (!US_STATES[address.state]) details.push({ field: 'state', message: 'Select a state' })
      if (!isZip(address.zip)) details.push({ field: 'zip', message: 'Enter a valid ZIP code' })
      if (quote.errors.length) fail(409, 'CONFLICT', quote.errors[0].message, quote.errors.map((e) => ({ field: e.productId, message: e.message })))
      if (details.length) invalid(details)

      const id = 'VB-' + Date.now().toString(36).toUpperCase().slice(-6) + Math.random().toString(36).slice(2, 4).toUpperCase()
      const paid = paymentMode === 'none'
      const idempotency = keyHash ? { checkoutKeyHash: keyHash, checkoutFingerprint: fingerprint } : {}
      const payment = paid ? { status: 'paid', provider: 'none', paidAt: new Date().toISOString(), ...idempotency }
        : { status: 'requires_payment', provider: 'stripe', paymentRequestProfile: CARD_PAYMENT_PROFILE, reservationExpiresAt: new Date(Date.now() + reservationMinutes() * 60_000).toISOString(), ...idempotency }
      const addr = needsAddress
        ? { line1: String(address.line1).trim(), line2: String(address.line2 || '').trim(), city: String(address.city).trim(), state: address.state, zip: String(address.zip).trim() }
        : { state: address.state, zip: String(address.zip).trim() }
      await tx`insert into orders (id, buyer_id, email, access_key, contact, address, items_cents, shipping_cents, tax_cents, total_cents, payment)
        values (${id}, ${user?.id || null}, ${email}, ${crypto.randomUUID()}, ${{ fullName: String(contact.fullName).trim(), phone: String(contact.phone || '').trim() }},
          ${addr}, ${quote.itemsCents}, ${quote.shippingCents}, ${quote.taxCents}, ${quote.totalCents}, ${payment})`
      // Lock/update every product in global ID order before vendor insertion triggers acquire
      // product FK KEY SHARE locks. Taking FOR UPDATE after those locks deadlocks competing carts.
      await adjustStock(tx, quote.shops.flatMap((g) => g.items), -1)
      let n = 0
      for (const g of quote.shops) {
        const fee = Math.round(g.subtotalCents * settings.platformFeeRate)
        const status = g.delivery === 'pickup' ? 'preparing_pickup' : 'awaiting_shipment'
        await tx`insert into vendor_orders (id, order_id, shop_id, items, delivery, processing_days, subtotal_cents, shipping_cents, tax_cents, platform_fee_cents, payout_cents, status, history)
          values (${`${id}-${++n}`}, ${id}, ${g.shopId}, ${g.items}, ${g.delivery}, ${g.processingDays}, ${g.subtotalCents}, ${g.shippingCents}, ${g.taxCents},
            ${fee}, ${g.subtotalCents + g.shippingCents - fee}, ${status}, ${[{ status, at: new Date().toISOString() }]})`
      }
      await audit(email, `Order ${id} placed (${quote.shops.length} shops, ${formatCents(quote.totalCents)})`, tx)
      return { id, total: quote.totalCents, paid, replay: false }
    })

    if (result.replay) return replayCheckout(result.id)
    let paymentOut: any = { mode: 'none' }
    if (!result.paid) paymentOut = await resumeCheckoutPayment(result.id)
    else notifyPaid(result.id)
    const order = await loadOrder(result.id)
    return { order: strip(order), accessKey: order!._accessKey, payment: paymentOut }
  })

  // Only the buyer or holder of this order's existing access key can resume. No new order is created.
  r.post('/api/orders/:id/payment', async (ctx) => {
    checkoutPaymentMode()
    const o = await loadOrder(ctx.params.id)
    if (!o) return notFound('Order')
    const user = await currentUser(ctx)
    if (!(o.buyerId && user?.id === o.buyerId) && !(typeof ctx.body?.key === 'string' && ctx.body.key === o._accessKey))
      fail(403, 'FORBIDDEN', 'You do not have access to this order.')
    limitCheckout(ctx.ip, user ? 'user:' + user.id : 'email:' + o.email)
    return json(200, { data: await replayCheckout(o.id) }, corsHeaders(ctx.req.headers.get('origin')))
  })

  r.get('/api/orders/:id', async (ctx) => {
    const o = await loadOrder(ctx.params.id)
    if (!o) notFound('Order')
    if (!(await canSeeOrder(ctx, o))) fail(403, 'FORBIDDEN', 'You do not have access to this order.')
    return strip(o)
  })

  r.get('/api/orders', async (ctx) => {
    const u = await requireUser(ctx)
    const ids = await sql`select id from orders where buyer_id = ${u.id} order by created_at desc limit 100`
    return Promise.all(ids.map(async (x: any) => strip(await loadOrder(x.id))))
  })

  // ---------- Reviews (verified purchases only) ----------
  r.post('/api/reviews', async (ctx) => {
    const { vendorOrderId, productId, rating, body = '', key } = ctx.body || {}
    const [vo] = await sql`select vo.*, o.buyer_id, o.email, o.access_key, o.contact from vendor_orders vo join orders o on o.id = vo.order_id where vo.id = ${String(vendorOrderId || '')}`
    if (!vo) notFound('Order')
    const u = await currentUser(ctx)
    const owns = (u && u.id === vo.buyer_id) || (key && key === vo.access_key)
    if (!owns) fail(403, 'FORBIDDEN', 'Only the buyer can review this order.')
    if (!COMPLETED_VENDOR_STATUSES.includes(vo.status)) fail(409, 'NOT_DELIVERED', 'You can review this item once it has been delivered or picked up.')
    if (!vo.items.some((i: any) => i.productId === productId)) invalid([{ field: 'productId', message: 'This item is not part of the order' }])
    const stars = Number(rating)
    if (!(stars >= 1 && stars <= 5 && Number.isInteger(stars))) invalid([{ field: 'rating', message: 'Choose 1 to 5 stars' }])
    if (String(body).length > 2000) invalid([{ field: 'body', message: 'Keep your review under 2,000 characters' }])
    const name = (u?.fullName || vo.contact.fullName || 'Buyer').split(' ')
    try {
      const [row] = await sql`insert into reviews (id, product_id, shop_id, vendor_order_id, user_id, author_name, rating, body)
        values (${uid('rev')}, ${productId}, ${vo.shop_id}, ${vo.id}, ${u?.id || null}, ${name[0] + (name[1] ? ' ' + name[1][0] + '.' : '')}, ${stars}, ${String(body).trim()}) returning *`
      return toReview(row)
    } catch { return fail(409, 'ALREADY_REVIEWED', 'You already reviewed this item.') }
  })

  // ---------- Messages ----------
  r.post('/api/messages', async (ctx) => {
    const { shopId, productId = null, body, email } = ctx.body || {}
    const u = await currentUser(ctx)
    const text = String(body || '').trim()
    if (!text) invalid([{ field: 'body', message: 'Write a message' }])
    if (text.length > 2000) invalid([{ field: 'body', message: 'Keep messages under 2,000 characters' }])
    const from = u?.email || String(email || '').trim().toLowerCase()
    if (!isEmail(from)) invalid([{ field: 'email', message: 'Enter your email so the maker can reply' }])
    const [s] = await sql`select s.id, s.name, u.email as owner_email from shops s join users u on u.id = s.owner_id where s.id = ${shopId} and s.status = 'approved'`
    if (!s) notFound('Shop')
    const [p] = productId ? await sql`select id, title from products where id = ${productId} and shop_id = ${shopId} and status = 'published'` : [null]
    if (productId && !p) notFound('Product')
    const msg = { from: 'buyer', body: text, at: new Date().toISOString() }
    // Email is a contact address, never proof of ownership. Guests always start a new thread.
    // The first message holds a server-only account binding; legacy threads fail closed.
    let [t] = u ? await sql`select * from threads where shop_id = ${shopId} and messages->0->>'buyerUserId' = ${u.id} and product_id is not distinct from ${p?.id || null}` : []
    if (t) [t] = await sql`update threads set messages = messages || ${[msg]}::jsonb, updated_at = now() where id = ${t.id} returning *`
    else [t] = await sql`insert into threads (id, shop_id, buyer_email, buyer_name, product_id, product_title, messages)
      values (${uid('thr')}, ${shopId}, ${from}, ${u?.fullName || from}, ${p?.id || null}, ${p?.title || null}, ${[{ ...msg, ...(u ? { buyerUserId: u.id } : {}) }]}) returning *`
    sendMail(s.owner_email, `New question from a buyer`, mailLayout('A buyer sent you a message', `<p>${text.slice(0, 400)}</p><p><a href="${env.webUrl}/studio/messages">Reply in My Shop Dashboard</a></p>`))
    return toThread(t, s.name)
  })

  r.get('/api/messages/threads', async (ctx) => {
    const u = await requireUser(ctx)
    const rows = u.role === 'seller'
      ? await sql`select t.*, s.name as shop_name from threads t join shops s on s.id = t.shop_id where t.shop_id = ${u.shopId} order by t.updated_at desc`
      : await sql`select t.*, s.name as shop_name from threads t join shops s on s.id = t.shop_id where t.messages->0->>'buyerUserId' = ${u.id} order by t.updated_at desc`
    return rows.map((t: any) => toThread(t, t.shop_name))
  })

  r.post('/api/messages/threads/:id', async (ctx) => {
    const u = await requireUser(ctx)
    const [t] = await sql`select t.*, s.name as shop_name, ou.email as owner_email, s.status as shop_status from threads t join shops s on s.id = t.shop_id join users ou on ou.id = s.owner_id where t.id = ${ctx.params.id}`
    if (!t) notFound('Conversation')
    const isSeller = u.role === 'seller' && t.shop_id === u.shopId
    if (!isSeller && t.messages?.[0]?.buyerUserId !== u.id) fail(403, 'FORBIDDEN', 'Not your conversation')
    if (isSeller) assertShopAccess(t.shop_status, 'communication')
    const text = String(ctx.body?.body || '').trim()
    if (!text) invalid([{ field: 'body', message: 'Write a message' }])
    if (text.length > 2000) invalid([{ field: 'body', message: 'Keep messages under 2,000 characters' }])
    const [row] = await sql`update threads set messages = messages || ${[{ from: isSeller ? 'seller' : 'buyer', body: text, at: new Date().toISOString() }]}::jsonb, updated_at = now() where id = ${t.id} returning *`
    sendMail(isSeller ? t.buyer_email : t.owner_email, isSeller ? `${t.shop_name} replied` : 'New buyer message', mailLayout(isSeller ? `${t.shop_name} replied` : 'A buyer replied', `<p>${text.slice(0, 400)}</p>`))
    return toThread(row, t.shop_name)
  })
}

const toThread = (t: any, shopName: string) => ({ id: t.id, shopId: t.shop_id, shopName, buyerEmail: t.buyer_email, buyerName: t.buyer_name, productId: t.product_id, productTitle: t.product_title, messages: t.messages.map(({ buyerUserId, ...message }: any) => message), updatedAt: t.updated_at })
