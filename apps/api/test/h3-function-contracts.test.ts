import { expect, test } from 'bun:test'
import { fileURLToPath } from 'node:url'

// Keep module mocks in a child process, away from the other suites and the DB-reset suite.
if (process.env.VB_H3_CONTRACTS_CHILD === '1') {
  await import('./h3-function-contracts.cases')
} else {
  test('H3 database function contracts (isolated, no database)', async () => {
    const child = Bun.spawn([process.execPath, 'test', './test/h3-function-contracts.test.ts'], {
      cwd: fileURLToPath(new URL('..', import.meta.url)),
      env: { ...process.env, VB_H3_CONTRACTS_CHILD: '1' },
      stdout: 'pipe', stderr: 'pipe',
    })
    const [stdout, stderr, exitCode] = await Promise.all([
      new Response(child.stdout).text(), new Response(child.stderr).text(), child.exited,
    ])
    console.log(stdout + stderr)
    expect(exitCode, 'Isolated H3 contract suite must pass').toBe(0)
  }, 30_000)
}
