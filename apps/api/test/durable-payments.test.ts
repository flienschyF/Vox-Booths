import { expect, test } from 'bun:test'
import { fileURLToPath } from 'node:url'
if (process.env.VB_DURABLE_PAYMENTS_CHILD === '1') {
  await import('./durable-payments.cases')
} else {
  test('Durable payment regressions (isolated; no PostgreSQL or real Stripe)', async()=>{
    const child=Bun.spawn([process.execPath,'test','./test/durable-payments.test.ts'],{
      cwd:fileURLToPath(new URL('..',import.meta.url)), env:{...process.env,VB_DURABLE_PAYMENTS_CHILD:'1'},stdout:'pipe',stderr:'pipe',
    })
    const [out,err,code]=await Promise.all([new Response(child.stdout).text(),new Response(child.stderr).text(),child.exited])
    console.log(out+err); expect(code).toBe(0)
  },30_000)
}
