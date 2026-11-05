# VoxBazaar R2: clean Supabase development database (proposal, revision 3)

Status: **proposal, awaiting approval to implement.** No Supabase project was contacted or created.
Revision 3 resolves Codex review findings R2-01 to R2-07 (§11). Everything was tested only inside a
disposable PostgreSQL 16 cluster that the test suite creates and deletes itself.

All executable drafts are stored as `.draft.txt`, so this folder stays documentation-only and
`node scripts/security/check-sql-proposals.mjs` passes. Nothing here is a migration until B1 moves it
into `apps/api/db/migrations/` through a reviewed PR.

| File (current revision) | Purpose |
| --- | --- |
| `0001_init.sql.draft.txt` | Execution guard, migration ledger, 21 tables, constraints, indexes, integrity triggers, ownership markers |
| `0002_security.sql.draft.txt` | Creates (never adopts) the API role, per-table privileges, RLS, removal of Data API access, post-verification |
| `rollback.sql.draft.txt` | Removes only marker-proven R2 objects; checks every R2 table for data; fails closed |
| `tools/reset-local-test-db.ts.draft.txt` | Replacement for `seed.ts --reset` (`DROP SCHEMA public CASCADE`): local, opt-in, owned test databases only |
| `tests/verify-r2.ts.draft.txt` | 121 checks inside a self-created, self-deleted PostgreSQL cluster |

The `*.sql.proposal.txt` files beside them are **Codex's byte-exact archives of revision 1** (17 tables),
listed in `../archive-manifest.json`. They are superseded and were not modified.
`../voxbazaar-database-r1.sql.proposal.txt` is also superseded and must never be run (it drops the `public` schema).

## 1. Approved decisions (2026-11-05)

| # | Decision | Where |
| --- | --- | --- |
| 1 | `order_status_history` now, with actor, previous/new status, time and metadata, written for every valid transition | §3 |
| 2 | Normalized payments before Stripe: `payments`, `payment_events`, refunds and payout transfers with idempotency keys and webhook de-duplication | §4 |
| 3 | New project in **US East (North Virginia), `us-east-1`**, Free plan. Not created yet. | §8 |
| 4 | Keep backend-owned authentication; no Supabase Auth in parallel | §6 |

Unchanged from revision 1: integer cents, text IDs, `text` + named `CHECK` constraints for statuses, composite foreign keys for tenant isolation, tables in `public` with the Data API disabled.

## 2. Final schema: 21 tables in dependency order

`0001_init.sql` creates them in this order; `rollback.sql` drops them in reverse.

| # | Table | Depends on | Notes |
| --- | --- | --- | --- |
| 1 | `vbx_schema_migrations` | — | Ledger: version, checksum, applied_at |
| 2 | `users` | (shops, deferred) | Role/staff-role consistency; `shop_id` only on sellers |
| 3 | `refresh_tokens` | users | `rt_` session / `pr_` password-reset prefixes enforced |
| 4 | `categories` | — | Slug format, position ≥ 0 |
| 5 | `shops` | users | One shop per owner; 2-letter state; hex brand colour |
| 6 | `verifications` | shops | INFORM data, private address in `data` (rule 7) |
| 7 | `payout_accounts` | shops | `stripe_account_id` unique |
| 8 | `products` | shops, categories | Price 100 to 10,000,000 cents; sale price below the regular price |
| 9 | `orders` | users | `payment_status` / `paid_at` written only by trigger |
| 10 | `vendor_orders` | orders, shops | One per shop per order; payout = subtotal + shipping − fee |
| 11 | `order_items` | vendor_orders, products | Snapshot of each line; line = unit × qty; product delete restricted |
| 12 | `order_status_history` | vendor_orders | Trigger-written only |
| 13 | `payments` | orders | One active and one succeeded attempt per order |
| 14 | `payment_events` | payments | Webhook inbox; unique `(provider, provider_event_id)` |
| 15 | `refunds` | orders, vendor_orders, payments | Capped at the vendor-order total under a row lock |
| 16 | `payout_transfers` | vendor_orders, payout_accounts, payments | One live transfer per vendor order |
| 17 | `threads` | shops, products | |
| 18 | `reviews` | products, shops, vendor_orders, users | Shop must match the vendor order's shop |
| 19 | `reports` | — | |
| 20 | `settings` | — | Keys limited to `DEFAULT_SETTINGS` |
| 21 | `audit_log` | — | Append-only for the API |

