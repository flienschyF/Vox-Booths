import { expect, test } from 'bun:test'
import { fileURLToPath } from 'node:url'

// Isolate module mocks from all other test files, including the DB-reset suite.
if (process.env.VB_PAYMENT_SAFETY_CHILD === '1') {
  await import('./payment-safety.cases')
} else {
  test('Payment configuration regressions (isolated, no database or Stripe calls)', async () => {
    const child = Bun.spawn([process.execPath, 'test', './test/payment-safety.test.ts'], {
      cwd: fileURLToPath(new URL('..', import.meta.url)),
      env: { ...process.env, VB_PAYMENT_SAFETY_CHILD: '1' }, stdout: 'pipe', stderr: 'pipe',
    })
    const [stdout, stderr, exitCode] = await Promise.all([
      new Response(child.stdout).text(), new Response(child.stderr).text(), child.exited,
    ])
    console.log(stdout + stderr)
    expect(exitCode, 'Isolated payment-configuration suite must pass').toBe(0)
  }, 20_000)
}
