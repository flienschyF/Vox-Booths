// Staff MFA enrollment (migrations 0008 staff_mfa_begin and 0013 staff_mfa_confirm_v2). The enrollment token is the credential,
// so these routes take no session. Token, secret and code are never logged, mailed or stored; every response is no-store
// (set for this path in index.ts, so errors are covered too).
import { callContract } from '../lib/database-contract'
import { redactedDatabaseError, type ContractErrors } from '../lib/database-errors'
import { sql } from '../lib/db'
import { Router, fail, invalid, type Ctx } from '../lib/http'
import { allowBeginFromIp, allowConfirmFromIp, clearCodeAttempts, releaseCodeAttempt, reserveCodeAttempt, tokenKey } from '../lib/mfa-enrollment-state'
import { mailLayout, sendMail } from '../lib/services'
import { mail } from '../lib/mail-templates'

const MFA_ERRORS: ContractErrors = {
  '42501:VBX_INVALID_TOKEN': { status: 400, code: 'INVALID_TOKEN', message: 'This enrollment token is invalid, expired or already used. Ask your Super Admin for a new one.' },
  '42501:VBX_FORBIDDEN': { status: 403, code: 'FORBIDDEN', message: 'This account is not active staff.' },
  // Same mapping as other lockouts (H3 style). 0013 does not raise it today: a locked enrollment answers (false, NULL)
  // like a wrong code, by design, so a token holder learns nothing more than "not confirmed".
  '42501:VBX_LOCKED': { status: 429, code: 'RATE_LIMITED', message: 'Too many attempts. Please wait 15 minutes and try again.' },
}
const tooMany = () => fail(429, 'RATE_LIMITED', 'Too many attempts. Please wait 15 minutes and try again.')

function refuseQueryString(ctx: Ctx) {
  if (ctx.url.search) fail(400, 'TOKEN_IN_URL', 'Send the enrollment token in the request body, never in the URL.')
}
function readToken(ctx: Ctx) {
  const token = ctx.body?.token
  if (typeof token !== 'string' || !token.trim() || token.length > 256) invalid([{ field: 'token', message: 'Enter your enrollment token' }])
  return (token as string).trim()
}

// R4: no token, secret or code in this mail. A mail problem never changes the enrollment result. The user id comes from
// staff_mfa_confirm_v2 (0013), so the mail works after a restart and on any API instance.
async function notifyEnrolled(userId: unknown) {
  if (typeof userId !== 'string' || !userId) { console.error(JSON.stringify({ event: 'mfa_notification_skipped', reason: 'no_user_from_database' })); return }
  try {
    const [user] = await sql`select email from users where id = ${userId}`
    if (!user) return
    sendMail(user.email, ...mail.mfaEnrolled(new Date()))
      .catch(() => console.error(JSON.stringify({ event: 'mfa_notification_error' })))
  } catch (error) {
    console.error(JSON.stringify({ event: 'mfa_notification_error', ...redactedDatabaseError(error) }))
  }
}

export function mfaRoutes(r: Router) {
  r.post('/api/admin/mfa/begin', async (ctx) => {
    refuseQueryString(ctx)
    if (!allowBeginFromIp(ctx.ip)) tooMany()
    const token = readToken(ctx)
    const [row] = await callContract('mfa_begin_error', MFA_ERRORS, () => sql`select user_id, secret_base32, otpauth_uri from staff_mfa_begin(${token}::text)`)
    return { secret: row.secret_base32, otpauthUri: row.otpauth_uri }
  })

  r.post('/api/admin/mfa/confirm', async (ctx) => {
    refuseQueryString(ctx)
    if (!allowConfirmFromIp(ctx.ip)) tooMany()
    const token = readToken(ctx), code = ctx.body?.code
    if (typeof code !== 'string' || !/^[0-9]{6}$/.test(code)) invalid([{ field: 'code', message: 'Enter the 6-digit code from your authenticator app' }])
    const key = tokenKey(token)
    if (!reserveCodeAttempt(key)) tooMany()
    // 0013 counts wrong codes in the database and locks after 5 (all instances); the in-memory limits stay as an extra layer.
    let confirmed = false, userId: unknown
    try {
      const [row] = await callContract('mfa_confirm_error', MFA_ERRORS, () => sql`select confirmed, user_id from staff_mfa_confirm_v2(${token}::text, ${code}::text)`)
      confirmed = row?.confirmed === true; userId = row?.user_id
    } catch (error) { releaseCodeAttempt(key); throw error }
    if (!confirmed) invalid([{ field: 'code', message: 'That code is not valid. Check your authenticator app and try again.' }])
    clearCodeAttempts(key)
    await notifyEnrolled(userId)
    return { enrolled: true }
  })
}
