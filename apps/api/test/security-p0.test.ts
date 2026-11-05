import { expect, test } from 'bun:test'
import { fileURLToPath } from 'node:url'

// Keep module mocks in a child process, away from the existing integration suite.
if (process.env.VB_SECURITY_P0_CHILD === '1') {
  await import('./security-p0.cases')
} else {
  test('P0 authorization and privacy HTTP regressions (isolated, no database)', async () => {
    const child = Bun.spawn([process.execPath, 'test', './test/security-p0.test.ts'], {
      cwd: fileURLToPath(new URL('..', import.meta.url)),
      env: { ...process.env, VB_SECURITY_P0_CHILD: '1' },
      stdout: 'pipe', stderr: 'pipe',
    })
    const [stdout, stderr, exitCode] = await Promise.all([
      new Response(child.stdout).text(), new Response(child.stderr).text(), child.exited,
    ])
    const output = stdout + stderr
    console.log(output)
    expect(exitCode, 'Isolated P0 regression suite must pass').toBe(0)
  }, 20_000)
}
