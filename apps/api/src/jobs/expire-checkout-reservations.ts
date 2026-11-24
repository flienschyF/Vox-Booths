// Explicit operator command only. Never started by the API or migration runner.
// Cancels unpaid Stripe checkouts past their reservation expiry and releases their stock. A payment that succeeded
// or is still processing is left for its signed webhook; nothing is released before Stripe confirms the cancellation.
if (!process.argv.includes('--run')) {
  console.log('Usage: bun src/jobs/expire-checkout-reservations.ts --run [--limit=5]. Requires approved DB/provider access.')
} else {
  const arg = process.argv.find(a => a.startsWith('--limit='))
  const limit = arg ? Number(arg.slice(8)) : 5
  if (!Number.isInteger(limit) || limit < 1 || limit > 100) throw new Error('Limit must be 1..100')
  const { runExpiryBatch } = await import('../lib/checkout-expiry-report')
  const { report, exitCode } = await runExpiryBatch(async n => {
    const { expireCheckoutReservations } = await import('../lib/checkout-safety')
    return expireCheckoutReservations(n)
  }, limit)
  console.log(JSON.stringify(report))
  process.exit(exitCode)
}
export {}
