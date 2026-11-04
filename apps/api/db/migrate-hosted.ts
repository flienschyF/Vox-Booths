// OFFLINE ONLY. Deliberately no SQL client, bootstrap, seed, runtime DB or .env imports.
import { readFile } from 'node:fs/promises'
import { loadMigrations } from './migration-plan'
import { prepareHostedMigrationPlan } from './hosted-migration-plan'

export async function main(args = process.argv.slice(2)) {
  let targetFile: string | undefined
  const seen = new Set<string>()
  for (let i = 0; i < args.length; i++) {
    const arg = args[i]!
    if (seen.has(arg)) throw new Error('Duplicate hosted planning option')
    seen.add(arg)
    if (arg === '--dry-run') continue
    if (arg === '--target-review-file' && args[i + 1] && !args[i + 1]!.startsWith('--')) {
      targetFile = args[++i]; continue
    }
    // --apply and any supposed approval/force flag are rejected BEFORE file reading.
    throw new Error('Hosted execution is unavailable: offline review only; live identity and separate approvals remain pending')
  }
  let target: unknown
  if (targetFile !== undefined) {
    try {
      const text = await readFile(targetFile, 'utf8')
      if (Buffer.byteLength(text) > 16384) throw new Error('oversized')
      target = JSON.parse(text)
    } catch { throw new Error('Cannot read hosted target review; no input details logged') }
  }
  const plan = prepareHostedMigrationPlan(await loadMigrations(), target)
  console.log(JSON.stringify(plan, null, 2))
  return plan
}
if (import.meta.main) {
  try { await main() } catch {
    console.error('Hosted planning refused. No connection, bootstrap, migration or seed is authorized.')
    process.exitCode = 1
  }
}
