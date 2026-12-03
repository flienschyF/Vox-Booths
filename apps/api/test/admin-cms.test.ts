import { expect, test } from 'bun:test'
import { fileURLToPath } from 'node:url'

// Keep module mocks in a child process, away from the other suites.
if (process.env.VB_ADMIN_CMS_CHILD === '1') {
  await import('./admin-cms.cases')
} else {
  test('admin CMS: photos, hero and categories (isolated, no database)', async () => {
    const child = Bun.spawn([process.execPath, 'test', './test/admin-cms.test.ts'], {
      cwd: fileURLToPath(new URL('..', import.meta.url)),
      env: { ...process.env, VB_ADMIN_CMS_CHILD: '1' },
      stdout: 'pipe', stderr: 'pipe',
    })
    const [stdout, stderr, exitCode] = await Promise.all([new Response(child.stdout).text(), new Response(child.stderr).text(), child.exited])
    if (exitCode !== 0) console.log(stdout + stderr)
    expect(exitCode, 'Isolated admin CMS suite must pass').toBe(0)
  }, 60_000)
}
