import { test, expect } from 'bun:test'
import { main } from '../src/jobs/monitor-payments'
import { loadPaymentMonitorConfig } from '../src/lib/payment-monitor-config'
test('M3 job is inert without explicit run and refuses invalid bounds before configuration/SQL imports', async () => {
  expect(await main([])).toBe(0)
  for (const args of [['--run','--limit=0'],['--run','--budget-ms=99'],['--run','--limit=1','--limit=2'],['--run','--force']])
    await expect(main(args)).rejects.toThrow()
})
test('M3 job remains disabled by default before constructing a database client', async () => {
  await expect(main(['--run'])).rejects.toThrow('Payment monitoring is disabled')
})
test('worker policy needs no JWT/Stripe secrets and rejects migration credentials before database construction', async () => {
  expect(loadPaymentMonitorConfig({ PAYMENT_MONITOR_ENABLED:'true' }).enabled).toBe(true)
  const previousEnabled=process.env.PAYMENT_MONITOR_ENABLED,previousMigration=process.env.MIGRATION_DATABASE_URL
  process.env.PAYMENT_MONITOR_ENABLED='true';process.env.MIGRATION_DATABASE_URL='synthetic-never-connect'
  try{await expect(main(['--run'])).rejects.toThrow('migration credentials')}
  finally{
    if(previousEnabled===undefined)delete process.env.PAYMENT_MONITOR_ENABLED;else process.env.PAYMENT_MONITOR_ENABLED=previousEnabled
    if(previousMigration===undefined)delete process.env.MIGRATION_DATABASE_URL;else process.env.MIGRATION_DATABASE_URL=previousMigration
  }
})
