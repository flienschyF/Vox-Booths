import { expect, test } from 'bun:test'
import { fileURLToPath } from 'node:url'

// Isolate module mocks from all other test files, including the DB-reset suite.
if (process.env.VB_CHECKOUT_SAFETY_CHILD === '1') {
  await import('./checkout-safety.cases')
} else {
  test('Checkout safety regressions (isolated; no PostgreSQL or real Stripe)', async () => {
    const child = Bun.spawn([process.execPath, 'test', './test/checkout-safety.test.ts'], {
      cwd: fileURLToPath(new URL('..', import.meta.url)),
      env: { ...process.env, VB_CHECKOUT_SAFETY_CHILD: '1' }, stdout: 'pipe', stderr: 'pipe',
    })
    const [stdout, stderr, exitCode] = await Promise.all([
      new Response(child.stdout).text(), new Response(child.stderr).text(), child.exited,
    ])
    console.log(stdout + stderr)
    expect(exitCode, 'Isolated checkout-safety suite must pass').toBe(0)
  }, 30_000)
}
