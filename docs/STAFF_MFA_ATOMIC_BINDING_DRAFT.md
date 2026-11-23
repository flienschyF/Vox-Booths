# Staff MFA atomic binding — isolated backend draft

Date: 2026-11-15. Base: PR #67 at `033e620b39203d6e2af4c3e4cfb0ef56877c6a52`. This is an API-only, merge-blocked implementation of the single staff-login contract documented in PR #62 revision 8. No database migrations, fixtures, SQL proposal hashes, payment flags, deployment settings or runtime grants are changed.

## Change
The prior flow called `open_staff_session(user_id,totp)` and then `bind_staff_login(refresh,staff_token)`. Revision 8 has no separate binder. It requires `open_staff_session(login_session_id,user_id,totp)` so an MFA staff session is created already bound to the very login session returned by `issue_verified_login`. The API now sends `issued.session_id` as the first argument and refuses a missing session token. Missing TOTP and invalid TOTP both revoke the just-issued refresh token before denying login. Public response, cookie behavior, user role checks, and TOTP error codes remain unchanged.

## Validation boundaries
- `apps/api/test/staff-mfa-binding.test.ts` is a source-level regression contract, not a mocked behavioral proof. It must pass in CI with the existing Bun test command.
- Mandatory before merge: replay actual HTTP Buyer/Vendor/Admin sign-ins on a fresh identity-checked, disposable PostgreSQL 17.11 cluster with the revision 8 candidate `0008–0010`, without the obsolete unnumbered session amendment. Verify correct login-family binding, expired/revoked staff session behavior, MFA failures, and privilege/grant results. The existing PR #64 fixture is pinned to an older database revision and is NOT evidence for this change.
- Re-pin the PostgreSQL fixture only after independent database review. Do not repin hashes automatically or loosen R10/RT01 assertions.
- Seller verification/review adapters, staff provisioning/enrollment and `0011` mailer canary remain separate unfinished work.
- RT01 arbitrary buyer/seller issuance remains HIGH/OPEN; R10 must still fail until a separately approved mitigation passes with the restricted `vb_app` identity. Option B / proposed `0012` is neither implemented nor authorized here.

## Release gates
Draft only. Independent review, backend/DB integration, PostgreSQL-17 behavioral tests and frozen-tree final gate are outstanding. No merge, maintained-migration promotion, hosted database write, Stripe/Shippo activation, email send, deployment or production authorization. Payment safety/monitor/Connect activation flags must stay false.
