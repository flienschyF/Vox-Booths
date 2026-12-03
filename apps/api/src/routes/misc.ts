import { isEmail } from '@voxbazaar/shared'
import { Router, fail, invalid, notFound } from '../lib/http'
import { sql, uid, audit } from '../lib/db'
import { currentUser, requireUser } from '../lib/auth'
import { storeFile, UPLOAD_DIR } from '../lib/services'
import { isSafeMediaName, resolveUploadFile } from '../lib/media-path'
import { processStripeWebhook } from '../lib/stripe-webhooks'
import { MEDIA_TYPES, detectMediaType, imageDimensions } from '../lib/media-check'
import { limitPublicRoute } from '../lib/public-limits'

export function miscRoutes(r: Router) {
  r.get('/api/health', async () => { await sql`select 1`; return { ok: true } })

  r.post('/api/reports', async (ctx) => {
    limitPublicRoute(ctx, 'report', (await currentUser(ctx))?.id ?? null)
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
    limitPublicRoute(ctx, 'media', u.id)
    if (u.role === 'buyer') fail(403, 'FORBIDDEN', 'Only sellers and staff can upload media.')
    const file = ctx.body instanceof FormData ? (ctx.body.get('file') as File | null) : null
    if (!file || typeof file === 'string') invalid([{ field: 'file', message: 'Choose a file' }])
    const f = file as File
    // The type comes from the file's first bytes. The declared type and file name are never trusted.
    const type = detectMediaType(new Uint8Array(await f.slice(0, 64).arrayBuffer()))
    if (!type || f.size > MEDIA_TYPES[type].maxBytes)
      invalid([{ field: 'file', message: 'Use a JPG, PNG or WebP image under 10 MB, or an MP4/WebM video under 100 MB' }])
    const { ext, kind } = MEDIA_TYPES[type!]
    // Images: the pixel size from the file's own header, so Marketplace Admin can check it fits the place it goes.
    // Additive and informational: an image whose header can't be measured is still stored, as before.
    const size = kind === 'image' ? imageDimensions(new Uint8Array(await f.slice(0, 512 * 1024).arrayBuffer()), type!) : null
    const url = await storeFile(new File([f], `upload.${ext}`, { type: type! }), `${u.shopId || 'staff'}/${uid('m')}.${ext}`)
    return size ? { url, type, bytes: f.size, ...size } : { url, type, bytes: f.size }
  })

  r.get('/uploads/:name', async (ctx) => {
    const name = ctx.params.name
    if (!isSafeMediaName(name)) notFound('File')
    const file = Bun.file(resolveUploadFile(UPLOAD_DIR, name))
    if (!(await file.exists())) notFound('File')
    return new Response(file, { headers: { 'Cache-Control': 'public, max-age=31536000, immutable', 'X-Content-Type-Options': 'nosniff' } })
  })

  r.post('/api/webhooks/stripe', async ctx => processStripeWebhook(ctx.body as string, ctx.req.headers.get('stripe-signature')))
}
