import { expect, test } from 'bun:test'
import { fileURLToPath } from 'node:url'

// Keep module mocks in a child process, away from the other suites.
if (process.env.VB_CATALOG_PRICE_CHILD === '1') {
  await import('./catalog-price-filter.cases')
} else {
  test('catalog price filter (isolated, no database)', async () => {
    const child = Bun.spawn([process.execPath, 'test', './test/catalog-price-filter.test.ts'], {
      cwd: fileURLToPath(new URL('..', import.meta.url)),
      env: { ...process.env, VB_CATALOG_PRICE_CHILD: '1' },
      stdout: 'pipe', stderr: 'pipe',
    })
    const [stdout, stderr, exitCode] = await Promise.all([new Response(child.stdout).text(), new Response(child.stderr).text(), child.exited])
    if (exitCode !== 0) console.log(stdout + stderr)
    expect(exitCode, 'Isolated catalog price filter suite must pass').toBe(0)
  }, 60_000)
}
