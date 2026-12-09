'use client'
// Marketplace Admin staff setup: enrollment token -> QR code and manual key -> 6-digit code.
// The token and the secret live only in this component's state. They are never put in the URL or browser storage, and the
// QR code is drawn here because the otpauth URI contains the secret and must not go to any QR service.
import { useMemo, useState, type FormEvent, type ReactNode } from 'react'
import qrcode from 'qrcode-generator'
import { CheckCircle2, ShieldCheck } from 'lucide-react'
import { api } from '../api'
import { fieldErrors } from '../lib/useResource'
import { href } from '../lib/router'
import { inputClass } from '../seller/ui'

const QUIET_ZONE = 4

function QrCode({ value }: { value: string }) {
  const { size, path } = useMemo(() => {
    const qr = qrcode(0, 'M'); qr.addData(value, 'Byte'); qr.make()
    const count = qr.getModuleCount(); let d = ''
    for (let row = 0; row < count; row++) for (let col = 0; col < count; col++) if (qr.isDark(row, col)) d += `M${col} ${row}h1v1h-1z`
    return { size: count, path: d }
  }, [value])
  return <svg role="img" aria-label="QR code for your authenticator app" data-testid="enrollment-qr" viewBox={`${-QUIET_ZONE} ${-QUIET_ZONE} ${size + QUIET_ZONE * 2} ${size + QUIET_ZONE * 2}`}
    shapeRendering="crispEdges" className="mx-auto block h-56 w-56 max-w-full rounded-xl border border-line bg-surface"><path d={path} fill="#000" /></svg>
}

function Shell({ step, title, intro, children }: { step?: number; title: string; intro?: ReactNode; children: ReactNode }) {
  return <main id="main" className="flex min-h-dvh items-start justify-center bg-canvas px-4 py-8 sm:items-center sm:py-12">
    <section className="w-full max-w-[480px] rounded-2xl border border-line bg-surface p-5 shadow-sm sm:p-8">
      <p className="m-0 flex items-center gap-2 text-xs font-bold uppercase tracking-[.08em] text-vb-blue-text"><ShieldCheck size={16} aria-hidden="true" />Marketplace Admin{step ? ` · Step ${step} of 2` : ''}</p>
      <h1 className="m-0 mt-3 font-display text-[28px] font-semibold leading-tight text-ink">{title}</h1>
      {intro && <p className="m-0 mt-2 text-[15px] leading-relaxed text-muted">{intro}</p>}
      <div className="mt-6">{children}</div>
    </section>
  </main>
}

function Problem({ error }: { error: any }) {
  return error ? <p role="alert" className="m-0 mt-3 rounded-lg bg-danger-wash px-3 py-2 text-sm font-medium text-danger">{error.message}</p> : null
}

export function StaffEnrollmentPage() {
  const [token, setToken] = useState(''), [setup, setSetup] = useState<{ secret: string; otpauthUri: string } | null>(null)
  const [code, setCode] = useState(''), [done, setDone] = useState(false), [busy, setBusy] = useState(false), [error, setError] = useState<any>(null)
  const errs = error?.status === 422 ? fieldErrors(error) : {}
  const general = error && !Object.keys(errs).length ? error : null

  const begin = async (e: FormEvent) => {
    e.preventDefault(); if (busy) return
    setBusy(true); setError(null)
    try { setSetup(await api.admin.mfaBegin({ token: token.trim() })) } catch (err) { setError(err) } finally { setBusy(false) }
  }
  const confirm = async (e: FormEvent) => {
    e.preventDefault(); if (busy) return
    setBusy(true); setError(null)
    try { await api.admin.mfaConfirm({ token: token.trim(), code }); setToken(''); setSetup(null); setCode(''); setDone(true) } catch (err) { setError(err) } finally { setBusy(false) }
  }

  if (done) return <Shell title="Your authenticator is set up">
    <p className="m-0 flex items-start gap-2 text-[15px] leading-relaxed text-ink" role="status"><CheckCircle2 size={20} aria-hidden="true" className="mt-0.5 shrink-0 text-success" />You can now sign in to Marketplace Admin with your password and a code from your authenticator app.</p>
    <a href={href('/login')} className="vbx-btn mt-6 w-full no-underline">Sign in</a>
  </Shell>

  if (setup) return <Shell step={2} title="Add VoxBooths to your authenticator" intro="Scan the QR code with your authenticator app, then enter the 6-digit code it shows. Your app lists it under its earlier name, “VoxBazaar”.">
    <p className="m-0 mb-4 rounded-lg bg-warn-wash px-3 py-2 text-sm font-medium text-warn">This key is shown only once. Don’t close or reload this page until you finish.</p>
    <QrCode value={setup.otpauthUri} />
    <p className="m-0 mt-4 text-sm font-semibold text-ink">Can’t scan it? Enter this key manually</p>
    <code data-testid="enrollment-key" className="mt-1.5 block select-all break-words rounded-lg bg-canvas px-3 py-2.5 font-mono text-[15px] tracking-wide text-ink">{setup.secret.match(/.{1,4}/g)?.join(' ')}</code>
    <form onSubmit={confirm} noValidate className="mt-5">
      <label htmlFor="enrollment-code" className="block text-sm font-semibold text-ink">6-digit code</label>
      <input id="enrollment-code" value={code} onChange={(e) => { setCode(e.target.value.replace(/\D/g, '').slice(0, 6)); setError(null) }} inputMode="numeric" autoComplete="one-time-code" maxLength={6} required
        aria-invalid={!!errs.code || undefined} aria-describedby={errs.code ? 'enrollment-code-error' : undefined} className={inputClass + ' mt-1.5 font-mono tracking-[.2em]'} />
      {errs.code && <p id="enrollment-code-error" role="alert" className="m-0 mt-1.5 text-sm font-semibold text-danger">{errs.code}</p>}
      <Problem error={general} />
      <button type="submit" disabled={busy || code.length !== 6} className="vbx-btn mt-5 w-full">{busy ? 'Checking…' : 'Finish setup'}</button>
    </form>
  </Shell>

  return <Shell step={1} title="Set up your staff sign-in" intro="Enter the enrollment token your Super Admin gave you. Have your authenticator app ready: the token works once and is valid for 72 hours.">
    <form onSubmit={begin} noValidate>
      <label htmlFor="enrollment-token-input" className="block text-sm font-semibold text-ink">Enrollment token</label>
      <input id="enrollment-token-input" value={token} onChange={(e) => { setToken(e.target.value); setError(null) }} autoComplete="off" autoCapitalize="off" spellCheck={false} required
        aria-invalid={!!errs.token || undefined} aria-describedby={errs.token ? 'enrollment-token-error' : undefined} className={inputClass + ' mt-1.5 font-mono'} />
      {errs.token && <p id="enrollment-token-error" role="alert" className="m-0 mt-1.5 text-sm font-semibold text-danger">{errs.token}</p>}
      <Problem error={general} />
      <button type="submit" disabled={busy || !token.trim()} className="vbx-btn mt-5 w-full">{busy ? 'Checking…' : 'Continue'}</button>
    </form>
  </Shell>
}
