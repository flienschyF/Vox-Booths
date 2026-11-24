import { describe, expect, test } from 'bun:test'
import { networkInterfaces } from 'node:os'
import { listenPlan, startApi } from '../src/lib/listen'

// No database. The last test opens a real listener on an ephemeral loopback port and closes it.

describe('listen plan', () => {
  test.each(['development', 'test'])('%s without API_HOST listens on 127.0.0.1 and ::1 only', (NODE_ENV) => {
    expect(listenPlan({ NODE_ENV })).toEqual({ hosts: ['127.0.0.1', '::1'], implicit: true })
  })
  test.each(['127.0.0.1', '::1', '[::1]', 'localhost', 'LOCALHOST'])('development accepts the loopback API_HOST %s', (API_HOST) => {
    const plan = listenPlan({ NODE_ENV: 'development', API_HOST })
    expect(plan.implicit).toBe(false)
    expect(plan.hosts).toHaveLength(1)
    expect(['127.0.0.1', '::1', 'localhost']).toContain(plan.hosts[0]!)
  })
  test.each(['0.0.0.0', '::', '192.168.1.20', 'example.test', '10.0.0.5'])('development refuses the non-loopback API_HOST %s', (API_HOST) => {
    expect(() => listenPlan({ NODE_ENV: 'development', API_HOST })).toThrow('API_HOST must be 127.0.0.1, ::1 or localhost in local development')
    expect(() => listenPlan({ NODE_ENV: 'test', API_HOST })).toThrow('API_HOST must be 127.0.0.1, ::1 or localhost')
  })
  test.each(['production', 'staging', undefined])('NODE_ENV=%s requires an explicit API_HOST', (NODE_ENV) => {
    expect(() => listenPlan({ NODE_ENV })).toThrow('API_HOST is required outside local development')
    expect(() => listenPlan({ NODE_ENV, API_HOST: '  ' })).toThrow('API_HOST is required')
  })
  test.each(['0.0.0.0', '::', '10.0.0.5', 'fly-local-6pn', '[::]'])('production keeps the configured host %s', (API_HOST) => {
    expect(listenPlan({ NODE_ENV: 'production', API_HOST })).toEqual({ hosts: [API_HOST.replace(/^\[(.*)\]$/, '$1')], implicit: false })
  })
  test.each(['http://0.0.0.0', '0.0.0.0:4000/x', 'a b', 'host;rm'])('production refuses the malformed API_HOST %s', (API_HOST) => {
    expect(() => listenPlan({ NODE_ENV: 'production', API_HOST })).toThrow('API_HOST must be a hostname or IP address')
  })
  test('error messages never echo the configured value', () => {
    try { listenPlan({ NODE_ENV: 'development', API_HOST: '203.0.113.77' }); throw new Error('expected a refusal') }
    catch (e: any) { expect(String(e.message)).not.toContain('203.0.113.77') }
  })
})

describe('startApi', () => {
  const fakeServe = (failOn: string[] = []) => {
    const calls: any[] = [], stopped: string[] = []
    const serve = (o: any) => {
      calls.push(o)
      if (failOn.includes(o.hostname)) throw new Error('EADDRNOTAVAIL')
      return { url: new URL(`http://${o.hostname.includes(':') ? `[${o.hostname}]` : o.hostname}:${o.port}/`), stop: () => { stopped.push(o.hostname) } }
    }
    return { serve, calls, stopped }
  }
  test('starts one listener per host with the same options and port', () => {
    const f = fakeServe()
    const servers = startApi({ hosts: ['127.0.0.1', '::1'], implicit: true }, { port: 4000, maxRequestBodySize: 1 }, f.serve, () => {})
    expect(servers).toHaveLength(2)
    expect(f.calls.map((c) => [c.hostname, c.port, c.maxRequestBodySize])).toEqual([['127.0.0.1', 4000, 1], ['::1', 4000, 1]])
  })
  test('with the implicit local default, a machine without IPv6 loopback still starts on 127.0.0.1', () => {
    const f = fakeServe(['::1']), lines: any[] = []
    const servers = startApi({ hosts: ['127.0.0.1', '::1'], implicit: true }, { port: 4000 }, f.serve, (l) => lines.push(l))
    expect(servers).toHaveLength(1)
    expect(lines).toEqual([{ event: 'api_listen_skipped', hostname: '::1' }])
  })
  test('an explicitly configured host must bind; the first listener failing always fails startup', () => {
    expect(() => startApi({ hosts: ['::1'], implicit: false }, { port: 4000 }, fakeServe(['::1']).serve, () => {})).toThrow('EADDRNOTAVAIL')
    const f = fakeServe(['127.0.0.1'])
    expect(() => startApi({ hosts: ['127.0.0.1', '::1'], implicit: true }, { port: 4000 }, f.serve, () => {})).toThrow('EADDRNOTAVAIL')
    expect(f.calls).toHaveLength(1)
  })
  test('the real local default answers on loopback and not on a LAN address', async () => {
    const servers = startApi(listenPlan({ NODE_ENV: 'test' }), { port: 0, fetch: () => new Response('ok') }, undefined, () => {})
    try {
      const v4 = servers.find((s) => s.url.hostname === '127.0.0.1')!
      expect(v4).toBeDefined()
      expect(await (await fetch(v4.url)).text()).toBe('ok')
      const lan = Object.values(networkInterfaces()).flat().find((a) => a && a.family === 'IPv4' && !a.internal)?.address
      if (lan) await expect(fetch(`http://${lan}:${v4.url.port}/`, { signal: AbortSignal.timeout(3000) })).rejects.toBeDefined()
    } finally { for (const s of servers) s.stop(true) }
  })
})
