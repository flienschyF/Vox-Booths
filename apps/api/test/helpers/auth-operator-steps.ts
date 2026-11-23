// Operator steps between migrations 0009 and 0010, for DISPOSABLE clusters in the real-database tests only.
// Documented for people in docs/database/migrations/OPERATOR_STEPS_0008_0013.md. Synthetic values only: an @example.test
// Super Admin with a random password, a TOTP secret that never leaves this process, and a canary reset mail that the
// mail worker role claims and acknowledges. Never run against a hosted database.
import type { SQL } from 'bun'
import { createHmac, randomBytes } from 'node:crypto'

function base32Decode(text: string) {
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'; let bits = 0, value = 0; const out: number[] = []
  for (const ch of text.replace(/=+$/, '').toUpperCase()) {
    const i = alphabet.indexOf(ch); if (i < 0) throw new Error('Invalid base32 secret')
    value = (value << 5) | i; bits += 5
    if (bits >= 8) { out.push((value >>> (bits - 8)) & 255); bits -= 8 }
  }
  return Buffer.from(out)
}
/** RFC 6238 TOTP (SHA-1, 30 s, 6 digits), as voxbazaar.totp_match expects. */
export function totp(secretBase32: string, offsetSteps = 0, now = Date.now()) {
  const counter = Buffer.alloc(8); counter.writeBigUInt64BE(BigInt(Math.floor(now / 30000) + offsetSteps))
  const h = createHmac('sha1', base32Decode(secretBase32)).update(counter).digest(); const o = h[19]! & 15
  return String((h.readUInt32BE(o) & 0x7fffffff) % 1000000).padStart(6, '0')
}

export interface OperatorClients { migrator: SQL; app: SQL; mailer: SQL }
export interface OperatorStepsResult { superAdminId: string; canaryMailId: string }

/** Step A: first Super Admin (empty system) and its second factor. Step B: canary reset mail delivered by vb_mailer. */
export async function operatorStepsBetween0009And0010({ migrator, app, mailer }: OperatorClients,
  run = randomBytes(6).toString('hex')): Promise<OperatorStepsResult> {
  // Empty system: bootstrap_super_admin. A Super Admin already exists (e.g. re-applying 0008-0013 after a rollback):
  // operator_issue_staff_enrollment for it, as in the documented lost-device / transition path.
  const issued = await migrator.begin(async tx => {
    await tx.unsafe('SET LOCAL ROLE vb_owner')
    const [existing] = await tx`select id, email from voxbazaar.users where staff_role = 'super_admin' and status = 'active' order by id limit 1`
    if (existing) {
      const [r] = await tx`select voxbazaar.operator_issue_staff_enrollment(${existing.id}, ${'Disposable test: re-enrolment after rollback'}) as token`
      return { id: String(existing.id), email: String(existing.email), token: String(r?.token || '') }
    }
    const id = 'usr_operator_super_' + run, email = 'operator-super-' + run + '@example.test'
    const hash = await Bun.password.hash(randomBytes(24).toString('base64url'), { algorithm: 'argon2id' })
    const [r] = await tx`select user_id, enrollment_token from voxbazaar.bootstrap_super_admin(${id}, ${email}, ${hash}, ${'Operator Super Admin'})`
    return { id, email, token: r?.user_id === id ? String(r?.enrollment_token || '') : '' }
  })
  const { id, email, token } = issued
  if (!token) throw new Error('No enrollment token for the first Super Admin')
  const [begun] = await app`select secret_base32 from voxbazaar.staff_mfa_begin(${token})`
  const [confirmed] = await app`select voxbazaar.staff_mfa_confirm(${token}, ${totp(String(begun?.secret_base32), -1)}) as ok`
  if (confirmed?.ok !== true) throw new Error('Super Admin second factor was not confirmed')
  await migrator.begin(async tx => {
    await tx.unsafe('SET LOCAL ROLE vb_owner')
    await tx`select voxbazaar.request_password_reset(${email})`
  })
  const [claimed] = await mailer`select id, claim_token from voxbazaar.claim_outbox(1)`
  if (!claimed?.id || !claimed.claim_token) throw new Error('Canary reset mail was not queued')
  const [done] = await mailer`select voxbazaar.complete_outbox(${claimed.id}, ${claimed.claim_token}) as ok`
  if (done?.ok !== true) throw new Error('Canary reset mail was not acknowledged')
  return { superAdminId: id, canaryMailId: String(claimed.id) }
}
