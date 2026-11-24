import { test, expect } from 'bun:test'
import { fileURLToPath } from 'node:url'
if (process.env.VB_PAYMENT_MONITOR_CHILD === '1') {
  await import('./payment-monitor.cases')
} else {
  test('M3 monitoring and webhook recovery (isolated; no DB/provider access)', async () => {
    const child = Bun.spawn([process.execPath, '--no-env-file', 'test', './test/payment-monitor.test.ts'], {
      cwd: fileURLToPath(new URL('..', import.meta.url)), env: { ...process.env, VB_PAYMENT_MONITOR_CHILD: '1' }, stdout: 'pipe', stderr: 'pipe',
    })
    const [stdout, stderr, code] = await Promise.all([new Response(child.stdout).text(), new Response(child.stderr).text(), child.exited])
    console.log(stdout + stderr); expect(code).toBe(0)
  }, 30_000)
}
