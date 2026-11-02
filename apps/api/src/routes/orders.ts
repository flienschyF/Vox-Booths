import { isEmail, isZip, US_STATES, formatCents, COMPLETED_VENDOR_STATUSES } from '@voxbazaar/shared'
import { Router, fail, invalid, notFound, type Ctx } from '../lib/http'
import { sql, uid, audit, getSettings, type Tx } from '../lib/db'
import { currentUser, requireUser } from '../lib/auth'
import { buildQuote } from '../lib/quote'
import { env } from '../lib/env'
import { stripe, stripeEnabled, sendMail, mailLayout } from '../lib/services'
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
    itemsCents: o.items_cents, shippingCents: o.shipping_cents, taxCents: o.tax_cents, totalCents: o.total_cents, payment: o.payment,
    refunds: refunds.map((r: any) => ({ id: r.id, vendorOrderId: r.vendor_order_id, amountCents: r.amount_cents, reason: r.reason, at: r.created_at })),
    vendorOrders: vos.map((v: any) => ({ ...toVendorOrder(v), reviewedProductIds: reviews.filter((x: any) => x.vendor_order_id === v.id).map((x: any) => x.product_id) })),
    _accessKey: o.access_key,
  }
}
const strip = (o: any) => { const { _accessKey, ...rest } = o; return rest }

/** Applies (sign = -1) or restores (sign = +1) stock for every line of the given vendor orders. */
export async function adjustStock(tx: Tx, items: any[], sign: 1 | -1) {
  for (const l of items) {
    const [p] = await tx`select id, stock, variants from products where id = ${l.productId} for update`
    if (!p) continue
    const opt = p.variants?.options?.find((o: any) => o.label === l.variant)
    if (opt && opt.stock != null) {
      const next = opt.stock + sign * l.quantity
      if (next < 0) fail(409, 'CONFLICT', `“${l.title}” just sold out.`)
      const variants = { ...p.variants, options: p.variants.options.map((o: any) => (o.label === l.variant ? { ...o, stock: next } : o)) }
      await tx`update products set variants = ${variants}, updated_at = now() where id = ${p.id}`
    } else if (p.stock != null) {
      const next = p.stock + sign * l.quantity
      if (next < 0) fail(409, 'CONFLICT', `“${l.title}” just sold out.`)
      await tx`update products set stock = ${next}, updated_at = now() where id = ${p.id}`
    }
  }
}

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
  if (u?.role === 'admin') return true
  if (o.buyerId && u?.id === o.buyerId) return true
  if (u && u.email === o.email) return true
  return !!ctx.query.get('key') && ctx.query.get('key') === o._accessKey
}

