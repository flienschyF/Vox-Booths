import { expect, test } from 'bun:test'
import { fileURLToPath } from 'node:url'
if (process.env.VB_STRIPE_TEST_SAFETY_CHILD === '1') await import('./stripe-test-safety.cases')
else test('Stripe Test Mode hardening (isolated; synthetic transport only)', async () => {
  const child = Bun.spawn([process.execPath,'test','./test/stripe-test-safety.test.ts'], {
    cwd:fileURLToPath(new URL('..',import.meta.url)),env:{...process.env,VB_STRIPE_TEST_SAFETY_CHILD:'1'},stdout:'pipe',stderr:'pipe' })
  const [out,err,code] = await Promise.all([new Response(child.stdout).text(),new Response(child.stderr).text(),child.exited])
  console.log(out+err); expect(code).toBe(0); expect(out+err).toMatch(/\b58 pass\b/); expect(out+err).not.toMatch(/\b[1-9][0-9]* skip\b/)
},30000)

