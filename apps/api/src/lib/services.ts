// External services. Each one degrades gracefully when not configured, so the
// API runs locally and in staging without keys (and logs what it would do).
import { S3Client } from 'bun'
import { mkdir } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { env } from './env'
import { fail } from './http'

// ---------------- Stripe (REST, no SDK) ----------------
const form = (obj: Record<string, any>, prefix = ''): string[] =>
  Object.entries(obj).flatMap(([k, v]) => {
    const key = prefix ? `${prefix}[${k}]` : k
    if (v === undefined || v === null) return []
    if (typeof v === 'object') return form(v, key)
    return [`${encodeURIComponent(key)}=${encodeURIComponent(String(v))}`]
  })

export const stripeEnabled = () => !!env.stripeSecretKey

export async function stripe(path: string, params: Record<string, any> = {}, method = 'POST') {
  if (!stripeEnabled()) fail(503, 'PAYMENTS_NOT_CONFIGURED', 'Payments are not configured.')
  const res = await fetch('https://api.stripe.com/v1' + path, {
    method,
    headers: { Authorization: `Bearer ${env.stripeSecretKey}`, 'Content-Type': 'application/x-www-form-urlencoded' },
    body: method === 'GET' ? undefined : form(params).join('&'),
  })
  const data: any = await res.json()
  if (!res.ok) { console.error('[stripe]', path, data?.error?.message); fail(502, 'PAYMENT_PROVIDER_ERROR', data?.error?.message || 'Payment provider error') }
  return data
}

export async function verifyStripeSignature(payload: string, header: string | null) {
  if (!env.stripeWebhookSecret || !header) return false
  const parts = Object.fromEntries(header.split(',').map((p) => p.split('=')))
  const t = parts.t, v1 = header.split(',').filter((p) => p.startsWith('v1=')).map((p) => p.slice(3))
  if (!t || !v1.length || Math.abs(Date.now() / 1000 - Number(t)) > 300) return false
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(env.stripeWebhookSecret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign'])
  const sig = Buffer.from(await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(`${t}.${payload}`))).toString('hex')
  return v1.includes(sig)
}

// ---------------- Email (Resend) ----------------
export async function sendMail(to: string, subject: string, html: string) {
  if (!env.resendApiKey) { console.log(`[mail:dev] to=${to} subject="${subject}"`); return }
  const res = await fetch('https://api.resend.com/emails', {
    method: 'POST', headers: { Authorization: `Bearer ${env.resendApiKey}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ from: env.mailFrom, to, subject, html }),
  })
  if (!res.ok) console.error('[mail] failed', res.status, await res.text())
}
export const mailLayout = (title: string, body: string) =>
  `<div style="font-family:Inter,Arial,sans-serif;max-width:560px;margin:auto;color:#142033"><h2 style="font-family:Georgia,serif">${title}</h2>${body}<p style="color:#4E5F78;font-size:12px;margin-top:32px">VoxBazaar · Your Business. Your Booth. Your Marketplace.</p></div>`

// ---------------- Media storage (S3 / Cloudflare R2, or local disk) ----------------
const s3 = env.s3.bucket ? new S3Client({ bucket: env.s3.bucket, endpoint: env.s3.endpoint || undefined, accessKeyId: env.s3.accessKeyId, secretAccessKey: env.s3.secretAccessKey }) : null
// fileURLToPath, not .pathname: on Windows .pathname yields "/C:/..." with %20-encoded spaces.
export const UPLOAD_DIR = fileURLToPath(new URL('../../uploads/', import.meta.url))

export async function storeFile(file: File, keyName: string) {
  if (s3) {
    await s3.write(keyName, file, { type: file.type })
    return `${env.s3.publicBaseUrl}/${keyName}`
  }
  await mkdir(UPLOAD_DIR, { recursive: true })
  const local = keyName.replace(/\//g, '_')
  await Bun.write(UPLOAD_DIR + local, file)
  return `${env.publicUrl}/uploads/${local}`
}