**Columns removed** from today's `schema.sql`:
- `orders.payment` (JSON), replaced by `payments` plus `orders.payment_status` and `paid_at`.
- `vendor_orders.items` (JSON), replaced by `order_items`.
- `vendor_orders.history` (JSON), replaced by `order_status_history`.
- `refunds.provider_ref`, renamed `provider_refund_id`.

**Columns added:**
- `orders.currency`
- `threads.created_at`
- on `refunds`: `payment_id`, `currency`, `status`, `idempotency_key`, `failure_reason`, `updated_at`

### Status flows enforced by triggers

| Entity | Allowed transitions |
| --- | --- |
| Vendor order | starts `awaiting_shipment` (ship) or `preparing_pickup` (pickup) · awaiting_shipment → shipped, cancelled, refunded · shipped → delivered, refunded · delivered → refunded · preparing_pickup → ready_for_pickup, cancelled, refunded · ready_for_pickup → picked_up, refunded · picked_up → refunded |
| Payment | starts `requires_payment` or `processing` (`succeeded` only for provider `none`) · requires_payment → processing, succeeded, failed, canceled · processing → succeeded, failed, canceled. Order id, amount, currency, provider, idempotency key and PaymentIntent id are immutable. |
| Refund | starts `pending` (`succeeded` only when no provider call is needed) · pending → succeeded, failed |
| Payout transfer | only after `delivered`/`picked_up`, amount ≤ payout · pending → paid, failed · paid → reversed |

The vendor-order flow mirrors `VENDOR_ORDER_FLOW` in `packages/shared`. A test must keep the two in sync (§9 risk 9).

## 3. Order status history

- `order_status_history` gets one `created` row when a vendor order is inserted, and one `status_changed` row for every status change. Both are written in the same transaction by a `SECURITY DEFINER` trigger.
- The API role can only **read** it, so history cannot be forged or skipped.
- **Actor is mandatory.** The trigger fails with `VBX_ACTOR_REQUIRED` unless the transaction identifies who is acting:
  ```sql
  select set_config('vbx.actor', $email_or_system, true),
         set_config('vbx.actor_type', 'buyer'|'seller'|'staff'|'system'|'stripe', true),
         set_config('vbx.reason', $optional_reason, true);
  ```
- **Metadata** records carrier and tracking when present.
- **API contract preserved:** `vendorOrder.history` stays `[{status, at}]`. It is built from:
  - the history rows, plus
  - one `partially_refunded` entry for each succeeded refund whose running total stays below the vendor-order total. That reproduces today's entries exactly: admin partial refunds add one; seller cancellations and full refunds don't.

## 4. Payments, webhooks, refunds and payouts (designed, not integrated)

**Payments.** One row per attempt. `idempotency_key` (for example `order:VB-…:1`) is sent as Stripe's `Idempotency-Key` header, so a retried request never creates a second PaymentIntent. Two partial unique indexes prevent duplicates: at most one active attempt and at most one succeeded attempt per order. A trigger keeps `orders.payment_status` and `paid_at` in step: paid if any attempt succeeded; `requires_payment` while one is active; otherwise failed.

**Contract preserved.** `order.payment` stays `{status, provider, intentId?, paidAt?}`: `status` from `orders.payment_status` (same three values as today), and the rest from the latest attempt.

**Webhook processing (to implement in B9):**
1. Read the raw body and verify `Stripe-Signature` before parsing JSON:
   - HMAC-SHA256 of `t.payload` with the endpoint secret;
   - accept any `v1` (supports secret rotation);
   - compare in **constant time**;
   - `t` must be an integer within 300 s;
   - `livemode` must match the environment.

   Today's `verifyStripeSignature` lacks the constant-time compare and the integer check on `t`.
2. `insert into payment_events … on conflict (provider, provider_event_id) do nothing returning id`. No row returned means a duplicate delivery: respond 200 and stop. Store only the fields needed (object id, amount, status), never the full event.
3. In one transaction:
   - lock the payment (`select … for update`);
   - apply the transition only if it moves forward (an older event arriving late is ignored and recorded);
   - set the actor to `stripe`;
   - on failure, cancel the vendor orders and restock;
   - set `processed_at`.
