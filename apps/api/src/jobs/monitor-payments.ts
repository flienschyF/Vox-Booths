// Explicit database-only operator job. No provider, migration, refund, transfer or stock-release command is invoked.
export async function main(args = process.argv.slice(2)) {
  if (!args.includes('--run')) {
    console.log('Usage: bun --no-env-file src/jobs/monitor-payments.ts --run [--limit=25] [--budget-ms=20000]. Requires separately approved database access and PAYMENT_MONITOR_ENABLED=true.')
    return 0
  }
  const seen = new Set<string>()
  let limit = 25, budgetMs = 20_000
  for (const arg of args) {
    const key = arg.split('=')[0]!
    if (seen.has(key)) throw new Error('Duplicate payment monitor argument')
    seen.add(key)
    if (arg === '--run') continue
    if (/^--limit=\d+$/.test(arg)) limit = Number(arg.slice(8))
    else if (/^--budget-ms=\d+$/.test(arg)) budgetMs = Number(arg.slice(12))
    else throw new Error('Unknown payment monitor argument')
  }
  if (!Number.isInteger(limit) || limit < 1 || limit > 100 || !Number.isInteger(budgetMs) || budgetMs < 100 || budgetMs > 60_000) throw new Error('Invalid payment monitor bounds')
  const { loadPaymentMonitorConfig } = await import('../lib/payment-monitor-config')
  const e = { ...process.env }, config = loadPaymentMonitorConfig(e)
  if (!config.enabled) throw new Error('Payment monitoring is disabled')
  if (e.MIGRATION_DATABASE_URL) throw new Error('Payment monitoring refuses migration credentials')
  const { createPaymentMonitor, runPaymentMonitorBatch } = await import('../lib/payment-monitor')
  const { createPaymentMonitorStore, assertPaymentMonitorPrivileges } = await import('../lib/payment-monitor-store')
  const { loadDatabaseConfig } = await import('../lib/database-config')
  const { createDatabaseClient } = await import('../lib/database-client')
  const sql = createDatabaseClient(loadDatabaseConfig(e), e)
  try {
    await assertPaymentMonitorPrivileges(sql)
    const monitor = createPaymentMonitor(createPaymentMonitorStore(sql), config)
    const { report, exitCode } = await runPaymentMonitorBatch(runId => monitor.run(limit, budgetMs, runId))
    console.log(JSON.stringify(report))
    return exitCode
  } finally { await sql.close({ timeout: 5 }) }
}
if (import.meta.main) {
  try { process.exitCode = await main() }
  catch { console.error(JSON.stringify({ event: 'payment_monitor_batch', version: 1, status: 'failed', category: 'PAYMENT_MONITOR_START_FAILED' })); process.exitCode = 1 }
}
