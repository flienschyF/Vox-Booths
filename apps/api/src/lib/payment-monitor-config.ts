import { validateMonitorPolicy, EXPIRY_RETRY_ALLOWANCE_MS } from './payment-monitor'

/** Worker configuration needs no JWT or Stripe secrets. Never returns or logs unrelated environment values. */
export function loadPaymentMonitorConfig(e: Record<string, string | undefined> = process.env) {
  const whole = (name: string, fallback: number, max: number) => {
    const raw = e[name]?.trim()
    if (!raw) return fallback
    if (!/^\d{1,6}$/.test(raw) || Number(raw) < 1 || Number(raw) > max) throw new Error('Invalid '+name)
    return Number(raw)
  }
  if (e.PAYMENT_MONITOR_ENABLED && !['true','false'].includes(e.PAYMENT_MONITOR_ENABLED)) throw new Error('Invalid PAYMENT_MONITOR_ENABLED')
  const warnMinutes = whole('PAYMENT_MONITOR_WARN_MINUTES',60,43200)
  const reconcileMinutes = whole('PAYMENT_MONITOR_RECONCILE_MINUTES',180,43200)
  if (warnMinutes >= reconcileMinutes) throw new Error('PAYMENT_MONITOR_WARN_MINUTES must precede PAYMENT_MONITOR_RECONCILE_MINUTES')
  const policy = validateMonitorPolicy({ warnMinutes, reconcileMinutes, recheckMinutes: whole('PAYMENT_MONITOR_RECHECK_MINUTES',15,1440) })
  const reservationMinutes = whole('CHECKOUT_RESERVATION_MINUTES',60,1380)
  if (reservationMinutes < 15 || reconcileMinutes < reservationMinutes + EXPIRY_RETRY_ALLOWANCE_MS / 60_000)
    throw new Error('PAYMENT_MONITOR_RECONCILE_MINUTES must allow CHECKOUT_RESERVATION_MINUTES plus expiry retries')
  return { enabled: e.PAYMENT_MONITOR_ENABLED === 'true', ...policy }
}
