// Interactive: writes apps/api/.env.supabase from .env.supabase.example without any value passing through logs.
// Run from the repo root: corepack pnpm --filter @voxbazaar/api setup:supabase
// Prints only "OK" or "FAILED: <check>". The password is read with echo off; JWT_SECRET is generated here.
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { createInterface } from 'node:readline/promises'
import { buildValues, renderEnv, SetupCheckError } from './supabase-env'
import { readHidden } from './read-hidden'

const root = join(import.meta.dir, '..')
const TEMPLATE = join(root, '.env.supabase.example')
const TARGET = join(root, '.env.supabase')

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
    const password = await readHidden('vb_app password (hidden): ', process.stdin, process.stdout)
    const values = buildValues({ projectRef, poolerHost, password, caFile })
    writeFileSync(TARGET, renderEnv(readFileSync(TEMPLATE, 'utf8'), values), { mode: 0o600 })
  } finally { rl.close() }
}

main().then(() => { console.log('OK'); process.exit(0) }, (e) => {
  console.log('FAILED: ' + (e instanceof SetupCheckError ? e.check : 'unexpected-error'))
  process.exit(1)
})