4. On error, increment `attempts` and store `last_error`. Stripe retries, and a sweeper can replay rows where `processed_at is null`.

**Refunds** (fixes the race):
1. Insert the refund as `pending` with an idempotency key. The trigger locks the vendor order (`for update`) and rejects it if pending plus succeeded refunds would exceed the vendor-order total.
2. Commit, then call Stripe with the same idempotency key.
3. Set `succeeded` or `failed`; a failed refund frees its amount.

Verified locally: two simultaneous refunds of 60 % each; the second waits for the lock, then is rejected.

**Payout transfers** (rule 4, separate charges and transfers): a `pending` row with an idempotency key is created first. The Stripe transfer then uses `source_transaction = payments.provider_charge_id`, and its result updates the row.

## 5. Security model

| Actor | Access |
| --- | --- |
| `postgres` (owner) | Runs migrations and the seed only, from a private migrator env file. The table owner bypasses RLS. |
| `voxbazaar_app` | The running API. See the matrix below. `NOBYPASSRLS`, no DDL, no `TRUNCATE`, 15 s statement timeout, 5 s lock timeout. **Created by 0002, never adopted:** if a role with that name exists, 0002 stops and reports its attributes (SUPERUSER, BYPASSRLS, memberships, …). After creating it, 0002 verifies attributes, memberships and the exact privilege matrix below, and commits nothing if any of them differs. |
| `anon`, `authenticated` | Nothing: no table, sequence, function or schema privileges, no default privileges, no policies. |
| Browsers and mobile apps | Never connect to the database. Verified: `apps/web`, `apps/mobile` and `packages` contain no database URL, Supabase key or client. They only use `NEXT_PUBLIC_*`/`EXPO_PUBLIC_*` API URLs and the Stripe publishable key. |

Privileges of `voxbazaar_app` (derived from every INSERT/UPDATE/DELETE in `apps/api/src`):

| Access | Tables |
| --- | --- |
| select, insert, update | users, refresh_tokens, categories, shops, verifications, payout_accounts, vendor_orders, threads, reviews, reports, settings |
| select, insert, update, delete | products (sellers delete unsold listings) |
| select, insert | orders, order_items, audit_log |
| select, insert + update of status/provider columns only | payments, refunds, payout_transfers, payment_events |
| select | order_status_history, vbx_schema_migrations |

**ACL scope.**
- Revokes target only R2's 21 tables, 7 functions and 3 identity sequences.
- Two changes are schema-wide, both recorded in the ledger (`notes.prior_public_schema_acl` and `notes.prior_default_acl`):
  - `revoke create on schema public` from PUBLIC and the Data API roles;
  - the migrator's default privileges for the Data API roles.
- Rollback deliberately keeps these hardened values. Restoring Supabase's permissive defaults is never automatic; disposing of the dedicated project is the full reset.

RLS is enabled on all 21 tables, with one policy each, for `voxbazaar_app` only. Tenant isolation (rule 8) stays in the API's `where shop_id = …` clauses, backed by the composite foreign keys; RLS does not yet carry shop context (§9 risk 10).

## 6. Authentication

Kept as is for this phase:
- argon2id password hashes in `users`;
- a 15-minute access token held in memory;
- rotating hashed refresh tokens (httpOnly cookie on web, response body for mobile);
- staff roles in `users.staff_role`.

In the new project:
- disable sign-ups for every Supabase Auth provider;
- create no `auth.users` triggers (the 0001 guard refuses a target that has them).

## 7. Backend implementation plan (after Codex finishes and you approve)

All `/api/*` paths and response fields stay the same. `vendorOrder.items` keeps `{productId, slug, title, image, variant, variantName, personalization, quantity, unitCents, lineCents, processingDays}`, verified by test.

