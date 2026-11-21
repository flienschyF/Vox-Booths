// Option B feasibility spike (owner-approved 2026-11-13): Argon2id stays in the API; the database would only compare
// SHA-256(raw Argon2id digest) with a stored verifier that vb_app cannot read. This script checks, with NO new
// dependency, that the API can recompute the raw digest of hashes created today by Bun.password, how long it takes,
// and prints PHC|expected-verifier lines for the SQL half of the spike (run-spike.sh). Nothing here changes auth.
import { argon2, argon2Sync, createHash, timingSafeEqual } from 'node:crypto'

const b64 = (s: string) => Buffer.from(s + '='.repeat((4 - (s.length % 4)) % 4), 'base64')
export function parsePhc(phc: string) {
  const m = /^\$argon2id\$v=19\$m=(\d+),t=(\d+),p=(\d+)\$([A-Za-z0-9+/]+)\$([A-Za-z0-9+/]+)$/.exec(phc)
  if (!m) throw new Error('not an Argon2id v19 PHC string')
  return { memory: +m[1], passes: +m[2], parallelism: +m[3], salt: b64(m[4]), digest: b64(m[5]) }
}
const params = (pw: string, p: ReturnType<typeof parsePhc>) =>
  ({ message: Buffer.from(pw, 'utf8'), nonce: p.salt, memory: p.memory, passes: p.passes, parallelism: p.parallelism, tagLength: p.digest.length })
const rawAsync = (pw: string, p: ReturnType<typeof parsePhc>) =>
  new Promise<Buffer>((ok, no) => argon2('argon2id', params(pw, p), (e, d) => (e ? no(e) : ok(d))))

const cases = ['Correct-horse-9', 'pässwörd-ÜTF8-✓-1', 'x'.repeat(200) + '1A', 'Short-1a', ' leading and trailing 1 ', '密码-パスワード-9a']
let equal = 0
const lines: string[] = []
for (const pw of cases) {
  const phc = await Bun.password.hash(pw, { algorithm: 'argon2id' })   // exactly what hashPassword() stores today
  const p = parsePhc(phc)
  const sync = argon2Sync('argon2id', params(pw, p)), asyncD = await rawAsync(pw, p)
  const same = timingSafeEqual(sync, p.digest) && timingSafeEqual(asyncD, p.digest)
  const wrong = !timingSafeEqual(await rawAsync(pw + '!', p), p.digest)
  if (same && wrong) equal++
  console.log(`${same && wrong ? 'EQUAL' : 'DIFF '} chars=${String([...pw].length).padStart(3)} bytes=${String(Buffer.byteLength(pw)).padStart(3)} m=${p.memory} t=${p.passes} p=${p.parallelism} salt=${p.salt.length}B digest=${p.digest.length}B wrong-password-differs=${wrong}`)
  lines.push(`${phc}|${createHash('sha256').update(asyncD).digest('hex')}`)
  sync.fill(0); asyncD.fill(0)                                          // do not keep password-equivalent bytes around
}
const phc = await Bun.password.hash('Correct-horse-9', { algorithm: 'argon2id' }), p = parsePhc(phc), N = 20
console.log('Bun.password.verify still accepts the stored string:', await Bun.password.verify('Correct-horse-9', phc))
let t = performance.now(); for (let i = 0; i < N; i++) await rawAsync('Correct-horse-9', p); const tA = (performance.now() - t) / N
t = performance.now(); for (let i = 0; i < N; i++) await Bun.password.verify('Correct-horse-9', phc); const tV = (performance.now() - t) / N
// Event loop: does the async variant block? Count 1 ms timer ticks while 4 digests are computed.
let ticks = 0; const iv = setInterval(() => ticks++, 1); t = performance.now()
await Promise.all([1, 2, 3, 4].map(() => rawAsync('Correct-horse-9', p))); const wall = performance.now() - t; clearInterval(iv)
console.log(`PERF per login: node:crypto argon2 (async) ${tA.toFixed(1)} ms vs Bun.password.verify ${tV.toFixed(1)} ms; 4 concurrent: ${wall.toFixed(0)} ms wall, ${ticks} timer ticks (event loop not blocked if ticks > 0)`)
console.log(`RESULT ${equal}/${cases.length} raw digests equal to Bun.password's; runtime Bun ${Bun.version}`)
await Bun.write(process.argv[2] || '/dev/null', lines.join('\n') + '\n')
