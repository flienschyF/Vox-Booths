// Event-loop impact of a main-thread Argon2id (what any WASM implementation does unless moved to a worker),
// approximated by argon2Sync, versus the async libuv-threadpool variant. 8 concurrent logins, 1 ms ticker.
import { argon2, argon2Sync, randomBytes } from 'node:crypto'
const p = { message: Buffer.from('Correct-horse-9'), nonce: randomBytes(32), memory: 65536, passes: 2, parallelism: 1, tagLength: 32 }
async function run(label: string, f: () => Promise<unknown>) {
  let ticks = 0, maxGap = 0, last = performance.now()
  const iv = setInterval(() => { const n = performance.now(); maxGap = Math.max(maxGap, n - last); last = n; ticks++ }, 1)
  const t = performance.now(); await Promise.all(Array.from({ length: 8 }, f)); const wall = performance.now() - t
  clearInterval(iv); console.log(`${label}: 8 logins ${wall.toFixed(0)} ms wall, longest event-loop stall ${maxGap.toFixed(0)} ms, ticks ${ticks}`)
}
await run('main-thread (argon2Sync, like WASM on the calling thread)', async () => { await null; argon2Sync('argon2id', p) })
await run('threadpool (async argon2)', () => new Promise((ok, no) => argon2('argon2id', p, (e, d) => e ? no(e) : ok(d))))
