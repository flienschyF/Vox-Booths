# H3: backend ↔ database function alignment

**Date:** 2026-11-17.
**Author:** Claude Code, model `claude-opus-5-5`. The runtime does not expose the reasoning-effort setting.
**Status:** uncommitted changes on the local branch `feature/h3-backend-db-alignment`.
- No commit, push, PR, merge or deployment.
- No migration and no SQL execution.
- No hosted, shared or PostgreSQL database was contacted.

## 0. Baseline and isolation

| Item | Value |
| --- | --- |
| Required baseline | PR #69 commit `a0847b0b7500129d287e725494648969f3eae795`, tree `d48ad9bf7879d70f9b812a67ebc9d0291c6e1311` |
| Verified | ✅ both match. The work tree was clean before any change |
| Where the work was done | A new standalone clone, `C:\PROJECT VBAZAAR\voxbazaar-h3-alignment`, branch `feature/h3-backend-db-alignment` created at `a0847b0` |
| Discrepancy found | The active worktree `C:\PROJECT VBAZAAR\voxbazaar` is on `feature/ui-ux-redesign` at `33ace43` with 51 uncommitted entries, and did not contain the PR #69 commit. **It was not touched** |
| Database contract source | **0008 candidate**, SHA-256 `633ff2090e1b3d77f14731cf2d837682937af1203d0afaf77ceb012678a87159`. It is published in PR #62 Revision 8 (tree `4dcbb88ee3c0ccde5fc9e53a69a33f81e7d50549`) and byte-identical in the unpublished Revision 10 (tree `589e5d43e3587d0d43e3988f1f70e64216874a30`, verified by rebuild) |
| Backend handoff contract | `handoff/BACKEND_HANDOFF_CONTRACT.md`, SHA-256 `172a74f8…`. It is in the Revision 10 line (unpublished; verified by rebuild) |
| Function grants | `vb_app` EXECUTE, from 0008 `GRANT` and `privileges/baseline-0010.txt` |

## 1. Before → after

