import { isEmail } from '@voxbazaar/shared'
import { Router, fail, invalid, notFound } from '../lib/http'
import { sql, uid, audit } from '../lib/db'
import { currentUser, requireUser } from '../lib/auth'
import { storeFile, verifyStripeSignature, UPLOAD_DIR } from '../lib/services'
import { notifyPaid, adjustStock } from './orders'

const IMAGE = /^image\/(jpeg|png|webp)$/, VIDEO = /^video\/(mp4|webm)$/

export function miscRoutes(r: Router) {
  r.get('/api/health', async () => { await sql`select 1`; return { ok: true } })

  r.post('/api/reports', async (ctx) => {
    const { targetType, targetId, reason, details = '', email } = ctx.body || {}
    if (!['product', 'shop', 'review'].includes(targetType)) invalid([{ field: 'targetType', message: 'Invalid target' }])
    if (!String(reason || '').trim()) invalid([{ field: 'reason', message: 'Choose a reason' }])
    const u = await currentUser(ctx)
    const [t] = targetType === 'product' ? await sql`select title as name from products where id = ${targetId}`
      : targetType === 'shop' ? await sql`select name from shops where id = ${targetId}` : await sql`select left(body, 60) as name from reviews where id = ${targetId}`
    if (!t) notFound('Item')
    const reporter = u?.email || (isEmail(email) ? String(email).toLowerCase() : 'anonymous')
    await sql`insert into reports (id, target_type, target_id, target, reason, details, reporter) values (${uid('rpt')}, ${targetType}, ${targetId}, ${t.name}, ${String(reason)}, ${String(details).slice(0, 1000)}, ${reporter})`
    return { received: true }
  })

  r.post('/api/media', async (ctx) => {
    const u = await requireUser(ctx)
    if (u.role === 'buyer') fail(403, 'FORBIDDEN', 'Only sellers and staff can upload media.')
    const file = ctx.body instanceof FormData ? (ctx.body.get('file') as File | null) : null
    if (!file || typeof file === 'string') invalid([{ field: 'file', message: 'Choose a file' }])
    const f = file as File
    if (IMAGE.test(f.type) ? f.size > 10 * 1024 * 1024 : VIDEO.test(f.type) ? f.size > 100 * 1024 * 1024 : true)
      invalid([{ field: 'file', message: 'Use a JPG, PNG or WebP image under 10 MB, or an MP4/WebM video under 100 MB' }])
    const ext = f.type.split('/')[1].replace('jpeg', 'jpg')
    const url = await storeFile(f, `${u.shopId || 'staff'}/${uid('m')}.${ext}`)
    return { url }
  })

  r.get('/uploads/:name', async (ctx) => {
    const name = ctx.params.name.replace(/[^a-zA-Z0-9_.-]/g, '')
    const file = Bun.file(UPLOAD_DIR + name)
    if (!(await file.exists())) notFound('File')
    return new Response(file, { headers: { 'Cache-Control': 'public, max-age=31536000, immutable' } })
  })

  // Stripe webhooks: the only place an order becomes paid when payments are enabled.
  r.post('/api/webhooks/stripe', async (ctx) => {
    const raw = ctx.body as string
    if (!(await verifyStripeSignature(raw, ctx.req.headers.get('stripe-signature')))) fail(400, 'BAD_SIGNATURE', 'Invalid signature')
    const event = JSON.parse(raw)
    const obj = event.data?.object || {}
    if (event.type === 'payment_intent.succeeded') {
      const orderId = obj.metadata?.order_id
      const [o] = await sql`select * from orders where id = ${orderId}`
      if (o && o.payment.status !== 'paid') {
        await sql`update orders set payment = ${{ ...o.payment, status: 'paid', paidAt: new Date().toISOString(), chargeId: obj.latest_charge }} where id = ${o.id}`
        await audit('stripe', `Order ${o.id} paid`)
        notifyPaid(o.id)
      }
    } else if (event.type === 'payment_intent.payment_failed' || event.type === 'payment_intent.canceled') {
      const orderId = obj.metadata?.order_id
      await sql.begin(async (tx) => {
        const [o] = await tx`select * from orders where id = ${orderId} for update`
        if (!o || o.payment.status === 'paid' || o.payment.status === 'failed') return
        await tx`update orders set payment = ${{ ...o.payment, status: 'failed' }} where id = ${o.id}`
        for (const vo of await tx`select * from vendor_orders where order_id = ${o.id}`) {
          await adjustStock(tx, vo.items, 1)
          await tx`update vendor_orders set status = 'cancelled' where id = ${vo.id}`
        }
      })
    } else if (event.type === 'account.updated') {
      await sql`update payout_accounts set status = ${obj.payouts_enabled ? 'active' : 'onboarding'} where stripe_account_id = ${obj.id}`
    }
    return { received: true }
  })
}
