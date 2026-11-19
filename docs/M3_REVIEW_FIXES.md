# M3 independent review fixes — 2026-11-10

**GO for independent re-review of the offline fixes. BLOCKED for activation.** Based on the supplied F1–F7 findings; no separate Claude review artifact was found in this worktree. The worktree remains detached at PR #54 head `3d58a2ec1973e21980158bd4f0e3e59c1287db65`. Existing M3 work was revised in place; no other worktree, branch, PR, infrastructure or credentials were changed.

## Findings

| Finding | Resolution / remaining gate |
| --- | --- |
| F1 premature reconciliation hold | Escalation requires max(created_at + reconciliation age, stored reservationExpiresAt + 30 minutes, stored expiryNextAttemptAtMs + 2-minute lease). Invalid/missing reservation or retry deadline alerts without financial change. Worker config rejects reconciliation before configured reservation duration + 30 minutes; pure policy rejects <30 minutes. Stored rows remain authoritative across configuration changes. |
| F2 slow payment methods | Explicit pre-activation restriction: card-only configuration must be separately implemented/verified. Current automatic_payment_methods does not prove this, so activation is BLOCKED. No existing PaymentIntent parameters or idempotency keys are changed. Actual expiry processing-result regression proves pending/stock preservation and a subsequent signed success settles before a hold. M3 never equates processing or elapsed time with failure. |
| F3 resolved review rows | ReviewRequired counts only unresolved Stripe requires_payment rows without stock release. Paid/failed/refunded historical flags no longer degrade an otherwise clean M3 run. Active refund-review workflows require separate monitoring. |
| F4 audit correlation | Warning/escalation audit text includes affected order ID and run UUID in private persisted audit_log only. Public aggregate summaries still omit order/payment identifiers. |
| F5 database clock | Production claims, inspection after locks, and queue snapshot use PostgreSQL clock_timestamp(). Batch duration/summary display use host time. Explicit injected clocks remain test-only. One-year host-skew test passes. Upstream expiry/checkout clock synchronization remains an operational prerequisite. |
| F6 startup coupling | API env no longer imports or validates M3 configuration. Invalid worker-only settings cannot prevent unrelated API startup. Explicit worker startup validates its own policy before SQL construction; no JWT/Stripe secrets needed. |
| F7 connected privileges | Before processing, read-only gate checks connected/session vb_app identity, elevated/owner/migrator membership, effective order/vendor SELECT and required UPDATE row-lock privileges, audit INSERT and sequence USAGE. Restricted-role success and wrong identity/missing grant/NOINHERIT owner membership rejection pass locally. Hosted RLS, all excess grants, pooler and installed-role evidence remain unverified. |

The 30-minute allowance covers current maximum 15-minute expiry backoff and two-minute lease plus scheduler slack. It is not a proof the expiry worker ran. Honor its persisted retry schedule as well, monitor worker heartbeats, and revisit this allowance whenever expiry backoff/lease/cadence changes. Continuous processing retries may defer the hold indefinitely; warning/backlog alerts remain active. Do not force a hold merely to reduce a queue.

## Actual verification

- Complete offline backend: **629 outer pass, 0 fail**, 19 files. M3 isolated child: **39 pass, 0 fail**; existing children **42/47/88/66/46** all pass. Outer wrappers and child cases are not additive unique-test counts.
- Frontend unit/contracts: **74 pass, 0 fail**. API/web/shared TypeScript all exit 0.
- PostgreSQL **17.11** M3: **15 checks PASS**, actual restricted-role operations, eight-worker claims, real lock timeout rollback, claim recovery, payment/webhook races, long future reservation, resolved backlog, database clock and internal audit correlation.
- PostgreSQL **16.15** existing checkout: **3 checks PASS**, actual locks, review exclusion and concurrent expiry/stock restoration. Provider requests are in-process mocks only.
- Both fresh loopback clusters stopped with exit 0 and no postmaster.pid. Fixture DDL only; no application migration, seed or reset executed. No Supabase, Stripe or Shippo connection.
- Offline logs: `tmp/validation-1794241297721/`. PG17: `tmp/postgres-checkout-1794241349587/`. PG16: `tmp/postgres-checkout-1794241429166/`.
- Initial development offline attempt exposed an inconsistent synthetic fixture (reservation expiration before creation); fixture corrected, all final checks above pass. Earlier logs are retained and are not passing evidence.

No new browser or build check was run: frontend source and shared contracts are unchanged. Local minimal-schema tests do not prove full hosted schema, runtime RLS/TLS, performance or end-to-end provider delivery.

## Exact changes in this review-fix pass

1. apps/api/.env.example — worker threshold relationship comment.
2. apps/api/src/jobs/monitor-payments.ts — connected-role preflight.
3. apps/api/src/lib/payment-monitor-config.ts — reservation-aware threshold validation.
4. apps/api/src/lib/payment-monitor-store.ts — database clock, active-only review counts, expiry-aware gauge, privilege gate.
5. apps/api/src/lib/payment-monitor.ts — stored expiry/retry safety gate, private order audit identity, production database clock.
6. apps/api/src/lib/env.ts — remove prior M3 startup coupling; now matches PR #54 baseline.
7. apps/api/test/checkout-config.test.ts — worker validation and API isolation tests.
8. apps/api/test/helpers/payment-monitor-memory-store.ts — matching active/gated queue semantics.
9. apps/api/test/payment-monitor.cases.ts — 12 additional cases and safe reservation fixtures.
10. apps/api/test/payment-monitor-postgres.integration.ts — five additional real SQL checks and safe reservation fixtures.
11. docs/PAYMENT_MONITORING_M3_RUNBOOK.md — timing, method restriction, role and clock gates, private/public logging boundary.
12. docs/PHASE_M3_PAYMENT_MONITORING.md — current-review pointer and corrected behavior/risks.
13. docs/PHASE_M3_PAYMENT_MONITORING_EVIDENCE.json — refreshed evidence/manifest and patch digest.
14. docs/M3_REVIEW_FIXES.md — this report.

Other existing M3 files remain unchanged from the pre-fix snapshot. The full uncommitted M3 patch against PR #54, including the prior implementation, is `tmp/m3-review-fixes-full.patch`. Its SHA-256 is recorded in PHASE_M3_PAYMENT_MONITORING_EVIDENCE.json. The evidence JSON is excluded from that patch to avoid a self-referential digest; its own hash and the full file manifest are separately recorded in `tmp/m3-review-fixes-artifacts.json`. The prior `tmp/m3-review.patch` is preserved.

## Remaining blockers

Independent re-review; separately verified card-only method restriction or approved deferred-method design; Development post-migration/connected-role/RLS/TLS verification and backend activation approval; separately authorized Stripe test-mode event delivery checks; scheduler/expiry heartbeat, alert routing, capacity and staffed reconciliation ownership. Existing review holds are not automatically cleared or repaired by this patch. No migrations or new runtime grants are supplied. Stop for independent re-review; no activation authorized.
