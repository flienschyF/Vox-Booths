// Production build for the mock-backed browser tests (tests/e2e) ONLY. Never use it for a deployment.
// It sets an obviously fake Stripe publishable key through the environment of this one `next build`, so the
// checkout UI takes its normal "payments configured" path and the e2e suites can stub window.Stripe offline.
// The key is not real, is not in any .env file, and Stripe would reject it; normal builds are unaffected.
import { spawnSync } from 'node:child_process'
import { createRequire } from 'node:module'
import { writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

export const E2E_STRIPE_PLACEHOLDER = 'pk_test_e2e_placeholder_not_a_real_key'
const WEB_ROOT = fileURLToPath(new URL('..', import.meta.url))
const next = createRequire(join(WEB_ROOT, 'package.json')).resolve('next/dist/bin/next')

// API_URL stays unset so the /api rewrite targets the fixture on localhost:4000 (tests/support/browser.mjs).
const env = { ...process.env, NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY: E2E_STRIPE_PLACEHOLDER }
delete env.API_URL
const result = spawnSync(process.execPath, [next, 'build'], { cwd: WEB_ROOT, env, stdio: 'inherit' })
if (result.status !== 0) process.exit(result.status ?? 1)
writeFileSync(join(WEB_ROOT, '.next', 'E2E_BUILD.json'), JSON.stringify({ purpose: 'tests/e2e only', stripePublishableKey: 'placeholder' }) + '\n')
console.log('e2e build ready (placeholder Stripe key; not for deployment)')
