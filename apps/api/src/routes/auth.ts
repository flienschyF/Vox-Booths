import { isEmail, isStrongPassword } from '@voxbazaar/shared'
import { Router, fail, invalid, cookie, requireCookieOrigin, type Ctx } from '../lib/http'
import { sql, uid, audit } from '../lib/db'
import { env } from '../lib/env'
import { signAccess, issueRefresh, rotateRefresh, revokeRefresh, hashPassword, checkPassword, publicUser, requireUser } from '../lib/auth'
import { sendMail, mailLayout } from '../lib/services'

const REFRESH = 'vb_refresh'

// Web clients get the refresh token as an httpOnly cookie. Native apps send
// { client: 'mobile' } and receive it in the body to store in SecureStore.
async function session(ctx: Ctx, userRow: any) {
  const refreshToken = await issueRefresh(userRow.id)
  const accessToken = await signAccess(userRow.id)
  const mobile = ctx.body?.client === 'mobile'
  if (!mobile) ctx.setCookie.push(cookie(REFRESH, refreshToken, env.refreshTtlSec))
  return { user: publicUser(userRow), accessToken, ...(mobile ? { refreshToken } : {}) }
}

// Simple in-memory rate limit for auth endpoints (per IP + route). Use a shared store when running >1 instance.
const hits = new Map<string, { n: number; reset: number }>()
function limit(ctx: Ctx, key: string, max = 10, windowMs = 10 * 60 * 1000) {
  const k = `${ctx.ip}:${key}`, now = Date.now(), h = hits.get(k)
  if (!h || h.reset < now) { hits.set(k, { n: 1, reset: now + windowMs }); return }
  if (++h.n > max) fail(429, 'RATE_LIMITED', 'Too many attempts. Please wait a few minutes and try again.')
}

export function authRoutes(r: Router) {
  r.post('/api/auth/register', async (ctx) => {
    limit(ctx, 'register')
    const { fullName, email, password } = ctx.body || {}
    const e = String(email || '').trim().toLowerCase(), details: { field: string; message: string }[] = []
    if (!String(fullName || '').trim()) details.push({ field: 'fullName', message: 'Enter your name' })
    if (!isEmail(e)) details.push({ field: 'email', message: 'Enter a valid email address' })
    if (!isStrongPassword(password)) details.push({ field: 'password', message: 'At least 8 characters with a letter and a number' })
    if (details.length) invalid(details)
    const [exists] = await sql`select 1 from users where email = ${e}`
    if (exists) invalid([{ field: 'email', message: 'An account with this email already exists. Sign in instead.' }])
    const [u] = await sql`insert into users (id, email, password_hash, full_name) values (${uid('usr')}, ${e}, ${await hashPassword(password)}, ${String(fullName).trim()}) returning *`
    sendMail(e, 'Welcome to VoxBazaar', mailLayout('Welcome to VoxBazaar', `<p>Hi ${u.full_name}, your account is ready. Discover something made different at <a href="${env.webUrl}">VoxBazaar</a>.</p>`))
    return session(ctx, u)
  })

  r.post('/api/auth/login', async (ctx) => {
    limit(ctx, 'login', 20)
    const e = String(ctx.body?.email || '').trim().toLowerCase()
    const [u] = await sql`select * from users where email = ${e}`
    if (!u || !(await checkPassword(String(ctx.body?.password || ''), u.password_hash))) fail(401, 'INVALID_CREDENTIALS', 'Email or password is incorrect.')
    if (u.status !== 'active') fail(403, 'ACCOUNT_DISABLED', 'This account has been disabled. Contact support@voxbazaar.com.')
    if (u.role === 'admin') await audit(u.email, 'Staff sign-in')
    return session(ctx, u)
  })

  r.post('/api/auth/refresh', async (ctx) => {
    const token = ctx.body?.refreshToken || ctx.cookies[REFRESH]
    if (!token) fail(401, 'UNAUTHENTICATED', 'No session')
    if (!ctx.body?.refreshToken) requireCookieOrigin(ctx)
    const rotated = await rotateRefresh(token)
    if (!rotated) fail(401, 'UNAUTHENTICATED', 'Session expired')
    const [u] = await sql`select * from users where id = ${rotated!.userId}`
    if (!u || u.status !== 'active') fail(401, 'UNAUTHENTICATED', 'Session expired')
    if (!ctx.body?.refreshToken) ctx.setCookie.push(cookie(REFRESH, rotated!.token, env.refreshTtlSec))
    return { accessToken: await signAccess(u.id), user: publicUser(u), ...(ctx.body?.refreshToken ? { refreshToken: rotated!.token } : {}) }
  })

  r.post('/api/auth/logout', async (ctx) => {
    const native = !!ctx.body?.refreshToken
    // An explicit native token may revoke that token, but never mutate browser cookies.
    // Browser requests carrying Origin still need the trusted-origin check in either mode.
    if (!native || ctx.req.headers.has('origin')) requireCookieOrigin(ctx)
    const token = native ? ctx.body.refreshToken : ctx.cookies[REFRESH]
    if (token) await revokeRefresh(token)
    if (!native) ctx.setCookie.push(cookie(REFRESH, '', 0))
    return { signedOut: true }
  })

  r.get('/api/auth/me', async (ctx) => requireUser(ctx))

  r.post('/api/auth/password-reset', async (ctx) => {
    limit(ctx, 'reset', 5)
    const e = String(ctx.body?.email || '').trim().toLowerCase()
    const [u] = await sql`select id from users where email = ${e}`
    if (u) {
      // Token is a one-hour refresh-style token; the web reset page exchanges it via /api/auth/password-reset/confirm.
      const token = await issueRefresh(u.id, 'pr')
      sendMail(e, 'Reset your VoxBazaar password', mailLayout('Reset your password', `<p><a href="${env.webUrl}/reset-password?token=${encodeURIComponent(token)}">Choose a new password</a>. This link expires in 1 hour. If you didn’t ask for this, ignore this email.</p>`))
    }
    return { sent: true }
  })

  r.post('/api/auth/password-reset/confirm', async (ctx) => {
    limit(ctx, 'reset-confirm', 10)
    const { token, password } = ctx.body || {}
    if (!isStrongPassword(password)) invalid([{ field: 'password', message: 'At least 8 characters with a letter and a number' }])
    const rotated = await rotateRefresh(String(token || ''), 'pr')
    if (!rotated) fail(400, 'INVALID_TOKEN', 'This reset link is invalid or has expired.')
    await sql`update users set password_hash = ${await hashPassword(password)} where id = ${rotated!.userId}`
    await sql`update refresh_tokens set revoked_at = now() where user_id = ${rotated!.userId} and revoked_at is null`
    return { reset: true }
  })
}