| # | Area | Change |
| --- | --- | --- |
| B1 | `apps/api/db/migrations/` | Move `0001`, `0002`, `rollback` here; delete `db/schema.sql` |
| B2 | `db/migrate.ts` | Versioned runner: ledger and sha256 checksums, one transaction per file, `--dry-run`, target checks from §8 |
| B3 | Local reset | Adopt `tools/reset-local-test-db.ts`; **remove `drop schema public cascade` from `seed.ts`**; `api.test.ts` resets via the tool |
| B4 | `db/seed.ts` | Single transaction (needed for the deferred `users.shop_id` FK). Jsonb scalars bound as `${JSON.stringify(v)}::text::jsonb`. Demo accounts only on loopback databases; Supabase gets categories and settings. |
| B5 | Shared SQL helpers | `items` aggregate from `order_items`; `history` from §3; `payment` object from §4; `withActor(tx, actor, type, reason)` |
| B6 | `POST /api/orders` | Insert `order_items` and a `payments` row (test mode `none`/`succeeded`, or Stripe `requires_payment` with an idempotency key). The actor is the buyer, or the guest email. |
| B7 | `loadOrder`, `GET /api/orders*`, reviews, messages | Use B5; the review check uses `exists (select 1 from order_items …)` |
| B8 | Seller routes | Dashboard, orders and payouts filter on `o.payment_status = 'paid'`. PATCH sets the seller actor. Product delete checks `order_items`. Cancellation goes through the refund flow (B10). |
| B9 | Stripe webhook | §4 verification hardening, event inbox, idempotent processing, actor `stripe` |
| B10 | Refunds | Reserve `pending`, then the provider call with the idempotency key, then the status update. Admin full refund sets the staff actor. Contract `refunds` lists pending and succeeded only. |
| B11 | Payout transfer | `payout_transfers` row before the Stripe call; idempotency key; `source_transaction` from the payment |
| B12 | `services.ts` | `stripe()` accepts an `Idempotency-Key`; `verifyStripeSignature` uses a constant-time compare and an integer timestamp |
| B13 | Admin stats and finance | Use `payment_status`; refunds filtered to succeeded |
| B14 | Error mapping | SQLSTATE `23514`/`23503`/`23505` and `VBX_*` messages → 409 or 422 where a user can trigger them; `VBX_ACTOR_REQUIRED` stays 500 (programming error) |
| B15 | Tests | Update `api.test.ts`; port the `verify-r2.ts` checks into `apps/api/test`; add webhook dedupe, refund-race and history-per-path tests (payments, payouts and tax changes need tests) |
| B16 | Docs and env | README, `.env.example`, private env folder layout; `API_CONTRACT.md` notes on derived fields |

**Frontend and API tests:**
- Web and mobile need no changes.
- `apps/web/tests` (contract, e2e) use mock DTOs and are unaffected.
- `tests/integration/real-backend.test.mjs` is the acceptance check after B1–B16.
- No Postman collection exists in the repo; external collections keep working because paths and payloads are unchanged.
- Newly rejected inputs return 409 or 422 instead of writing inconsistent data.

## 8. New Supabase project: preparation only (do not create yet)

| Setting | Value |
| --- | --- |
| Name | `voxbazaar-dev-r2` |
| Region | East US (North Virginia), `us-east-1` |
| Plan | Free, if the organisation still has a free project slot (the legacy project may count toward the Free limit) |
| Database password | Generated in the dashboard, stored only in a password manager |
| Data API | Off (Settings → API), or at least `public` removed from exposed schemas |
| Auth | Sign-ups disabled for every provider |
| Connection | Session Pooler, port 5432, CA-verified TLS (the direct host is IPv6-only on Free) |

**Private files** (outside Git, folder `~/.voxbazaar-private/supabase-dev-r2/`):
- `migrator.env`: owner role, used only by the runner;
- `database.env`: `voxbazaar_app`, used by the API;
- the CA certificate.

**Target claim** (makes the new project a *known* target). Once, right after creating the project, the operator generates a target id (8–63 characters, `a-z 0-9 -`; not secret) and runs, interactively in the new project only:

```sql
comment on database postgres is 'vbx-r2-target:<target id>';
```

The id goes into `migrator.env` as `VOXBAZAAR_DB_TARGET_ID`. The runner passes it to every file as `set vbx.target_id = '<id>'`. 0001, 0002 and rollback refuse to run unless the database's claim matches. The legacy project, an unclaimed database, or a database claimed for another id is refused before anything changes.

