import { describe, expect, test } from 'bun:test'
import { fileURLToPath } from 'node:url'

// The rate-limit cases mock modules, so they run in a child process, away from the other suites.
if (process.env.VB_CLIENT_IP_CHILD === '1') {
  await import('./client-ip.cases')
} else {
  const { clientIp, parseTrustedProxyHops } = await import('../src/lib/client-ip')
  const { loadEnv } = await import('../src/lib/env')
  const request = (forwarded?: string) => new Request('http://api.test/', { headers: forwarded === undefined ? {} : { 'x-forwarded-for': forwarded } })

  describe('TRUSTED_PROXY_HOPS parsing', () => {
    test.each([[undefined, 0], ['', 0], ['   ', 0], ['0', 0], ['1', 1], [' 2 ', 2]] as const)('%p means %d', (value, hops) => {
      expect(parseTrustedProxyHops(value)).toBe(hops)
    })
    test.each(['-1', '+1', '1.5', 'abc', '1e3', '0x10', '1 2', 'true', '9007199254740992'])('%s is refused', (value) => {
      expect(parseTrustedProxyHops(value)).toBeNull()
    })
    test('the API refuses to start on an invalid value, without echoing it', () => {
      let message = ''
      try { loadEnv({ NODE_ENV: 'test', TRUSTED_PROXY_HOPS: 'hidden-value' }) } catch (e: any) { message = e.message }
      expect(message).toContain('TRUSTED_PROXY_HOPS must be a whole number')
      expect(message).not.toContain('hidden-value')
    })
    test('the default is 0 and a valid value is loaded', () => {
      expect(loadEnv({ NODE_ENV: 'test' }).trustedProxyHops).toBe(0)
      expect(loadEnv({ NODE_ENV: 'test', TRUSTED_PROXY_HOPS: '2' }).trustedProxyHops).toBe(2)
    })
  })

  describe('client address', () => {
    test('by default a spoofed x-forwarded-for is ignored', () => {
      expect(clientIp(request('198.51.100.7'), '203.0.113.1')).toBe('203.0.113.1')
      expect(clientIp(request('198.51.100.7'), '203.0.113.1', 0)).toBe('203.0.113.1')
    })
    test('without a server the value stays local, whatever the header says', () => {
      expect(clientIp(request('198.51.100.7'), undefined)).toBe('local')
      expect(clientIp(request(), null, 0)).toBe('local')
    })
    test.each([
      [1, '198.51.100.9'],
      [2, '198.51.100.8'],
      [3, '198.51.100.7'],
    ])('%d hop(s) selects the entry that far from the right', (hops, expected) => {
      expect(clientIp(request('198.51.100.7, 198.51.100.8, 198.51.100.9'), '203.0.113.1', hops)).toBe(expected)
    })
    test('an address the client added on the left is not selected', () => {
      expect(clientIp(request('1.1.1.1, 2.2.2.2, 198.51.100.7'), '203.0.113.1', 1)).toBe('198.51.100.7')
    })
    test('repeated headers count as one list', () => {
      const headers = new Headers(); headers.append('x-forwarded-for', '1.1.1.1'); headers.append('x-forwarded-for', '198.51.100.7')
      expect(clientIp(new Request('http://api.test/', { headers }), '203.0.113.1', 1)).toBe('198.51.100.7')
    })
    test('IPv6 entries are accepted', () => {
      expect(clientIp(request('2001:db8::1'), '203.0.113.1', 1)).toBe('2001:db8::1')
    })
    test.each([
      ['no header', undefined, 1],
      ['an empty header', '', 1],
      ['fewer entries than hops', '198.51.100.7', 2],
      ['an entry that is not an address', 'unknown', 1],
      ['an empty entry', '198.51.100.7, ', 1],
    ])('%s falls back to the socket address', (_name, forwarded, hops) => {
      expect(clientIp(request(forwarded), '203.0.113.1', hops)).toBe('203.0.113.1')
    })
  })

  test('auth rate limit cannot be bypassed through x-forwarded-for (isolated, no database)', async () => {
    const child = Bun.spawn([process.execPath, 'test', './test/client-ip.test.ts'], {
      cwd: fileURLToPath(new URL('..', import.meta.url)),
      env: { ...process.env, VB_CLIENT_IP_CHILD: '1' },
      stdout: 'pipe', stderr: 'pipe',
    })
    const [stdout, stderr, exitCode] = await Promise.all([new Response(child.stdout).text(), new Response(child.stderr).text(), child.exited])
    if (exitCode !== 0) console.log(stdout + stderr)
    expect(exitCode, 'Isolated client address suite must pass').toBe(0)
  }, 120_000)
}
