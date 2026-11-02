// Explicit operator command only. Never started by the API or migration runner.
if (!process.argv.includes('--run')) {
  console.log('Usage: bun src/jobs/recover-transfers.ts --run [--limit=25]. Requires approved DB/provider access.')
} else {
  const arg = process.argv.find(a => a.startsWith('--limit='))
  const limit = arg ? Number(arg.slice(8)) : 25
  if (!Number.isInteger(limit) || limit < 1 || limit > 100) throw new Error('Limit must be 1..100')
  const { recoverSellerTransfers } = await import('../lib/transfers')
  console.log(JSON.stringify(await recoverSellerTransfers(limit)))
  process.exit(0)
}
export {}