**Execution guard in 0001** refuses, with nothing changed:
- a missing or invalid target id, or a claim that doesn't match;
- PostgreSQL older than 15;
- legacy tables;
- `auth.users` triggers into `public`;
- a previously applied ledger;
- a `public` schema containing any relation, function or type;
- relations in any schema other than PostgreSQL's and Supabase's own;
- rows in `auth.users`, `auth.identities`, `storage.buckets`, `storage.objects` or `supabase_migrations.schema_migrations`.

All three files pin `set local search_path = public`, so a caller's or database's `search_path` cannot redirect guards or DDL.

**Target protection** (five independent layers; any one stops a wrong target):
1. Separate credential folder; the legacy `supabase-development` folder is never referenced.
2. The runner requires `VOXBAZAAR_DB_TARGET_REF` plus `--target=<ref>`, both matching the URL's project ref. It also refuses any ref in `VOXBAZAAR_DB_DENY_REFS`, where the legacy ref is recorded privately.
3. The database claim plus `vbx.target_id` (above).
4. The execution guard and the ownership checks in 0002 and rollback (verified).
5. No `DROP SCHEMA` and no `CASCADE` anywhere. The local reset tool only touches loopback databases it created itself (verified).

**Enabling the app role's login** (once, interactively, against the new project only):

```
\password voxbazaar_app
alter role voxbazaar_app login;
```

**Free-plan limits:** projects pause after inactivity, storage is small, and there is no point-in-time recovery. Treat the project as disposable development data.

## 9. Verification

### Done locally (`tests/verify-r2.ts`, PostgreSQL 16.15): 121/121 passed

**How the suite isolates itself:**
1. `initdb` creates a new cluster in a fresh OS temp directory, with a random superuser password, scram authentication, `127.0.0.1` only, a random free port and `cluster_name = vbx_r2_<run id>`.
2. The suite proves it is connected to that cluster (`cluster_name`, `data_directory` and server address) before any change, and aborts otherwise.
3. Every database and role name carries the run id. Each is created by the suite, never adopted, and marked.
4. Cleanup drops only marked resources and compares databases and roles with the pre-run snapshot.
5. It then stops the cluster and deletes only the temp directory holding this run's marker file.

It is never given the address of an existing server. The existing local server on port 5433 was snapshotted before and after: identical.

