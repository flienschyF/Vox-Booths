/** Common API/UI interpretation: review always takes priority over paid, failed or canceled labels. */
export function checkoutState(p: any): 'review' | 'paid' | 'expired' | 'active' {
  if (!p || p.reconciliationRequired || p.refundReconciliationRequired) return 'review'
  if (p.status === 'paid' && !p.stockReleasedAt) return 'paid'
  if (p.status === 'failed' && p.stockReleasedAt) return 'expired'
  return p.status === 'requires_payment' && !p.stockReleasedAt ? 'active' : 'review'
}
