import { isEmail } from '@voxbazaar/shared'
import { Router, fail, invalid, notFound } from '../lib/http'
import { sql, uid, audit } from '../lib/db'
import { currentUser, requireUser } from '../lib/auth'
import { storeFile, UPLOAD_DIR } from '../lib/services'
import { isSafeMediaName, resolveUploadFile } from '../lib/media-path'
import { processStripeWebhook } from '../lib/stripe-webhooks'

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
    const name = ctx.params.name
    if (!isSafeMediaName(name)) notFound('File')
    const file = Bun.file(resolveUploadFile(UPLOAD_DIR, name))
    if (!(await file.exists())) notFound('File')
    return new Response(file, { headers: { 'Cache-Control': 'public, max-age=31536000, immutable' } })
  })

  r.post('/api/webhooks/stripe', async ctx => processStripeWebhook(ctx.body as string, ctx.req.headers.get('stripe-signature')))
}
