import { expect, test } from 'bun:test'
import { fileURLToPath } from 'node:url'

// Keep module mocks in a child process, away from the other suites and the DB-reset suite.
if (process.env.VB_SHOP_STATUS_CHILD === '1') {
  await import('./shop-status.cases')
} else {
  test('shop status and payout onboarding regressions (isolated, no database)', async () => {
    const child = Bun.spawn([process.execPath, 'test', './test/shop-status.test.ts'], {
      cwd: fileURLToPath(new URL('..', import.meta.url)),
      env: { ...process.env, VB_SHOP_STATUS_CHILD: '1' },
      stdout: 'pipe', stderr: 'pipe',
    })
    const [stdout, stderr, exitCode] = await Promise.all([
      new Response(child.stdout).text(), new Response(child.stderr).text(), child.exited,
    ])
    console.log(stdout + stderr)
    expect(exitCode, 'Isolated shop status suite must pass').toBe(0)
  }, 20_000)
}
