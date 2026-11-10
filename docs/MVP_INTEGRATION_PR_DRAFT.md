# Draft PR title

feat(mvp): integrate workflows and enforce real-backend security acceptance

# Draft PR body

Checkout contention could deadlock with normalized order-item triggers, removed products could be restored through seller archival, and failed frontend reads could appear empty. This change fixes those paths and makes buyer, seller and admin API workflows pass a mandatory, frozen-source acceptance gate against real PostgreSQL migrations and restricted grants.

The final logout hardening rejects misleading Content-Type values and prevents native body-token logout from clearing a browser cookie. Real HTTP and Chrome regressions verify that an untrusted request preserves the browser session while legitimate cookie and native logout keep working.

## Dependencies and scope

- Merge/review order: **#54 → #55 → this MVP PR**.
- Base: `feature/m3-payment-monitoring` (#55); head: `feature/mvp-integration-readiness`.
- Preserve hardened checkout idempotency, final-item recovery, payment uncertainty/M3 protections, and existing UI design. Shipping remains flat-rate/manual; Shippo is unwired.
- Cover account/session, catalog, seller application/approval, booth/product management, moderation, fulfillment/pickup, history, reviews and messaging through the actual frontend HTTP adapter and API.
- Freeze source before tests; run real migrations 0001–0007 on disposable PG17.11 as restricted roles. Synchronized 16-contender races must return one order/fifteen safe conflicts with one stock allocation.

## Validation and evidence

- Real API/adapter/workflow: **34 passed**, zero skips.
- Security/concurrency: **28 passed**, zero skips.
- Real Chrome + production Next + actual API: **9 passed**, zero mocked API responses, including the cross-origin logout attack with an actual cookie attached.
- Backend offline: **641 passed**; frontend unit/contract: **74 passed**.
- API/web/shared TypeScript and production web build: **PASS**.
- Clean pnpm 10.12.1 frozen-lockfile install into snapshot-owned dependencies/store; no dependency resolution through another worktree; lifecycle scripts disabled.
- Provider attempts, API errors and deadlocks: **0**. Owned database/server processes stopped; missing-prerequisite failures verified.

See `docs/MVP_FINAL_READINESS.md`, `docs/MVP_FINAL_READINESS_EVIDENCE.json`, and `docs/evidence/MVP_FINAL_SOURCE.json` for reproduction commands, exact source/changed-file identities, results and explicit historical external artifact locations.

## Remaining acceptance and activation gates

Seller/admin **browser write-form coverage remains incomplete**: application/verification/booth setup, product editing and conflict recovery, seller fulfillment/pickup/replies, and admin approval/moderation forms. API/adapter tests do not replace those browser milestones.

This PR authorizes no hosted database changes or backend activation. Hosted post-migration identity/grant/TLS verification remains separate. Stripe test mode, payments, refunds/transfers and deployment each require their own authorization and verification. Shippo remains separately reviewed and is not wired into checkout. No Supabase, Stripe or Shippo calls, real payments or hosted migrations were used for validation.
