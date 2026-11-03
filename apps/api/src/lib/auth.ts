// Access tokens: short-lived HS256 JWT (in memory on clients).
// Refresh tokens: random, stored hashed, sent as httpOnly cookie (web) or kept in SecureStore (mobile).
import { can, type Permission } from '@voxbazaar/shared'
import { env } from './env'
import { sql, uid } from './db'
import { fail, type Ctx } from './http'
import { assertShopAccess, type ShopAccess } from './shop-policy'

const enc = new TextEncoder()
const b64url = (buf: ArrayBuffer | Uint8Array | string) =>
  Buffer.from(typeof buf === 'string' ? buf : buf instanceof Uint8Array ? buf : new Uint8Array(buf)).toString('base64url')
let keyPromise: Promise<CryptoKey> | null = null
const key = () => (keyPromise ??= crypto.subtle.importKey('raw', enc.encode(env.jwtSecret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign', 'verify']))

export async function signAccess(userId: string) {
  const now = Math.floor(Date.now() / 1000)
  const head = b64url(JSON.stringify({ alg: 'HS256', typ: 'JWT' }))
  const body = b64url(JSON.stringify({ sub: userId, iat: now, exp: now + env.accessTtlSec }))
  const sig = await crypto.subtle.sign('HMAC', await key(), enc.encode(`${head}.${body}`))
  return `${head}.${body}.${b64url(sig)}`
}

export async function verifyAccess(token: string): Promise<string | null> {
  const [head, body, sig] = token.split('.')
  if (!head || !body || !sig) return null
  const valid = await crypto.subtle.verify('HMAC', await key(), Buffer.from(sig, 'base64url'), enc.encode(`${head}.${body}`))
  if (!valid) return null
  try { const p = JSON.parse(Buffer.from(body, 'base64url').toString()); return p.exp > Date.now() / 1000 ? p.sub : null } catch { return null }
}

const sha256 = async (s: string) => Buffer.from(await crypto.subtle.digest('SHA-256', enc.encode(s))).toString('hex')

// purpose 'rt' = session refresh token, 'pr' = one-hour password-reset token. They are never interchangeable.
export async function issueRefresh(userId: string, purpose: 'rt' | 'pr' = 'rt') {
  const token = b64url(crypto.getRandomValues(new Uint8Array(32)))
  const ttl = purpose === 'pr' ? 3600 : env.refreshTtlSec
  await sql`insert into refresh_tokens (id, user_id, token_hash, expires_at) values (${uid(purpose)}, ${userId}, ${await sha256(token)}, ${new Date(Date.now() + ttl * 1000)})`
  return token
}
export async function rotateRefresh(token: string, purpose: 'rt' | 'pr' = 'rt') {
  const [row] = await sql`update refresh_tokens set revoked_at = now()
    where token_hash = ${await sha256(token)} and id like ${purpose + '\\_%'} and revoked_at is null and expires_at > now() returning user_id`
  if (!row) return null
  return { userId: row.user_id as string, token: purpose === 'rt' ? await issueRefresh(row.user_id) : '' }
}
export async function revokeRefresh(token: string) { await sql`update refresh_tokens set revoked_at = now() where token_hash = ${await sha256(token)}` }

export const hashPassword = (p: string) => Bun.password.hash(p, { algorithm: 'argon2id' })
export const checkPassword = (p: string, h: string) => Bun.password.verify(p, h).catch(() => false)

export interface AuthUser { id: string; email: string; fullName: string; role: 'buyer' | 'seller' | 'admin'; staffRole: any; shopId: string | null; status: string }
export const publicUser = (r: any): AuthUser => ({ id: r.id, email: r.email, fullName: r.full_name, role: r.role, staffRole: r.staff_role, shopId: r.shop_id, status: r.status })

const cache = new WeakMap<Ctx, Promise<AuthUser | null>>()
export function currentUser(ctx: Ctx): Promise<AuthUser | null> {
  if (!cache.has(ctx)) cache.set(ctx, (async () => {
    const h = ctx.req.headers.get('authorization') || ''
    if (!h.startsWith('Bearer ')) return null
    const id = await verifyAccess(h.slice(7))
    if (!id) return null
    const [r] = await sql`select * from users where id = ${id}`
    return r && r.status === 'active' ? publicUser(r) : null
  })())
  return cache.get(ctx)!
}

export async function requireUser(ctx: Ctx) {
  const u = await currentUser(ctx)
  if (!u) fail(401, 'UNAUTHENTICATED', 'Please sign in to continue.')
  return u!
}
/** `access` names the capability the route uses; the shop's status must allow it (lib/shop-policy.ts). */
export async function requireSeller(ctx: Ctx, access: ShopAccess = 'read') {
  const u = await requireUser(ctx)
  if (u.role !== 'seller' || !u.shopId) fail(403, 'FORBIDDEN', 'This area is for sellers.')
  const [shop] = await sql`select * from shops where id = ${u.shopId}`
  if (!shop) fail(404, 'NOT_FOUND', 'Shop not found')
  assertShopAccess(shop.status, access)
  return { user: u, shop }
}
export async function requirePermission(ctx: Ctx, permission: Permission) {
  const u = await requireUser(ctx)
  if (!can(u, permission)) fail(403, 'FORBIDDEN', 'You do not have permission for this action.')
  return u
}