| Endpoint | Before (PR #69) | After |
| --- | --- | --- |
| `PATCH /api/admin/sellers/:id` | `update shops set featured` (`admin.ts:46`)<br>`update shops set status, status_reason` (`:50`)<br>`update verifications set status='verified'` (`:51`)<br>API `audit()` rows | **One** call: `select * from review_shop(token, shop_id, status, reason, featured, verification_digest)`. NULL means "unchanged" for status, featured and digest. The digest is sent **only when approving**. The audit is written by `review_shop`. The seller email is kept |
| `GET /api/admin/sellers` | No digest | Adds `verificationDetail.digest`, computed **in SQL** exactly as the contract says: `encode(sha256(convert_to(v.data::text,'UTF8')),'hex')`. Only for a `submitted` verification, and only for roles with `sellers:review` (Super Admin, Moderator). Support does not receive it |
| `PUT /api/seller/verification` | `update verifications set status, data, submitted_at` (`seller.ts:305`) | `select verification_status from submit_verification(user_id, shop_id, ${JSON.stringify(data)}::jsonb)`. The API `audit()` row is kept, because the function does not audit |
| `POST /api/admin/staff`, new email | `insert into users (… role, staff_role)` (`admin.ts:186`) | `select user_id, enrollment_token from create_staff_user(token, id, email, argon2id_hash, full_name, staff_role)` |
| `POST /api/admin/staff`, existing account | `update users set role='admin', staff_role, status='active'` (`admin.ts:185`) | `select user_id, enrollment_token from set_staff_role(token, target_id, staff_role, reason)`. A reason is **required** |

**Direct writes removed:** all five listed above.
**Direct writes still present:** none outside the 0010 allow-list. These remain, and each is granted after 0010:
- `insert into users (id, email, password_hash, full_name)`: `auth.ts:35`, `seller.ts:54`;
- `insert into shops (8 columns)`: `seller.ts:57`;
- `insert into verifications (shop_id)`: `seller.ts:58`;
- shop profile and shipping updates: `seller.ts:112,269`.

**Unchanged (H3e):** `become_seller`, the `set_user_status` / `set_staff_role` calls in `PATCH /api/admin/users`, password hashing, and the reset paths.

## 2. API and database contract mapping

All calls use bound parameters with explicit casts matching the function signatures (`::text`, `::boolean`, `::jsonb`). Errors are classified by **SQLSTATE plus the `VBX_` prefix** through the new `contractError()` (`lib/database-errors.ts`). SQLSTATE `42501` **without** a prefix is a missing grant, which becomes **503 `AUTH_UNAVAILABLE`**.

### `review_shop(text, text, text, text, boolean, text)`

| SQL error | HTTP |
| --- | --- |
| `42501 VBX_STAFF_SESSION_INVALID` | 401 `STAFF_REAUTH` |
| `42501 VBX_FORBIDDEN` | 403 `FORBIDDEN` |
| `22023 VBX_INVALID` | 422, field `status` |
| `22023 VBX_REASON_REQUIRED` | 422, field `reason` |
| `P0002 VBX_NOT_FOUND` | 404 |
| `55000 VBX_STALE` | **409 `CONFLICT`** ("reload and review again") |

### `submit_verification(text, text, jsonb)`

| SQL error | HTTP |
| --- | --- |
| `42501 VBX_FORBIDDEN` | 403 |
| `22023 VBX_INVALID` | 422, field `data` |
| `P0002 VBX_NOT_FOUND` | 404 |
| `55000 VBX_ALREADY_VERIFIED` | **409 `CONFLICT`** |

### `create_staff_user(text×6)` and `set_staff_role(text×4)`

| SQL error | HTTP |
| --- | --- |
| `42501 VBX_STAFF_SESSION_INVALID` | 401 |
| `42501 VBX_FORBIDDEN` | 403 |
| `42501 VBX_SELF_CHANGE` | 403 |
| `23514 VBX_IS_SELLER` | 409 `ACCOUNT_CONFLICT` |
| `23514 VBX_LAST_SUPER_ADMIN` | 409 `ACCOUNT_CONFLICT` |
| `22023 VBX_REASON_REQUIRED` | 422, field `reason` |
| `22023 VBX_INVALID` | 422, field `staffRole` |
| `P0002 VBX_NOT_FOUND` | 404 |
| `23505` (unique) | 409 `EMAIL_TAKEN` |

### Any other database error on these four calls

- It is answered with a generic **500**.
- It is logged as `{event, sqlState, code, constraint}` **only**, through `callContract()` in `lib/database-contract.ts`.
- **Why:** PostgreSQL's failing-row DETAIL can contain the Argon2id hash (`create_staff_user`) or INFORM address data (`submit_verification`). Before this change such errors reached `index.ts:44`, which logs the full error object.

### Response contract changes (all additive; no path or existing field changed)

| Endpoint | Change |
| --- | --- |
| `GET /api/admin/sellers` | `verificationDetail.digest` for reviewers |
| `PATCH /api/admin/sellers/:id` | Accepts `verificationDigest` (64 lower-case hex characters). Requires a bound staff token |
| `POST /api/admin/staff` | Accepts `reason`. Returns `enrollmentToken` **only** when the database issued one |
| `PUT /api/seller/verification` | May now answer 409 |

## 3. Authorization and validation

| Check | Behaviour |
| --- | --- |
| Role | `requirePermission('sellers:review' / 'staff:manage')` still runs first. Support, Moderator (for staff) and buyers get 403 before any staff-token or function call (tested) |
| Staff session | `PATCH /api/admin/sellers/:id` and `POST /api/admin/staff` now require the staff token bound to the caller's login session: `x-staff-token`, or the `vb_staff` cookie plus a trusted `Origin`, checked with `staff_token_bound`. This is the same rule `PATCH /api/admin/users` already applies. The functions need the token, and the actor is derived from it in the database |
| Seller ownership | `requireSeller(ctx, 'shop')` is unchanged. `submit_verification` re-checks ownership and the active owner |
| Input validation before the database | • Shop status in the allowed list.<br>• Reason required for reject/suspend (the DB also enforces 5–500 characters).<br>• Digest format.<br>• Every verification field as before; the JSON object is built only from validated fields.<br>• Staff email, role, name and temporary password as before.<br>• **Reason 5–500 characters for promoting an existing account.** |
| Enrollment token | Returned once, to the Super Admin, in the `POST /api/admin/staff` response only, with `Cache-Control: no-store` (new opt-in `ctx.noStore`). It is never mailed or logged (tested). The welcome mail is unchanged and contains no token |

**Behaviour changes, each required by the contract or by security:**
1. **Promoting a disabled account no longer re-enables it.** The old route set `status='active'`; the owner policy in 0008 is "no automatic reactivation".
2. **Approving a shop whose verification is `submitted` now requires the digest** the reviewer saw. Without it the request returns 409.
3. **A seller can no longer overwrite verified INFORM data.** The request now returns 409 instead of silently replacing the data.
4. **Seller-review and staff audit rows come from the database functions** (actor = the staff session's email), not from `audit()` in the API, so there are no duplicates.

## 4. Test evidence (local, offline, no database)

| Run | Result |
| --- | --- |
| New `test/h3-function-contracts.test.ts`: isolated child process driving the real `handle()` with signed access tokens and an in-memory SQL fixture that **throws on any direct write** to `users`, `shops` or `verifications`, and on any unknown SQL | **44 pass / 0 fail** |
| Negative control: `review_shop` temporarily reverted to `update shops …`, then restored | 10 fail as expected; 44 pass after the restore |
| Updated `test/shop-status.test.ts` (verification now `submit_verification`; read-only shops make no function call) | 46 pass / 0 fail |
| `test/security-p0.test.ts` | 42 pass / 0 fail |
| `bun test` (all API files, default environment), **baseline `a0847b0`** | 648 pass / 15 skip / 0 fail (26 files) |
| `bun test` **after** | **649 pass / 15 skip / 0 fail (27 files)** |
| `bun run test:offline` (the new suite was added to the list) | 645 pass / 0 fail (24 files) |
| `tsc --noEmit` (api) and `corepack pnpm typecheck` (4 workspace packages) | pass |

**How the counts relate:**
- **The wrapper counts as one test.** `h3-function-contracts.test.ts` is a wrapper, like `shop-status.test.ts`. In a normal run it registers **one** test, which starts a child process. The child runs the **44** cases and must exit 0. The parent run therefore counts 1 (648 → 649), and the 44 child results appear only in the printed child output.
- **Full run = offline set + 3 files.** The full run has 3 files that `test:offline` does not list:
  - `reset-proof-errors.test.ts`: 2 pass;
  - `staff-mfa-binding.test.ts`: 2 pass;
  - `api.test.ts`: 15 skip (opt-in).
- So **645 + 2 + 2 = 649 pass**, plus 15 skip.

**What the new suite proves:**
- **Shop review:** approval, featuring and rejection each use `review_shop` with exact parameters, and the digest is sent only on approval.
- **Seller verification:** uses `submit_verification` with the validated JSON object.
- **New staff:** a new account uses `create_staff_user`, with an Argon2id PHC string, a normalised email and the staff token.
- **Promotion:** an existing account uses `set_staff_role` with the reason.
- **Errors:** every documented error maps as in §2, and an unprefixed 42501 gives 503.
- **Unauthorised callers:** Support, Moderator and buyer requests are refused, and so are requests without a bound staff token or with a cookie but no trusted Origin. None of them reaches a function.
- **Invalid input:** refused before the database.
- **Redaction:** unexpected errors are logged without row detail.
- **One-time token:** returned once, `no-store`, absent from mail and logs.
- **No fallback:** no endpoint falls back to a direct write.

**Not run, and why:**

| Test | Reason |
| --- | --- |
| `test/api.test.ts` (15 skips) | Opt-in (`RUN_DATABASE_INTEGRATION=true`). Needs an approved local disposable database and a private seed file. Its admin steps are also **already stale on the PR #64–#69 stack** (admin sign-in without TOTP, staff PATCH without a staff token). It was **not edited**; its seller-approval and staff-creation expectations (no digest, no staff token, no reason) predate H3 |
| PostgreSQL 17.11 behavioural test | **Not prepared, not run.** The pinned fixture `apps/api/test/fixtures/pr62-auth.json` is Revision 3 (`d3a676b4`). Checked: it contains `create_staff_user` and `set_staff_role`, but **not `review_shop` or `submit_verification`**. A real-database test of H3a/H3b needs the fixture re-pinned to Revision 8/10 after Database-team review (finding M2). Re-pinning was out of scope (contract pins), and no disposable PG17.11 environment was authorized |
| Web e2e / browser | The frontend was not changed (§5) |

**No PostgreSQL 17.11 behavioural acceptance is claimed.**

## 5. Remaining dependencies

| Team | Item | Effect until done |
| --- | --- | --- |
| Frontend | Marketplace Admin › Sellers: send `verificationDetail.digest` back as `verificationDigest` when approving; handle 409 `CONFLICT` (reload) and 401 `STAFF_REAUTH`. `apps/web/tests/e2e/admin.test.mjs:58` and `scripts/mvp-seller-admin-browser.mjs` cover the approve and reject bodies | **Approving a shop with a submitted verification returns 409** |
| Frontend | Staff form (`apps/web/src/admin/AdminPages.jsx:62`): a reason field for existing accounts, and a one-time display of `enrollmentToken` (copy once, never stored) | Promoting an existing account returns 422. The token cannot be handed over |
| Frontend | Seller verification form: 409 "already verified" message | A generic error is shown |
| Backend | **H2:** enrollment routes for `staff_mfa_begin` / `staff_mfa_confirm`, plus the page | The enrollment token cannot be used yet. New staff cannot sign in |
| Backend | `PATCH /api/admin/users` (left unchanged under H3e) discards the `enrollment_token` that `set_staff_role` returns when it promotes a buyer | That promotion needs `reset_staff_mfa` later; return it there too |
| Backend | Optional: add `has_function_privilege` for the four functions to `assertAuthSchema` (handoff §5) | A missing grant is found at the first request (it answers 503), not at startup |
| Database | **Blocker: no delivery contract for enrollment tokens.** `mail_outbox.template` accepts only `password_reset`. Out-of-band handover is the documented interim (handoff §4) | Out-of-band only |
| Database / Backend | Re-pin `pr62-auth.json` to the reviewed candidates (M2), then a real-database H3 test on approved disposable PG17.11 | No behavioural database evidence |
| Security / Owner | Authorize the disposable PG17.11 run | — |

## 6. Status and GO/NO-GO

| Item | Status |
| --- | --- |
| H3a, shop review and featuring | **PARTIALLY CLOSED.** Backend done and tested. Frontend digest pass-through is missing; no PG17 evidence |
| H3b, seller verification | **CLOSED at backend/offline level.** PG17 behavioural evidence is pending |
| H3c, staff creation and promotion | **PARTIALLY CLOSED.** Backend done and tested. Blocked by the enrollment delivery contract (Database), H2 and the frontend form |
| H3d, tests | **PARTIALLY CLOSED.** Offline behavioural coverage is complete, with a negative control. The PostgreSQL integration test is blocked by the Revision 3 fixture |

| Gate | Decision |
| --- | --- |
| Review of this change as a Draft stacked on PR #69 | **GO**, after owner approval to commit and push |
| Merge, 0010 cutover, integration, hosted migrations, payments, deployment | **NO-GO**: frontend items, H2, fixture re-pin and PG17 behavioural run, RT01/R10 **HIGH/OPEN** |

## 7. Files changed (uncommitted)

| File | Change |
| --- | --- |
| `apps/api/src/routes/admin.ts` | Seller list digest, `review_shop`, `create_staff_user` / `set_staff_role`, staff-token binding |
| `apps/api/src/routes/seller.ts` | `submit_verification` |
| `apps/api/src/lib/database-errors.ts` | `databaseErrorCode`, `contractError`, `redactedDatabaseError` |
| `apps/api/src/lib/database-contract.ts` (new) | `callContract`, staff-session error table |
| `apps/api/src/lib/http.ts`, `apps/api/src/index.ts` | Opt-in `ctx.noStore` → `Cache-Control: no-store` |
| `apps/api/test/h3-function-contracts.test.ts`, `.cases.ts` (new) | The behavioural suite |
| `apps/api/test/shop-status.cases.ts` | Fixture follows `submit_verification` |
| `apps/api/package.json` | New suite added to `test:offline` |
| `docs/H3_BACKEND_DATABASE_ALIGNMENT_REPORT.md` (new) | This report |
