import { expect, test } from 'bun:test'
import { fileURLToPath } from 'node:url'

// Keep module mocks in a child process, away from the other suites and the DB-reset suite.
if (process.env.VB_ERROR_LOG_CHILD === '1') {
  await import('./error-log.cases')
} else {
  test('redacted logging of unhandled errors (isolated, no database)', async () => {
    const child = Bun.spawn([process.execPath, 'test', './test/error-log.test.ts'], {
      cwd: fileURLToPath(new URL('..', import.meta.url)),
      env: { ...process.env, VB_ERROR_LOG_CHILD: '1' },
      stdout: 'pipe', stderr: 'pipe',
    })
    const [stdout, stderr, exitCode] = await Promise.all([
      new Response(child.stdout).text(), new Response(child.stderr).text(), child.exited,
    ])
    console.log(stdout + stderr)
    expect(exitCode, 'Isolated error-log suite must pass').toBe(0)
  }, 30_000)
}