export function orderRoutes(r: Router) {
  r.post('/api/checkout/quote', async (ctx) => buildQuote(ctx.body || {}))

  r.post('/api/orders', async (ctx) => {
    const { items = [], contact = {}, address = {}, delivery = {} } = ctx.body || {}
    const user = await currentUser(ctx)
    const details: any[] = []
    const email = String(contact.email || user?.email || '').trim().toLowerCase()
    if (!isEmail(email)) details.push({ field: 'email', message: 'Enter a valid email address' })
    if (!String(contact.fullName || '').trim()) details.push({ field: 'fullName', message: 'Enter your full name' })
    const settings = await getSettings()

    const result = await sql.begin(async (tx) => {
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
      const paid = !stripeEnabled()
      const payment = paid ? { status: 'paid', provider: 'none', paidAt: new Date().toISOString() } : { status: 'requires_payment', provider: 'stripe' }
      const addr = needsAddress
        ? { line1: String(address.line1).trim(), line2: String(address.line2 || '').trim(), city: String(address.city).trim(), state: address.state, zip: String(address.zip).trim() }
        : { state: address.state, zip: String(address.zip).trim() }
      await tx`insert into orders (id, buyer_id, email, access_key, contact, address, items_cents, shipping_cents, tax_cents, total_cents, payment)
        values (${id}, ${user?.id || null}, ${email}, ${crypto.randomUUID()}, ${{ fullName: String(contact.fullName).trim(), phone: String(contact.phone || '').trim() }},
          ${addr}, ${quote.itemsCents}, ${quote.shippingCents}, ${quote.taxCents}, ${quote.totalCents}, ${payment})`
      let n = 0
      for (const g of quote.shops) {
        const fee = Math.round(g.subtotalCents * settings.platformFeeRate)
        const status = g.delivery === 'pickup' ? 'preparing_pickup' : 'awaiting_shipment'
        await tx`insert into vendor_orders (id, order_id, shop_id, items, delivery, processing_days, subtotal_cents, shipping_cents, tax_cents, platform_fee_cents, payout_cents, status, history)
          values (${`${id}-${++n}`}, ${id}, ${g.shopId}, ${g.items}, ${g.delivery}, ${g.processingDays}, ${g.subtotalCents}, ${g.shippingCents}, ${g.taxCents},
            ${fee}, ${g.subtotalCents + g.shippingCents - fee}, ${status}, ${[{ status, at: new Date().toISOString() }]})`
        await adjustStock(tx, g.items, -1)
      }
      await audit(email, `Order ${id} placed (${quote.shops.length} shops, ${formatCents(quote.totalCents)})`, tx)
      return { id, total: quote.totalCents, paid }
    })

    let paymentOut: any = { mode: 'none' }
    if (!result.paid) {
      const pi = await stripe('/payment_intents', {
        amount: result.total, currency: 'usd', receipt_email: email, transfer_group: result.id,
        automatic_payment_methods: { enabled: true }, metadata: { order_id: result.id },
      })
      const [o] = await sql`select payment from orders where id = ${result.id}`
      await sql`update orders set payment = ${{ ...o.payment, intentId: pi.id }} where id = ${result.id}`
      paymentOut = { mode: 'stripe', clientSecret: pi.client_secret }
    } else notifyPaid(result.id)
    const order = await loadOrder(result.id)
    return { order: strip(order), accessKey: order!._accessKey, payment: paymentOut }
  })

  r.get('/api/orders/:id', async (ctx) => {
    const o = await loadOrder(ctx.params.id)
    if (!o) notFound('Order')
    if (!(await canSeeOrder(ctx, o))) fail(403, 'FORBIDDEN', 'You do not have access to this order.')
    return strip(o)
  })

  r.get('/api/orders', async (ctx) => {
    const u = await requireUser(ctx)
    const ids = await sql`select id from orders where buyer_id = ${u.id} or email = ${u.email} order by created_at desc limit 100`
    return Promise.all(ids.map(async (x: any) => strip(await loadOrder(x.id))))
  })

  // ---------- Reviews (verified purchases only) ----------
  r.post('/api/reviews', async (ctx) => {
    const { vendorOrderId, productId, rating, body = '', key } = ctx.body || {}
    const [vo] = await sql`select vo.*, o.buyer_id, o.email, o.access_key, o.contact from vendor_orders vo join orders o on o.id = vo.order_id where vo.id = ${String(vendorOrderId || '')}`
    if (!vo) notFound('Order')
    const u = await currentUser(ctx)
    const owns = (u && (u.id === vo.buyer_id || u.email === vo.email)) || (key && key === vo.access_key)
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
    const [p] = productId ? await sql`select id, title from products where id = ${productId}` : [null]
    const msg = { from: 'buyer', body: text, at: new Date().toISOString() }
    let [t] = await sql`select * from threads where shop_id = ${shopId} and buyer_email = ${from} and product_id is not distinct from ${p?.id || null}`
    if (t) [t] = await sql`update threads set messages = messages || ${[msg]}::jsonb, updated_at = now() where id = ${t.id} returning *`
    else [t] = await sql`insert into threads (id, shop_id, buyer_email, buyer_name, product_id, product_title, messages)
      values (${uid('thr')}, ${shopId}, ${from}, ${u?.fullName || from}, ${p?.id || null}, ${p?.title || null}, ${[msg]}) returning *`
    sendMail(s.owner_email, `New question from a buyer`, mailLayout('A buyer sent you a message', `<p>${text.slice(0, 400)}</p><p><a href="${env.webUrl}/studio/messages">Reply in My Shop Dashboard</a></p>`))
    return toThread(t, s.name)
  })

  r.get('/api/messages/threads', async (ctx) => {
    const u = await requireUser(ctx)
    const rows = u.role === 'seller'
      ? await sql`select t.*, s.name as shop_name from threads t join shops s on s.id = t.shop_id where t.shop_id = ${u.shopId} order by t.updated_at desc`
      : await sql`select t.*, s.name as shop_name from threads t join shops s on s.id = t.shop_id where t.buyer_email = ${u.email} order by t.updated_at desc`
    return rows.map((t: any) => toThread(t, t.shop_name))
  })

  r.post('/api/messages/threads/:id', async (ctx) => {
    const u = await requireUser(ctx)
    const [t] = await sql`select t.*, s.name as shop_name, ou.email as owner_email from threads t join shops s on s.id = t.shop_id join users ou on ou.id = s.owner_id where t.id = ${ctx.params.id}`
    if (!t) notFound('Conversation')
    const isSeller = u.role === 'seller' && t.shop_id === u.shopId
    if (!isSeller && t.buyer_email !== u.email) fail(403, 'FORBIDDEN', 'Not your conversation')
    const text = String(ctx.body?.body || '').trim()
    if (!text) invalid([{ field: 'body', message: 'Write a message' }])
    const [row] = await sql`update threads set messages = messages || ${[{ from: isSeller ? 'seller' : 'buyer', body: text, at: new Date().toISOString() }]}::jsonb, updated_at = now() where id = ${t.id} returning *`
    sendMail(isSeller ? t.buyer_email : t.owner_email, isSeller ? `${t.shop_name} replied` : 'New buyer message', mailLayout(isSeller ? `${t.shop_name} replied` : 'A buyer replied', `<p>${text.slice(0, 400)}</p>`))
    return toThread(row, t.shop_name)
  })
}

const toThread = (t: any, shopName: string) => ({ id: t.id, shopId: t.shop_id, shopName, buyerEmail: t.buyer_email, buyerName: t.buyer_name, productId: t.product_id, productTitle: t.product_title, messages: t.messages, updatedAt: t.updated_at })