| Group | Checks |
| --- | --- |
| Disposable cluster (R2-02) | Connection proven to be the run's own cluster |
| Database-name validation (R2-03) | Accepts 4 valid names including the 48-byte maximum. Refuses 17 unsafe or ambiguous names: 68 bytes (Codex's example), 64, 63, 49, uppercase, double, leading or trailing underscore, hyphen, space, quote, non-ASCII, no suffix, `postgres`, `template1`, `pg_` prefix, leading digit. Target check refuses missing opt-in, `NODE_ENV=production`, remote host, URL parameters, overlong name. |
| Resource ownership and tooling (R2-02, R2-07) | Reset, apply and drop never touch a database the tool did not create. The suite refuses to adopt an existing role. No exported raw-SQL helper. Errors have URLs and passwords removed. |
| Migration execution guard (R2-05, R2-06) | Refuses: no target id; unclaimed database; database claimed for another target; legacy schema (left untouched); application data in another schema; `auth.users` rows; Supabase migration history; a function in `public`; objects in an unknown schema. A hostile `search_path` still creates all 21 tables in `public`. |
| API role (R2-04) | Existing roles refused (SUPERUSER, BYPASSRLS, with memberships, and with no extra privileges), each leaving the role and database unchanged. Invalid role name refused. |
| Migrations and Data API isolation | Fresh apply; 21 tables, all with RLS and ownership marker; re-running 0001 or 0002 refused. With hostile Supabase-style defaults *and* `TRUNCATE` granted to PUBLIC by default, the Data API roles and PUBLIC end with zero privileges. Prior ACLs recorded. The API role's privilege matrix matches exactly. |
| Seed | Users-before-shops outside a transaction fails; the same order inside one transaction succeeds |
| Buyer | Register and token rotation; full-text catalog query; place order (items, stock, payment → paid); history `created` with actor; `items` contract shape; messages; reports |
| Seller | Open Your Shop transaction; listing create/edit/delete; delete with orders refused; missing actor refused; shipped without tracking refused; shipped → history with tracking; invalid transition refused; delivered; review and reply; cross-shop review refused |
| Admin | Approve, moderate, staff role; settings and audit; partial refund; **concurrent refund race prevented**; full refund with staff actor and reason |
| Payments | Stripe attempt unpaid; second active attempt refused; wrong amount refused; **duplicate webhook ignored**; processing → succeeded marks paid; out-of-order event refused; amount immutable; orders.payment_status not writable; history not forgeable; transfer before delivery refused; transfer after delivery; second live transfer refused |
| Least privilege | TRUNCATE, CREATE TABLE, audit update/delete, delete orders/users, update order_items, calling trigger functions: all denied |
| Least privilege | Additionally: the API role cannot change the migration ledger |
| Rollback (R2-01) | Refuses on reports-only, audit-only and settings-only data, and the reports row survives. Also refuses: a foreign table in `public` (left untouched); a table without the marker; an API role without the R2 marker; a different target id. A clean rollback removes every R2 object and its role and keeps the claim. Re-apply then roll back again works. The main database with data refuses without confirmation, and confirmed rollback works. |
| Cleanup | Cluster databases and roles equal the pre-run snapshot; cluster stopped; temp directory removed |

**Running it.** The drafts are text files on purpose. Copy them into a fresh temporary folder with their real extensions and run them there; never run them inside the repository.

```powershell
$src = 'docs\database\proposals\r2'
$run = New-Item -ItemType Directory (Join-Path $env:TEMP ("vbx-r2-run-" + [guid]::NewGuid().ToString('N').Substring(0,8)))
New-Item -ItemType Directory "$run\tests","$run\tools" | Out-Null
foreach ($f in '0001_init.sql','0002_security.sql','rollback.sql','tests\verify-r2.ts','tools\reset-local-test-db.ts') {
  Copy-Item "$src\$f.draft.txt" "$run\$f" }
$env:VBX_PG_BIN = 'C:\Program Files\PostgreSQL\16\bin'
bun --no-env-file "$run\tests\verify-r2.ts"
Remove-Item -Recurse -Force $run
```

The suite needs only PostgreSQL 15+ binaries. It never accepts a server address.

### Still to do, in order (each step needs your go-ahead)

1. Codex finishes; you approve B1–B16.
2. Implement on a `feature/` branch; `typecheck` and `bun test` locally.
3. You create the project and add the target claim comment (§8).
4. `--check-config`, then `migrate --dry-run`.
5. `migrate`.
6. Read-only audit compared with a local apply: 21 tables, RLS everywhere, zero anon/authenticated privileges.
7. Enable the `voxbazaar_app` login; `SELECT 1` as that role.
8. Seed categories and settings.
9. Run `real-backend.test.mjs` against the local API using `database.env`.

## 10. Remaining risks

1. **Pooler login for a custom role.** It is not yet proven that `voxbazaar_app.<ref>` works through the Free-plan Session Pooler. Verify at step 7. The fallback (a direct IPv4 connection) is a paid add-on.
2. **Default privileges.** Only those for objects created by `postgres` are revoked. Objects created by Supabase-internal roles in `public` would not be covered; the post-migration audit checks for this.
3. **Free plan.** Projects pause after inactivity, with no point-in-time recovery and a project-count limit. Development use only.
4. **Fail-closed actor.** Any status-changing code path that forgets `withActor` returns 500. B15 must cover all five paths: order create, seller PATCH, webhook failure, admin full refund, seller cancel.
5. **Pending refunds and transfers** can stay `pending` if the process dies between commit and the Stripe call. Webhook reconciliation plus a sweeper for stale `pending` rows are required before live payments.
6. **Bun parameter typing.** JS numbers bound to `jsonb` fail; use `${JSON.stringify(v)}::text::jsonb`. Found while testing.
7. **Money aggregates.** Reports cast sums to `int`; this overflows past about $21.4M GMV. Switch to `bigint` when finance reporting is revisited.
8. **Webhook verifier.** The current one has a non-constant-time compare. Fixed in B12, before any live webhook endpoint.
9. **Duplicated status flow.** The vendor-order flow exists in both the trigger and `packages/shared`. A test must assert they match.
10. **Tenant isolation lives in the API.** RLS opens all rows to `voxbazaar_app`. Passing shop context into RLS is a possible later hardening.
11. **Legacy project.** Untouched as instructed, but the audit found `anon`/`authenticated` with full grants, including `TRUNCATE`, on all its tables. The owner should restrict or pause it.
12. **Database comment permission on Supabase.** The claim needs `COMMENT ON DATABASE postgres` to be allowed for the project's `postgres` role. This is not yet confirmed on hosted Supabase. If it is refused, the fallback is a claim table in a dedicated `vbx_meta` schema, created by the operator, plus the same guard logic. The 0001 guard would need its schema allowlist extended for it.
13. **Supabase schema allowlist.** The 0001 guard allows objects only in PostgreSQL's and Supabase's own schemas. A new Supabase-managed schema would make the guard refuse (fail closed) until it is reviewed and added.
14. **Migrator membership on Supabase.** When a non-superuser with CREATEROLE creates a role (PostgreSQL 16+), the creator is granted membership automatically. 0002 accepts exactly that membership for the current migrator and refuses any other. This has not been checked on hosted Supabase.
15. **Test platform.** The suite was run on Windows with PostgreSQL 16.15 binaries. Linux and macOS paths are written but not yet run.

## 11. Codex review findings (first-push readiness report) and disposition

| ID | Finding | Resolution in revision 3 | Regression tests |
| --- | --- | --- | --- |
| R2-01 HIGH | Rollback's data check omitted `reports` | The data check iterates the full 20-table manifest (every R2 table except the ledger). Rollback first proves ownership: the target id matches the claim and the ledger; all 21 tables and 7 functions carry this target's marker; `public` holds no foreign relation, function or type. The role is dropped only with its R2 marker. No CASCADE. | reports-only, audit-only and settings-only refusals; foreign table; missing table marker; missing role marker; wrong target |
| R2-02 HIGH | Suite mutated fixed shared-server resources | The suite creates, proves and deletes its own cluster. All names are run-unique, there is no adoption, and cleanup is marker-checked with a snapshot comparison. Reset calls receive the real environment plus an explicit opt-in. | cluster identity; foreign database untouched by reset, apply and drop; role adoption refused; snapshot equality; temp dir removed |
| R2-03 HIGH | Unbounded database name, so truncation risk | `validateTestDatabaseName`: ASCII, at most 48 bytes (PostgreSQL truncates at 63), single-underscore words ending `_test`/`_test_<suffix>`, reserved and `pg_` names refused. It is checked before any connection. The tool also drops only databases carrying its own `vbx.disposable_test_db` marker. | 21 name cases including Codex's 68-byte example and the 63, 64 and 49-byte boundaries |
| R2-04 HIGH | Existing `voxbazaar_app` reused without checks | 0002 never adopts an existing role and reports its attributes. Post-creation verification covers attributes, memberships, the exact privilege matrix, and zero privileges for PUBLIC and the Data API roles. Rollback drops only an R2-marked role. | SUPERUSER, BYPASSRLS, member and plain preexisting roles refused, with role and database unchanged; invalid role name; exact matrix |
| R2-05 MEDIUM | Broad revokes and default-ACL changes, not restored | Revokes are limited to R2 objects. The two schema-wide changes are recorded in the ledger and intentionally kept on rollback (§5). | Zero privileges after hostile defaults; prior ACLs recorded |
| R2-06 MEDIUM | Unpinned `search_path` | `set local search_path = public` in all three files; the trigger functions already pin an empty path | hostile database `search_path` case |
| R2-07 MEDIUM | Unguarded `applySqlFile`, `tls:false`, unsanitized errors | No exported raw-SQL helper: every entry point re-runs the target checks and the ownership check. TLS is off only for loopback, which is enforced. Errors are sanitized (URLs and secrets removed). Remote migrations will use the separate CA-verifying runner (B2). | export check; sanitizer check |
| Guard | `check-sql-proposals.mjs` failed on active `.sql`/`.ts` drafts | Drafts are packaged as `.draft.txt` and run only from a temporary copy. The guard script, README and archive manifest were not modified. | `node scripts/security/check-sql-proposals.mjs` passes |

Codex's `docs/database/proposals/README.md` still says R2 is "being edited by another task". Updating that note and the manifest's scope is left to Codex.
