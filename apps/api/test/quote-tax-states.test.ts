import { expect, test } from 'bun:test'
import { fileURLToPath } from 'node:url'

// Keep module mocks in a child process, away from the other suites.
if (process.env.VB_QUOTE_TAX_CHILD === '1') {
  await import('./quote-tax-states.cases')
} else {
  test('quote tax by state (isolated, no database)', async () => {
    const child = Bun.spawn([process.execPath, 'test', './test/quote-tax-states.test.ts'], {
      cwd: fileURLToPath(new URL('..', import.meta.url)),
      env: { ...process.env, VB_QUOTE_TAX_CHILD: '1' },
      stdout: 'pipe', stderr: 'pipe',
    })
    const [stdout, stderr, exitCode] = await Promise.all([new Response(child.stdout).text(), new Response(child.stderr).text(), child.exited])
    if (exitCode !== 0) console.log(stdout + stderr)
    expect(exitCode, 'Isolated quote tax suite must pass').toBe(0)
  }, 60_000)
}
