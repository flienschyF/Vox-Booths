// Interactive: writes apps/api/.env.supabase from .env.supabase.example without any value passing through logs.
// Run from the repo root: corepack pnpm --filter @voxbazaar/api setup:supabase
// Prints only "OK" or "FAILED: <check>". The password is read with echo off; JWT_SECRET is generated here.
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { createInterface } from 'node:readline/promises'
import { buildValues, renderEnv, SetupCheckError } from './supabase-env'

const root = join(import.meta.dir, '..')
const TEMPLATE = join(root, '.env.supabase.example')
const TARGET = join(root, '.env.supabase')

function readHidden(prompt: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const stdin = process.stdin
    process.stdout.write(prompt)
    stdin.setRawMode(true); stdin.resume(); stdin.setEncoding('utf8')
    let value = ''
    const done = (err?: Error) => {
      stdin.setRawMode(false); stdin.pause(); stdin.off('data', onData); process.stdout.write('\n')
      err ? reject(err) : resolve(value)
    }
    const onData = (chunk: string) => {
      for (const ch of chunk) {
        if (ch === '\r' || ch === '\n') return done()
        if (ch === '\u0003') return done(new SetupCheckError('cancelled'))
        if (ch === '\u007f' || ch === '\b') value = value.slice(0, -1)
        else if (ch >= ' ') value += ch
      }
    }
    stdin.on('data', onData)
  })
}

async function main() {
  if (!process.stdin.isTTY) throw new SetupCheckError('interactive-terminal')
  if (!existsSync(TEMPLATE)) throw new SetupCheckError('template-exists')
  const rl = createInterface({ input: process.stdin, output: process.stdout })
  const ask = async (q: string) => (await rl.question(q)).trim()
  try {
    if (existsSync(TARGET) && (await ask('.env.supabase already exists. Overwrite? (yes/no) ')).toLowerCase() !== 'yes')
      throw new SetupCheckError('overwrite-declined')
    const projectRef = await ask('Supabase project ref: ')
    const poolerHost = await ask('Session pooler host (e.g. aws-0-<region>.pooler.supabase.com): ')
    const caFile = await ask('Absolute path to the Supabase CA file: ')
    rl.pause()
    const password = await readHidden('vb_app password (hidden): ')
    const values = buildValues({ projectRef, poolerHost, password, caFile })
    writeFileSync(TARGET, renderEnv(readFileSync(TEMPLATE, 'utf8'), values), { mode: 0o600 })
  } finally { rl.close() }
}

main().then(() => { console.log('OK'); process.exit(0) }, (e) => {
  console.log('FAILED: ' + (e instanceof SetupCheckError ? e.check : 'unexpected-error'))
  process.exit(1)
})
