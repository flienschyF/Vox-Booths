// Fills the development database with demo data, only through the running local API.
// Run from the repo root, with the API already started by dev:supabase:
//   corepack pnpm --filter @voxbazaar/api demo:populate
// Prints counts and the two demo logins. The Super Admin credentials are prompted for, never stored or printed.
import { randomBytes } from 'node:crypto'
import { createInterface } from 'node:readline/promises'
import { readHidden } from './read-hidden'
import { SetupCheckError } from './supabase-env'
import { ApiClient, assertLocalApi, DEMO_BUYER_EMAIL, DEMO_SELLER_EMAIL, populateDemoData, type DemoCounts } from './demo-populate-core'

/** 24 random characters, satisfying the API's strength rule (8+ with a letter and a number). */
const demoPassword = () => 'Vb' + randomBytes(12).toString('base64url').replace(/[^A-Za-z0-9]/g, 'x') + '7'

async function main() {
  if (!process.stdin.isTTY) throw new SetupCheckError('interactive-terminal')
  const baseUrl = assertLocalApi(process.env.DEMO_API_URL?.trim() || 'http://localhost:4000')
  const client = new ApiClient(baseUrl, fetch as never)
  await client.call('api-health', 'GET', '/api/health')

  const rl = createInterface({ input: process.stdin, output: process.stdout })
  let counts: DemoCounts
  const sellerPassword = demoPassword(), buyerPassword = demoPassword()
  try {
    const email = (await rl.question('Super Admin email: ')).trim()
    rl.pause()
    const password = await readHidden('Super Admin password (hidden): ', process.stdin, process.stdout)
    const totp = await readHidden('6-digit authenticator code (hidden): ', process.stdin, process.stdout)
    const signedIn = await client.call('admin-login', 'POST', '/api/auth/login', { body: { email, password, totp: totp.trim(), client: 'mobile' } })
    if (!signedIn?.staffToken) throw new SetupCheckError('staff-session')

    counts = await populateDemoData({
      client,
      admin: { accessToken: signedIn.accessToken, staffToken: signedIn.staffToken },
      sellerPassword, buyerPassword,
      existingSellerPassword: async () => {
        rl.pause()
        return readHidden('The demo seller exists. Its password to add listings (hidden, empty to skip): ', process.stdin, process.stdout)
      },
      makeFormData: (png, name) => {
        const form = new FormData()
        form.append('file', new File([new Uint8Array(png)], name, { type: 'image/png' }))
        return form
      },
    })
  } finally { rl.close() }

  console.log([
    'categories created: ' + counts.categoriesCreated + ', already there: ' + counts.categoriesSkipped,
    'seller account created: ' + (counts.sellerCreated ? 'yes' : 'no, it already existed'),
    'shop approved: ' + (counts.shopApproved ? 'yes' : 'no change'),
    'listings created: ' + counts.productsCreated + ', already there: ' + counts.productsSkipped,
    'buyer account created: ' + (counts.buyerCreated ? 'yes' : 'no, it already existed'),
  ].join('\n'))
  if (counts.productsUnavailable) console.log('listings skipped: the demo seller already existed and no password was given for it')
  // Printed once, here only. Nothing writes these to a file.
  if (counts.sellerCreated) console.log('\ndemo seller: ' + DEMO_SELLER_EMAIL + '  password: ' + sellerPassword)
  if (counts.buyerCreated) console.log('demo buyer:  ' + DEMO_BUYER_EMAIL + '  password: ' + buyerPassword)
  console.log('\nOK')
}

main().then(() => process.exit(0), (e) => {
  console.log('FAILED: ' + (e instanceof SetupCheckError ? e.message : 'unexpected-error'))
  process.exit(1)
})
